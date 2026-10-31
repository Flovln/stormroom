# Technical plan: Monthly fee invoicing

- **Status:** READY
- **Version:** 2 · 2026-10-31
- **Origin:** Event Storming session of 2026-10-31; PRD "Monthly fee invoicing for business accounts" (Product, Business Banking, Draft)

<!-- Self-contained: readers have no access to the Event Storming board, the glossary or the log. Write every decision and term out in full; IDs (EV3, S5, R14) may follow in parentheses for traceability. -->

## 1. Context

Brightwater Bank deducts its business customers' monthly plan and usage fees silently at month end. Customers cannot see what they pay for, finance cannot correct a mistake without manual bookkeeping, and customers who need invoice-based payment terms cannot be served. This plan builds a new billing service that issues one itemised invoice per business account and billing month, and follows it through payment, late payment, collections, corrections and disputes. It is for Account Owners (customers), Billing Admins and Finance Controllers (bank staff). Goal: 95% of invoices issued within 2 hours of the billing run starting, and the share of invoices paid by the due date raised from 71% to 85%.

- **In scope:** the billing run (with proration, skips, failures, holds, retries and restarts), invoice issue with tax lines from the Tax Service, invoice notice and PDF, payment by direct debit, in the app and by bank transfer (matched or assigned), overpayment and credit refunds, overdue mark, late fee invoice, reminders, collections handover and recovery, write-off, credit notes, disputes with their pause, resolution and escalation, invoice list and invoice search. One repo: billing-service, greenfield.
- **Out of scope:** tax calculation and filing, price changes, currency conversion, Collections Agency internals; setting up or cancelling direct debit mandates (billing only reads their state); chargebacks, refund failures, notice or PDF failures; what operations do with a collection the provider never reports, beyond the status chase and alert (TD11); the web and admin screens themselves, planned separately in the existing web app and admin console (TD8); changing the legacy month-end deduction to skip enrolled accounts, owned by its own system (TD9, spike SP5).

## 2. Domain

| Term | Definition |
|---|---|
| Customer | The business that holds one or more business accounts and is charged for them. The Account Owner acts on its behalf. |
| Business Account | An account held by a customer that is charged a monthly plan fee and usage fees while it is active. |
| Account Owner | The customer's representative who receives, pays and contests invoices. |
| Billing Admin | Bank staff who monitor billing runs, record unmatched payments, issue credit notes and resolve disputes. |
| Finance Controller | Bank staff who approve write-offs and receive disputes left unresolved for 10 business days. |
| Billing Month | The calendar month, in UTC, whose fees one monthly invoice covers. |
| Billing Run | The monthly process that starts on the first day of the month and invoices every business account active during the billing month that just ended. A completed run can be restarted for any past billing month; accounts already invoiced or skipped are left alone. |
| Held For Tax Lines | The state of an account, or of a late fee, waiting for the Tax Service to return its tax lines. It is not processed and is retried until the Tax Service answers. |
| Invoice | A request for payment issued to one business account: the monthly invoice, for one billing month with one line per fee, or the late fee invoice. It carries the tax lines returned by the Tax Service and is never edited once issued. |
| Late Fee Invoice | The invoice that carries the late fee of an overdue invoice, with its tax lines. It follows the normal invoice rules but never gets a late fee of its own. |
| Invoice Line | One charge on an invoice: the plan fee, one kind of usage fee, or the late fee. Tax lines are listed apart. |
| Tax Line | A tax amount returned by the Tax Service and shown on an invoice, added before issue. Billing calculates no tax. |
| Plan Fee | The fixed monthly fee of the account's plan, prorated by the days the account was active when it opened or closed during the month, opening and closing days included. |
| Usage Fee | A fee for use above what the plan includes: card payments above the plan's free quota, and international transfers. |
| Invoice Number | The identifier of an invoice, unique and sequential. Brightwater invoices from one legal entity, so all invoices share one sequence. |
| Credit Note Number | The identifier of a credit note, unique and sequential in its own sequence. |
| Due Date | 14 days after the invoice is issued. |
| Direct Debit Mandate | The authorisation, held with the Direct Debit Provider, to collect an invoice from the customer's other bank account on the due date. Each business account has its own; only an active one triggers collection. |
| Grace Period | The 5 days after the due date before an unpaid invoice becomes overdue. |
| Overdue | The state of an invoice not paid by 23:59 UTC on the last day of the grace period. While a direct debit collection is requested and not yet reported, it does not become overdue. |
| Outstanding Amount | What the customer still owes on an invoice. Each payment and each credit note reduces it until it reaches zero. |
| Settled | An invoice whose outstanding amount reached zero by payments, credit notes or both. It shows paid when a payment cleared the last of it, credited when a credit note did. |
| Payment | An amount received against one invoice, by direct debit, in the app, by bank transfer, or recovered by the Collections Agency. A payment received when nothing is outstanding is still recorded, then refunded. |
| Unmatched Bank Transfer | An incoming bank transfer that quotes no existing invoice number, listed until Billing Admin assigns it to one invoice. |
| Overpayment | The part of a payment above the outstanding amount, or all of it when nothing is outstanding. |
| Refund | Money paid back to the invoiced business account: an overpayment, or the part of a credit note above the outstanding amount. |
| Late Fee | The one-time fee of 2% of the outstanding amount when the invoice becomes overdue, rounded to the cent half up, charged on a late fee invoice. |
| Reminder | A message to the Account Owner 3, 7 and 14 days after an invoice becomes overdue. |
| Collections Handover | Passing an invoice overdue for 30 days to the Collections Agency and telling the Account Owner. An open dispute holds it until resolution. |
| Write-Off | The Finance Controller's decision not to pursue an overdue invoice any further. |
| Credit Note | A document that reduces what the customer owes on an invoice, in full or in part, with a reason. It clears the outstanding amount first; the rest is refunded. Never edited or deleted. |
| Dispute | An Account Owner's contest of one or more invoice lines, with a comment, within 30 days of issue. One open per invoice at a time. While open, reminders, the late fee, direct debit collection and the handover are paused. Escalated to the Finance Controller after 10 business days. |

| Bounded context | Responsibility | Service (repo) | New or existing |
|---|---|---|---|
| Billing | Billing runs, invoices, payments, late payment, collections, credit notes, disputes and their read models. Aggregates: Billing Run (one per billing month), Account Billing (one per business account and billing month), Invoice (lines, tax lines, payments, credit notes, late fee, collection and pause state), Invoice Disputes (one per invoice, each dispute in turn), Incoming Bank Transfer (one per transfer) | billing service (billing-service) | New |

## 3. Architecture

No engineering guideline is configured for this project: the shape below follows SOLID and Domain-Driven Design (layered domain, application, infrastructure; ports and adapters for every external system; aggregates as consistency boundaries).

```mermaid
flowchart LR
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef ext fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef comp fill:#dfe9ff,stroke:#2f6fde,color:#000
  classDef store fill:#e2dfd8,stroke:#8a8780,color:#000

  AO([Account Owner]):::actor --> WEB[Web app]:::ext
  BA([Billing Admin]):::actor --> ADM[Admin console]:::ext
  FC([Finance Controller]):::actor --> ADM
  subgraph BS["billing-service, new"]
    API[Billing API - web and admin endpoints]:::comp
    MOD[Domain modules - Billing Run, Account Billing, Invoice, Invoice Disputes, Incoming Bank Transfer]:::comp
    SEQ[Number sequences]:::comp
    SCH[Scheduler - deadline sweeps]:::comp
    DSP[Policy dispatcher - outbox relay]:::comp
    INB[Inbox - inbound reports]:::comp
    PRJ[Read model projections]:::comp
    GW[Gateways - one port per external system]:::comp
    DB[(Billing database)]:::store
  end
  WEB --> API
  ADM --> API
  API --> MOD
  API --> PRJ
  SCH --> MOD
  MOD --> SEQ
  MOD --> DB
  DB --> DSP
  DSP --> MOD
  DSP --> PRJ
  DSP --> GW
  INB --> MOD
  MOD --> GW
  ACC[(Account data - to verify)]:::ext
  USG[(Usage Source)]:::ext
  TAX[(Tax Service)]:::ext
  DDP[(Direct Debit Provider)]:::ext
  PAY[(Payments System)]:::ext
  COL[(Collections Agency)]:::ext
  NOT[(Notification Service)]:::ext
  DOC[(Document Service)]:::ext
  FLG[(Feature flags - to verify)]:::ext
  GW --> ACC
  GW --> USG
  GW --> TAX
  GW --> DDP
  GW --> PAY
  GW --> COL
  GW --> NOT
  GW --> DOC
  GW --> FLG
  DDP --> INB
  PAY --> INB
  COL --> INB
```

| Component | Repo | Responsibility | New or changed |
|---|---|---|---|
| Billing API | billing-service | Web endpoints for the Account Owner (invoice list, detail, PDF, pay in app, dispute) and admin endpoints for Billing Admin and Finance Controller (run progress, retries, restart, search, unmatched transfers, credit notes, disputes, overdue invoices, write-off); authorises every call against the caller's business accounts or staff role | New |
| Billing Run module | billing-service | Billing Run aggregate: start for the month just ended, completion, restart of a completed past month | New |
| Account Billing module | billing-service | Account Billing aggregate: totals plan fee (prorated) and usage fees, skips zero charges, holds for tax lines, marks the account invoiced, refuses a retry once invoiced or skipped | New |
| Invoice module | billing-service | Invoice aggregate: issue (monthly and late fee), payments, in-app payment request, collection state, overdue, late fee, pause and resume, handover, write-off, credit notes, settlement | New |
| Invoice Disputes module | billing-service | Invoice Disputes aggregate: open, uphold, reject, escalate, one open dispute per invoice | New |
| Incoming Bank Transfer module | billing-service | Incoming Bank Transfer aggregate: automatic match on a quoted invoice number, listing as unmatched, assignment once | New |
| Number sequences | billing-service | Gapless invoice and credit note counters, allocated in the issuing transaction (TD10) | New |
| Scheduler | billing-service | Deadline sweeps: run start, due-date collection, collection retry, overdue mark, reminders, handover, tax retries, unreported-collection chase, dispute escalation; periodic sweeps that query aggregate state, each deciding on state as of its scheduled instant (TD3, TD6) | New |
| Policy dispatcher | billing-service | Relays domain events from the outbox to policy handlers, projections and outbound gateways, at least once, in order per aggregate | New |
| Inbox | billing-service | Receives provider reports (collections, in-app payments, transfers, refunds paid, recoveries, stop acknowledgements), de-duplicates them by provider reference, hands them to the modules; each provider's gateway feeds it over whatever transport that provider offers (TD7) | New |
| Read model projections | billing-service | Billing Run Progress, Invoice Detail, Invoice List, Invoice Search, Unmatched Bank Transfers, Overdue Invoices, Open Disputes | New |
| Gateways | billing-service | One port and adapter per external system: account data, Usage Source, Tax Service, Direct Debit Provider, Payments System, Collections Agency, Notification Service, Document Service, feature flags | New |
| Web app and admin console | outside this plan (to verify) | Screens over the Billing API, planned separately (TD8) | Changed, planned separately |

## 4. End-to-end flow

Walking skeleton (S1): the scheduled run issues Harbour Bakery's September invoice, which the Account Owner then sees in the invoice list.

```mermaid
sequenceDiagram
  autonumber
  participant SCH as Scheduler
  participant RUN as Billing Run module
  participant DSP as Policy dispatcher
  participant AB as Account Billing module
  participant ACC as Account data, to verify
  participant USG as Usage Source
  participant TAX as Tax Service
  participant INV as Invoice module
  participant DB as Billing database
  participant API as Billing API
  actor AO as Account Owner
  SCH->>RUN: Start Billing Run at midnight UTC on 1 Oct for September 2026
  RUN->>DB: save run, write Billing Run Started to the outbox
  DSP->>AB: Bill Account, once per account active in September
  AB->>ACC: read plan, quota, prices, currency, opening and closing dates
  AB->>USG: read card payments and international transfers for September
  AB->>DB: save charges, write Account Charges Totalled
  DSP->>AB: Request Tax Lines
  AB->>TAX: request tax lines for the charge lines
  TAX-->>AB: tax line 7.14
  AB->>DB: write Tax Lines Added
  DSP->>INV: Issue Invoice
  INV->>DB: lock the invoice counter, take BW-000124, save invoice due 15 Oct, write Invoice Issued
  DSP->>DB: project Invoice List
  AO->>API: list my invoices
  API-->>AO: BW-000124, issued, due 15 Oct, total 41.14
```

**Failure and alternate paths:**

- Zero charge: Account Billing records the account as skipped, no number is used (S2).
- Account data or usage unreadable: the account is recorded as failed with its reason, listed in Billing Run Progress, and can be retried or covered by a restart (S21).
- Tax Service unavailable: the account is held for tax lines, not processed, retried automatically with exponential backoff from 1 minute, capped at 15 minutes (TD12), and by Billing Admin; the run cannot complete while it is held (S21).
- Retry, restart or redelivered event: Account Billing refuses a second issue once the account is invoiced, and Invoice refuses a second monthly invoice for the same account and month (S21).
- Two invoices issued at once: the invoice counter row is locked in the issuing transaction, so no number is allocated twice or skipped (TD10).
- Dispatcher crash after the database commit: the outbox entry is redelivered; every handler is idempotent on the event ID.
- Upheld dispute: one ordered reaction issues the credit notes for the disputed lines and the late fee share first, then resumes reminders and the late fee, requests the held collection, and hands over a held invoice, each on what remains outstanding (TD4).

## 5. Contracts and data

All external contracts are unverified: the repo is greenfield and no provider interface has been inspected. Spikes SP1 to SP4 confirm them. Each provider is reached over whatever transport it offers (API, events or file exchange), behind one gateway per provider, so a transport change stays inside its adapter (TD7).

| Contract | Type | Owner | Change | Notes |
|---|---|---|---|---|
| Billing web API | HTTPS JSON, synchronous (to verify the bank's API standard) | billing-service | New | Invoice list, invoice detail, PDF download, pay in app (amount above zero, at most the outstanding amount), dispute lines with a comment. Scoped to the caller's business accounts |
| Billing admin API | HTTPS JSON, synchronous | billing-service | New | Run progress, retry failed account, retry held account, restart run, invoice search, unmatched transfers and assign, issue credit note, open disputes, uphold and reject with reason, overdue invoices, write-off. Role checks: Billing Admin, Finance Controller |
| Account data: active accounts, plan, plan fee, free quota, usage prices, currency, opening and closing dates, Account Owner | Query (to verify source and transport) | Core banking (to verify) | New consumer | Not modelled on the board as a system; needed by Bill Account. Spike SP1 |
| Usage Source: card payments and international transfers per business account and billing month | Query (to verify) | Usage Source (to verify) | New consumer | Read during Bill Account; a read failure fails the account. Spike SP1 |
| Tax Service: tax lines for a set of invoice lines | Synchronous request (to verify) | Tax Service | New consumer | Called for monthly invoices and late fees; unavailable means held, never failed. Spike SP1 |
| Direct Debit Provider: mandate state per business account | Query (to verify) | Direct Debit Provider | New consumer | Read at the due-date sweep and on dispute resolution; one mandate per business account |
| Direct Debit Provider: collection request | Outbound request with idempotency key per invoice and attempt (to verify) | Direct Debit Provider | New consumer | At most 2 attempts per due date, plus one after a dispute resolved late |
| Direct Debit Provider: collection reports, collected or failed, and status query | Inbound report into the Inbox over the provider's transport (TD7), status query daily from 2 days after the request (TD11) | Direct Debit Provider | New consumer | De-duplicated by provider collection reference. Spike SP3 |
| Payments System: in-app debit from a chosen Brightwater account, and its result | Outbound request, inbound result (to verify) | Payments System | New consumer | Requested only after Invoice accepts the amount. Spike SP2 |
| Payments System: incoming bank transfers | Inbound feed into the Inbox (to verify) | Payments System | New consumer | Amount, currency, payer reference, transfer ID; de-duplicated by transfer ID. Spike SP2 |
| Payments System: refund payment to the invoiced business account, and paid report | Outbound request with idempotency key per refund, inbound paid report (to verify) | Payments System | New consumer | Overpayments and credit refunds. Spike SP2 |
| Collections Agency: handover and stop request | Outbound (to verify API or file exchange) | Collections Agency | New consumer | Invoice, outstanding amount, Account Owner contact. Spike SP4 |
| Collections Agency: money recovered and stop acknowledgement | Inbound into the Inbox (to verify) | Collections Agency | New consumer | De-duplicated by agency reference. Spike SP4 |
| Notification Service: send notice by email and in the app | Outbound request with idempotency key per notice (to verify) | Notification Service | New consumer | Seven kinds: invoice issued, overdue reminder, collections handover, collection failed, dispute outcome, credit note, refund |
| Document Service: render invoice PDF and fetch it | Outbound request, document reference returned (to verify) | Document Service | New consumer | Billing keeps the reference, not the file (to verify) |
| Identity: Account Owner to business accounts, staff roles | Token validation (to verify) | Bank identity provider | New consumer | Enforces that an Account Owner sees only their own invoices |
| Feature flags: business account enrolled in monthly invoicing | Query (to verify) | Bank feature flag service | New consumer | Pilot cohort. The same per-account flag is read by the legacy month-end deduction (TD9) |

| Store | Owner | Holds | Retention | Notes |
|---|---|---|---|---|
| Billing database: aggregate tables | billing-service | Billing runs, account billings, invoices with lines, tax lines, payments, credit notes, late fee, collection attempts and pause state, disputes, incoming transfers | Legal accounting retention (to verify, assumed 10 years) | Relational, state-stored (TD5). Money as integer minor units with currency (TD2) |
| Number sequences | billing-service | One invoice counter, one credit note counter | Life of the service | Counter row locked in the issuing transaction, gapless (TD10) |
| Outbox and domain event log | billing-service | Every domain event with actor, reason and time; delivery state per handler | Event log: legal retention, append-only. Delivery state: 30 days after delivery | Audit trail for the PRD goal of an auditable record |
| Inbox | billing-service | Inbound reports with their provider reference and processing state | Longer than any provider's redelivery window (to verify, assumed 13 months) | Unique on provider and reference |
| Read model tables | billing-service | The seven read models | Rebuilt from aggregate tables and the event log | Projected from the outbox by the Policy dispatcher, seconds behind (TD5) |
| Scheduler checkpoints | billing-service | Last completed instant per sweep | Life of the service | A missed sweep catches up from its checkpoint |

## 6. Non-functional requirements

| Concern | Target | How |
|---|---|---|
| Issue latency | 95% of invoices issued within 2 hours of the run starting | Bill Account handled per account in parallel by dispatcher workers; Tax Service throughput confirmed in SP1; a run progress metric and alert at 90 minutes |
| Time triggers | Run starts at 00:00 UTC on the 1st; due-date collection and overdue mark at 23:59 UTC; reminders, handover, collection retry and escalation on their day. Each step fires within 15 minutes of its instant and decides on state as of that instant (TD3) | Scheduler sweeps with a cut-off instant; payment receipt time compared to the cut-off, so a payment at 23:58 UTC on the last grace day is on time whatever the sweep lag |
| Calendar | Day counts in UTC calendar days; 10 business days for escalation as Product decides (Q33, open) | Business-day calendar lands with S29 |
| Retry | Tax Service: held accounts and late fees retried with exponential backoff from 1 minute, capped at 15 minutes, until it answers (TD12). Outbound calls to Notification, Document, Payments, Direct Debit and Collections retried with exponential backoff until acknowledged. Direct debit collection retried once, 2 days after a first failure (business rule) | Outbox relay with per-handler retry state; dead-letter alert after 24 hours undelivered |
| Idempotency | Each inbound report processed once by its provider reference; a payment recorded once per collection, transfer, in-app payment or recovery; a refund requested once per overpayment or credit note; one late fee per invoice, one reminder per step, one handover, one escalation; one monthly invoice per account and month; one number per invoice and credit note | Inbox unique keys, idempotency keys on outbound requests derived from domain IDs, aggregate guards, handlers idempotent on event ID |
| Consistency | Rules spanning aggregates (run completion, dispute pause and resume, held handover) converge within 1 minute of the triggering event. Sequences never reuse nor skip a number | Transactional outbox, ordered upheld-dispute reaction (TD4), counter row lock |
| Unreported collections | A requested collection still unreported 2 days after the request gets a status query each day; one unreported 5 days after the request raises an alert to operations (TD11) | Daily chase sweep with the Direct Debit Provider status query, alert to operations |
| Money | Exact amounts, invoice currency kept on every derived amount, half up at the cent for the late fee, late fee share and proration | Money value object in integer minor units (TD2) |
| Privacy and access | An Account Owner sees and acts only on invoices of their own business accounts; admin actions limited to Billing Admin, write-off to Finance Controller; names, bank references and amounts per account masked in logs | Identity provider tokens (to verify), authorisation in the Billing API application layer |
| Audit | Every state change traceable to an actor or policy, with reason where the rule demands one; invoices and credit notes never edited or deleted | Append-only event log; no update or delete path on issued documents |
| Retention | Invoices, credit notes, payments, refunds and the event log kept for the legal accounting period (to verify, assumed 10 years) | Archival policy on the billing database |
| Availability | A Tax Service outage holds, never fails nor completes the run; a Notification or Document Service outage delays notices and PDFs only | Retry state outside the aggregates |
| Scale | Pilot 200 business accounts, then all (count to verify) | Load test at the full account count before general availability |

## 7. Rollout

- **Flags:** `monthly-invoicing` per business account, default off, flipped by Product with Billing operations. The billing run bills only enrolled accounts. The flag lives in the bank's feature flag service and the legacy month-end deduction reads the same flag to skip the same accounts for the same billing month, with a reconciliation alert as a backstop (TD9). Spike SP5 confirms the legacy side can read it.
- **Cohort and phases:** v0 and v0.1 run on internal test business accounts only, on real schedules, with notices routed to internal recipients. v1 is the pilot launch gate: 200 business accounts for two billing cycles. Then all accounts, enrolled in batches by billing month. S29 (escalation) ships when Product answers Q32 and Q33.
- **Migration or backfill:** none: greenfield. Starting values of the invoice and credit note counters to confirm with Finance (to verify).
- **Rollback:** switching an account's flag off stops its next billing run; invoices already issued stay valid and are corrected with credit notes, never deleted. The legacy deduction resumes for that account from the next billing month only. Code rollback is safe because aggregates are state-stored and handlers are idempotent.
- **Monitoring and alerts:** share of invoices issued within 2 hours of the run start; accounts failed and held per run; outbox lag and dead letters; inbox duplicates and rejected reports; collections unreported past the chase threshold; scheduler sweep lateness; notices undelivered after 24 hours; a reconciliation that flags any account charged by both the legacy deduction and an invoice for the same billing month.

## 8. Key decisions

TD1 to TD4 follow from the domain model and were approved with the sections they shape. TD5 to TD12 record the answers to the technical questions Q34 to Q41.

### TD1: One service and one database for the Billing context

- **Decision:** the five aggregates live in one deployable service, billing-service, with one database. Cross-aggregate rules run through the outbox inside the service.
- **Why:** the domain model has one bounded context; one database keeps the outbox, the sequences and the read models transactional.
- **Alternatives:** one service per aggregate, rejected: it adds network hops to rules that already converge in-process, with no team or scaling reason.
- **Consequences:** modules keep strict boundaries (no module writes another's tables) so the context can be split later. Reviewed with section 3.

### TD2: Money in integer minor units with its currency

- **Decision:** every amount is an integer of minor units with its currency; percentages and proration round half up at the cent once, at the point the rule names.
- **Why:** the late fee, late fee share and proration rules round half up at the cent; no conversion between currencies.
- **Alternatives:** floating point, rejected: inexact. Arbitrary decimals end to end, rejected: rounding points become implicit.
- **Consequences:** contracts carry amounts as minor units and currency (to verify each provider's format). Reviewed with section 5.

### TD3: Scheduled steps decide on state as of their instant

- **Decision:** a sweep for 23:59 UTC on a day decides on payments, reports and disputes received up to that instant, however late it runs.
- **Why:** the business rule (23:59 UTC) must not depend on sweep lag or retries.
- **Alternatives:** decide on current state when the sweep runs, rejected: a late sweep would treat a payment after the cut-off as on time.
- **Consequences:** payments, reports and dispute changes carry their receipt time. Reviewed with section 6.

### TD4: An upheld dispute is one ordered reaction

- **Decision:** on Dispute Upheld, one handler issues the credit note for the disputed lines (minus what was already credited on them) and the late fee share credit note, then resumes reminders and the late fee, requests a held collection, and hands over a held invoice, each on what then remains outstanding.
- **Why:** resuming before crediting would charge the late fee and collect on lines the bank has just agreed to drop.
- **Alternatives:** independent policies with guards, rejected: their order is not guaranteed under at-least-once delivery.
- **Consequences:** S19, S20 and S28 extend the same handler and must merge in that order. Reviewed with section 4.

### TD5: State-stored aggregates, transactional outbox, append-only event log (D51)

- **Decision:** aggregates are stored as current state in relational tables; each change writes its domain events to an outbox in the same transaction; an append-only event log keeps every event for audit; read models are projected from the outbox.
- **Why:** state tables keep the invariants simple to check and query; the outbox makes policies and projections reliable without a distributed transaction; the event log gives the auditable record the PRD asks for.
- **Alternatives:** event-sourced aggregates, rejected: replay and versioning cost with no rule that needs past states rebuilt. State only, with no event log, rejected: no audit trail.
- **Consequences:** read models lag by seconds and can be rebuilt; every handler is idempotent on the event ID.

### TD6: Time-based steps are periodic deadline sweeps (D52)

- **Decision:** run start, due-date collection, collection retry, overdue mark, reminders, handover, tax retries, the unreported-collection chase and dispute escalation are periodic sweeps that query aggregate state for what is due, each deciding as of its scheduled instant (TD3).
- **Why:** one mechanism for every time trigger, catches up from a checkpoint after downtime, and reads the current pause and payment state at decision time.
- **Alternatives:** one scheduled timer per invoice and deadline, rejected: timers must be cancelled on every payment, credit and dispute. An external workflow engine, rejected: new infrastructure for a handful of deadlines.
- **Consequences:** one sweep per rule with its own checkpoint; sweep lateness is monitored against the 15-minute target.

### TD7: Each provider over its own transport, behind one gateway (D53)

- **Decision:** billing-service uses whatever each provider offers (API, events or file exchange) for the Direct Debit Provider, Payments System and Collections Agency; each has one gateway, and every inbound report goes through the Inbox.
- **Why:** the providers are not under the bank's control and their interfaces are unverified; one gateway per provider keeps the modules unaware of transport.
- **Alternatives:** require one transport from every provider, rejected: depends on provider changes outside this plan.
- **Consequences:** spikes SP2 to SP4 fix each transport; contract tests run per gateway; de-duplication by provider reference stays in the Inbox whatever the transport.

### TD8: billing-service exposes APIs only (D54)

- **Decision:** billing-service delivers the Billing web API and admin API; the Account Owner screens and the Billing Admin and Finance Controller screens are planned separately in the existing web app and admin console.
- **Why:** keeps the service one deployable with one owner; the screens follow the existing front ends.
- **Alternatives:** screens built inside this plan, rejected by the user.
- **Consequences:** the API contracts in section 5 are the hand-off to the screen plans; slices are accepted at the API.

### TD9: One per-account enrolment flag shared with the legacy deduction (D55)

- **Decision:** a per-business-account flag `monthly-invoicing` in the bank's feature flag service decides enrolment; the billing run bills only enrolled accounts and the legacy month-end deduction skips them; a reconciliation alert flags any account charged by both for one billing month.
- **Why:** one source of truth prevents a pilot account from being charged twice.
- **Alternatives:** a cut-over list copied into each system, rejected: the copies drift. Billing calling the legacy system to switch off each account, rejected: couples billing to a system it does not own.
- **Consequences:** the legacy deduction must read the flag (spike SP5, before v1); the flag state is read once per billing run and per account.

### TD10: Gapless numbering by a locked counter row (D56)

- **Decision:** the invoice counter and the credit note counter are rows locked in the issuing transaction, so a number is used only if its document is issued.
- **Why:** invoice and credit note numbers must be unique and sequential, with no gaps.
- **Alternatives:** a database sequence, rejected: rolled-back transactions leave gaps. Numbers allocated in blocks, rejected: gaps and out-of-order issue.
- **Consequences:** issue is serialised on one row; S1 load-tests throughput against the 2-hour target.

### TD11: Chase unreported direct debit collections daily, alert after 5 days (D57)

- **Decision:** from 2 days after a collection request still unreported, a daily sweep queries the Direct Debit Provider's collection status and applies the result as a report; at 5 days unreported it alerts operations.
- **Why:** an invoice with a pending collection does not become overdue, so a never-reported collection would stall it for ever.
- **Alternatives:** wait for the provider indefinitely, rejected: the invoice is never chased. Treat silence as a failure after a timeout, rejected: it could collect twice.
- **Consequences:** the Direct Debit gateway needs a status query (spike SP3); S11 carries the sweep and the alert.

### TD12: Tax retries with exponential backoff from 1 minute, capped at 15 minutes (D58)

- **Decision:** accounts and late fees held for tax lines are retried automatically with exponential backoff starting at 1 minute, capped at 15 minutes, until the Tax Service answers; Billing Admin can retry at any time.
- **Why:** recovers quickly from a short outage while keeping the 2-hour issue target reachable, and limits load on a Tax Service that is recovering.
- **Alternatives:** a fixed interval, rejected: either slow to recover or heavy on the Tax Service.
- **Consequences:** retry state per held item outside the aggregates; a held count per run is monitored.

## 9. Risks and spikes

| Risk | Impact | Mitigation |
|---|---|---|
| A pilot account is charged twice, by the legacy month-end deduction and by the invoice | Customer harm and complaints in the pilot | One enrolment flag read by both systems (TD9), confirmed by spike SP5; reconciliation alert; refund path through a credit note |
| A collection the Direct Debit Provider never reports keeps its invoice from ever becoming overdue | Invoice never chased, no late fee, no handover | Daily status query from 2 days after the request, alert after 5 days (TD11); spike SP3 |
| Every external contract is unverified, and account data has no named source | S1 and most slices may change shape | Spikes SP1 to SP4 before their slices; gateways behind ports so adapters change alone |
| Disputes (S18) depend on the collections handover (S14) and sit late on the critical path | Disputes arrive only at v1, so the pilot cannot start before | Release plan puts the pilot at v1; S18 needs S14 only for the handover hold (R35.E4), which could move to S20 if disputes must ship sooner |
| S29 dispute escalation is blocked by Product questions Q32 (what the Finance Controller does with an escalated dispute) and Q33 (which days are business days) | Disputes open more than 10 business days during the pilot are not escalated | S29 released later; Billing Admin watches Open Disputes by age until then |
| Rules spanning aggregates are eventually consistent (run completion, dispute pause and resume, held handover) | A reminder or collection could slip through in the seconds after a dispute opens | Scheduler sweeps check the dispute state at decision time; pause applied before the dispute confirmation is returned (to verify in S18) |
| Gapless numbering serialises invoice issue | Issue throughput capped by one counter row | Load test in S1 against the 2-hour target (TD10) |
| Screens for Account Owners and staff are outside this plan | API ready with nothing to click | Screens planned separately in the existing web app and admin console (TD8), against the Billing API contracts in section 5 |

| Spike | Question it answers | Time-box | Blocks |
|---|---|---|---|
| SP1 Account data, Usage Source and Tax Service | Where active accounts, plans, prices, currency and opening and closing dates come from; usage query shape; tax lines request shape, limits and outage signal | 3 days | S1 |
| SP2 Payments System | In-app debit, incoming transfer feed and refund contracts, their references and redelivery behaviour | 2 days | S6, S8, S10, S17 |
| SP3 Direct Debit Provider | Mandate state query, collection request idempotency, report delivery and redelivery, a status query for unreported collections | 2 days | S7, S11, S22 |
| SP4 Collections Agency | Handover, recovery and stop transport (API or file), references and acknowledgements | 2 days | S14, S24 |
| SP5 Legacy deduction switch-off | Whether the legacy month-end deduction can read a per-account enrolment flag, and who changes it | 1 day | Pilot launch (v1) |

## 10. Delivery plan

Sizes: S up to 2 days, M up to 5 days, L up to 10 days. Releases: v0 issue and payment, v0.1 late payment and corrections, v1 collections and disputes (pilot launch gate), later blocked by Product.

| Order | Slice | Outcome | Repos | Depends on | Release | Size | Status |
|---|---|---|---|---|---|---|---|
| 1 | S1 | Account Owner sees the monthly invoice for the month just ended (walking skeleton) | billing-service | none (SP1) | v0 | L | READY |
| 2 | S2 | Billing Admin sees a zero-charge account skipped, with no invoice | billing-service | S1 | v0 | S | READY |
| 3 | S26 | Account opened or closed during the month is charged a prorated plan fee | billing-service | S1 | v0 | S | READY |
| 4 | S4 | Account Owner gets an email and in-app notice when an invoice is issued | billing-service | S1 | v0 | S | READY |
| 5 | S5 | Account Owner opens an invoice and downloads its PDF | billing-service | S1 | v0 | M | READY |
| 6 | S3 | Billing Admin follows a billing run until it completes | billing-service | S1, S2 | v0 | M | READY |
| 7 | S6 | Account Owner pays an invoice in the app and sees it settled | billing-service | S5 (SP2) | v0 | L | READY |
| 8 | S21 | Billing Admin sees a failed or held account billed again, never twice | billing-service | S3 | v0 | M | READY |
| 9 | S7 | Invoice with an active mandate is collected on its due date | billing-service | S6 (SP3) | v0 | M | READY |
| 10 | S8 | Bank transfer quoting the invoice number pays the invoice | billing-service | S6 | v0 | M | READY |
| 11 | S9 | Billing Admin assigns an unmatched bank transfer to an invoice | billing-service | S8 | v0 | M | READY |
| 12 | S22 | Failed direct debit retried once, then the Account Owner is told to pay manually | billing-service | S7 | v0 | S | READY |
| 13 | S10 | Account Owner gets back an overpayment, with a notice | billing-service | S6, S7, S8, S9 | v0 | M | READY |
| 14 | S11 | Unpaid invoice becomes overdue | billing-service | S6, S7 | v0.1 | M | READY |
| 15 | S23 | Billing Admin finds invoices by number, account or status | billing-service | S1, S11 | v0.1 | S | READY |
| 16 | S12 | Overdue invoice gets a late fee invoice with its tax lines | billing-service | S1, S11 | v0.1 | M | READY |
| 17 | S13 | Reminders 3, 7 and 14 days after overdue | billing-service | S11 | v0.1 | S | READY |
| 18 | S16 | Billing Admin issues a credit note that reduces what is owed | billing-service | S5, S23 | v0.1 | M | READY |
| 19 | S25 | Late fee held while the Tax Service is unavailable, then invoiced | billing-service | S12 | v0.1 | S | READY |
| 20 | S15 | Finance Controller writes off an overdue invoice | billing-service | S11, S13 | v0.1 | S | READY |
| 21 | S17 | Account Owner is refunded the part of a credit note above what is owed | billing-service | S10, S16 | v0.1 | S | READY |
| 22 | S14 | Invoice handed to the Collections Agency after 30 days overdue, Account Owner told | billing-service | S11, S13, S15 (SP4) | v1 | M | READY |
| 23 | S24 | Billing records money the agency recovers and tells it to stop | billing-service | S6, S14, S15 | v1 | M | READY |
| 24 | S18 | Account Owner disputes lines, and reminders, late fee, direct debit and handover pause | billing-service | S5, S7, S12, S13, S14 | v1 | M | READY |
| 25 | S19 | Billing Admin upholds a dispute: credit, then resume for what remains | billing-service | S16, S18 | v1 | M | READY |
| 26 | S27 | Account Owner sees one status per invoice in the Invoice List | billing-service | S6, S11, S15, S16, S17, S18 | v1 | S | READY |
| 27 | S28 | Account Owner is credited the late fee share of an upheld dispute | billing-service | S12, S19 | v1 | S | READY |
| 28 | S20 | Billing Admin rejects a dispute, everything held resumes, outcome notice sent | billing-service | S7, S14, S18, S19 | v1 | M | READY |
| 29 | S29 | Finance Controller sees a dispute escalated after 10 business days | billing-service | S18 | later | S | NOT READY (Q32, Q33) |

### Slice map: priorities, dependencies and parallel waves

```mermaid
flowchart LR
  classDef p0 fill:#9be7b4,stroke:#1e8a4c,color:#000
  classDef v01 fill:#ffd99a,stroke:#b7791f,color:#000
  classDef v1 fill:#b4ceff,stroke:#2f6fde,color:#000
  classDef later fill:#e2dfd8,stroke:#8a8780,color:#000
  classDef crit stroke-width:4px,stroke:#1e5e36
  subgraph W0["Wave 0: start now"]
    S1["S1 Walking skeleton<br/>L · billing-service"]:::p0
  end
  subgraph W1["Wave 1"]
    S2["S2 Zero charge skipped<br/>S · billing-service"]:::p0
    S26["S26 Prorated plan fee<br/>S · billing-service"]:::p0
    S4["S4 Invoice notice<br/>S · billing-service"]:::p0
    S5["S5 Invoice detail and PDF<br/>M · billing-service"]:::p0
  end
  subgraph W2["Wave 2"]
    S3["S3 Run progress and completion<br/>M · billing-service"]:::p0
    S6["S6 Pay in app<br/>L · billing-service"]:::p0
  end
  subgraph W3["Wave 3"]
    S21["S21 Failed and held accounts<br/>M · billing-service"]:::p0
    S7["S7 Direct debit on due date<br/>M · billing-service"]:::p0
    S8["S8 Matched bank transfer<br/>M · billing-service"]:::p0
  end
  subgraph W4["Wave 4"]
    S9["S9 Assign unmatched transfer<br/>M · billing-service"]:::p0
    S22["S22 Collection retry and notice<br/>S · billing-service"]:::p0
    S11["S11 Overdue mark<br/>M · billing-service"]:::v01
  end
  subgraph W5["Wave 5"]
    S10["S10 Overpayment refund<br/>M · billing-service"]:::p0
    S23["S23 Invoice search<br/>S · billing-service"]:::v01
    S12["S12 Late fee invoice<br/>M · billing-service"]:::v01
    S13["S13 Overdue reminders<br/>S · billing-service"]:::v01
  end
  subgraph W6["Wave 6"]
    S16["S16 Credit note<br/>M · billing-service"]:::v01
    S25["S25 Late fee held for tax<br/>S · billing-service"]:::v01
    S15["S15 Write-off<br/>S · billing-service"]:::v01
  end
  subgraph W7["Wave 7"]
    S17["S17 Credit refund<br/>S · billing-service"]:::v01
    S14["S14 Collections handover<br/>M · billing-service"]:::v1
  end
  subgraph W8["Wave 8"]
    S24["S24 Agency recovery and stop<br/>M · billing-service"]:::v1
    S18["S18 Dispute and pause<br/>M · billing-service"]:::v1
  end
  subgraph W9["Wave 9"]
    S19["S19 Uphold dispute<br/>M · billing-service"]:::v1
    S27["S27 One status per invoice<br/>S · billing-service"]:::v1
    S29["S29 Dispute escalation, blocked<br/>S · billing-service"]:::later
  end
  subgraph W10["Wave 10"]
    S28["S28 Late fee share credit<br/>S · billing-service"]:::v1
    S20["S20 Reject dispute and resume<br/>M · billing-service"]:::v1
  end
  S1 --> S2
  S1 --> S26
  S1 --> S4
  S1 --> S5
  S2 --> S3
  S5 --> S6
  S3 --> S21
  S6 --> S7
  S6 --> S8
  S8 --> S9
  S7 --> S22
  S7 --> S11
  S7 --> S10
  S9 --> S10
  S11 --> S23
  S11 --> S12
  S11 --> S13
  S23 --> S16
  S12 --> S25
  S13 --> S15
  S10 --> S17
  S16 --> S17
  S15 --> S14
  S14 --> S24
  S12 --> S18
  S14 --> S18
  S16 --> S19
  S18 --> S19
  S17 --> S27
  S18 --> S27
  S18 --> S29
  S19 --> S28
  S19 --> S20
  class S1,S5,S6,S7,S11,S13,S15,S14,S18,S19,S20 crit
```

**Critical path:** S1, S5, S6, S7, S11, S13, S15, S14, S18, S19, S20. The bottleneck is S1 (L, alone in wave 0), then S6 (L); after S1, 4 slices can run at once (waves 1 and 5). Sequential duration about 119 days at the upper end of each size, critical path about 59 days.

| Wave | Slices that can run in parallel | Starts when | Notes for agents |
|---|---|---|---|
| 0 | S1 | now, after SP1 | Lays the outbox, dispatcher, scheduler, sequences, gateways and API skeleton every later slice extends |
| 1 | S2, S26, S4, S5 | S1 merged | S2 and S26 both change charge calculation in Account Billing |
| 2 | S3, S6 | S2 merged (S3), S5 merged (S6) | S6 introduces the Payments gateway and the Inbox (SP2) |
| 3 | S21, S7, S8 | S3 merged (S21), S6 merged (S7, S8) | S7 and S8 both add payment methods to Record Payment and inbound report types to the Inbox |
| 4 | S9, S22, S11 | S8 merged (S9), S7 merged (S22, S11) | S22 and S11 both read and change collection state on Invoice |
| 5 | S10, S23, S12, S13 | S9 merged (S10), S11 merged (S23, S12, S13) | Widest wave with S1's wave 1 |
| 6 | S16, S25, S15 | S23, S12, S13 merged | S16 adds the credit note counter beside the invoice counter S25 uses |
| 7 | S17, S14 | S16 and S10 merged (S17), S15 merged (S14) | S14 needs SP4 |
| 8 | S24, S18 | S14 merged (both), S12 merged (S18) | S18 adds the pause guard every sweep must check |
| 9 | S19, S27, S29 | S18 merged (all), S16 and S17 merged | S29 waits for Q32 and Q33 |
| 10 | S28, S20 | S19 merged | Both extend the upheld or rejected dispute reaction (TD4) |

**Where parallel agents can collide.** One branch or worktree per slice, merge in dependency order, and rebase the second slice of a wave on the first merge.

| Shared code | Slices | How to avoid conflicts |
|---|---|---|
| Account Billing module: charge calculation | S2, S26 (wave 1) | S2 merges first (skip after totalling); S26 adds proration as its own calculation step |
| Billing Run Progress projection | S2, S26 (wave 1), then S3, S21 | S2 creates the projection; later slices add columns only |
| Policy dispatcher handler registry and Billing API route table | every wave | One registration file per module; slices add entries, never reorder |
| Invoice module: Record Payment and payment methods | S7, S8 (wave 3) | S7 merges first; S8 adds the bank transfer method beside direct debit |
| Inbox report types | S7, S8 (wave 3) | One handler per report type in its own file; the shared de-duplication key stays as S6 left it |
| Invoice module: collection state | S22, S11 (wave 4) | S22 adds attempts and failure count; S11 reads the pending state only; merge S22 first |
| Scheduler sweep registry | S7, S21 (wave 3), S22, S11 (wave 4), S13 (wave 5), S25 (wave 6) | One sweep per slice in its own file, each with its own checkpoint key |
| Notification gateway notice kinds | S10, S13 (wave 5), S17, S14 (wave 7) | One notice kind per slice; the payload envelope from S4 does not change |
| Invoice module: late fee and overpayment | S10, S12 (wave 5) | Separate commands and handlers; both touch outstanding amount calculation, merge S10 first |
| Invoice Detail and Invoice Search projections | S22 (wave 4), S10, S23 (wave 5), S16 (wave 6) | Add fields only; S23 owns the search index |
| Invoice module: credit notes, write-off, late fee hold | S16, S15, S25 (wave 6) | S16 merges first (outstanding amount now includes credits); S15 and S25 rebase |
| Number sequences | S16, S25 (wave 6) | Separate counter rows, one allocation function shared from S1 |
| Payments gateway: refunds | S10 (wave 5), S17 (wave 7) | S10 defines the refund request; S17 reuses it with a credit note reference |
| Collections gateway and Invoice handover state | S14 (wave 7), S24, S18 (wave 8) | S24 extends the gateway; S18 adds the dispute hold to the handover sweep only |
| Invoice Disputes module and Open Disputes projection | S19, S29 (wave 9) | S19 merges first; S29 adds escalation as a separate command and sweep |
| Invoice List projection status | S27 (wave 9) | Only S27 changes status precedence; earlier slices write raw state |
| Dispute resolution reaction | S19 (wave 9), S28, S20 (wave 10) | Ordered steps per TD4: S28 adds the late fee share credit before resume, S20 adds the rejected path; merge S28 first |

## 11. Slice briefs

### S1: Account Owner sees the monthly invoice for the billing month that just ended (walking skeleton)

- **Release:** v0 · **Size:** L · **Depends on:** none (spike SP1) · **Repos:** billing-service (Scheduler, Billing Run, Account Billing, Invoice, Number sequences, Policy dispatcher, Gateways, Billing API, Invoice List projection)
- **User story:** As an Account Owner, I want the monthly invoice for the billing month that just ended, so that I see what I am charged for.
- **Changes:**
  - billing-service · Scheduler: monthly sweep at 00:00 UTC on the 1st that starts the run for the month just ended.
  - billing-service · Billing Run module: Start Billing Run, one run per billing month, refuses a month not yet ended; bills only accounts enrolled in monthly invoicing by the per-account flag (TD9).
  - billing-service · Account Billing module: Bill Account per business account active in the month (plan fee line, card payments above quota line, international transfers line), then Request Tax Lines.
  - billing-service · Invoice module: Issue Invoice with lines, tax lines, next invoice number, due date 14 days after issue, the account's currency; refuses a second monthly invoice for the same account and month.
  - billing-service · Number sequences: gapless invoice counter, row locked in the issuing transaction (TD10).
  - billing-service · Policy dispatcher and outbox, Gateways (account data, Usage Source, Tax Service, feature flags), Billing API invoice list, Invoice List projection.
- **Contracts and data:** new Billing web API (invoice list); account data, Usage Source, Tax Service and feature flag queries (to verify); billing database tables for runs, account billings and invoices; invoice counter; outbox and event log; Invoice List table.
- **Acceptance criteria:**
  - **R1: The billing run starts at 00:00 UTC on the 1st and covers the calendar month that just ended**
    - R1.E1: Given the clock reaches 00:00 UTC on 1 Oct 2026, when the scheduler fires, then a billing run starts for billing month September 2026.
    - R1.E2: Given the date is 1 Oct 2026, when a run for October 2026 is started, then it is refused because October has not ended.
  - **R2: Each business account active during the billing month gets one line for the plan fee and one per kind of usage fee: card payments above the plan's free quota, and international transfers**
    - R2.E1: Given Harbour Bakery has plan fee 25.00, 100 free card payments, 130 card payments and 3 international transfers in September, when it is billed, then its lines are plan fee 25.00, card payments 30 × 0.10 = 3.00, international transfers 3 × 2.00 = 6.00.
    - R2.E2: Given Fernhill Studio made 80 card payments with 100 free, when it is billed, then no card payment line is added.
  - **R3: The invoice carries the tax lines returned by the Tax Service, added before issue, and billing calculates no tax**
    - R3.E1: Given the Tax Service returns a 7.14 tax line for Harbour Bakery, when its invoice is issued, then it shows the 7.14 tax line as returned and totals 41.14.
    - R3.E2: Given the Tax Service has not returned Harbour Bakery's tax lines, when the run proceeds, then no invoice is issued for Harbour Bakery.
  - **R4: The invoice takes the next number of Brightwater's single sequence, a due date 14 days after issue, and the account's own currency**
    - R4.E1: Given the last number is BW-000123, when Harbour Bakery, a EUR account, is invoiced on 1 Oct, then it is issued BW-000124 in EUR, due 15 Oct.
    - R4.E2: Given BW-000124 went to Harbour Bakery, when Kestrel Logistics is invoiced next in the same run, then it gets BW-000125 and BW-000124 is never allocated twice.
    - R4.E3: Given Thistle Joinery is a GBP account, when it is invoiced, then the invoice is in GBP with no conversion.
- **Test approach:** acceptance from the Scheduler entry point with a fixed clock to the invoice list endpoint, real database, fake account data, Usage Source and Tax Service adapters behind their ports; unit tests for charge lines and number allocation; a concurrency test that parallel issues never share or skip a number; contract tests for each gateway once SP1 confirms the providers.
- **Risks and notes:** account data has no confirmed source (SP1). Lays the outbox, dispatcher, scheduler and sequence patterns every slice reuses.
- **Terms:** Billing Run, Billing Month, Business Account, Plan Fee, Usage Fee, Tax Line, Invoice, Invoice Number, Due Date.
- **Out of scope:** skipped accounts (S2), proration (S26), run progress (S3), failures and holds (S21), notice (S4), PDF (S5).
- **Tracking:** Jira: – · OpenSpec: – · Markdown: invoicing-v0/001-account-owner-sees-the-monthly-invoice.md

### S2: Billing Admin sees an account with nothing to charge skipped, with no invoice

- **Release:** v0 · **Size:** S · **Depends on:** S1 · **Repos:** billing-service (Account Billing, Billing Run Progress projection, Billing API)
- **User story:** As a Billing Admin, I want accounts with nothing to charge skipped, so that no customer receives an empty invoice.
- **Changes:**
  - billing-service · Account Billing module: records Account Skipped For Zero Charge when the plan fee and usage fees total zero; no tax request, no invoice.
  - billing-service · Billing Run Progress projection and admin API: lists skipped accounts.
- **Contracts and data:** new admin API run progress (skipped list); Billing Run Progress table.
- **Acceptance criteria:**
  - **R5: An account whose plan fee and usage fees total zero is skipped and gets no invoice**
    - R5.E1: Given Fernhill Studio has plan fee 0.00 and no usage above its quota, when it is billed, then it is skipped, gets no invoice and uses no number.
    - R5.E2: Given the same plan with 2 international transfers (4.00), when it is billed, then it is not skipped and is invoiced.
- **Test approach:** acceptance from Bill Account through the run progress endpoint; unit test of the zero-total rule in Account Billing.
- **Risks and notes:** none.
- **Terms:** Billing Run, Plan Fee, Usage Fee.
- **Out of scope:** run completion (S3).
- **Tracking:** Jira: – · OpenSpec: – · Markdown: invoicing-v0/002-billing-admin-sees-an-account-with.md

### S26: Account Owner of an account opened or closed during the month is charged a prorated plan fee

- **Release:** v0 · **Size:** S · **Depends on:** S1 · **Repos:** billing-service (Account Billing, account data gateway)
- **User story:** As an Account Owner whose account opened or closed during the month, I want to pay the plan fee only for the days it was active, so that I am charged fairly.
- **Changes:**
  - billing-service · Account Billing module: proration by active days over the days of the month, opening and closing days counted, half up at the cent; accounts not active at all in the month are not billed.
  - billing-service · account data gateway: opening and closing dates.
- **Contracts and data:** account data query gains opening and closing dates (to verify).
- **Acceptance criteria:**
  - **R58: An account opened or closed during the billing month is charged the plan fee prorated by the days it was active over the days of the month, its opening and closing days counted, rounded to the cent half up, plus its usage**
    - R58.E1: Given Willow Print, plan fee 30.00, closed on 15 Sep with 2 international transfers, when billed on 1 Oct, then it is invoiced although closed: plan fee 15.00 (15 of 30 days), international transfers 4.00.
    - R58.E2: Given Willow Print closed on 15 Sep, when billed, then it is not charged 14.00, because its closing day counts.
    - R58.E3: Given Alder Café, plan fee 25.00, opened on 21 Sep, when billed, then its plan fee is 8.33 (10 of 30 days, 8.333 rounded).
    - R58.E4: Given Harbour Bakery is active the whole of September, when billed, then its plan fee is 25.00 in full.
    - R58.E5: Given an account closed in August and not active in September, when the September run starts, then it gets no September invoice.
- **Test approach:** unit tests on the proration function with month-length and boundary cases; one acceptance through the run to the invoice lines.
- **Risks and notes:** rounding half up is a modelling choice aligned with the late fee rule.
- **Terms:** Plan Fee, Billing Month, Business Account.
- **Out of scope:** price changes during the month.
- **Tracking:** Jira: – · OpenSpec: –

### S4: Account Owner gets an email and in-app notice when an invoice is issued

- **Release:** v0 · **Size:** S · **Depends on:** S1 · **Repos:** billing-service (Policy dispatcher, Notification gateway)
- **User story:** As an Account Owner, I want to be told when an invoice is issued, so that I know what is due and when.
- **Changes:**
  - billing-service · Policy dispatcher: on Invoice Issued, Send Invoice Notice.
  - billing-service · Notification gateway: notice envelope (kind, recipient, channels email and in-app, data, idempotency key), first kind invoice issued.
- **Contracts and data:** Notification Service send notice (to verify); delivery state in the outbox.
- **Acceptance criteria:**
  - **R8: Each issued invoice sends one notice, by email and in the app, to the Account Owner**
    - R8.E1: Given BW-000124 is issued to Harbour Bakery, when the notice policy runs, then its Account Owner gets one email and one in-app notice quoting BW-000124.
    - R8.E2: Given Fernhill Studio was skipped, when the run completes, then it gets no notice.
- **Test approach:** acceptance from Invoice Issued to the Notification gateway's fake, asserting the sent notice content and that a redelivered event sends it once; contract test for the notice request.
- **Risks and notes:** notice failures are out of scope beyond retry.
- **Terms:** Invoice, Account Owner.
- **Out of scope:** other notice kinds.
- **Tracking:** Jira: – · OpenSpec: –

### S5: Account Owner opens an invoice and downloads its PDF

- **Release:** v0 · **Size:** M · **Depends on:** S1 · **Repos:** billing-service (Policy dispatcher, Document gateway, Invoice Detail projection, Billing API)
- **User story:** As an Account Owner, I want to open an invoice and download it as a PDF, so that I can check it and file it.
- **Changes:**
  - billing-service · Policy dispatcher: on Invoice Issued, Render Invoice PDF; records Invoice PDF Rendered with the document reference.
  - billing-service · Invoice Detail projection and web API: lines, tax lines, due date, status, outstanding amount, PDF link once rendered; access limited to the Account Owner of the invoiced account.
- **Contracts and data:** Document Service render and fetch (to verify); Invoice Detail table; web API invoice detail and PDF download.
- **Acceptance criteria:**
  - **R9: Invoice Detail shows the lines, tax lines, due date, status and outstanding amount to the Account Owner of that account**
    - R9.E1: Given BW-000124 is issued, when its Account Owner opens it, then it shows 3 fee lines, the 7.14 tax line, due 15 Oct, status issued, 41.14 outstanding.
    - R9.E2: Given Fernhill Studio's Account Owner is signed in, when they open BW-000124, then access is refused.
  - **R10: The PDF is rendered after issue and downloads from Invoice Detail**
    - R10.E1: Given the PDF of BW-000124 is rendered, when the Account Owner downloads it, then the PDF is returned.
    - R10.E2: Given the PDF is not yet rendered, when the Account Owner opens BW-000124, then the invoice shows with no download offered.
- **Test approach:** acceptance through the invoice detail and PDF endpoints with a fake Document gateway; an authorisation test per endpoint for another account's owner.
- **Risks and notes:** whether billing stores the PDF or only a reference (to verify).
- **Terms:** Invoice, Invoice Line, Tax Line, Outstanding Amount, Due Date.
- **Out of scope:** payments shown in the detail (S6).
- **Tracking:** Jira: – · OpenSpec: –

### S3: Billing Admin follows a billing run until it completes

- **Release:** v0 · **Size:** M · **Depends on:** S1, S2 · **Repos:** billing-service (Account Billing, Billing Run, Policy dispatcher, Billing Run Progress projection)
- **User story:** As a Billing Admin, I want to follow a billing run until it completes, so that I know every account was dealt with.
- **Changes:**
  - billing-service · Policy dispatcher: on Invoice Issued for a monthly invoice, Mark Account Invoiced; when every covered account is invoiced, skipped or failed, Complete Billing Run.
  - billing-service · Billing Run Progress projection: invoiced, skipped, remaining counts.
- **Contracts and data:** admin API run progress gains counts and run state.
- **Acceptance criteria:**
  - **R6: Billing Run Progress shows the accounts invoiced, skipped and remaining**
    - R6.E1: Given a run over 200 accounts with 190 invoiced and 6 skipped, when Billing Admin opens its progress, then it shows 190 invoiced, 6 skipped, 4 remaining.
    - R6.E2: Given Harbour Bakery was invoiced BW-000124, when Billing Admin opens progress, then Harbour Bakery is not shown as remaining.
  - **R7: The run completes only when every account it covers is invoiced, skipped or failed**
    - R7.E1: Given one remaining account, when it is invoiced, then Billing Run Completed is recorded.
    - R7.E2: Given 3 accounts still remaining, when progress is checked, then the run stays in progress.
  - **R44: An account counts as invoiced once its monthly invoice is issued, and a late fee invoice never counts**
    - R44.E1: Given BW-000124 is issued for Harbour Bakery, when the policy runs, then Account Invoiced is recorded for September.
    - R44.E2: Given late fee invoice BW-000311 for Kestrel Logistics is issued during the run of 1 Oct, when the policy runs, then no account is marked invoiced and the run's counts do not change.
- **Test approach:** acceptance from the run start to Billing Run Completed with a handful of accounts; a test that completion fires once when the last two accounts finish at the same time.
- **Risks and notes:** completion is eventually consistent across Billing Run and Account Billing.
- **Terms:** Billing Run, Invoice, Late Fee Invoice.
- **Out of scope:** failed and held accounts (S21).
- **Tracking:** Jira: – · OpenSpec: – · Markdown: invoicing-v0/003-billing-admin-follows-a-billing-run.md

### S6: Account Owner pays an invoice in the app and sees it settled

- **Release:** v0 · **Size:** L · **Depends on:** S5 (spike SP2) · **Repos:** billing-service (Invoice, Payments gateway, Inbox, Invoice Detail projection, Billing API)
- **User story:** As an Account Owner, I want to pay an invoice in the app from any Brightwater account, so that it is settled without a bank transfer.
- **Changes:**
  - billing-service · Invoice module: Pay Invoice In App accepts an amount above zero and at most the outstanding amount, records In-App Payment Requested; Record Payment reduces the outstanding amount and records Invoice Settled at zero.
  - billing-service · Payments gateway: in-app debit request with the chosen account; Inbox: debit result report, de-duplicated.
  - billing-service · Invoice Detail projection: payments with date, method and amount.
- **Contracts and data:** web API pay in app; Payments System debit and result (to verify); Inbox table; payments in the billing database.
- **Acceptance criteria:**
  - **R11: Each payment reduces the outstanding amount, and the invoice is settled when it reaches zero**
    - R11.E1: Given 41.14 outstanding, when the Account Owner pays 41.14 in the app, then Payment Recorded and Invoice Settled are recorded.
    - R11.E2: Given 41.14 outstanding, when the Account Owner pays 20.00, then the payment is recorded, 21.14 remains outstanding and the invoice is not settled.
    - R11.E3: Given Harbour Bakery has a second Brightwater business account, when it pays BW-000124 from it, then the payment is recorded with method in app.
  - **R12: Invoice Detail shows each payment's date, method and amount**
    - R12.E1: Given 20.00 paid on 5 Oct and 21.14 on 10 Oct in the app, when the Account Owner opens the invoice, then both payments are shown.
    - R12.E2: Given those two payments, when the detail is shown, then it does not show only the last one.
  - **R13: An in-app payment is above zero and at most the outstanding amount, and is refused when nothing is outstanding, before any money is taken**
    - R13.E1: Given 41.14 outstanding, when the Account Owner enters 41.14, then In-App Payment Requested is recorded and the account is debited.
    - R13.E2: Given 41.14 outstanding, when the Account Owner enters 50.00, then the payment is refused and no debit is requested.
    - R13.E3: Given BW-000124 is settled, when the Account Owner pays it in the app, then it is refused and no debit is requested.
- **Test approach:** acceptance through the pay endpoint to a fake Payments gateway and back through the Inbox; assert outstanding amount and settlement state, and that a duplicated result report records one payment; unit tests for the amount guard.
- **Risks and notes:** Payments System contract unknown (SP2).
- **Terms:** Payment, Outstanding Amount, Settled.
- **Out of scope:** overpayment refunds (S10), list status (S27).
- **Tracking:** Jira: – · OpenSpec: –

### S21: Billing Admin sees a failed or held account and has it billed again, never twice

- **Release:** v0 · **Size:** M · **Depends on:** S3 · **Repos:** billing-service (Account Billing, Billing Run, Scheduler, Billing Run Progress projection, Billing API)
- **User story:** As a Billing Admin, I want failed and held accounts listed and billed again safely, so that every account is invoiced exactly once.
- **Changes:**
  - billing-service · Account Billing module: Account Billing Failed with reason; Account Held For Tax Lines when the Tax Service is unavailable; retry refused once invoiced or skipped.
  - billing-service · Billing Run module: Restart Billing Run for a completed past month, billing only accounts neither invoiced nor skipped.
  - billing-service · Scheduler: tax retry sweep for held accounts, exponential backoff from 1 minute, capped at 15 minutes (TD12).
  - billing-service · admin API: retry failed account, retry held account, restart run; progress lists failed with reason and held apart.
- **Contracts and data:** admin API retry and restart endpoints; Tax Service outage signal (to verify).
- **Acceptance criteria:**
  - **R39: An account the run cannot process is listed as failed with its reason**
    - R39.E1: Given Kestrel Logistics' usage cannot be read, when it is billed, then Account Billing Failed is recorded and listed with the reason.
    - R39.E2: Given Kestrel Logistics failed, when the run proceeds, then it gets no invoice and is not counted as invoiced.
  - **R40: An account held because the Tax Service is unavailable is listed as held, is not processed, and is retried automatically until it answers; Billing Admin can retry it too**
    - R40.E1: Given the Tax Service is down at 00:20, when Harbour Bakery requests tax lines, then it is listed as held; given it answers at 03:00, when the retry runs, then tax lines are added, the invoice is issued and the run can complete.
    - R40.E2: Given the last remaining account is held, when progress is checked, then the run stays in progress.
    - R40.E3: Given the Tax Service is down, when Harbour Bakery is held, then it gets no invoice without tax lines.
  - **R41: A retry or a restart never issues a second monthly invoice for the same account and billing month**
    - R41.E1: Given a September run with 3 failed and 197 invoiced or skipped accounts, when it is restarted, then the 3 failed accounts are billed and the 197 are left alone.
    - R41.E2: Given Harbour Bakery was invoiced BW-000124 for September, when Billing Admin retries it, then the retry is refused and no second invoice is issued.
  - **R42: Billing Admin can restart the run of any past billing month once it has completed**
    - R42.E1: Given the September run completed on 1 Oct, when Billing Admin restarts it on 5 Nov after the October run started, then its failed accounts are billed for September.
    - R42.E2: Given the September run is still in progress, when Billing Admin restarts it, then the restart is refused.
- **Test approach:** acceptance through the admin endpoints and the tax retry sweep with a Tax Service fake that fails then answers; a test that a retry racing the original issue still yields one invoice.
- **Risks and notes:** a long Tax Service outage keeps the run incomplete; the backoff cap of 15 minutes bounds recovery delay (TD12).
- **Terms:** Billing Run, Held For Tax Lines, Invoice.
- **Out of scope:** late fee tax holds (S25).
- **Tracking:** Jira: – · OpenSpec: –

### S7: Account Owner with an active mandate sees the invoice collected on its due date

- **Release:** v0 · **Size:** M · **Depends on:** S6 (spike SP3) · **Repos:** billing-service (Scheduler, Invoice, Direct Debit gateway, Inbox)
- **User story:** As an Account Owner with an active mandate, I want the invoice collected on its due date, so that I do not have to pay it by hand.
- **Changes:**
  - billing-service · Scheduler: due-date sweep at 23:59 UTC requesting collection of the outstanding amount when the invoiced business account's own mandate is active (TD3).
  - billing-service · Invoice module: Direct Debit Collection Requested recorded with its attempt; collected report recorded as a payment by direct debit.
  - billing-service · Direct Debit gateway: mandate state, collection request; Inbox: collected report.
- **Contracts and data:** Direct Debit Provider mandate, collection request and reports (to verify, SP3).
- **Acceptance criteria:**
  - **R14: At 23:59 UTC on the due date, a collection of the outstanding amount is requested only when the invoiced business account's own mandate is active at the Direct Debit Provider**
    - R14.E1: Given an active mandate and 41.14 outstanding at 23:59 UTC on 15 Oct, when the sweep runs, then a collection of 41.14 is requested.
    - R14.E2: Given the mandate is cancelled at the provider or the invoice is settled, when the sweep runs, then no collection is requested.
    - R14.E3: Given Harbour Bakery's second business account has an active mandate and the invoiced one has none, when the sweep runs for BW-000124, then no collection is requested.
    - R14.E4: Given 41.14 paid in the app at 10:00 UTC on 15 Oct, when the sweep runs at 23:59, then the invoice is settled and no collection is requested.
  - **R15: A collected direct debit is recorded as a payment by direct debit**
    - R15.E1: Given the provider reports 41.14 collected, when the report is processed, then a payment by direct debit is recorded and the invoice is settled.
    - R15.E2: Given a collection is requested and not yet reported, when the invoice is read, then the outstanding amount is unchanged.
- **Test approach:** acceptance from the sweep with a fixed clock to a fake Direct Debit gateway, then a collected report through the Inbox; a duplicate report test.
- **Risks and notes:** open disputes hold the collection from S18 on.
- **Terms:** Direct Debit Mandate, Due Date, Payment.
- **Out of scope:** failed collections (S22), unreported collections (S11).
- **Tracking:** Jira: – · OpenSpec: –

### S8: Account Owner's bank transfer quoting the invoice number pays the invoice

- **Release:** v0 · **Size:** M · **Depends on:** S6 · **Repos:** billing-service (Incoming Bank Transfer, Invoice, Inbox)
- **User story:** As an Account Owner, I want my bank transfer quoting the invoice number to pay that invoice, so that I can pay from outside the app.
- **Changes:**
  - billing-service · Incoming Bank Transfer module: Register Incoming Bank Transfer matches a quoted existing invoice number, else records it unmatched.
  - billing-service · Policy dispatcher: on Bank Transfer Matched, Record Payment by bank transfer.
  - billing-service · Inbox: incoming transfer feed, de-duplicated by transfer ID.
- **Contracts and data:** Payments System incoming transfers (to verify, SP2); incoming transfers table.
- **Acceptance criteria:**
  - **R16: An incoming transfer quoting an invoice number is matched to that invoice and recorded as a payment**
    - R16.E1: Given an incoming transfer of 41.14 quoting BW-000124, when it is registered, then it is matched and a payment by bank transfer is recorded.
    - R16.E2: Given a transfer quoting BW-999999, which does not exist, when it is registered, then it is not matched.
- **Test approach:** acceptance from the Inbox to the recorded payment; unit tests for reference parsing.
- **Risks and notes:** reference formats in the feed (to verify).
- **Terms:** Payment, Invoice Number, Unmatched Bank Transfer.
- **Out of scope:** assignment of unmatched transfers (S9).
- **Tracking:** Jira: – · OpenSpec: –

### S9: Billing Admin assigns an unmatched bank transfer to an invoice

- **Release:** v0 · **Size:** M · **Depends on:** S8 · **Repos:** billing-service (Incoming Bank Transfer, Unmatched Bank Transfers projection, Billing API)
- **User story:** As a Billing Admin, I want to assign a transfer the system could not match, so that the customer's payment counts.
- **Changes:**
  - billing-service · Incoming Bank Transfer module: Assign Bank Transfer once, to one invoice with an outstanding amount; on Bank Transfer Assigned, Record Payment.
  - billing-service · Unmatched Bank Transfers projection and admin API: list and assign.
- **Contracts and data:** admin API unmatched transfers and assign; Unmatched Bank Transfers table.
- **Acceptance criteria:**
  - **R17: A transfer not matched automatically is listed under Unmatched Bank Transfers until it is assigned**
    - R17.E1: Given a transfer of 41.14 with reference "October fees", when it is registered, then it is listed.
    - R17.E2: Given a transfer quoting BW-000124, when it is registered, then it is not listed.
  - **R18: Billing Admin assigns it, once, to one invoice with an outstanding amount, and it is recorded like any payment**
    - R18.E1: Given the 41.14 transfer is listed, when Billing Admin assigns it to BW-000124, then Bank Transfer Assigned, Payment Recorded and Invoice Settled are recorded and the transfer leaves the list.
    - R18.E2: Given it is already assigned, when Billing Admin assigns it to BW-000130, then it is refused.
    - R18.E3: Given BW-000124 is settled, when Billing Admin assigns a transfer to it, then it is refused and the transfer stays listed.
- **Test approach:** acceptance through the admin endpoints; a race test where the invoice settles between listing and assigning: the payment is recorded and refunded once S10 lands.
- **Risks and notes:** none.
- **Terms:** Unmatched Bank Transfer, Payment, Outstanding Amount.
- **Out of scope:** splitting a transfer across invoices.
- **Tracking:** Jira: – · OpenSpec: –

### S22: Account Owner's failed direct debit is retried once, then the Account Owner is told to pay manually

- **Release:** v0 · **Size:** S · **Depends on:** S7 · **Repos:** billing-service (Invoice, Scheduler, Inbox, Notification gateway, Invoice Detail projection)
- **User story:** As an Account Owner, I want a failed collection retried once and to be told if it fails again, so that I can pay another way in time.
- **Changes:**
  - billing-service · Invoice module and Inbox: failed report recorded with the attempt count.
  - billing-service · Scheduler: retry sweep 2 days after a first failure while an outstanding amount remains.
  - billing-service · Policy dispatcher: on the second failure, Send Collection Failed Notice.
  - billing-service · Invoice Detail projection: collection status (requested, failed, retry due, failed again).
- **Contracts and data:** Direct Debit failed report; notice kind collection failed.
- **Acceptance criteria:**
  - **R43: A first failed collection is retried once, 2 days later, while an outstanding amount remains**
    - R43.E1: Given the collection fails on 15 Oct, when the retry sweep runs on 17 Oct, then the collection is requested again.
    - R43.E2: Given it fails again on 17 Oct, when later sweeps run, then no third attempt is made, and the invoice becomes overdue on 20 Oct if still outstanding.
    - R43.E3: Given the invoice is paid in the app on 16 Oct, when the retry sweep runs on 17 Oct, then no collection is requested.
  - **R53: After the second failed collection, the Account Owner gets a notice, and Invoice Detail shows the collection status**
    - R53.E1: Given the second collection fails on 17 Oct, when the report is processed, then the Account Owner gets an email and in-app notice to pay BW-000124 manually and Invoice Detail shows the direct debit failed.
    - R53.E2: Given the first failure on 15 Oct, when it is processed, then no notice is sent and Invoice Detail shows the retry due on 17 Oct.
- **Test approach:** acceptance from failed reports through the retry sweep with a fixed clock to the fake gateways; detail endpoint asserted for each status.
- **Risks and notes:** none.
- **Terms:** Direct Debit Mandate, Outstanding Amount.
- **Out of scope:** the overdue mark itself (S11).
- **Tracking:** Jira: – · OpenSpec: –

### S10: Account Owner gets back the part of a payment above the outstanding amount, with a notice

- **Release:** v0 · **Size:** M · **Depends on:** S6, S7, S8, S9 · **Repos:** billing-service (Invoice, Payments gateway, Inbox, Notification gateway)
- **User story:** As an Account Owner, I want any overpayment refunded to my business account, so that I never lose money paid by mistake.
- **Changes:**
  - billing-service · Invoice module: Record Payment computes the overpayment (all of it when nothing is outstanding).
  - billing-service · Policy dispatcher: Refund Overpayment to the invoiced business account; on the paid report, Send Refund Notice.
  - billing-service · Payments gateway: refund request with idempotency key per refund; Inbox: refund paid report.
- **Contracts and data:** Payments System refund and paid report (to verify, SP2); refunds in the billing database; notice kind refund.
- **Acceptance criteria:**
  - **R19: A payment above the outstanding amount settles the invoice, and the excess is refunded to the invoiced business account**
    - R19.E1: Given 100.00 outstanding, when a transfer of 120.00 is recorded, then the invoice is settled and 20.00 is refunded to Harbour Bakery's business account.
    - R19.E2: Given that 20.00 excess, when Harbour Bakery's next invoice is issued, then the 20.00 is not held as credit against it.
  - **R45: A payment received when nothing is outstanding is recorded and refunded in full, once**
    - R45.E1: Given BW-000124 is paid 41.14 in the app on 15 Oct, when the direct debit of 41.14 is collected the same day, then both payments are recorded and 41.14 is refunded.
    - R45.E2: Given the provider's report of that collection arrives twice, when both are processed, then the payment is recorded once and refunded once.
  - **R46: The Account Owner gets a notice, by email and in the app, for each refund**
    - R46.E1: Given 20.00 is refunded, when the refund is paid, then a refund notice quoting BW-000124 and 20.00 is sent.
    - R46.E2: Given a transfer of exactly the outstanding amount, when it is recorded, then no refund and no refund notice follow.
- **Test approach:** acceptance from each payment method into Record Payment, asserting the refund request and notice at the fake gateways; duplicate report and duplicate event tests.
- **Risks and notes:** refund failures are out of scope.
- **Terms:** Overpayment, Refund, Payment, Outstanding Amount.
- **Out of scope:** credit refunds (S17).
- **Tracking:** Jira: – · OpenSpec: –

### S11: Account Owner sees an unpaid invoice become overdue

- **Release:** v0.1 · **Size:** M · **Depends on:** S6, S7 · **Repos:** billing-service (Scheduler, Invoice, Direct Debit gateway, Invoice List and Overdue Invoices projections)
- **User story:** As an Account Owner, I want to see when an invoice becomes overdue, so that I know I am late.
- **Changes:**
  - billing-service · Scheduler: overdue sweep at 23:59 UTC 5 days after the due date, skipping invoices with a collection requested and not yet reported (TD3).
  - billing-service · Invoice module: Mark Invoice Overdue, also on a failed report received after the grace period with an outstanding amount.
  - billing-service · Scheduler: unreported-collection chase, a daily status query from 2 days after the request, an alert to operations at 5 days unreported (TD11).
  - billing-service · Invoice List and Overdue Invoices projections: overdue invoices.
- **Contracts and data:** admin API overdue invoices; Direct Debit status query (TD11, to verify in SP3).
- **Acceptance criteria:**
  - **R20: An invoice with an outstanding amount at 23:59 UTC 5 days after its due date becomes overdue**
    - R20.E1: Given BW-000124 due 15 Oct has 21.14 outstanding at 23:59 UTC on 20 Oct, when the sweep runs, then Invoice Became Overdue is recorded and it shows overdue in Invoice List and Overdue Invoices.
    - R20.E2: Given it is paid in full in the app at 10:00 UTC on 20 Oct, when the sweep runs, then it never becomes overdue.
  - **R63: While a direct debit collection is requested and not yet reported, the overdue mark waits; a failed report after the grace period makes the invoice overdue at once**
    - R63.E1: Given a collection of 41.14 requested at 23:59 UTC on 15 Oct and not reported by 23:59 UTC on 20 Oct, when the sweep runs, then BW-000124 is not overdue; given the provider reports it failed on 22 Oct, when the report is processed, then it becomes overdue on 22 Oct.
    - R63.E2: Given the provider reports it collected on 22 Oct instead, when the report is processed, then the invoice is settled, never overdue, with no late fee.
- **Test approach:** acceptance from the sweep with a fixed clock and from late reports through the Inbox; a test that a sweep running at 00:30 UTC decides on state as of 23:59 UTC.
- **Risks and notes:** a never-reported collection blocks the overdue mark until the chase gets a status or operations act on the alert (TD11).
- **Terms:** Overdue, Grace Period, Due Date, Outstanding Amount.
- **Out of scope:** late fee (S12), reminders (S13).
- **Tracking:** Jira: – · OpenSpec: –

### S23: Billing Admin finds invoices by number, account or status

- **Release:** v0.1 · **Size:** S · **Depends on:** S1, S11 · **Repos:** billing-service (Invoice Search projection, Billing API)
- **User story:** As a Billing Admin, I want to find invoices by number, account or status, so that I can answer customers and correct invoices.
- **Changes:**
  - billing-service · Invoice Search projection and admin API: search by number, account or status, with total, outstanding amount and credit notes.
- **Contracts and data:** admin API invoice search; Invoice Search table.
- **Acceptance criteria:**
  - **R54: Invoice Search finds invoices by number, account or status, each with its total, outstanding amount and credit notes**
    - R54.E1: Given BW-000124 exists, when Billing Admin searches "BW-000124", then that one invoice is returned with total 41.14, 41.14 outstanding and no credit note.
    - R54.E2: Given BW-000140 is overdue, when Billing Admin filters on status overdue, then only overdue invoices are returned, BW-000140 among them.
    - R54.E3: Given Harbour Bakery's invoices, when Billing Admin searches "Fernhill Studio", then none of them is returned.
- **Test approach:** acceptance through the search endpoint over a seeded set of invoices.
- **Risks and notes:** none.
- **Terms:** Invoice, Outstanding Amount, Credit Note.
- **Out of scope:** full-text search on lines.
- **Tracking:** Jira: – · OpenSpec: –

### S12: Account Owner gets a late fee invoice, with its tax lines, when an invoice becomes overdue

- **Release:** v0.1 · **Size:** M · **Depends on:** S1, S11 · **Repos:** billing-service (Invoice, Tax gateway, Policy dispatcher)
- **User story:** As an Account Owner, I want the late fee charged on its own invoice, so that the original invoice stays as issued.
- **Changes:**
  - billing-service · Invoice module: Apply Late Fee once, 2% of the outstanding amount at overdue, half up; refused on a late fee invoice. Request Late Fee Tax Lines; Issue Invoice as a late fee invoice.
  - billing-service · Policy dispatcher: on overdue, Apply Late Fee; on late fee applied, request tax lines; on tax lines added, issue the late fee invoice.
- **Contracts and data:** Tax Service tax lines request reused; late fee invoice linked to its overdue invoice.
- **Acceptance criteria:**
  - **R21: The late fee is 2% of the outstanding amount when the invoice becomes overdue, rounded to the cent half up, charged on a separate late fee invoice**
    - R21.E1: Given Kestrel Logistics' BW-000140 becomes overdue on 20 Oct with 200.00 outstanding, when the late fee applies, then it is 4.00 on late fee invoice BW-000311, due 3 Nov.
    - R21.E2: Given 21.14 outstanding when overdue, when the late fee applies, then it is 0.42.
    - R21.E3: Given BW-000140, when the late fee applies, then BW-000140 gets no late fee line.
  - **R22: An invoice gets the late fee at most once**
    - R22.E1: Given BW-000140 becomes overdue on 20 Oct, when the policy runs, then it gets its late fee on 20 Oct.
    - R22.E2: Given 200.00 is still outstanding on 3 Nov, when any later step runs, then no second late fee is applied.
  - **R23: A late fee invoice follows the normal invoice rules but never gets a late fee of its own**
    - R23.E1: Given the late fee for BW-000140, when it is invoiced on 20 Oct, then BW-000311 takes the next number of the single sequence and is due 3 Nov.
    - R23.E2: Given BW-000311 is unpaid and becomes overdue on 8 Nov, when the policy runs, then no late fee invoice is issued for it.
  - **R47: The late fee invoice carries the tax lines returned by the Tax Service, added before it is issued**
    - R47.E1: Given the Tax Service returns a 0.84 tax line, when BW-000311 is issued, then it shows the 4.00 late fee and the 0.84 tax line, total 4.84.
    - R47.E2: Given the Tax Service has not returned tax lines, when the late fee is applied, then BW-000311 is not issued.
- **Test approach:** acceptance from Invoice Became Overdue to the issued late fee invoice with a Tax Service fake; unit tests for the 2% half-up amount; a redelivered event test for at most once.
- **Risks and notes:** none.
- **Terms:** Late Fee, Late Fee Invoice, Tax Line, Overdue.
- **Out of scope:** Tax Service outage (S25), dispute pause (S18).
- **Tracking:** Jira: – · OpenSpec: –

### S13: Account Owner gets reminders 3, 7 and 14 days after the invoice becomes overdue

- **Release:** v0.1 · **Size:** S · **Depends on:** S11 · **Repos:** billing-service (Scheduler, Notification gateway)
- **User story:** As an Account Owner, I want reminders while an invoice is overdue, so that I pay before collections.
- **Changes:**
  - billing-service · Scheduler: reminder sweep at 3, 7 and 14 days after overdue while an outstanding amount remains, one per step.
  - billing-service · Notification gateway: notice kind overdue reminder.
- **Contracts and data:** notice kind overdue reminder; reminder steps sent per invoice.
- **Acceptance criteria:**
  - **R24: A reminder is sent 3, 7 and 14 days after the invoice becomes overdue, once each, while an outstanding amount remains**
    - R24.E1: Given an invoice overdue on 20 Oct, when the sweeps run, then reminders are sent on 23 Oct, 27 Oct and 3 Nov.
    - R24.E2: Given it is paid in full on 25 Oct, when the sweeps run, then no reminder is sent on 27 Oct or 3 Nov.
- **Test approach:** acceptance from the sweep with a fixed clock to the fake Notification gateway; a rerun of the same sweep sends nothing twice.
- **Risks and notes:** none.
- **Terms:** Reminder, Overdue, Outstanding Amount.
- **Out of scope:** pause by dispute (S18).
- **Tracking:** Jira: – · OpenSpec: –

### S16: Billing Admin issues a credit note that reduces what the customer owes

- **Release:** v0.1 · **Size:** M · **Depends on:** S5, S23 · **Repos:** billing-service (Invoice, Number sequences, Notification gateway, Invoice Detail and Invoice Search projections, Billing API)
- **User story:** As a Billing Admin, I want to issue a credit note with a reason, so that I correct an invoice without editing it.
- **Changes:**
  - billing-service · Invoice module: Issue Credit Note, full or partial, with a reason, credits never above the invoice total; reduces the outstanding amount, settles at zero.
  - billing-service · Number sequences: gapless credit note counter, row locked in the issuing transaction (TD10).
  - billing-service · Policy dispatcher: Send Credit Note Notice.
  - billing-service · admin API issue credit note; projections show credit notes.
- **Contracts and data:** admin API issue credit note; credit notes in the billing database; notice kind credit note.
- **Acceptance criteria:**
  - **R29: A credit note is for the full amount or part of it, with a reason, takes the next number of the credit note sequence, and the credit notes on an invoice never exceed its total**
    - R29.E1: Given BW-000124 totals 41.14, when Billing Admin issues 6.00 with reason "international transfers charged twice", then credit note CN-000017 is issued.
    - R29.E2: Given CN-000017 of 6.00, when Billing Admin issues a further 40.00, then it is refused because 46.00 would exceed 41.14.
    - R29.E3: Given no reason is given, when Billing Admin issues 6.00, then it is refused.
  - **R30: A credit note reduces the outstanding amount, and the invoice is settled when it reaches zero**
    - R30.E1: Given unpaid BW-000124, when a 6.00 credit note is issued, then 35.14 is outstanding; when a 41.14 credit note is issued instead, then the invoice is settled.
    - R30.E2: Given 20.00 paid on BW-000124, when a 21.14 credit note is issued, then the invoice is settled.
    - R30.E3: Given a credit note on BW-000124, when the Account Owner opens Invoice Detail, then the invoice lines are unchanged and the credit note shows beside them.
  - **R31: A credit note is never edited or deleted**
    - R31.E1: Given CN-000017, when Invoice Detail and Invoice Search show it, then it is unchanged.
    - R31.E2: Given CN-000017, when anyone tries to edit or delete it, then it is refused.
  - **R48: The Account Owner gets a notice, by email and in the app, for each credit note**
    - R48.E1: Given CN-000017 is issued, when the policy runs, then a notice quoting CN-000017, BW-000124 and 6.00 is sent.
    - R48.E2: Given a refused credit note, when the request ends, then no notice is sent.
- **Test approach:** acceptance through the admin endpoint to the detail, search and fake Notification gateway; the API offers no edit or delete route, asserted by a refused request.
- **Risks and notes:** none.
- **Terms:** Credit Note, Credit Note Number, Outstanding Amount, Settled.
- **Out of scope:** credit refunds (S17), list status (S27).
- **Tracking:** Jira: – · OpenSpec: –

### S25: A late fee is held while the Tax Service is unavailable, then invoiced

- **Release:** v0.1 · **Size:** S · **Depends on:** S12 · **Repos:** billing-service (Invoice, Scheduler)
- **User story:** As an Account Owner, I want a late fee invoice only with its tax lines, so that it is correct when it arrives.
- **Changes:**
  - billing-service · Invoice module: Late Fee Held For Tax Lines when the Tax Service is unavailable, amount fixed at overdue.
  - billing-service · Scheduler: tax retry sweep for held late fees, exponential backoff from 1 minute, capped at 15 minutes (TD12).
- **Contracts and data:** none new.
- **Acceptance criteria:**
  - **R57: A late fee held because the Tax Service is unavailable is retried automatically until it answers, at the amount fixed when the invoice became overdue**
    - R57.E1: Given the Tax Service is down on 20 Oct, when BW-000140's 4.00 late fee requests tax lines, then it is held; given it answers on 21 Oct, when the retry runs, then BW-000311 is issued on 21 Oct, late fee 4.00, due 4 Nov.
    - R57.E2: Given the Tax Service is down, when the late fee is held, then no late fee invoice is issued without its tax lines.
    - R57.E3: Given BW-000140 is paid 50.00 on 21 Oct before the Tax Service answers, when the late fee invoice is issued, then the late fee stays 4.00.
- **Test approach:** acceptance through the retry sweep with a Tax Service fake that fails then answers.
- **Risks and notes:** same backoff as held accounts, so reuse the retry state shape if S21 has already merged (TD12).
- **Terms:** Held For Tax Lines, Late Fee, Late Fee Invoice.
- **Out of scope:** account tax holds (S21).
- **Tracking:** Jira: – · OpenSpec: –

### S15: Finance Controller writes off an invoice the bank will not pursue

- **Release:** v0.1 · **Size:** S · **Depends on:** S11, S13 · **Repos:** billing-service (Invoice, Overdue Invoices projection, Billing API, Scheduler)
- **User story:** As a Finance Controller, I want to write off an overdue invoice, so that the bank stops pursuing it.
- **Changes:**
  - billing-service · Invoice module: Write Off Invoice only when overdue with an outstanding amount.
  - billing-service · admin API write-off, Finance Controller role only; Overdue Invoices projection; reminder sweep skips written-off invoices.
- **Contracts and data:** admin API write-off.
- **Acceptance criteria:**
  - **R27: An invoice can be written off only once it is overdue and while an outstanding amount remains**
    - R27.E1: Given BW-000140 overdue on 20 Oct with 200.00 outstanding, when the Finance Controller writes it off, then it is written off and shows written off in Invoice List.
    - R27.E2: Given BW-000124 is settled, when the Finance Controller writes it off, then it is refused.
    - R27.E3: Given BW-000150 due 15 Oct and not yet overdue on 17 Oct, when the Finance Controller writes it off, then it is refused.
  - **R28: A written-off invoice gets no further reminder**
    - R28.E1: Given BW-000150 overdue on 20 Oct and not written off, when the sweep runs on 27 Oct, then a reminder is sent.
    - R28.E2: Given BW-000140 overdue on 20 Oct and written off on 25 Oct, when the sweeps run, then no reminder is sent on 27 Oct or 3 Nov.
- **Test approach:** acceptance through the write-off endpoint with role checks; reminder sweep asserted after write-off.
- **Risks and notes:** none.
- **Terms:** Write-Off, Overdue, Reminder.
- **Out of scope:** telling the agency to stop (S24).
- **Tracking:** Jira: – · OpenSpec: –

### S17: Account Owner is refunded the part of a credit note above what is still owed

- **Release:** v0.1 · **Size:** S · **Depends on:** S10, S16 · **Repos:** billing-service (Invoice, Payments gateway, Notification gateway)
- **User story:** As an Account Owner, I want the credit above what I still owe refunded, so that I get back what I overpaid.
- **Changes:**
  - billing-service · Invoice module: credit note clears the outstanding amount first and computes the rest.
  - billing-service · Policy dispatcher: Refund Credit to the invoiced business account, then Send Refund Notice, reusing the refund request from S10.
- **Contracts and data:** Payments System refund with a credit note reference.
- **Acceptance criteria:**
  - **R32: The credit clears the outstanding amount first, and the rest is refunded to the invoiced business account, with a refund notice**
    - R32.E1: Given an invoice of 100.00 with 60.00 paid, when a 50.00 credit note is issued, then 40.00 is cleared, 10.00 is refunded to Harbour Bakery's business account and a refund notice is sent.
    - R32.E2: Given an unpaid invoice of 100.00, when a 50.00 credit note is issued, then 50.00 remains outstanding and nothing is refunded.
    - R32.E3: Given the 10.00 refund, when it is paid, then it goes to the invoiced business account, not to the external bank account the direct debit came from.
- **Test approach:** acceptance from the credit note endpoint to the fake Payments and Notification gateways.
- **Risks and notes:** none.
- **Terms:** Credit Note, Refund, Outstanding Amount.
- **Out of scope:** refund failures.
- **Tracking:** Jira: – · OpenSpec: –

### S14: Account Owner is told the invoice was handed to the Collections Agency after 30 days overdue

- **Release:** v1 · **Size:** M · **Depends on:** S11, S13, S15 (spike SP4) · **Repos:** billing-service (Scheduler, Invoice, Collections gateway, Notification gateway)
- **User story:** As an Account Owner, I want to be told when an invoice goes to collections, so that I know what happens next.
- **Changes:**
  - billing-service · Scheduler: handover sweep at 30 days overdue while an outstanding amount remains and the invoice is not written off.
  - billing-service · Invoice module: Hand Invoice To Collections Agency; Collections gateway handover.
  - billing-service · Policy dispatcher: Tell Account Owner Of Handover.
- **Contracts and data:** Collections Agency handover (to verify, SP4); notice kind collections handover.
- **Acceptance criteria:**
  - **R25: An invoice overdue for 30 days with an outstanding amount is handed to the Collections Agency**
    - R25.E1: Given overdue on 20 Oct with 200.00 outstanding on 19 Nov, when the sweep runs, then the invoice is handed over.
    - R25.E2: Given paid in full on 18 Nov, when the sweep runs on 19 Nov, then it is not handed over.
    - R25.E3: Given written off on 1 Nov, when the sweep runs on 19 Nov, then it is not handed over.
  - **R26: The Account Owner is told of the handover**
    - R26.E1: Given the handover on 19 Nov, when the policy runs, then the Account Owner gets an email and an in-app message.
    - R26.E2: Given an invoice paid before day 30, when the sweep runs, then no handover message is sent.
- **Test approach:** acceptance from the sweep to the fake Collections and Notification gateways; contract test for the handover once SP4 fixes the transport.
- **Risks and notes:** transport may be a file exchange (SP4).
- **Terms:** Collections Handover, Overdue, Write-Off.
- **Out of scope:** dispute hold (S18, S20).
- **Tracking:** Jira: – · OpenSpec: –

### S24: Billing records money the Collections Agency recovers, and tells the agency to stop once the invoice is settled or written off

- **Release:** v1 · **Size:** M · **Depends on:** S6, S14, S15 · **Repos:** billing-service (Inbox, Invoice, Collections gateway)
- **User story:** As a Billing Admin, I want recoveries recorded and the agency stopped when nothing is left to pursue, so that the customer is not chased for money already paid.
- **Changes:**
  - billing-service · Inbox: recovery report and stop acknowledgement, de-duplicated by agency reference.
  - billing-service · Policy dispatcher: recovery records a payment by Collections Agency; on settled or written off with a handover, Tell Collections Agency To Stop.
- **Contracts and data:** Collections Agency recovery report, stop request and acknowledgement (to verify, SP4).
- **Acceptance criteria:**
  - **R55: Money the Collections Agency recovers is recorded as a payment on the invoice**
    - R55.E1: Given the agency reports 200.00 recovered on BW-000140, when the report is processed, then a payment by Collections Agency is recorded and the invoice is settled.
    - R55.E2: Given it reports 50.00 recovered, when processed, then 150.00 remains outstanding and the invoice is not settled.
  - **R56: When an invoice handed to the agency is settled or written off, billing tells the agency to stop**
    - R56.E1: Given BW-000140 handed over on 19 Nov, when the Account Owner pays 200.00 by bank transfer on 22 Nov, then the invoice is settled and the agency is told to stop.
    - R56.E2: Given BW-000140 is written off on 25 Nov instead, when the policy runs, then the agency is told to stop.
    - R56.E3: Given BW-000124 settled without a handover, when the policy runs, then the agency is not told anything.
- **Test approach:** acceptance from the Inbox and from settlement or write-off to the fake Collections gateway; duplicate recovery report test.
- **Risks and notes:** none.
- **Terms:** Collections Handover, Payment, Write-Off, Settled.
- **Out of scope:** agency fees.
- **Tracking:** Jira: – · OpenSpec: –

### S18: Account Owner disputes invoice lines, and reminders, the late fee, the direct debit and the handover pause

- **Release:** v1 · **Size:** M · **Depends on:** S5, S7, S12, S13, S14 · **Repos:** billing-service (Invoice Disputes, Invoice, Scheduler, Open Disputes projection, Billing API)
- **User story:** As an Account Owner, I want to dispute lines of an invoice, so that I am not chased while the bank checks them.
- **Changes:**
  - billing-service · Invoice Disputes module: Dispute Invoice Lines within 30 days of issue, lines and comment, one open at a time.
  - billing-service · Policy dispatcher and Invoice module: Pause Reminders And Late Fee, also holding collection and handover.
  - billing-service · Scheduler: collection, reminder, late fee and handover sweeps check for an open dispute at decision time.
  - billing-service · web API dispute; Open Disputes projection and admin list.
- **Contracts and data:** web API dispute lines; admin API open disputes; disputes table; Open Disputes table.
- **Acceptance criteria:**
  - **R33: A dispute can be opened only within 30 days of issue**
    - R33.E1: Given BW-000124 issued 1 Oct, when disputed on 31 Oct, then the dispute opens.
    - R33.E2: Given the same invoice, when disputed on 1 Nov, then it is refused.
  - **R34: A dispute names one or more lines of the invoice and carries a comment**
    - R34.E1: Given line "international transfers 6.00" and comment "we made 1 transfer, not 3", when disputed, then it opens and is listed in Open Disputes.
    - R34.E2: Given no line named or no comment, when disputed, then it is refused.
  - **R35: While a dispute is open, the invoice gets no reminder, no late fee, no direct debit collection and no handover to the Collections Agency**
    - R35.E1: Given BW-000140 not disputed and overdue on 20 Oct, when the steps run, then a late fee invoice is issued and a reminder sent on 23 Oct.
    - R35.E2: Given BW-000140 disputed on 18 Oct and still open on 20 Oct, when the steps run, then no late fee is applied and no reminder sent on 23 Oct.
    - R35.E3: Given BW-000124 with an active mandate, disputed on 5 Oct and open on 15 Oct, when the due-date sweep runs, then no collection is requested.
    - R35.E4: Given BW-000140 overdue on 20 Oct, disputed on 25 Oct and open on 19 Nov, when the handover sweep runs, then it is not handed over.
  - **R49: Only one dispute per invoice is open at a time, and another can be opened once it is resolved, within the 30 days**
    - R49.E1: Given the dispute on BW-000124's 6.00 line was rejected on 12 Oct, when a dispute on its plan fee line is opened on 20 Oct, then it opens.
    - R49.E2: Given the first dispute is still open on 8 Oct, when a second on the plan fee line is opened, then it is refused.
- **Test approach:** acceptance through the dispute endpoint, then each sweep with a fixed clock asserting nothing is sent or requested; a test that a sweep running just after the dispute opens still sees it.
- **Risks and notes:** the pause is eventually consistent; sweeps read the dispute state directly at decision time.
- **Terms:** Dispute, Reminder, Late Fee, Collections Handover, Direct Debit Mandate.
- **Out of scope:** resolution (S19, S20), escalation (S29).
- **Tracking:** Jira: – · OpenSpec: –

### S19: Billing Admin upholds a dispute: the customer is credited and reminders and the late fee resume for what remains

- **Release:** v1 · **Size:** M · **Depends on:** S16, S18 · **Repos:** billing-service (Invoice Disputes, Invoice, Policy dispatcher, Billing API)
- **User story:** As a Billing Admin, I want to uphold a dispute with a reason, so that the customer is credited and pays only what is still owed.
- **Changes:**
  - billing-service · Invoice Disputes module: Uphold Dispute once, with a reason.
  - billing-service · Policy dispatcher: the ordered upheld reaction (TD4): credit note for the disputed lines minus what was already credited, then Resume Reminders And Late Fee for what remains.
  - billing-service · admin API uphold.
- **Contracts and data:** admin API uphold dispute.
- **Acceptance criteria:**
  - **R36: Upholding a dispute issues a credit note for the disputed lines, minus what was already credited on them**
    - R36.E1: Given a dispute on the 6.00 international transfers line, when it is upheld, then a 6.00 credit note for that line is issued with the dispute as reason.
    - R36.E2: Given that line already credited 2.00 by Billing Admin, when upheld, then a 4.00 credit note is issued.
    - R36.E3: Given an upheld dispute, when its credit note is issued, then it covers no line that was not disputed.
  - **R37: A dispute is resolved once, upheld or rejected, with a reason**
    - R37.E1: Given the open dispute on BW-000124, when upheld on 12 Oct with reason "transfers counted twice", then it is resolved.
    - R37.E2: Given it is resolved, when Billing Admin rejects it on 13 Oct, then it is refused.
    - R37.E3: Given no reason, when Billing Admin upholds it, then it is refused.
  - **R50: After an upheld dispute, reminders and the late fee resume for what remains outstanding: a late fee that fell due during the pause is applied on it, and only the reminders still ahead are sent**
    - R50.E1: Given BW-000140 of 200.00 with a 50.00 line disputed on 18 Oct and overdue on 20 Oct during the pause, when upheld on 30 Oct, then a 50.00 credit note is issued, a 3.00 late fee invoice (2% of 150.00) on 30 Oct, and a reminder on 3 Nov.
    - R50.E2: Given that resolution, when sweeps run, then no reminder is sent for 23 Oct or 27 Oct.
    - R50.E3: Given the upheld lines cover all 41.14 of BW-000124, when upheld, then the invoice is settled and nothing resumes.
- **Test approach:** acceptance through the uphold endpoint asserting the credit note precedes the late fee amount; a redelivered Dispute Upheld test.
- **Risks and notes:** ordering per TD4.
- **Terms:** Dispute, Credit Note, Late Fee, Reminder, Outstanding Amount.
- **Out of scope:** late fee share credit (S28), held collection and handover on resolution (S20).
- **Tracking:** Jira: – · OpenSpec: –

### S27: Account Owner sees one status per invoice in the Invoice List

- **Release:** v1 · **Size:** S · **Depends on:** S6, S11, S15, S16, S17, S18 · **Repos:** billing-service (Invoice List projection)
- **User story:** As an Account Owner, I want one clear status per invoice, so that I see at a glance what needs action.
- **Changes:**
  - billing-service · Invoice List projection: status precedence disputed, overdue, issued; settled shows paid or credited by whichever cleared the last of the outstanding amount; written off.
- **Contracts and data:** web API invoice list status values.
- **Acceptance criteria:**
  - **R59: The Invoice List shows disputed before overdue, and overdue before issued**
    - R59.E1: Given BW-000140 overdue on 20 Oct and disputed on 25 Oct, when listed, then it shows disputed.
    - R59.E2: Given BW-000124 disputed on 5 Oct, rejected on 12 Oct and not yet due, when listed, then it shows issued.
    - R59.E3: Given BW-000140's dispute is open, when listed, then it does not show overdue.
  - **R60: A settled invoice shows paid when a payment cleared the last of its outstanding amount and credited when a credit note did, and a written-off invoice shows written off**
    - R60.E1: Given BW-000124 paid 41.14 in the app, when listed, then it shows paid.
    - R60.E2: Given BW-000124 with 20.00 paid on 5 Oct and a 21.14 credit note on 8 Oct, when listed, then it shows credited.
    - R60.E3: Given BW-000130 with a 21.14 credit note on 5 Oct and 20.00 paid on 8 Oct, when listed, then it shows paid.
    - R60.E4: Given BW-000124 paid in full, then credited 6.00 and refunded, when listed, then it stays paid.
    - R60.E5: Given BW-000140 written off on 25 Oct, when listed, then it does not show overdue.
- **Test approach:** acceptance through the invoice list endpoint over event sequences; unit tests on the status function.
- **Risks and notes:** none.
- **Terms:** Settled, Overdue, Dispute, Write-Off.
- **Out of scope:** filters on the list.
- **Tracking:** Jira: – · OpenSpec: –

### S28: Account Owner is credited the late fee share of an upheld dispute

- **Release:** v1 · **Size:** S · **Depends on:** S12, S19 · **Repos:** billing-service (Policy dispatcher, Invoice)
- **User story:** As an Account Owner, I want the late fee share of an upheld amount credited, so that I do not pay a late fee on charges that were wrong.
- **Changes:**
  - billing-service · Policy dispatcher: within the ordered upheld reaction (TD4), before resume, a credit note on the late fee invoice for the late fee share of the upheld amount, half up.
- **Contracts and data:** none new.
- **Acceptance criteria:**
  - **R61: When the late fee was charged before the dispute, its share of the upheld amount is credited on the late fee invoice, rounded to the cent half up**
    - R61.E1: Given BW-000140 with 200.00 outstanding and a 4.00 late fee on BW-000311 on 20 Oct, when a 50.00 line disputed on 25 Oct is upheld, then a 1.00 credit note is issued on BW-000311.
    - R61.E2: Given a 21.14 line upheld on the same invoice instead, when upheld, then a 0.42 credit note is issued on BW-000311.
    - R61.E3: Given no late fee was charged, when a dispute is upheld, then no credit note is issued on any late fee invoice.
- **Test approach:** acceptance through the uphold endpoint asserting both credit notes; unit test of the share calculation.
- **Risks and notes:** rounding half up is a modelling choice.
- **Terms:** Late Fee, Late Fee Invoice, Credit Note, Dispute.
- **Out of scope:** none.
- **Tracking:** Jira: – · OpenSpec: –

### S20: Billing Admin rejects a dispute, and reminders, the late fee, the direct debit and the handover resume, with a notice of the outcome

- **Release:** v1 · **Size:** M · **Depends on:** S7, S14, S18, S19 · **Repos:** billing-service (Invoice Disputes, Policy dispatcher, Direct Debit gateway, Collections gateway, Notification gateway, Billing API)
- **User story:** As a Billing Admin, I want to reject a dispute with a reason, so that the invoice is pursued again and the customer is told.
- **Changes:**
  - billing-service · Invoice Disputes module: Reject Dispute once, with a reason.
  - billing-service · Policy dispatcher: on rejection, and on upholding after the credit notes (TD4), resume reminders and the late fee, request the held collection when the due date has passed and the mandate is active, hand over a held invoice that reached 30 days overdue; Send Dispute Outcome Notice on both outcomes.
- **Contracts and data:** admin API reject dispute; notice kind dispute outcome.
- **Acceptance criteria:**
  - **R38: Rejecting a dispute resumes reminders and the late fee: a late fee that fell due during the pause is applied on rejection, and only the reminders still ahead are sent**
    - R38.E1: Given BW-000140 disputed on 18 Oct and overdue on 20 Oct, when rejected on 30 Oct, then a 4.00 late fee invoice is issued on 30 Oct and a reminder on 3 Nov.
    - R38.E2: Given that rejection, when sweeps run, then no reminder is sent for 23 Oct or 27 Oct.
    - R38.E3: Given disputed on 5 Oct, rejected on 12 Oct and still unpaid, when the sweeps run, then it becomes overdue on 20 Oct with a late fee invoice that day and a reminder on 23 Oct.
  - **R51: A direct debit collection held by an open dispute is requested when the dispute is resolved after the due date, if the mandate is active**
    - R51.E1: Given BW-000124 with an active mandate, disputed on 5 Oct, when rejected on 17 Oct, then a 41.14 collection is requested on 17 Oct.
    - R51.E2: Given rejected on 10 Oct, before the 15 Oct due date, when rejected, then no collection is requested on 10 Oct and it is collected on 15 Oct as usual.
  - **R52: The Account Owner gets a notice of each dispute's outcome, upheld or rejected**
    - R52.E1: Given BW-000124's dispute upheld on 12 Oct, when the policy runs, then a notice that it was upheld, quoting the credit note, is sent.
    - R52.E2: Given BW-000140's dispute rejected on 30 Oct, when the policy runs, then a notice that it was rejected is sent.
    - R52.E3: Given a dispute still open, when sweeps run, then no outcome notice is sent.
  - **R62: A handover held by an open dispute happens when the dispute is resolved, if the invoice reached 30 days overdue and an outstanding amount remains**
    - R62.E1: Given BW-000140 overdue on 20 Oct, disputed on 25 Oct, when rejected on 24 Nov with 200.00 outstanding, then it is handed to the Collections Agency on 24 Nov and the Account Owner told.
    - R62.E2: Given rejected on 10 Nov, before 30 days overdue, when rejected, then it is not handed over on 10 Nov and is handed over on 19 Nov if still outstanding.
- **Test approach:** acceptance through the reject endpoint with a fixed clock, asserting at the fake Direct Debit, Collections and Notification gateways; an uphold case confirms the resume steps run after the credit notes.
- **Risks and notes:** shares the ordered reaction with S19 and S28.
- **Terms:** Dispute, Late Fee, Reminder, Direct Debit Mandate, Collections Handover.
- **Out of scope:** escalation (S29).
- **Tracking:** Jira: – · OpenSpec: –

### S29: Finance Controller sees a dispute escalated after 10 business days unresolved

- **Release:** later · **Size:** S · **Depends on:** S18 · **Repos:** billing-service (Scheduler, Invoice Disputes, business-day calendar, Open Disputes projection)
- **User story:** As a Finance Controller, I want disputes left open for 10 business days escalated to me, so that none stays unresolved indefinitely.
- **Changes:**
  - billing-service · Scheduler: escalation sweep at 10 business days after the dispute opened, while still open.
  - billing-service · Invoice Disputes module: Escalate Dispute once, refused once resolved; the pause continues.
  - billing-service · business-day calendar per Product's answer to Q33; Open Disputes flags escalated disputes for the Finance Controller.
- **Contracts and data:** admin API open disputes gains the escalated flag; what the Finance Controller can then do waits for Q32.
- **Acceptance criteria:**
  - **R64: A dispute still open 10 business days after it was opened is escalated to the Finance Controller, once, and stays open with reminders, the late fee, the direct debit and the handover still paused**
    - R64.E1: Given BW-000124 disputed on Monday 5 Oct and still open on 19 Oct, when the sweep runs, then Dispute Escalated is recorded, it is flagged for the Finance Controller in Open Disputes and no collection is requested (19 Oct assumes Monday to Friday, pending Q33).
    - R64.E2: Given it was rejected on 16 Oct, when the sweep runs, then it is not escalated.
    - R64.E3: Given it is still open on 26 Oct, when the sweep runs again, then it is not escalated a second time.
- **Test approach:** acceptance from the sweep with a fixed clock; unit tests on the business-day calendar.
- **Risks and notes:** NOT READY: Product questions Q32 (what the Finance Controller does with an escalated dispute) and Q33 (which days are business days) are open.
- **Terms:** Dispute, Finance Controller.
- **Out of scope:** Finance Controller actions on an escalated dispute until Q32.
- **Tracking:** Jira: – · OpenSpec: –

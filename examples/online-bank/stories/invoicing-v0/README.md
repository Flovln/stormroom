# Monthly fee invoicing

Brightwater Bank issues one itemised invoice per business account and billing month, in place of the silent month-end fee deduction.

## Plan overview

**Why.** Brightwater Bank deducts business customers' monthly plan and usage fees silently at month end: customers cannot see what they pay for, finance cannot correct a mistake without manual bookkeeping, and invoice-based payment terms cannot be offered. A new billing service issues one itemised invoice per business account and billing month, and follows it through payment, late payment, collections, corrections and disputes. Goals: 95% of invoices issued within 2 hours of the billing run starting; invoices paid by the due date raised from 71% to 85%.

**Out of scope:** tax calculation and filing, price changes, currency conversion, setting up or cancelling direct debit mandates, chargebacks, and the web and admin screens (planned separately in the existing web app and admin console, against the APIs below).

### Decisions

- One service, billing-service, with one database for the whole billing domain; modules never write each other's tables, so it can be split later.
- Money is an integer of minor units with its currency; percentages and proration round half up at the cent, once, where the rule says.
- Aggregates are stored as current state; every change writes its domain events to a transactional outbox, and an append-only event log keeps every event for audit. Read models are projected from the outbox and lag by seconds.
- Every time-based step (run start, due-date collection, collection retry, overdue mark, reminders, handover, tax retries, unreported-collection chase, dispute escalation) is a periodic sweep that decides on state as of its scheduled instant, however late it runs.
- Each provider is reached over whatever transport it offers, behind one gateway; every inbound report goes through an inbox that de-duplicates by provider reference.
- billing-service exposes APIs only; screens are planned separately.
- One per-account enrolment flag, `monthly-invoicing`, in the bank's feature flag service decides who is invoiced; the legacy month-end deduction reads the same flag and skips those accounts, and a reconciliation alert flags any account charged by both.
- Invoice and credit note numbers are gapless: a counter row locked in the issuing transaction.
- A direct debit collection the provider has not reported is queried daily from 2 days after the request; operations are alerted after 5 days unreported.
- Accounts and late fees held for tax lines are retried with exponential backoff from 1 minute, capped at 15 minutes, until the Tax Service answers.
- An upheld dispute is one ordered reaction: credit the disputed lines and the late fee share first, then resume reminders, the late fee, a held collection and a held handover on what remains outstanding.

### Architecture

billing-service contains: Billing API (web endpoints for Account Owners, admin endpoints for Billing Admins and Finance Controllers); domain modules Billing Run, Account Billing, Invoice, Invoice Disputes and Incoming Bank Transfer; number sequences; a scheduler for deadline sweeps; a policy dispatcher relaying the outbox at least once, in order per aggregate; an inbox for provider reports; read model projections (Billing Run Progress, Invoice Detail, Invoice List, Invoice Search, Unmatched Bank Transfers, Overdue Invoices, Open Disputes); and one gateway per external system: account data, Usage Source, Tax Service, Direct Debit Provider, Payments System, Collections Agency, Notification Service, Document Service, feature flags.

### End-to-end flow

At 00:00 UTC on the 1st the scheduler starts the billing run for the month just ended. Each enrolled business account active that month is billed: plan, quota, prices and currency from account data, usage from the Usage Source, giving one line for the plan fee and one per kind of usage fee. Tax lines are requested from the Tax Service, then the invoice is issued with the next number, due 14 days later, and projected to the invoice list the Account Owner reads.

- Zero charge: the account is skipped and uses no number.
- Account data or usage unreadable: the account fails with its reason and can be retried.
- Tax Service unavailable: the account is held, retried automatically, and the run cannot complete while it is held.
- Retries, restarts and redelivered events never issue a second monthly invoice for the same account and month.

### Contracts and data

All external contracts are still to verify against the providers.

- New Billing web API (invoice list, detail, PDF, pay in app, dispute) and admin API (run progress, retries, restart, search, unmatched transfers, credit notes, disputes, overdue invoices, write-off), with role checks.
- Consumed: account data (source to confirm), Usage Source, Tax Service, Direct Debit Provider (mandate state, collection request, reports, status query), Payments System (in-app debit, incoming transfers, refunds), Collections Agency (handover, recovery, stop), Notification Service (seven notice kinds), Document Service (invoice PDF), identity provider, feature flag service.
- Stores: relational aggregate tables, the two counters, outbox and append-only event log, inbox, read model tables, scheduler checkpoints. Legal accounting retention assumed 10 years, to confirm.

### Non-functional requirements

- 95% of invoices issued within 2 hours of the run start; alert at 90 minutes.
- Each scheduled step fires within 15 minutes of its instant; a payment at 23:58 UTC on the last grace day is on time whatever the sweep lag.
- Exactly-once effects: one monthly invoice per account and month, one number per document, one late fee per invoice, one payment per report, one refund per overpayment or credit note.
- Rules spanning aggregates converge within 1 minute; numbers are never reused nor skipped.
- Account Owners see only their own business accounts' invoices; admin actions are role-checked; personal data masked in logs; invoices and credit notes are never edited or deleted.
- Pilot of 200 business accounts, then all; load test at full volume before general availability.

### Rollout

- The `monthly-invoicing` flag is off by default, per business account.
- First releases run on internal test accounts only, on real schedules, with notices routed internally. The pilot (200 business accounts, two billing cycles) starts once collections and disputes are in, then accounts are enrolled in batches by billing month.
- No migration: greenfield. Starting values of the invoice and credit note counters to confirm with Finance.
- Rollback: switching an account's flag off stops its next billing run; issued invoices stay valid and are corrected with credit notes. Code rollback is safe: state-stored aggregates, idempotent handlers.
- Monitoring: issue latency, failed and held accounts per run, outbox lag and dead letters, inbox duplicates, unreported collections, sweep lateness, undelivered notices, double-charge reconciliation.

### Risks

- A pilot account charged twice, by the legacy deduction and the invoice: mitigated by the shared flag and the reconciliation alert; a time-boxed check confirms the legacy side can read the flag before the pilot.
- Every external contract is unverified and account data has no named source: time-boxed technical checks (account data, usage and tax; Payments System; Direct Debit Provider; Collections Agency) precede the stories that need them.
- Gapless numbering serialises issue: load-tested in the first story against the 2-hour target.
- Disputes arrive late in the plan, so the pilot cannot start before them.
- Dispute escalation waits on Product: what the Finance Controller does with an escalated dispute, and which days count as business days.

### Delivery order

1. Issue and payment: monthly invoice (first story), zero-charge skip, prorated plan fee, invoice notice, invoice detail and PDF, run progress and completion, pay in app, failed and held accounts, direct debit on the due date, matched bank transfers, assigning unmatched transfers, direct debit retry, overpayment refund.
2. Late payment and corrections: overdue mark, invoice search, late fee invoice, reminders, credit notes, late fee held for tax, write-off, credit refund.
3. Collections and disputes, required before the pilot starts: collections handover, agency recovery and stop, dispute and pause, uphold, one status per invoice, late fee share credit, reject and resume.
4. Later: dispute escalation, once Product answers.

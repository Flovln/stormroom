# Jira drafts: Monthly fee invoicing

Container: BANK-1 · dry run, nothing created.

### S1: Account Owner sees the monthly invoice for the billing month that just ended

- **Summary:** Account Owner sees the monthly invoice for the billing month that just ended
- **Labels:** monthly-fee-invoicing, billing-service
- **Required fields:** to read from the project when publishing (dry run)

#### Description

**User story**

As an Account Owner, I want the monthly invoice for the billing month that just ended, so that I see what I am charged for.

**Context**

Brightwater Bank deducts business customers' monthly plan and usage fees silently at month end, so customers cannot see what they pay for. A new billing service issues one itemised invoice per business account and billing month. This story is the first end-to-end path: the monthly run starts, each enrolled account is billed, tax lines are added and the invoice is issued and listed. Release v0, size L.

**Changes**

- billing-service · Scheduler: monthly sweep at 00:00 UTC on the 1st that starts the billing run for the month just ended.
- billing-service · Billing Run module: Start Billing Run, one run per billing month; refuses a month not yet ended. Bills only accounts enrolled in monthly invoicing by the per-account `monthly-invoicing` flag in the bank's feature flag service (the legacy month-end deduction reads the same flag, so an enrolled account is never charged twice).
- billing-service · Account Billing module: Bill Account for each business account active in the month (plan fee line, card payments above quota line, international transfers line), then Request Tax Lines.
- billing-service · Invoice module: Issue Invoice with lines, tax lines, the next invoice number, a due date 14 days after issue and the account's currency; refuses a second monthly invoice for the same account and month.
- billing-service · Number sequences: gapless invoice counter, a counter row locked in the issuing transaction, so a number is used only if its invoice is issued.
- billing-service · Policy dispatcher and transactional outbox, gateways (account data, Usage Source, Tax Service, feature flags), Billing API invoice list, Invoice List projection.

**Contracts and data**

- New Billing web API: invoice list.
- Account data, Usage Source, Tax Service and feature flag queries (all to verify).
- Billing database tables for billing runs, account billings and invoices; invoice counter; outbox and append-only event log; Invoice List table.
- Money is stored as integer minor units with its currency.

**Acceptance criteria**

*The billing run starts at 00:00 UTC on the 1st and covers the calendar month that just ended*

- AC1: Given the clock reaches 00:00 UTC on 1 Oct 2026, when the scheduler fires, then a billing run starts for billing month September 2026.
- AC2: Given the date is 1 Oct 2026, when a run for October 2026 is started, then it is refused because October has not ended.

*Each business account active during the billing month gets one line for the plan fee and one per kind of usage fee: card payments above the plan's free quota, and international transfers*

- AC3: Given Harbour Bakery has plan fee 25.00, 100 free card payments, 130 card payments and 3 international transfers in September, when it is billed, then its lines are plan fee 25.00, card payments 30 × 0.10 = 3.00, international transfers 3 × 2.00 = 6.00.
- AC4: Given Fernhill Studio made 80 card payments with 100 free, when it is billed, then no card payment line is added.

*The invoice carries the tax lines returned by the Tax Service, added before issue, and billing calculates no tax*

- AC5: Given the Tax Service returns a 7.14 tax line for Harbour Bakery, when its invoice is issued, then it shows the 7.14 tax line as returned and totals 41.14.
- AC6: Given the Tax Service has not returned Harbour Bakery's tax lines, when the run proceeds, then no invoice is issued for Harbour Bakery.

*The invoice takes the next number of Brightwater's single sequence, a due date 14 days after issue, and the account's own currency*

- AC7: Given the last number is BW-000123, when Harbour Bakery, a EUR account, is invoiced on 1 Oct, then it is issued BW-000124 in EUR, due 15 Oct.
- AC8: Given BW-000124 went to Harbour Bakery, when Kestrel Logistics is invoiced next in the same run, then it gets BW-000125 and BW-000124 is never allocated twice.
- AC9: Given Thistle Joinery is a GBP account, when it is invoiced, then the invoice is in GBP with no conversion.

**Test approach**

- Acceptance from the Scheduler entry point with a fixed clock to the invoice list endpoint: real database, fake account data, Usage Source and Tax Service adapters behind their ports.
- Unit tests for charge lines and number allocation.
- Concurrency test: parallel issues never share or skip a number.
- Load test of issue throughput on the locked counter against the target of 95% of invoices issued within 2 hours of the run starting.
- Contract tests for each gateway once the provider contracts are confirmed.

**Risks and notes**

- Account data has no confirmed source. A 3-day investigation comes first: where active accounts, plans, prices, currency and opening and closing dates come from; the usage query shape; the tax lines request shape, limits and outage signal.
- Lays the outbox, dispatcher, scheduler and number sequence patterns that the later billing stories reuse.
- Gapless numbering serialises invoice issue on one counter row.

**Terms**

- Billing Run: the monthly process that starts on the first day of the month and invoices every business account active during the billing month that just ended.
- Billing Month: the calendar month, in UTC, whose fees one monthly invoice covers.
- Business Account: an account held by a customer that is charged a monthly plan fee and usage fees while it is active.
- Plan Fee: the fixed monthly fee of the account's plan.
- Usage Fee: a fee for use above what the plan includes: card payments above the plan's free quota, and international transfers.
- Tax Line: a tax amount returned by the Tax Service and shown on an invoice, added before issue. Billing calculates no tax.
- Invoice: a request for payment issued to one business account, for one billing month with one line per fee. It carries the tax lines returned by the Tax Service and is never edited once issued.
- Invoice Number: the identifier of an invoice, unique and sequential. Brightwater invoices from one legal entity, so all invoices share one sequence.
- Due Date: 14 days after the invoice is issued.

**Out of scope**

- Skipping accounts with nothing to charge.
- Prorating the plan fee for accounts opened or closed during the month.
- Run progress and run completion.
- Failed and held accounts, and billing them again.
- The invoice notice by email and in-app.
- The invoice PDF.
- The web and admin screens (planned separately in the existing web app and admin console).

**Depends on**

- None.

### S2: Billing Admin sees an account with nothing to charge skipped, with no invoice

- **Summary:** Billing Admin sees an account with nothing to charge skipped, with no invoice
- **Labels:** monthly-fee-invoicing, billing-service
- **Required fields:** to read from the project when publishing (dry run)

#### Description

**User story**

As a Billing Admin, I want accounts with nothing to charge skipped, so that no customer receives an empty invoice.

**Context**

A new billing service issues one itemised invoice per business account and billing month. An account whose fees total zero must not receive an empty invoice or use an invoice number. Release v0, size S.

**Changes**

- billing-service · Account Billing module: records Account Skipped For Zero Charge when the plan fee and usage fees total zero; no tax request, no invoice.
- billing-service · Billing Run Progress projection and admin API: lists skipped accounts.

**Contracts and data**

- New admin API: run progress, with the list of skipped accounts.
- Billing Run Progress table.

**Acceptance criteria**

*An account whose plan fee and usage fees total zero is skipped and gets no invoice*

- AC1: Given Fernhill Studio has plan fee 0.00 and no usage above its quota, when it is billed, then it is skipped, gets no invoice and uses no number.
- AC2: Given the same plan with 2 international transfers (4.00), when it is billed, then it is not skipped and is invoiced.

**Test approach**

- Acceptance from Bill Account through the run progress endpoint.
- Unit test of the zero-total rule in Account Billing.

**Risks and notes**

- None.

**Terms**

- Billing Run: the monthly process that starts on the first day of the month and invoices every business account active during the billing month that just ended.
- Plan Fee: the fixed monthly fee of the account's plan.
- Usage Fee: a fee for use above what the plan includes: card payments above the plan's free quota, and international transfers.

**Out of scope**

- Run completion.

**Depends on**

- Account Owner sees the monthly invoice for the billing month that just ended

### S3: Billing Admin follows a billing run until it completes

- **Summary:** Billing Admin follows a billing run until it completes
- **Labels:** monthly-fee-invoicing, billing-service
- **Required fields:** to read from the project when publishing (dry run)

#### Description

**User story**

As a Billing Admin, I want to follow a billing run until it completes, so that I know every account was dealt with.

**Context**

A new billing service issues one itemised invoice per business account and billing month, with a goal of 95% of invoices issued within 2 hours of the run starting. Billing Admins need to see how far a run has got and when every account has been dealt with. Release v0, size M.

**Changes**

- billing-service · Policy dispatcher: on Invoice Issued for a monthly invoice, Mark Account Invoiced; when every account the run covers is invoiced, skipped or failed, Complete Billing Run.
- billing-service · Billing Run Progress projection: invoiced, skipped and remaining counts.

**Contracts and data**

- Admin API run progress gains the counts and the run state.

**Acceptance criteria**

*Billing Run Progress shows the accounts invoiced, skipped and remaining*

- AC1: Given a run over 200 accounts with 190 invoiced and 6 skipped, when Billing Admin opens its progress, then it shows 190 invoiced, 6 skipped, 4 remaining.
- AC2: Given Harbour Bakery was invoiced BW-000124, when Billing Admin opens progress, then Harbour Bakery is not shown as remaining.

*The run completes only when every account it covers is invoiced, skipped or failed*

- AC3: Given one remaining account, when it is invoiced, then Billing Run Completed is recorded.
- AC4: Given 3 accounts still remaining, when progress is checked, then the run stays in progress.

*An account counts as invoiced once its monthly invoice is issued, and a late fee invoice never counts*

- AC5: Given BW-000124 is issued for Harbour Bakery, when the policy runs, then Account Invoiced is recorded for September.
- AC6: Given late fee invoice BW-000311 for Kestrel Logistics is issued during the run of 1 Oct, when the policy runs, then no account is marked invoiced and the run's counts do not change.

**Test approach**

- Acceptance from the run start to Billing Run Completed with a handful of accounts.
- A test that completion fires once when the last two accounts finish at the same time.

**Risks and notes**

- Completion is eventually consistent across Billing Run and Account Billing: progress lags by seconds.

**Terms**

- Billing Run: the monthly process that starts on the first day of the month and invoices every business account active during the billing month that just ended.
- Invoice: a request for payment issued to one business account: the monthly invoice, or the late fee invoice. It is never edited once issued.
- Late Fee Invoice: the invoice that carries the late fee of an overdue invoice, with its tax lines. It follows the normal invoice rules but never gets a late fee of its own.

**Out of scope**

- Failed and held accounts, and billing them again.

**Depends on**

- Account Owner sees the monthly invoice for the billing month that just ended
- Billing Admin sees an account with nothing to charge skipped, with no invoice

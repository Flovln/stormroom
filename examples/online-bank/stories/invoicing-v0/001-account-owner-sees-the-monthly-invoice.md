---
title: Account Owner sees the monthly invoice for the billing month that just ended
status: open
labels: [monthly-fee-invoicing, billing-service]
blocked_by: []
---

## User story

As an Account Owner, I want the monthly invoice for the billing month that just ended, so that I see what I am charged for.

## Context

Brightwater Bank deducts its business customers' monthly plan and usage fees silently at month end, so customers cannot see what they pay for. The new billing service issues one itemised invoice per business account and billing month. Goal: 95% of invoices issued within 2 hours of the billing run starting.

## Changes

billing-service (greenfield):

- **Scheduler:** monthly sweep at 00:00 UTC on the 1st that starts the billing run for the month just ended.
- **Billing Run module:** Start Billing Run, one run per billing month; refuses a month not yet ended; bills only accounts enrolled in monthly invoicing by the per-account enrolment flag in the bank's feature flag service.
- **Account Billing module:** Bill Account for each business account active in the month (plan fee line, card payments above the free quota line, international transfers line), then request the tax lines.
- **Invoice module:** Issue Invoice with its lines, tax lines, the next invoice number, a due date 14 days after issue and the account's currency; refuses a second monthly invoice for the same account and month.
- **Number sequences:** gapless invoice counter, a counter row locked in the issuing transaction.
- **Policy dispatcher and transactional outbox; gateways** for account data, Usage Source, Tax Service and feature flags; **Billing API** invoice list; **Invoice List projection**.

## Contracts and data

- New Billing web API: invoice list.
- Queries to account data, Usage Source, Tax Service and the feature flag service (each to verify).
- Billing database tables for billing runs, account billings and invoices; the invoice counter; the outbox and the append-only event log; the Invoice List table.

## Acceptance criteria

**The billing run starts at 00:00 UTC on the 1st and covers the calendar month that just ended**

- AC1: Given the clock reaches 00:00 UTC on 1 Oct 2026, when the scheduler fires, then a billing run starts for billing month September 2026.
- AC2: Given the date is 1 Oct 2026, when a run for October 2026 is started, then it is refused because October has not ended.

**Each business account active during the billing month gets one line for the plan fee and one per kind of usage fee: card payments above the plan's free quota, and international transfers**

- AC3: Given Harbour Bakery has plan fee 25.00, 100 free card payments, 130 card payments and 3 international transfers in September, when it is billed, then its lines are plan fee 25.00, card payments 30 × 0.10 = 3.00, international transfers 3 × 2.00 = 6.00.
- AC4: Given Fernhill Studio made 80 card payments with 100 free, when it is billed, then no card payment line is added.

**The invoice carries the tax lines returned by the Tax Service, added before issue, and billing calculates no tax**

- AC5: Given the Tax Service returns a 7.14 tax line for Harbour Bakery, when its invoice is issued, then it shows the 7.14 tax line as returned and totals 41.14.
- AC6: Given the Tax Service has not returned Harbour Bakery's tax lines, when the run proceeds, then no invoice is issued for Harbour Bakery.

**The invoice takes the next number of Brightwater's single sequence, a due date 14 days after issue, and the account's own currency**

- AC7: Given the last number is BW-000123, when Harbour Bakery, a EUR account, is invoiced on 1 Oct, then it is issued BW-000124 in EUR, due 15 Oct.
- AC8: Given BW-000124 went to Harbour Bakery, when Kestrel Logistics is invoiced next in the same run, then it gets BW-000125 and BW-000124 is never allocated twice.
- AC9: Given Thistle Joinery is a GBP account, when it is invoiced, then the invoice is in GBP with no conversion.

## Test approach

- Acceptance from the Scheduler entry point with a fixed clock to the invoice list endpoint, on a real database, with fake account data, Usage Source and Tax Service adapters behind their ports.
- Unit tests for the charge lines and the number allocation.
- A concurrency test proving that parallel issues never share or skip a number.
- Contract tests for each gateway once the providers are confirmed.

## Risks and notes

- Open: which system is the source of account data. A technical spike must confirm it before this story starts.
- First story of the service: it lays the outbox, dispatcher, scheduler and number sequence patterns that every later story reuses.

## Terms

- **Billing Run:** the monthly process that starts on the first day of the month and invoices every business account active during the billing month that just ended.
- **Billing Month:** the calendar month, in UTC, whose fees one monthly invoice covers.
- **Business Account:** an account held by a customer that is charged a monthly plan fee and usage fees while it is active.
- **Plan Fee:** the fixed monthly fee of the account's plan.
- **Usage Fee:** a fee for use above what the plan includes: card payments above the plan's free quota, and international transfers.
- **Tax Line:** a tax amount returned by the Tax Service and shown on an invoice, added before issue. Billing calculates no tax.
- **Invoice:** a request for payment issued to one business account, for one billing month with one line per fee. It carries the tax lines returned by the Tax Service and is never edited once issued.
- **Invoice Number:** the identifier of an invoice, unique and sequential. Brightwater invoices from one legal entity, so all invoices share one sequence.
- **Due Date:** 14 days after the invoice is issued.

## Out of scope

- Accounts with nothing to charge being skipped.
- Proration of the plan fee for accounts opened or closed during the month.
- Billing run progress and completion.
- Failed and held accounts, and their retries.
- The invoice issued notice, and the invoice PDF.

## Depends on

None.

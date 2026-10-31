---
title: Billing Admin follows a billing run until it completes
status: open
labels: [monthly-fee-invoicing, billing-service]
blocked_by: [invoicing-v0/001-account-owner-sees-the-monthly-invoice.md, invoicing-v0/002-billing-admin-sees-an-account-with.md]
---

## User story

As a Billing Admin, I want to follow a billing run until it completes, so that I know every account was dealt with.

## Context

Brightwater Bank is replacing its silent month-end fee deduction with one itemised invoice per business account and billing month. Goal: 95% of invoices issued within 2 hours of the billing run starting, so bank staff need to see the run's progress and know when it is complete.

## Changes

billing-service:

- **Policy dispatcher:** on Invoice Issued for a monthly invoice, Mark Account Invoiced; when every account the run covers is invoiced, skipped or failed, Complete Billing Run.
- **Billing Run Progress projection:** invoiced, skipped and remaining counts.

## Contracts and data

- Admin API billing run progress gains the counts and the run state.

## Acceptance criteria

**Billing Run Progress shows the accounts invoiced, skipped and remaining**

- AC1: Given a run over 200 accounts with 190 invoiced and 6 skipped, when Billing Admin opens its progress, then it shows 190 invoiced, 6 skipped, 4 remaining.
- AC2: Given Harbour Bakery was invoiced BW-000124, when Billing Admin opens progress, then Harbour Bakery is not shown as remaining.

**The run completes only when every account it covers is invoiced, skipped or failed**

- AC3: Given one remaining account, when it is invoiced, then Billing Run Completed is recorded.
- AC4: Given 3 accounts still remaining, when progress is checked, then the run stays in progress.

**An account counts as invoiced once its monthly invoice is issued, and a late fee invoice never counts**

- AC5: Given BW-000124 is issued for Harbour Bakery, when the policy runs, then Account Invoiced is recorded for September.
- AC6: Given late fee invoice BW-000311 for Kestrel Logistics is issued during the run of 1 Oct, when the policy runs, then no account is marked invoiced and the run's counts do not change.

## Test approach

- Acceptance from the run start to Billing Run Completed with a handful of accounts.
- A test that completion fires once when the last two accounts finish at the same time.

## Risks and notes

- Completion is eventually consistent across Billing Run and Account Billing.

## Terms

- **Billing Run:** the monthly process that starts on the first day of the month and invoices every business account active during the billing month that just ended.
- **Invoice:** a request for payment issued to one business account: the monthly invoice, for one billing month with one line per fee, or the late fee invoice. It is never edited once issued.
- **Late Fee Invoice:** the invoice that carries the late fee of an overdue invoice, with its tax lines. It follows the normal invoice rules but never gets a late fee of its own.

## Out of scope

- Failed and held accounts, and their retries.

## Depends on

- Account Owner sees the monthly invoice for the billing month that just ended
- Billing Admin sees an account with nothing to charge skipped, with no invoice

Blocked by: [Account Owner sees the monthly invoice for the billing month that just ended](001-account-owner-sees-the-monthly-invoice.md), [Billing Admin sees an account with nothing to charge skipped, with no invoice](002-billing-admin-sees-an-account-with.md)

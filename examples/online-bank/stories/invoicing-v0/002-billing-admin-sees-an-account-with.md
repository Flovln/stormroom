---
title: Billing Admin sees an account with nothing to charge skipped, with no invoice
status: open
labels: [monthly-fee-invoicing, billing-service]
blocked_by: [invoicing-v0/001-account-owner-sees-the-monthly-invoice.md]
---

## User story

As a Billing Admin, I want accounts with nothing to charge skipped, so that no customer receives an empty invoice.

## Context

Brightwater Bank is replacing its silent month-end fee deduction with one itemised invoice per business account and billing month. The monthly billing run must deal with every active account, including those whose fees total zero, without sending them an invoice.

## Changes

billing-service:

- **Account Billing module:** records Account Skipped For Zero Charge when the plan fee and usage fees total zero; no tax request, no invoice.
- **Billing Run Progress projection and admin API:** lists the skipped accounts.

## Contracts and data

- New admin API: billing run progress, with the list of skipped accounts.
- Billing Run Progress table.

## Acceptance criteria

**An account whose plan fee and usage fees total zero is skipped and gets no invoice**

- AC1: Given Fernhill Studio has plan fee 0.00 and no usage above its quota, when it is billed, then it is skipped, gets no invoice and uses no invoice number.
- AC2: Given the same plan with 2 international transfers (4.00), when it is billed, then it is not skipped and is invoiced.

## Test approach

- Acceptance from Bill Account through the run progress endpoint.
- Unit test of the zero-total rule in Account Billing.

## Risks and notes

None.

## Terms

- **Billing Run:** the monthly process that starts on the first day of the month and invoices every business account active during the billing month that just ended.
- **Plan Fee:** the fixed monthly fee of the account's plan.
- **Usage Fee:** a fee for use above what the plan includes: card payments above the plan's free quota, and international transfers.

## Out of scope

- Billing run completion.

## Depends on

- Account Owner sees the monthly invoice for the billing month that just ended

Blocked by: [Account Owner sees the monthly invoice for the billing month that just ended](001-account-owner-sees-the-monthly-invoice.md)

# PRD: Monthly fee invoicing for business accounts

Brightwater Bank is a fictional online bank. Nothing here describes a real company, product or customer.

- **Status:** Draft
- **Owner:** Product, Business Banking
- **Audience:** engineering, finance operations

## 1. Background

Brightwater Bank charges its business customers a monthly plan fee plus usage fees. Today the fees are deducted from the customer's account at month end and shown as a single line on the statement. Customers cannot see what they are charged for, finance cannot correct a mistake without manual bookkeeping, and customers on invoice-based payment terms (a requirement for most companies above 10 employees) cannot be served at all.

We will replace the silent deduction with a proper monthly invoice.

## 2. Goals

- Every active business account receives one invoice per billing month, with the charges itemised.
- Customers pay by direct debit or manually, and always know what is due and when.
- Finance can correct an invoice without editing it.
- Customers can contest a charge, and the bank keeps an auditable trail.

## 3. Non-goals

- Tax calculation and tax filing (the existing tax service adds tax lines; we only display them).
- Changing prices or pricing plans.
- Currency conversion: an account is invoiced in its own currency.
- The internal workings of the collections agency we hand overdue accounts to.

## 4. People and systems

| Who | Role |
|---|---|
| Account Owner | Customer representative who receives, pays and contests invoices |
| Billing Admin | Bank staff who monitor billing runs and issue corrections |
| Finance Controller | Bank staff who approve write-offs |
| Notification Service | Existing system that sends email and in-app messages |
| Direct Debit Provider | External provider that collects payments from a customer's other bank account |
| Document Service | Existing system that renders invoice PDFs |
| Collections Agency | External party that pursues long-overdue invoices |

## 5. Requirements

### 5.1 Billing run

1. On the first day of each month (UTC), the bank starts a billing run for the month that just ended.
2. For every active business account, the run adds up the monthly plan fee and the usage fees (card payments above the plan's free quota, international transfers).
3. An account with nothing to charge gets no invoice.
4. Billing Admin can see the progress of a run and which accounts it could not process.

### 5.2 Issuing an invoice

1. Each invoice has a number that is unique and sequential per legal entity, a due date 14 days after issue, and one line per fee.
2. Once issued, an invoice is never edited. Corrections are made with credit notes (see 5.5).
3. The Account Owner is notified by email and in the app when an invoice is issued, and can download it as a PDF.

### 5.3 Paying an invoice

1. If the customer has an active direct debit mandate, the invoice is collected automatically on its due date.
2. Otherwise the Account Owner pays from the app, from any Brightwater account or by bank transfer, quoting the invoice number.
3. A paid invoice shows the payment date and method. Paid invoices cannot be paid again.
4. Billing Admin can record a payment received by bank transfer that the system did not match automatically.

### 5.4 Late payment

1. An invoice that is not paid by its due date, plus a grace period, becomes overdue.
2. An overdue invoice receives a one-time late fee of 2% of the outstanding amount.
3. Reminders are sent 3, 7 and 14 days after the invoice becomes overdue.
4. An invoice overdue for 30 days is handed to the Collections Agency and the account owner is told.
5. Finance Controller can write off an invoice the bank decides not to pursue.

### 5.5 Corrections

1. Billing Admin can issue a credit note against an invoice, for the full amount or part of it, with a reason.
2. A credit note reduces what the customer owes. When the invoice is already paid, the credited amount is refunded to the customer's account.
3. A credit note is never edited or deleted.

### 5.6 Disputes

1. Within 30 days of issue, the Account Owner can dispute one or more lines of an invoice with a comment.
2. While a dispute is open, reminders and the late fee for that invoice are paused.
3. Billing Admin resolves a dispute. If it is upheld, a credit note is issued for the disputed lines. If it is rejected, reminders and the late fee resume.

### 5.7 History

1. The Account Owner can list all invoices of the account with their status (issued, paid, overdue, disputed, credited, written off).
2. Billing Admin can search invoices by number, account or status.

## 6. Success measures

- 95% of invoices are issued within 2 hours of the billing run starting.
- Share of invoices paid by the due date rises from the current 71% to 85% within three months.
- Fewer than 2% of invoices need a credit note.

## 7. Launch

Pilot with 200 business accounts for two billing cycles, behind a feature flag, then all accounts.

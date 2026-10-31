# Glossary

Source of truth for domain terms across all features. One heading per bounded context. Definitions say what a term IS, in one or two sentences, with no implementation detail. When several words exist for one concept, pick one and list the rest under _Avoid_.

## Billing

Charges business accounts for their plan and usage each month, and follows the resulting invoices through payment, late payment, corrections and disputes.

**Customer**:
The business that holds one or more business accounts and is charged for them. The Account Owner acts on its behalf.
_Source_: PRD §4 (monthly-fee-invoicing)

**Account Owner**:
The customer's representative who receives, pays and contests invoices.
_Avoid_: customer representative, user
_Source_: PRD §4 (monthly-fee-invoicing)

**Billing Admin**:
Bank staff who monitor billing runs, record unmatched payments, issue credit notes and resolve disputes.
_Source_: PRD §4, §5 (monthly-fee-invoicing)

**Finance Controller**:
Bank staff who approve write-offs and receive disputes left unresolved for 10 business days.
_Source_: PRD §4, D48 (monthly-fee-invoicing)

**Business Account**:
An account held by a customer that is charged a monthly plan fee and usage fees while it is active.
_Source_: PRD §5.1.2 (monthly-fee-invoicing)

**Billing Month**:
The calendar month, in UTC, whose fees one monthly invoice covers.
_Avoid_: billing period, billing cycle
_Source_: PRD §2, §5.1.1, D17 (monthly-fee-invoicing)

**Billing Run**:
The monthly process that starts on the first day of the month and invoices every business account active during the billing month that just ended. Billing Admin can restart a completed run for any past billing month, and accounts already invoiced or skipped are left alone.
_Source_: PRD §5.1, D8, D20, D31 (monthly-fee-invoicing)

**Held For Tax Lines**:
The state of an account, or of a late fee, waiting for the Tax Service to return its tax lines. It is not processed and is retried until the Tax Service answers.
_Source_: D9, D16, D25, D28 (monthly-fee-invoicing)

**Invoice**:
A request for payment issued to one business account: either the monthly invoice, for one billing month with one line per fee, or the late fee invoice, for the late fee of an overdue invoice. It carries the tax lines returned by the Tax Service. Once issued it is never edited.
_Avoid_: bill, month-end deduction
_Source_: PRD §5.2, D5, D17, D25 (monthly-fee-invoicing)

**Late Fee Invoice**:
The invoice that carries the late fee of an overdue invoice, with its tax lines. It follows the normal invoice rules but never gets a late fee of its own.
_Source_: D5, D14, D17, D25 (monthly-fee-invoicing)

**Invoice Line**:
One charge on an invoice: the plan fee, one kind of usage fee, or the late fee. Tax lines are listed apart.
_Source_: PRD §5.2.1, D5, D17 (monthly-fee-invoicing)

**Tax Line**:
A tax amount returned by the Tax Service and shown on an invoice, added before the invoice is issued. Billing calculates no tax.
_Source_: PRD §3, D9, D25 (monthly-fee-invoicing)

**Plan Fee**:
The fixed monthly fee of the account's plan. For an account opened or closed during the billing month, it is prorated by the days the account was active, the opening and closing days included.
_Source_: PRD §1, §5.1.2, D20, D45 (monthly-fee-invoicing)

**Usage Fee**:
A fee for use above what the plan includes: card payments above the plan's free quota, and international transfers.
_Source_: PRD §5.1.2 (monthly-fee-invoicing)

**Invoice Number**:
The identifier of an invoice, unique and sequential per legal entity. Brightwater invoices all business accounts from one legal entity, so all invoices share one sequence.
_Source_: PRD §5.2.1, D15 (monthly-fee-invoicing)

**Due Date**:
The date by which an invoice must be paid: 14 days after it is issued.
_Source_: PRD §5.2.1 (monthly-fee-invoicing)

**Direct Debit Mandate**:
The authorisation, held with the Direct Debit Provider, that lets the bank collect an invoice automatically from the customer's other bank account on the due date. Each business account has its own mandate, and only an active mandate triggers automatic collection.
_Source_: PRD §4, §5.3.1, D11, D50 (monthly-fee-invoicing)

**Grace Period**:
The 5 days after the due date before an unpaid invoice becomes overdue.
_Source_: PRD §5.4.1, D4 (monthly-fee-invoicing)

**Overdue**:
The state of an invoice not paid by 23:59 UTC on the last day of the grace period. While a direct debit collection is requested and not yet reported, the invoice does not become overdue.
_Source_: PRD §5.4.1, D47, D49 (monthly-fee-invoicing)

**Outstanding Amount**:
What the customer still owes on an invoice. Each payment and each credit note reduces it until it reaches zero.
_Source_: PRD §5.4.2, D6, D13 (monthly-fee-invoicing)

**Settled**:
The state of an invoice whose outstanding amount has reached zero, by payments, credit notes or both. A settled invoice shows as paid when a payment cleared the last of its outstanding amount, and as credited when a credit note did.
_Source_: D41, D44 (monthly-fee-invoicing)

**Payment**:
An amount received against one invoice, by direct debit, from a Brightwater account in the app, by bank transfer, or recovered by the Collections Agency. An invoice can be paid in several payments, and a payment received when nothing is outstanding is still recorded, then refunded.
_Source_: PRD §5.3, D6, D29, D42 (monthly-fee-invoicing)

**Unmatched Bank Transfer**:
An incoming bank transfer that quotes no existing invoice number. It stays listed until Billing Admin assigns it to one invoice.
_Source_: PRD §5.3.4, D33 (monthly-fee-invoicing)

**Overpayment**:
The part of a payment above the outstanding amount of its invoice, or all of it when nothing is outstanding. It is refunded to the invoiced business account.
_Source_: D12, D29, D38 (monthly-fee-invoicing)

**Refund**:
Money paid back to the invoiced business account: an overpayment, or the part of a credit note above the outstanding amount.
_Avoid_: refunded to the customer's account
_Source_: PRD §5.5.2, D12, D13, D38 (monthly-fee-invoicing)

**Late Fee**:
The one-time fee of 2% of the outstanding amount, rounded to the cent half up, charged when an invoice becomes overdue, on a separate late fee invoice. A late fee invoice never gets a late fee of its own.
_Source_: PRD §5.4.2, D5, D14, D40 (monthly-fee-invoicing)

**Reminder**:
A message to the Account Owner sent 3, 7 and 14 days after an invoice becomes overdue.
_Source_: PRD §5.4.3 (monthly-fee-invoicing)

**Collections Handover**:
Passing an invoice that has been overdue for 30 days to the Collections Agency, and telling the Account Owner. An open dispute holds it until the dispute is resolved.
_Source_: PRD §5.4.4, D43 (monthly-fee-invoicing)

**Write-Off**:
The Finance Controller's decision not to pursue an overdue invoice any further.
_Source_: PRD §5.4.5, D46 (monthly-fee-invoicing)

**Credit Note**:
A document that reduces what the customer owes on an invoice, in full or in part, with a reason. It clears the outstanding amount first, and any rest is refunded to the invoiced business account. It is never edited or deleted.
_Avoid_: correction
_Source_: PRD §5.5, D13, D38 (monthly-fee-invoicing)

**Credit Note Number**:
The identifier of a credit note, unique and sequential in its own sequence, separate from invoice numbers.
_Source_: D27 (monthly-fee-invoicing)

**Dispute**:
An Account Owner's contest of one or more lines of an invoice, with a comment, within 30 days of issue. At most one dispute per invoice is open at a time. While it is open, reminders, the late fee, direct debit collection and the collections handover for that invoice are paused. A dispute still open 10 business days after it was opened is escalated to the Finance Controller.
_Source_: PRD §5.6, D23, D24, D43, D48 (monthly-fee-invoicing)

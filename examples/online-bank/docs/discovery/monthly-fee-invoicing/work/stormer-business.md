# Stormer: business lens

| Event | Actor or trigger | Note | PRD ref |
|---|---|---|---|
| Billing Run Started | Time: 1st of month, UTC | For the month that just ended | §5.1.1 |
| Billing Run Completed | Billing run | Implied by "progress of a run"; end state not stated | §5.1.4 |
| Billing Run Progress Viewed | Billing Admin | Read side, not a fact; candidate read model | §5.1.4 |
| Account Selected For Billing | Billing run | Only active business accounts | §5.1.2 |
| Plan Fee Charged | Billing run | Monthly plan fee | §5.1.2 |
| Usage Fee Charged (card payments above free quota) | Billing run | Quota comes from the plan | §5.1.2 |
| Usage Fee Charged (international transfers) | Billing run | Own fee type | §5.1.2 |
| Tax Lines Added | Tax Service (existing) | We only display them | §3 |
| Account Skipped, Nothing To Charge | Billing run | No invoice created | §5.1.3 |
| Account Could Not Be Processed | Billing run | Shown to Billing Admin | §5.1.4 |
| Invoice Number Allocated | Billing run | Unique, sequential per legal entity | §5.2.1 |
| Invoice Issued | Billing run | Due date = issue + 14 days, one line per fee; never edited | §5.2.1, §5.2.2 |
| Invoice Notified To Account Owner (email) | Notification Service | Whenever Invoice Issued | §5.2.3 |
| Invoice Notified To Account Owner (in-app) | Notification Service | Whenever Invoice Issued | §5.2.3 |
| Invoice PDF Rendered | Document Service | Trigger not stated | §4, §5.2.3 |
| Invoice PDF Downloaded | Account Owner | | §5.2.3 |
| Direct Debit Mandate Activated | Account Owner / Direct Debit Provider | Not described in PRD, but drives payment path | §5.3.1 |
| Direct Debit Mandate Cancelled | Account Owner / Direct Debit Provider | Implied by "active" mandate | §5.3.1 |
| Direct Debit Collection Requested | Time: due date | Automatic, on the due date | §5.3.1 |
| Direct Debit Collected | Direct Debit Provider | Success path | §5.3.1 |
| Direct Debit Collection Failed | Direct Debit Provider | Failure not mentioned in PRD | §5.3.1 |
| Invoice Paid In App | Account Owner | From the app | §5.3.2 |
| Invoice Paid From Other Brightwater Account | Account Owner | Internal transfer | §5.3.2 |
| Bank Transfer Received With Invoice Number | Bank / payer | Matched automatically via quoted number | §5.3.2 |
| Bank Transfer Not Matched | Payment matching | Goes to manual reconciliation | §5.3.4 |
| Payment Recorded Manually | Billing Admin | Unmatched bank transfer | §5.3.4 |
| Invoice Marked Paid (date and method) | Payment | Cannot be paid again | §5.3.3 |
| Duplicate Payment Rejected | Payment | "Paid invoices cannot be paid again"; what about money already received? | §5.3.3 |
| Invoice Became Overdue | Time: due date + grace period | Grace length not stated | §5.4.1 |
| Late Fee Applied | Policy on Invoice Became Overdue | One-time, 2% of outstanding amount | §5.4.2 |
| Overdue Reminder Sent (day 3) | Time: 3 days after overdue | | §5.4.3 |
| Overdue Reminder Sent (day 7) | Time: 7 days after overdue | | §5.4.3 |
| Overdue Reminder Sent (day 14) | Time: 14 days after overdue | | §5.4.3 |
| Invoice Handed To Collections Agency | Time: 30 days overdue | Account Owner is told | §5.4.4 |
| Account Owner Told Of Collections Handover | Notification Service | | §5.4.4 |
| Invoice Written Off | Finance Controller | Bank decides not to pursue | §5.4.5 |
| Credit Note Issued (full) | Billing Admin | With reason; never edited or deleted | §5.5.1, §5.5.3 |
| Credit Note Issued (partial) | Billing Admin | With reason | §5.5.1 |
| Amount Owed Reduced | Credit note | Outstanding amount decreases | §5.5.2 |
| Credit Refunded To Customer Account | Credit note on paid invoice | Refund of credited amount | §5.5.2 |
| Invoice Disputed | Account Owner | Within 30 days of issue, lines plus comment | §5.6.1 |
| Reminders And Late Fee Paused | Dispute opened | | §5.6.2 |
| Dispute Upheld | Billing Admin | Leads to credit note on disputed lines | §5.6.3 |
| Dispute Rejected | Billing Admin | Reminders and late fee resume | §5.6.3 |
| Reminders And Late Fee Resumed | Dispute rejected | | §5.6.3 |
| Invoices Listed By Account Owner | Account Owner | Statuses: issued, paid, overdue, disputed, credited, written off | §5.7.1 |
| Invoices Searched By Billing Admin | Billing Admin | By number, account, status | §5.7.2 |
| Pilot Cohort Enabled (200 accounts, feature flag) | Product / operations | Launch fact | §7 |

## Questions

- Q: How long is the grace period before an invoice becomes overdue? (§5.4.1)
- Q: Is the late fee computed on the outstanding amount at the moment of overdue, or does it follow later credit notes or partial payments? (§5.4.2)
- Q: Are partial payments allowed? "Outstanding amount" suggests so, but §5.3.3 only knows paid or not paid. (§5.3.3, §5.4.2)
- Q: Is the late fee a line on the same invoice (contradicts "never edited"), a separate invoice, or a debit note? (§5.2.2, §5.4.2)
- Q: When does the 30 days of overdue start (overdue date or due date), and does the day-3, 7, 14 counter stop at handover? (§5.4.3, §5.4.4)
- Q: When a collections-handed invoice is paid, credited or written off, who tells the Collections Agency? (§5.4.4, §3)
- Q: Can a write-off be reversed? Does a payment after write-off count? Is a Finance Controller write-off partial or total? (§5.4.5)
- Q: Can a credit note exceed the outstanding amount, or a late fee already applied, or cover tax lines? Is the late fee creditable? (§5.5)
- Q: Where is the refund sent when the credited invoice was paid by bank transfer from an external account? "Customer's account" is ambiguous. (§5.5.2)
- Q: Does a credit note on an unpaid invoice cancel automatic direct debit collection or reduce the collected amount? (§5.3.1, §5.5.2)
- Q: What happens to a direct debit collection that fails (insufficient funds, mandate revoked)? Retry, fall back to manual, or overdue as usual? (§5.3.1)
- Q: Who sets up and cancels the direct debit mandate? Is it in scope or an existing capability? (§5.3.1)
- Q: What if the mandate becomes active or is cancelled between issue and due date? Which state counts, and at which moment? (§5.3.1)
- Q: Is the 30-day dispute window counted from issue date, and can a dispute be opened on a paid, credited, overdue or written-off invoice? (§5.6.1)
- Q: Can there be several disputes on the same invoice, and can disputed lines be disputed again after rejection? (§5.6)
- Q: What if a dispute is open when the invoice reaches 30 days overdue? Does the pause also stop the handover to collections? (§5.4.4, §5.6.2)
- Q: When a dispute is paused, does the due date and overdue clock stop, or only reminders and the late fee? Is the late fee applied retroactively on rejection? (§5.6.2, §5.6.3)
- Q: Is a dispute partially upheld (some lines)? PRD says "disputed lines", but can the Billing Admin credit only part of a line? (§5.6.3)
- Q: Who is the Account Owner when an account has several owners or the owner changes? Who may dispute and pay? (§4)
- Q: What is a "legal entity" for the invoice number sequence: the bank's entity per country, or the customer's? Is the numbering gapless, including when a run fails mid-way? (§5.2.1)
- Q: What is an "active" business account (suspended, closing, opened mid-month)? Is the plan fee prorated for part months? (§5.1.2)
- Q: What if an account is closed after the month ended but before the run, or has an open balance? (§5.1)
- Q: Are usage fees charged in arrears only for the ended month, or can late-posted usage show up in the following month? (§5.1.2)
- Q: Can a Billing Admin re-run the billing run, or re-run one account that failed? What prevents double invoicing of the same month? (§5.1.4)
- Q: Who deals with accounts the run could not process (fix, retry, skip)? What are the reasons? (§5.1.4)
- Q: What is the Account Owner told when the account has nothing to charge (nothing, a zero statement)? (§5.1.3)
- Q: Currency: what if a plan fee is defined in a currency other than the account's? (§3)
- Q: Tax: when does the tax service add its lines (before issue, as part of the run)? What if it is down? (§3, §5.2)
- Q: Who corrects a credit note issued by mistake, given it is never edited or deleted? Is a debit note or re-invoice needed? (§5.5.3)
- Q: Does a credit note need a second approval above a threshold (as the write-off does)? (§5.5.1, §5.4.5)
- Q: Is the pilot (200 accounts) chosen by whom, and are other accounts still silently deducted during the pilot? How does the old deduction stop for the pilot accounts? (§7, §1)
- Q: Statement line: does the old single-line month-end deduction go away entirely, and is money still deducted from the account for invoices paid by app? (§1)
- Q: Which events must be kept as an audit trail and for how long, and who can see them? (§2)
- Q: Where do notifications go when email fails or the owner has no app access? Is there a record of delivery? (§5.2.3)
- Q: Is the PDF generated at issue and stored, or rendered on demand? Must a re-download be identical to the original? (§5.2.3)
- Q: Time zone for due date and overdue counting: UTC, or the customer's? (§5.1.1, §5.2.1)
- Q: Success measure "issued within 2 hours": is partial completion of the run an accepted state for 5% of invoices? (§6)

# Stormer edge: monthly fee invoicing

| Event | Actor or trigger | Note | PRD ref |
|---|---|---|---|
| Billing Run Started | Time: 1st of month 00:00 UTC | Scheduler fires for the month that ended | 5.1.1 |
| Billing Run Start Duplicated | Scheduler fires twice (retry, two instances) | Must not create a second run for the same month | 5.1.1 |
| Billing Run Missed | Scheduler down at 1st 00:00 | No run started, nobody notices until Billing Admin looks | 5.1.1 |
| Billing Run Started Manually | Billing Admin | Re-run after a missed or failed run, unclear if allowed | 5.1.1, 5.1.4 |
| Billing Period Closed | Month end UTC | Usage after close but before run, or late-arriving usage records | 5.1.1, 5.1.2 |
| Usage Fees Computed | Billing run | Card usage above quota, international transfers; usage source unspecified | 5.1.2 |
| Usage Data Unavailable | Usage source fails or is incomplete | Account cannot be charged correctly, must not be invoiced with partial usage | 5.1.2 |
| Account Charges Totalled | Billing run | Plan fee plus usage fees per account | 5.1.2 |
| Account Skipped For Zero Charge | Billing run | No invoice when nothing to charge | 5.1.3 |
| Account Skipped As Inactive | Billing run | Account closed or suspended mid-month, partial month fee? | 5.1.2 |
| Account Billing Failed | Billing run | Appears in Billing Admin list of unprocessed accounts | 5.1.4 |
| Account Billing Retried | Billing Admin or policy | Retry of a failed account, must not double-invoice | 5.1.4 |
| Billing Run Progress Updated | Billing run | Counts processed, failed, remaining | 5.1.4 |
| Billing Run Completed | Billing run | Completed with failures vs fully completed | 5.1.4 |
| Billing Run Overran Target | Time: 2 hours after start | 95% of invoices must be issued within 2 hours, alert if not | 6 |
| Account Billed Twice For Same Month | Retry or duplicate run | Guard: one invoice per account per billing month | 2, 5.1 |
| Invoice Number Assigned | Invoice issuance | Sequential per legal entity, gaps and concurrency under parallel run | 5.2.1 |
| Invoice Number Gap Detected | Failed issuance after number taken | Sequential numbering vs rollback, audit concern | 5.2.1 |
| Invoice Issued | Billing run | Pivotal. Due date 14 days after issue, line per fee | 5.2.1 |
| Invoice Tax Lines Added | Tax service | Tax service unavailable or slow, issue without tax is wrong | 3, 5.2.1 |
| Invoice Issuance Blocked By Tax Service | Tax service failure | Hold account until tax lines available | 3 |
| Invoice Due Date Set | Invoice Issued | 14 days: calendar, UTC, weekend and holiday shift? | 5.2.1 |
| Invoice PDF Rendered | Document Service | Async; failure leaves invoice issued without PDF | 5.2.3 |
| Invoice PDF Rendering Failed | Document Service down | Retry, customer clicks download before it exists | 5.2.3 |
| Invoice Notice Sent | Notification Service | Email plus in-app on issue | 5.2.3 |
| Invoice Notice Failed | Notification Service down or bounced email | Customer unaware of due date, does the clock still run? | 5.2.3 |
| Invoice Notice Sent Twice | Event redelivered | Duplicate email to the customer | 5.2.3 |
| Invoice Downloaded | Account Owner | Access check: owner of the right account only | 5.2.3 |
| Invoice Access Denied | Account Owner of another account or removed user | Wrong tenant or role, former owner after ownership change | 4, 5.2.3 |
| Direct Debit Mandate Revoked Before Due Date | Customer or Direct Debit Provider | Invoice planned for auto-collection now needs manual payment | 5.3.1 |
| Direct Debit Collection Requested | Time: due date | Sent to Direct Debit Provider on due date | 5.3.1 |
| Direct Debit Collection Requested Twice | Retry, duplicate job | Customer double-charged | 5.3.1, 5.3.3 |
| Direct Debit Collection Confirmed | Direct Debit Provider | Settlement is delayed after the request, status in between | 5.3.1 |
| Direct Debit Collection Failed | Direct Debit Provider | Insufficient funds, closed account, invalid mandate; retry policy? | 5.3.1 |
| Direct Debit Collection Charged Back | Customer bank via Direct Debit Provider | Payment reversed after Invoice Paid | 5.3.3 |
| Direct Debit Provider Unavailable | Provider outage on due date | Collection missed, invoice would turn overdue and take a late fee through no fault of the customer | 5.3.1, 5.4.2 |
| Invoice Paid From App | Account Owner | Pays from a Brightwater account, insufficient funds or wrong account | 5.3.2 |
| Invoice Payment Declined | Account | Insufficient funds, frozen account | 5.3.2 |
| Invoice Paid By Bank Transfer | Incoming transfer matched | Reference with invoice number | 5.3.2 |
| Bank Transfer Unmatched | Incoming transfer | Missing or mistyped reference, goes to Billing Admin | 5.3.4 |
| Bank Transfer Recorded Manually | Billing Admin | Manual match, wrong invoice picked, who reviews? | 5.3.4 |
| Payment Amount Mismatched | Customer | Underpayment, overpayment, partial payments not addressed | 5.3.2 |
| Invoice Paid Twice Attempted | Customer double-click, transfer plus debit | Rejected since paid invoices cannot be paid again, but money already moved | 5.3.3 |
| Duplicate Payment Refunded | System or Billing Admin | Money received for already-paid invoice | 5.3.3 |
| Invoice Paid | Payment received | Records date and method | 5.3.3 |
| Payment Received After Overdue | Customer | Late fee already applied, is it kept? | 5.4.2, 5.3 |
| Payment Received After Collections Handover | Customer | Collections Agency must be told to stop | 5.4.4 |
| Invoice Overdue Grace Period Elapsed | Time: due date plus grace | Grace period length not given | 5.4.1 |
| Invoice Became Overdue | Time | Pivotal. Skipped if dispute open or payment in flight | 5.4.1 |
| Late Fee Applied | Policy on overdue | One-time 2% of outstanding amount, new line or new invoice? | 5.4.2 |
| Late Fee Applied Twice | Redelivery | Must be applied only once | 5.4.2 |
| Late Fee Calculated On Credited Amount | Credit note before overdue | Base is outstanding amount at which moment | 5.4.2, 5.5.2 |
| Late Fee Paused | Dispute opened | Resumes if dispute rejected | 5.6.2 |
| Reminder Sent | Time: 3, 7, 14 days after overdue | Skipped if paid, disputed or written off between schedule and send | 5.4.3 |
| Reminder Suppressed | Dispute open or invoice paid | Reminder due while paused | 5.4.3, 5.6.2 |
| Reminders Resumed After Rejected Dispute | Billing Admin | Missed reminders sent late all at once, or recomputed? | 5.6.3 |
| Invoice Handed To Collections | Time: 30 days overdue | Collections Agency unavailable or rejects the file | 5.4.4 |
| Handover To Collections Failed | Collections Agency | Retry, handover idempotent? | 5.4.4 |
| Account Owner Informed Of Collections Handover | Notification Service | Delivery failure, dispute or credit after handover | 5.4.4 |
| Invoice Written Off | Finance Controller | Role check, amount threshold, status allowed (overdue only?) | 5.4.5 |
| Write-Off Attempted By Wrong Role | Billing Admin | Permission denied | 4, 5.4.5 |
| Write-Off Of Paid Invoice Rejected | Finance Controller | Invariant on status | 5.4.5 |
| Credit Note Issued | Billing Admin | Pivotal. Full or partial, reason required | 5.5.1 |
| Credit Note Exceeded Invoice Amount Rejected | Billing Admin | Cumulative credit notes over invoice total | 5.5.1 |
| Credit Note Issued On Written-Off Invoice | Billing Admin | Allowed? Collections told? | 5.5.1, 5.4.5 |
| Credit Note Issued On Unissued Or Missing Invoice | Billing Admin | Wrong account or invoice number typed | 5.5.1 |
| Credit Note Number Assigned | Credit note issuance | Own sequence or shared with invoices? | 5.5, 5.2.1 |
| Outstanding Amount Reduced | Credit note | Already scheduled direct debit amount must change | 5.5.2, 5.3.1 |
| Direct Debit Amount Adjusted | Credit note before collection | Credit lands after collection request was sent | 5.5.2 |
| Credit Refunded To Customer Account | Credit note on paid invoice | Account closed, frozen or in another currency | 5.5.2 |
| Credit Refund Failed | Payments system | Retry, manual handling | 5.5.2 |
| Credit Note Edit Rejected | Billing Admin | Immutability invariant | 5.5.3 |
| Invoice Edit Rejected | Billing Admin or system | Immutability invariant | 5.2.2 |
| Invoice Disputed | Account Owner | Within 30 days of issue, lines plus comment | 5.6.1 |
| Dispute Rejected As Out Of Window | Account Owner | 30 days boundary, UTC timezone, issue date vs notice date | 5.6.1 |
| Dispute Opened On Paid Invoice | Account Owner | Allowed? Refund path | 5.6.1 |
| Dispute Opened On Written-Off Or Collections Invoice | Account Owner | Allowed? Collections told? | 5.6.1, 5.4.4 |
| Dispute Opened On Already Credited Lines | Account Owner | Lines already credited | 5.6.1 |
| Second Dispute On Same Lines Rejected | Account Owner | Multiple disputes per invoice, overlapping lines | 5.6.1 |
| Dispute Opened After Overdue Clock Running | Account Owner | Late fee already applied, is it reversed? | 5.6.2, 5.4.2 |
| Dispute Opened After Collections Handover | Account Owner | Collections must pause | 5.4.4, 5.6.2 |
| Dispute Opened By Non-Owner | Other user | Role check | 4, 5.6.1 |
| Dispute Left Unresolved | Time | No deadline or SLA for Billing Admin, the invoice stays paused forever | 5.6.3 |
| Dispute Resolved As Upheld | Billing Admin | Credit note for disputed lines | 5.6.3 |
| Dispute Resolved As Rejected | Billing Admin | Reminders and late fee resume | 5.6.3 |
| Dispute Resolved By Same Admin Who Issued Charge | Billing Admin | Four-eyes not mentioned | 5.6.3 |
| Dispute Resolution Notified | Notification Service | Not stated in PRD that customer is told | 5.6.3 |
| Invoice Status Listed | Account Owner | Status derived with several flags at once, such as disputed and overdue | 5.7.1 |
| Invoice Search Executed | Billing Admin | Search across accounts, access control and audit | 5.7.2 |
| Pilot Account Billed | Feature flag | 200 accounts, other accounts still on silent deduction, risk of both | 7 |
| Pilot Account Charged Via Legacy Deduction | Legacy month-end job | Double charge if both systems run for pilot account | 1, 7 |
| Feature Flag Switched During Billing Run | Operator | Account membership changes mid-run | 7 |

## Questions

- What is the grace period length in 5.4.1, and does it count calendar days?
- Is the 14-day due date computed in UTC, and does a weekend or bank holiday shift it?
- Which time zone applies to the 30-day dispute window, and does it start at issue or at notification delivery?
- Is the late fee a new invoice line, a separate document, or an adjustment? Is it itself disputable?
- Is the 2% late fee based on the outstanding amount at overdue time, and does it change after credit notes?
- If a dispute opens after the late fee was applied, is the fee reversed?
- Does a dispute pause the overdue clock for the 30-day collections handover as well?
- What happens to Collections Agency handover when a dispute or credit note arrives afterwards?
- What is the direct debit retry policy after failure, and does a failed debit make the invoice overdue immediately at the grace expiry?
- If the Direct Debit Provider is down on the due date, is the late fee waived?
- Can the customer revoke the mandate after the invoice was issued but before collection?
- Are partial payments allowed? How are underpayments and overpayments handled?
- What happens to a bank transfer without a recognisable reference, and who owns the unmatched list?
- Chargeback after Invoice Paid: does the invoice reopen? Does it get a late fee?
- Can a credit note be issued against a written-off invoice? Against an invoice in collections?
- Is there a cap so cumulative credit notes never exceed the invoice total?
- Do credit notes share the invoice number sequence?
- Can the refund fail (account closed, frozen), and who handles it?
- Is there a retention or audit period for the trail (5.7, goals)?
- Who is the "legal entity" for numbering, and how is it derived from an account?
- What if the tax service is unavailable during the run: wait, skip the account, or issue without tax?
- Where does usage data come from, and what is the cutoff for late-arriving usage?
- Is a closed or suspended account billed for its last month, and is the plan fee prorated?
- Can an account change plan mid-month, and which plan applies?
- Can the Billing Admin re-run a billing run or retry a single account? How is double-billing prevented?
- What is the alerting when a run does not start or exceeds 2 hours?
- Is the customer notified of a dispute resolution, a write-off, or a credit note?
- What happens if the invoice email bounces or the notification fails: is there any fallback, and does the due date still run?
- Who can view an invoice: only Account Owner, or any user of the business account? What about multiple owners and ownership changes?
- Is there a four-eyes rule for credit notes, manual payment records, and dispute resolutions?
- Is there a threshold on write-offs that requires more approval?
- Is there an SLA for resolving disputes?
- How do pilot accounts avoid the legacy month-end deduction while the flag is on, and what if the flag is turned off after invoices were issued?
- How are invoices issued before the flag switched handled in the status list (5.7.1) during rollback?
- Is "overdue" per invoice a stored state, or computed at read time from dates?
- Is currency handled per account when an account changes currency mid-period?

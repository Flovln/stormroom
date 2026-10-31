# Monthly fee invoicing

## Status

| Step | Status |
|---|---|
| 1 Explore | DONE |
| 2 Design | DONE |
| 3 Slice | DONE |
| 4 Finalize | DONE |
| 5 Plan | DONE |
| 6 Publish (Markdown) | DONE |

- **PRD:** prd.md
- **Repos:** billing-service (services/billing; whole service; greenfield)
- **Gaps:** none
- **Pending decisions:** none

## Summary

- Brightwater replaces the silent month-end deduction with a monthly invoice per business account. One new Billing context in billing-service (greenfield) covers the billing run, invoices, payments, late payment, collections, corrections and disputes.
- Key flow: EV1 Billing Run Started → EV6 Invoice Issued → EV15 Invoice Settled (by payments, credit notes or both) or EV21 Invoice Written Off. Other pivotal events: EV16 Invoice Became Overdue, EV22 Credit Note Issued, EV24 Invoice Disputed.
- 44 events, 35 commands, 36 policies. 5 aggregates with 26 invariants: Billing Run (3), Account Billing (5), Invoice (11), Invoice Disputes (5), Incoming Bank Transfer (2).
- 29 slices, 64 rules: 28 READY, 1 NOT READY: S29 dispute escalation, on Product questions Q32 (what the Finance Controller does with an escalated dispute) and Q33 (which days are business days).
- Product answers D43–D50 applied: an open dispute holds the handover (D43), a mixed settlement shows whichever cleared the last of the outstanding amount (D44), proration counts the opening and closing days (D45), write-off only once overdue (D46), the overdue mark waits for a pending collection report (D47), an open dispute escalates after 10 business days (D48), due-date steps run at 23:59 UTC (D49), one mandate per business account (D50).
- Risk: the pilot cut-over (PRD §7) is not modelled. A pilot account could be charged twice, by the legacy deduction and by the invoice, unless launch planning switches the deduction off per account.
- Risk: a collection the Direct Debit Provider never reports now keeps its invoice from ever becoming overdue (D47 with F24). The technical plan must detect and chase unreported collections.
- Risk: three rules span aggregates and stay eventually consistent through policies: run completion (POL5), the dispute pause, including the handover (POL17, POL19, POL30, POL14 via EV28), and the two shared number sequences (invoices, credit notes).
- For the technical plan: the tax retry interval, de-duplicating provider reports and refunds (F23), unreported collections (F24, D47), the ordering of POL18 before POL19, POL30 and POL14 on an upheld dispute, and the business-day calendar once Q33 is answered.

## Scope

- **Starts at:** EV1 Billing Run Started
- **Ends at:** EV15 Invoice Settled (outstanding amount reaches zero by payments, credit notes or both, D41) or EV21 Invoice Written Off
- **Out of scope:**
  - Tax calculation and filing, price changes, currency conversion, Collections Agency internals (PRD §3)
  - Setting up and cancelling direct debit mandates: billing only reads the mandate state from the Direct Debit Provider (D11)
  - Pilot cut-over and the legacy month-end deduction (PRD §1, §7): a launch concern, not modelled here. Risk of charging a pilot account twice, raised in the Summary.
  - Failure paths the PRD does not state (chargeback, refund failure, notice or PDF failure, a collection request the provider never answers): not modelled until the PRD or a decision calls for them. A payment received when nothing is outstanding is in scope: it is recorded and refunded (D29).

## Timeline

Pivotal events: EV1 Billing Run Started, EV6 Invoice Issued, EV15 Invoice Settled, EV16 Invoice Became Overdue, EV22 Credit Note Issued, EV24 Invoice Disputed. Aggregates are listed under Aggregates, not drawn on the timeline.

### Segment 1: Billing run, from EV1 to EV6 Invoice Issued

```mermaid
flowchart LR
  classDef event fill:#FF9F43,stroke:#B35F00,color:#000
  classDef pivotal stroke-width:4px
  classDef command fill:#54A0FF,stroke:#1E5BAA,color:#000
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef policy fill:#C39BD3,stroke:#7D3C98,color:#000
  classDef readmodel fill:#7BED9F,stroke:#1E8449,color:#000
  classDef external fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef aggregate fill:#FFE66D,stroke:#B39B00,color:#000
  classDef hotspot fill:#FF4757,stroke:#8B0000,color:#fff

  POL1>"At 00:00 UTC on the 1st, Start Billing Run"]:::policy --> CMD1[Start Billing Run]:::command --> EV1(Billing Run Started):::event
  RM1[/Billing Run Progress - admin/]:::readmodel --> ACT1([Billing Admin]):::actor
  ACT1 -->|restart a completed run| CMD26[Restart Billing Run]:::command --> EV33(Billing Run Restarted):::event
  EV1 --> POL2>Whenever Billing Run Started or Restarted, Bill Each Account Active In The Month]:::policy --> CMD2[Bill Account]:::command
  EV33 --> POL2
  EXT6[(Usage Source)]:::external --> CMD2
  ACT1 -->|retry a failed account| CMD2
  CMD2 --> EV2(Account Charges Totalled):::event
  CMD2 --> EV3(Account Skipped For Zero Charge):::event
  CMD2 --> EV4(Account Billing Failed):::event
  EV4 --> RM1
  EV2 --> POL3>Whenever Account Charges Totalled, Request Tax Lines]:::policy --> CMD3[Request Tax Lines]:::command --> EXT5[(Tax Service)]:::external --> EV5(Tax Lines Added):::event
  EXT5 -->|unavailable| EV31(Account Held For Tax Lines):::event
  EV31 --> RM1
  EV31 --> POL23>"At the retry interval, Request Tax Lines for each account held for tax lines"]:::policy --> CMD3
  ACT1 -->|retry a held account| CMD3
  EV5 --> POL4>Whenever Tax Lines Added, Issue Invoice]:::policy --> CMD4[Issue Invoice]:::command --> EV6(Invoice Issued):::event
  EV6 --> POL24>Whenever Invoice Issued for a monthly invoice, Mark Account Invoiced]:::policy --> CMD27[Mark Account Invoiced]:::command --> EV32(Account Invoiced):::event
  EV3 --> POL5>Whenever every account is processed, Complete Billing Run]:::policy
  EV4 --> POL5
  EV32 --> POL5
  POL5 --> CMD5[Complete Billing Run]:::command --> EV7(Billing Run Completed):::event
  class EV1,EV6 pivotal
```

### Segment 2: After issue, notice, PDF and history

```mermaid
flowchart LR
  classDef event fill:#FF9F43,stroke:#B35F00,color:#000
  classDef pivotal stroke-width:4px
  classDef command fill:#54A0FF,stroke:#1E5BAA,color:#000
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef policy fill:#C39BD3,stroke:#7D3C98,color:#000
  classDef readmodel fill:#7BED9F,stroke:#1E8449,color:#000
  classDef external fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef aggregate fill:#FFE66D,stroke:#B39B00,color:#000
  classDef hotspot fill:#FF4757,stroke:#8B0000,color:#fff

  EV6(Invoice Issued):::event --> POL6>Whenever Invoice Issued, Send Invoice Notice]:::policy --> CMD6[Send Invoice Notice]:::command --> EXT1[(Notification Service)]:::external --> EV8(Invoice Notice Sent):::event
  EV6 --> POL7>Whenever Invoice Issued, Render Invoice PDF]:::policy --> CMD7[Render Invoice PDF]:::command --> EXT3[(Document Service)]:::external --> EV9(Invoice PDF Rendered):::event
  EV8 --> RM2[/Invoice Detail - web/]:::readmodel
  EV9 --> RM2
  RM2 --> ACT2([Account Owner]):::actor
  EV6 --> RM3[/Invoice List - web/]:::readmodel --> ACT2
  EV6 --> RM4[/Invoice Search - admin/]:::readmodel --> ACT1([Billing Admin]):::actor
  class EV6 pivotal
```

### Segment 3: Payment by direct debit and in the app, from EV6 Invoice Issued to EV15 Invoice Settled

```mermaid
flowchart LR
  classDef event fill:#FF9F43,stroke:#B35F00,color:#000
  classDef pivotal stroke-width:4px
  classDef command fill:#54A0FF,stroke:#1E5BAA,color:#000
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef policy fill:#C39BD3,stroke:#7D3C98,color:#000
  classDef readmodel fill:#7BED9F,stroke:#1E8449,color:#000
  classDef external fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef aggregate fill:#FFE66D,stroke:#B39B00,color:#000
  classDef hotspot fill:#FF4757,stroke:#8B0000,color:#fff

  EV6(Invoice Issued):::event --> POL8>"At 23:59 UTC on the due date, Request Direct Debit Collection if the account's mandate is active and no dispute is open"]:::policy --> CMD8[Request Direct Debit Collection]:::command --> EXT2[(Direct Debit Provider)]:::external
  EXT2 --> EV10(Direct Debit Collection Requested):::event
  EXT2 --> EV11(Direct Debit Collected):::event
  EXT2 --> EV12(Direct Debit Collection Failed):::event
  EV12 --> POL20>"At 2 days after a first failed collection, Request Direct Debit Collection"]:::policy --> CMD8
  EV12 --> POL32>Whenever Direct Debit Collection Failed for the second time, Send Collection Failed Notice]:::policy --> CMD31[Send Collection Failed Notice]:::command --> EXT1[(Notification Service)]:::external --> EV40(Collection Failed Notice Sent):::event
  EV11 --> POL9>Whenever Direct Debit Collected, Record Payment]:::policy --> CMD9[Record Payment]:::command
  RM2[/Invoice Detail - web/]:::readmodel --> ACT2([Account Owner]):::actor --> CMD10[Pay Invoice In App]:::command --> EV34(In-App Payment Requested):::event --> EXT7[(Payments System)]:::external
  EXT7 -->|in-app payment made| CMD9
  CMD9 --> EV29(Payment Recorded):::event
  CMD9 -->|outstanding amount reaches zero| EV15(Invoice Settled):::event
  EV29 --> RM2
  class EV6,EV15 pivotal
```

### Segment 4: Bank transfers and overpayment refunds

```mermaid
flowchart LR
  classDef event fill:#FF9F43,stroke:#B35F00,color:#000
  classDef pivotal stroke-width:4px
  classDef command fill:#54A0FF,stroke:#1E5BAA,color:#000
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef policy fill:#C39BD3,stroke:#7D3C98,color:#000
  classDef readmodel fill:#7BED9F,stroke:#1E8449,color:#000
  classDef external fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef aggregate fill:#FFE66D,stroke:#B39B00,color:#000
  classDef hotspot fill:#FF4757,stroke:#8B0000,color:#fff

  EXT7[(Payments System)]:::external -->|incoming transfer| CMD28[Register Incoming Bank Transfer]:::command
  CMD28 -->|quotes an invoice number| EV13(Bank Transfer Matched):::event
  CMD28 -->|no match| EV14(Bank Transfer Unmatched):::event
  EV13 --> POL10>Whenever Bank Transfer Matched, Record Payment]:::policy --> CMD9[Record Payment]:::command
  EV14 --> RM5[/Unmatched Bank Transfers - admin/]:::readmodel --> ACT1([Billing Admin]):::actor --> CMD11[Assign Bank Transfer]:::command --> EV35(Bank Transfer Assigned):::event
  EV35 --> POL27>Whenever Bank Transfer Assigned, Record Payment]:::policy --> CMD9
  CMD9 --> EV29(Payment Recorded):::event
  CMD9 -->|outstanding amount reaches zero| EV15(Invoice Settled):::event
  EV29 --> POL22>Whenever Payment Recorded above the outstanding amount, Refund Overpayment]:::policy --> CMD25[Refund Overpayment]:::command --> EXT7
  EXT7 -->|overpayment refund paid| EV30(Overpayment Refunded To Business Account):::event
  EV30 --> POL35>Whenever a refund is paid, Send Refund Notice]:::policy --> CMD34[Send Refund Notice]:::command --> EXT1[(Notification Service)]:::external --> EV43(Refund Notice Sent):::event
  class EV15 pivotal
```

### Segment 5: Late payment, from EV6 Invoice Issued to EV16 Invoice Became Overdue and the late fee invoice

```mermaid
flowchart LR
  classDef event fill:#FF9F43,stroke:#B35F00,color:#000
  classDef pivotal stroke-width:4px
  classDef command fill:#54A0FF,stroke:#1E5BAA,color:#000
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef policy fill:#C39BD3,stroke:#7D3C98,color:#000
  classDef readmodel fill:#7BED9F,stroke:#1E8449,color:#000
  classDef external fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef aggregate fill:#FFE66D,stroke:#B39B00,color:#000
  classDef hotspot fill:#FF4757,stroke:#8B0000,color:#fff

  EV6(Invoice Issued):::event --> POL11>"At 23:59 UTC on the due date plus the 5-day grace period, Mark Invoice Overdue unless a collection is unreported"]:::policy --> CMD12[Mark Invoice Overdue]:::command --> EV16(Invoice Became Overdue):::event
  EV12(Direct Debit Collection Failed):::event -->|reported after the grace period| POL11
  EV16 --> POL12>Whenever Invoice Became Overdue or Reminders And Late Fee Resumed, Apply Late Fee]:::policy --> CMD13[Apply Late Fee]:::command --> EV17(Late Fee Applied):::event
  EV17 --> POL21>Whenever Late Fee Applied, Request Late Fee Tax Lines]:::policy --> CMD29[Request Late Fee Tax Lines]:::command --> EXT5[(Tax Service)]:::external
  EXT5 --> EV37(Late Fee Tax Lines Added):::event
  EXT5 -->|unavailable| EV38(Late Fee Held For Tax Lines):::event
  EV38 --> POL26>"At the retry interval, Request Late Fee Tax Lines for each late fee held"]:::policy --> CMD29
  EV37 --> POL25>Whenever Late Fee Tax Lines Added, Issue Late Fee Invoice]:::policy --> CMD4[Issue Invoice]:::command
  CMD4 -->|late fee invoice| EV6
  EV16 --> POL13>"At 3, 7 and 14 days after overdue, Send Overdue Reminder"]:::policy --> CMD14[Send Overdue Reminder]:::command --> EXT1[(Notification Service)]:::external --> EV18(Overdue Reminder Sent):::event
  class EV6,EV16 pivotal
```

### Segment 6: Collections and write-off, from EV16 to EV15 Invoice Settled or EV21 Invoice Written Off

```mermaid
flowchart LR
  classDef event fill:#FF9F43,stroke:#B35F00,color:#000
  classDef pivotal stroke-width:4px
  classDef command fill:#54A0FF,stroke:#1E5BAA,color:#000
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef policy fill:#C39BD3,stroke:#7D3C98,color:#000
  classDef readmodel fill:#7BED9F,stroke:#1E8449,color:#000
  classDef external fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef aggregate fill:#FFE66D,stroke:#B39B00,color:#000
  classDef hotspot fill:#FF4757,stroke:#8B0000,color:#fff

  EV16(Invoice Became Overdue):::event --> POL14>"At 30 days overdue, Hand Invoice To Collections Agency if no dispute is open"]:::policy --> CMD15[Hand Invoice To Collections Agency]:::command --> EV19(Invoice Handed To Collections Agency):::event --> EXT4[(Collections Agency)]:::external
  EV19 --> POL15>Whenever Invoice Handed To Collections Agency, Tell Account Owner]:::policy --> CMD16[Tell Account Owner Of Handover]:::command --> EXT1[(Notification Service)]:::external --> EV20(Account Owner Told Of Collections Handover):::event
  EXT4 -->|money recovered| EV36(Invoice Recovered By Collections Agency):::event --> POL28>Whenever Invoice Recovered By Collections Agency, Record Payment]:::policy --> CMD9[Record Payment]:::command
  CMD9 -->|outstanding amount reaches zero| EV15(Invoice Settled):::event
  RM6[/Overdue Invoices - admin/]:::readmodel --> ACT3([Finance Controller]):::actor --> CMD17[Write Off Invoice]:::command --> EV21(Invoice Written Off):::event
  EV15 --> POL29>Whenever a handed-over invoice is settled or written off, Tell Collections Agency To Stop]:::policy
  EV21 --> POL29
  POL29 --> CMD30[Tell Collections Agency To Stop]:::command --> EXT4
  EXT4 -->|told to stop| EV39(Collections Agency Told To Stop):::event
  EV28(Reminders And Late Fee Resumed):::event -->|30 days overdue passed during the pause| POL14
  class EV16,EV15 pivotal
```

### Segment 7: Corrections, EV22 Credit Note Issued

```mermaid
flowchart LR
  classDef event fill:#FF9F43,stroke:#B35F00,color:#000
  classDef pivotal stroke-width:4px
  classDef command fill:#54A0FF,stroke:#1E5BAA,color:#000
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef policy fill:#C39BD3,stroke:#7D3C98,color:#000
  classDef readmodel fill:#7BED9F,stroke:#1E8449,color:#000
  classDef external fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef aggregate fill:#FFE66D,stroke:#B39B00,color:#000
  classDef hotspot fill:#FF4757,stroke:#8B0000,color:#fff

  RM4[/Invoice Search - admin/]:::readmodel --> ACT1([Billing Admin]):::actor --> CMD18[Issue Credit Note]:::command --> EV22(Credit Note Issued):::event
  CMD18 -->|outstanding amount reaches zero| EV15(Invoice Settled):::event
  EV22 --> POL16>Whenever Credit Note Issued above the outstanding amount, Refund Credit]:::policy --> CMD19[Refund Credit]:::command --> EXT7[(Payments System)]:::external --> EV23(Credit Refunded To Business Account):::event
  EV22 --> POL34>Whenever Credit Note Issued, Send Credit Note Notice]:::policy --> CMD33[Send Credit Note Notice]:::command --> EXT1[(Notification Service)]:::external --> EV42(Credit Note Notice Sent):::event
  EV23 --> POL35>Whenever a refund is paid, Send Refund Notice]:::policy --> CMD34[Send Refund Notice]:::command --> EXT1
  EXT1 --> EV43(Refund Notice Sent):::event
  class EV22,EV15 pivotal
```

### Segment 8: Disputes, from EV24 Invoice Disputed

```mermaid
flowchart LR
  classDef event fill:#FF9F43,stroke:#B35F00,color:#000
  classDef pivotal stroke-width:4px
  classDef command fill:#54A0FF,stroke:#1E5BAA,color:#000
  classDef actor fill:#FFF3B0,stroke:#B39B00,color:#000
  classDef policy fill:#C39BD3,stroke:#7D3C98,color:#000
  classDef readmodel fill:#7BED9F,stroke:#1E8449,color:#000
  classDef external fill:#FF9FF3,stroke:#B03A9E,color:#000
  classDef aggregate fill:#FFE66D,stroke:#B39B00,color:#000
  classDef hotspot fill:#FF4757,stroke:#8B0000,color:#fff

  RM2[/Invoice Detail - web/]:::readmodel --> ACT2([Account Owner]):::actor --> CMD20[Dispute Invoice Lines]:::command --> EV24(Invoice Disputed):::event
  EV24 --> POL17>Whenever Invoice Disputed, Pause Reminders And Late Fee]:::policy --> CMD21[Pause Reminders And Late Fee]:::command --> EV25(Reminders And Late Fee Paused):::event
  EV24 --> RM7[/Open Disputes - admin/]:::readmodel --> ACT1([Billing Admin]):::actor
  ACT1 --> CMD22[Uphold Dispute]:::command --> EV26(Dispute Upheld):::event
  ACT1 --> CMD23[Reject Dispute]:::command --> EV27(Dispute Rejected):::event
  EV26 --> POL18>Whenever Dispute Upheld, Issue Credit Note For Disputed Lines]:::policy --> CMD18[Issue Credit Note]:::command --> EV22(Credit Note Issued):::event
  EV26 --> POL31>Whenever Dispute Upheld after a late fee, Issue Credit Note For The Late Fee Share]:::policy --> CMD18
  EV26 --> POL19>Whenever Dispute Rejected or Upheld, Resume Reminders And Late Fee]:::policy
  EV27 --> POL19
  POL19 --> CMD24[Resume Reminders And Late Fee]:::command --> EV28(Reminders And Late Fee Resumed):::event
  EV26 --> POL30>Whenever a dispute is resolved after the due date, Request Direct Debit Collection]:::policy
  EV27 --> POL30
  POL30 --> CMD8[Request Direct Debit Collection]:::command
  EV26 --> POL33>Whenever Dispute Upheld or Rejected, Send Dispute Outcome Notice]:::policy
  EV27 --> POL33
  POL33 --> CMD32[Send Dispute Outcome Notice]:::command --> EXT1[(Notification Service)]:::external --> EV41(Dispute Outcome Notice Sent):::event
  EV24 --> POL36>"At 10 business days after Invoice Disputed, Escalate Dispute if still open"]:::policy --> CMD35[Escalate Dispute]:::command --> EV44(Dispute Escalated):::event
  EV44 --> RM7
  RM7 --> ACT3([Finance Controller]):::actor
  Q32[["Q32: What does the Finance Controller do with an escalated dispute? Product"]]:::hotspot -.- EV44
  Q33[["Q33: Which days are business days? Product"]]:::hotspot -.- POL36
  class EV24,EV22 pivotal
```

## Elements

| ID | Block | Name | Trigger → outcome | Client | Source |
|---|---|---|---|---|---|
| ACT1 | Actor | Billing Admin | RM1 → CMD2 (retry a failed account), CMD3 (retry a held account), CMD26 (restart a completed run) · RM5 → CMD11 · RM4 → CMD18 · RM7 → CMD22, CMD23 | admin | PRD §4, §5.1.4, §5.3.4, §5.5.1, §5.6.3; retry and restart D8, D16, D31 |
| ACT2 | Actor | Account Owner | RM2 → CMD10, CMD20 · RM3 | web | PRD §4, §5.3.2, §5.6.1; client model |
| ACT3 | Actor | Finance Controller | RM6 → CMD17 · RM7 (escalated disputes; what follows Q32) | admin | PRD §4, §5.4.5; escalation D48 |
| EXT1 | External system | Notification Service | CMD6, CMD14, CMD16, CMD31, CMD32, CMD33, CMD34 → sends email and in-app messages | - | PRD §4; new notices D36, D37 |
| EXT2 | External system | Direct Debit Provider | holds the mandate, billing reads its state · CMD8 → reports EV10, EV11, EV12 | - | PRD §4, §5.3.1; mandate D11; one mandate per business account D50 |
| EXT3 | External system | Document Service | CMD7 → renders the invoice PDF | - | PRD §4 |
| EXT4 | External system | Collections Agency | EV19 → receives the overdue invoice · reports money recovered (EV36) · CMD30 → stops pursuing the invoice (EV39) | - | PRD §4, §5.4.4; D26, D42 |
| EXT5 | External system | Tax Service | CMD3, CMD29 → returns tax lines to display, or is unavailable (EV31, EV38) | - | PRD §3; D9, D25 |
| EXT6 | External system | Usage Source | provides card payment and international transfer usage to CMD2 | - | model (PRD §5.1.2 names usage fees, not where usage comes from) |
| EXT7 | External system | Payments System | EV34 → debits the chosen Brightwater account, then CMD9 · reports incoming bank transfers to CMD28 · CMD19, CMD25 → pays refunds to the invoiced business account (EV23, EV30) | - | model (PRD §5.3.2, §5.3.4, §5.5.2 imply it); D12, D32, D33, D38 |
| RM1 | Read model | Billing Run Progress | accounts invoiced, skipped, failed with reason, held for tax lines, and remaining; shown to ACT1 before CMD2, CMD3, CMD26 | admin | PRD §5.1.4; held listed apart D28 |
| RM2 | Read model | Invoice Detail | lines, tax lines, due date, status, outstanding amount, payments with date, method and amount, direct debit collection status, credit notes with number and reason, the dispute and its state, refunds, link to the late fee invoice, PDF download; shown to ACT2 before CMD10 and CMD20 | web | PRD §5.2.3, §5.3.3, §5.6.1; collection status D36; other content model (F22); client model |
| RM3 | Read model | Invoice List | all invoices of the account with one status each: disputed before overdue, overdue before issued; a settled invoice shows paid when a payment cleared the last of its outstanding amount, credited when a credit note did; written off; shown to ACT2 | web | PRD §5.7.1; precedence D41; last to clear D44; client model |
| RM4 | Read model | Invoice Search | invoices by number, account or status, with total, outstanding amount and credit notes; shown to ACT1 before CMD18 | admin | PRD §5.7.2; content model (F22) |
| RM5 | Read model | Unmatched Bank Transfers | incoming transfers not yet assigned to an invoice; shown to ACT1 before CMD11 | admin | PRD §5.3.4; D33 |
| RM6 | Read model | Overdue Invoices | overdue invoices with outstanding amount, handover state and open dispute; shown to ACT3 before CMD17 | admin | PRD §5.4.5; content model (F22); only overdue invoices can be written off D46 |
| RM7 | Read model | Open Disputes | disputed lines and comment per invoice, escalated disputes flagged; shown to ACT1 before CMD22, CMD23, and to ACT3 for escalated disputes | admin | PRD §5.6.3; content model; escalation D48; shown to ACT3 model |
| POL1 | Policy | At 00:00 UTC on the 1st, Start Billing Run | time → CMD1 | - | PRD §5.1.1 |
| POL2 | Policy | Whenever Billing Run Started or Restarted, Bill Each Account Active In The Month | EV1, EV33 → CMD2 per business account active at any time in the billing month; on a restart, only accounts neither invoiced nor skipped | - | PRD §5.1.2; D20; restart D31 |
| POL3 | Policy | Whenever Account Charges Totalled, Request Tax Lines | EV2 → CMD3 | - | D9 |
| POL4 | Policy | Whenever Tax Lines Added, Issue Invoice | EV5 → CMD4 | - | D9 |
| POL5 | Policy | Whenever every account is processed, Complete Billing Run | EV32, EV3 or EV4 for the last account → CMD5; never EV6 or EV31 | - | model (PRD §5.1.4 implies an end state); D28, D30 |
| POL6 | Policy | Whenever Invoice Issued, Send Invoice Notice | EV6 → CMD6 | - | PRD §5.2.3 |
| POL7 | Policy | Whenever Invoice Issued, Render Invoice PDF | EV6 → CMD7 | - | model (PRD §5.2.3 gives no moment for rendering) |
| POL8 | Policy | At 23:59 UTC on the due date, Request Direct Debit Collection if the mandate is active | time (EV6 due date, 23:59 UTC) → CMD8 for the outstanding amount, the invoiced business account's own mandate state read from EXT2, not while a dispute is open (POL30 then) | - | PRD §5.3.1; D6; D11; dispute D23; own mandate D50; time of day D49 |
| POL9 | Policy | Whenever Direct Debit Collected, Record Payment | EV11 → CMD9 | - | PRD §5.3.1; D6; name model (F18) |
| POL10 | Policy | Whenever Bank Transfer Matched, Record Payment | EV13 → CMD9 | - | PRD §5.3.2; D33; name model (F18) |
| POL11 | Policy | At 23:59 UTC on the due date plus the 5-day grace period, Mark Invoice Overdue | time → CMD12 for an invoice with an outstanding amount and no direct debit collection requested but not yet reported · EV12 reported after that time, with an outstanding amount → CMD12 | - | PRD §5.4.1; D4; D6; pending collection D47; time of day D49 |
| POL12 | Policy | Whenever Invoice Became Overdue or Reminders And Late Fee Resumed, Apply Late Fee | EV16, or EV28 on an invoice that became overdue during the pause → CMD13; not while a dispute is open, at most once, never for a late fee invoice | - | PRD §5.4.2, §5.6.2; D14; D21; D22 |
| POL13 | Policy | At 3, 7 and 14 days after overdue, Send Overdue Reminder | time → CMD14 while an outstanding amount remains; a reminder that falls while a dispute is open is not sent | - | PRD §5.4.3, §5.6.2; D21 |
| POL14 | Policy | At 30 days overdue, Hand Invoice To Collections Agency if no dispute is open | time → CMD15 while an outstanding amount remains and no dispute is open · EV28 on an invoice that reached 30 days overdue during the pause → CMD15 | - | PRD §5.4.4; held by an open dispute, handed over on resolution D43 |
| POL15 | Policy | Whenever Invoice Handed To Collections Agency, Tell Account Owner | EV19 → CMD16 | - | PRD §5.4.4 |
| POL16 | Policy | Whenever Credit Note Issued above the outstanding amount, Refund Credit | EV22 → CMD19 for the part of the credit above the outstanding amount, paid to the invoiced business account | - | PRD §5.5.2; D13; D38 |
| POL17 | Policy | Whenever Invoice Disputed, Pause Reminders And Late Fee | EV24 → CMD21 | - | PRD §5.6.2; D23; D43 |
| POL18 | Policy | Whenever Dispute Upheld, Issue Credit Note For Disputed Lines | EV26 → CMD18 for the disputed lines minus what was already credited on them | - | PRD §5.6.3; minus credited model (F26) |
| POL19 | Policy | Whenever Dispute Rejected or Upheld, Resume Reminders And Late Fee | EV27, or EV26 after POL18's credit note → CMD24 for what remains outstanding | - | PRD §5.6.3; upheld D22; what fell during the pause D21 |
| POL20 | Policy | At 2 days after a first failed collection, Request Direct Debit Collection | time (EV12, first failure only) → CMD8 while an outstanding amount remains and no dispute is open | - | D7; outstanding model (F24); dispute D23 |
| POL21 | Policy | Whenever Late Fee Applied, Request Late Fee Tax Lines | EV17 → CMD29 | - | D5; D25 |
| POL22 | Policy | Whenever Payment Recorded above the outstanding amount, Refund Overpayment | EV29 with an excess, all of it when nothing was outstanding → CMD25, paid to the invoiced business account | - | D12; D29; D38 |
| POL23 | Policy | At the retry interval, Request Tax Lines for each account held for tax lines | time (EV31) → CMD3, until the Tax Service answers | - | D16; D28; interval for the technical plan |
| POL24 | Policy | Whenever Invoice Issued for a monthly invoice, Mark Account Invoiced | EV6 of a monthly invoice → CMD27; never for a late fee invoice | - | D30 |
| POL25 | Policy | Whenever Late Fee Tax Lines Added, Issue Late Fee Invoice | EV37 → CMD4 for a late fee invoice carrying the late fee and its tax lines | - | D5; D14; D17; D25 |
| POL26 | Policy | At the retry interval, Request Late Fee Tax Lines for each late fee held for tax lines | time (EV38) → CMD29, until the Tax Service answers | - | D25; automatic retry model, as for accounts (D16) |
| POL27 | Policy | Whenever Bank Transfer Assigned, Record Payment | EV35 → CMD9 | - | D33 |
| POL28 | Policy | Whenever Invoice Recovered By Collections Agency, Record Payment | EV36 → CMD9, method Collections Agency | - | D42 |
| POL29 | Policy | Whenever a handed-over invoice is settled or written off, Tell Collections Agency To Stop | EV15 or EV21 on an invoice with EV19 → CMD30 | - | D26; D42 |
| POL30 | Policy | Whenever a dispute is resolved after the due date, Request Direct Debit Collection | EV27, or EV26 after POL18's credit note, when the due date has passed and the mandate is active → CMD8 for the outstanding amount | - | D23 |
| POL31 | Policy | Whenever Dispute Upheld after a late fee, Issue Credit Note For The Late Fee Share | EV26 on an invoice whose late fee was charged → CMD18 on its late fee invoice for the late fee share of the upheld amount, rounded to the cent half up | - | D39; rounding model, as D40 |
| POL32 | Policy | Whenever Direct Debit Collection Failed for the second time, Send Collection Failed Notice | EV12 (second failure) → CMD31 | - | D36 |
| POL33 | Policy | Whenever Dispute Upheld or Rejected, Send Dispute Outcome Notice | EV26, EV27 → CMD32 | - | D37 |
| POL34 | Policy | Whenever Credit Note Issued, Send Credit Note Notice | EV22 → CMD33 | - | D37 |
| POL35 | Policy | Whenever a refund is paid, Send Refund Notice | EV23, EV30 → CMD34 | - | D37 |
| POL36 | Policy | At 10 business days after Invoice Disputed, Escalate Dispute | time (EV24 plus 10 business days) → CMD35 while that dispute is still open | - | D48; business days Q33 |
| CMD1 | Command | Start Billing Run | POL1 → EV1 for the billing month that just ended | - | PRD §5.1.1; scheduled start only D31 |
| CMD2 | Command | Bill Account | POL2 or ACT1 retry of a failed account, reads EXT6 → EV2, EV3 or EV4; plan fee prorated for an account opened or closed during the month, its opening and closing days counted | - | PRD §5.1.2–§5.1.4; D8; D20; active days D45 |
| CMD3 | Command | Request Tax Lines | POL3, POL23 or ACT1 for a held account → EXT5 → EV5, or EV31 when EXT5 is unavailable | - | D9; D16; D28 |
| CMD4 | Command | Issue Invoice | POL4, or POL25 for a late fee invoice → EV6, numbered in Brightwater's single sequence, in the account's currency, refused for a second monthly invoice of the same account and billing month | - | PRD §5.2.1, §3; D9; D5, D17, D25; one legal entity D15; second invoice D19 |
| CMD5 | Command | Complete Billing Run | POL5 → EV7 | - | model |
| CMD6 | Command | Send Invoice Notice | POL6 → EXT1 → EV8 | - | PRD §5.2.3 |
| CMD7 | Command | Render Invoice PDF | POL7 → EXT3 → EV9 | - | model |
| CMD8 | Command | Request Direct Debit Collection | POL8, POL20 (one retry) or POL30 (after a dispute) → EXT2 → EV10, then EV11 or EV12 | - | PRD §5.3.1; D7; D23 |
| CMD9 | Command | Record Payment | POL9, POL10, POL27, POL28 or EXT7 (in-app payment made) → EV29, and EV15 when the outstanding amount reaches zero; any excess refunded through POL22 | - | PRD §5.3.3; D6; D12; D29; D33; D42; name model (F18) |
| CMD10 | Command | Pay Invoice In App | ACT2 (RM2), an amount above zero and at most the outstanding amount → EV34; refused when nothing is outstanding, before any money moves | - | PRD §5.3.2, §5.3.3; D32 |
| CMD11 | Command | Assign Bank Transfer | ACT1 (RM5), one unmatched transfer to one invoice with an outstanding amount → EV35; refused for a transfer already assigned or an invoice with nothing outstanding | - | PRD §5.3.4; D33; D29 |
| CMD12 | Command | Mark Invoice Overdue | POL11 → EV16 | - | PRD §5.4.1; D4; D47; D49 |
| CMD13 | Command | Apply Late Fee | POL12 → EV17 on the overdue invoice, 2% of the outstanding amount rounded to the cent half up, refused on a late fee invoice | - | PRD §5.4.2; D5; D14; D40 |
| CMD14 | Command | Send Overdue Reminder | POL13 → EXT1 → EV18 | - | PRD §5.4.3 |
| CMD15 | Command | Hand Invoice To Collections Agency | POL14 → EV19, sent to EXT4; refused while a dispute on the invoice is open | - | PRD §5.4.4; landing model; dispute D43 |
| CMD16 | Command | Tell Account Owner Of Handover | POL15 → EXT1 → EV20 | - | PRD §5.4.4 |
| CMD17 | Command | Write Off Invoice | ACT3 (RM6) → EV21, only for an overdue invoice, also after the handover | - | PRD §5.4.5; D26; overdue only D46 |
| CMD18 | Command | Issue Credit Note | ACT1 (RM4), POL18 or POL31, full or partial amount with a reason → EV22, numbered in the credit note sequence, and EV15 when the outstanding amount reaches zero | - | PRD §5.5.1, §5.6.3; D27; D39; D41 |
| CMD19 | Command | Refund Credit | POL16 → EXT7 → EV23, paid to the invoiced business account | - | PRD §5.5.2; D13; D38 |
| CMD20 | Command | Dispute Invoice Lines | ACT2 (RM2), lines and comment, within 30 days of issue, while no other dispute on the invoice is open → EV24 | - | PRD §5.6.1; D24 |
| CMD21 | Command | Pause Reminders And Late Fee | POL17 → EV25, direct debit collection and the handover held too | - | PRD §5.6.2; D23; D43 |
| CMD22 | Command | Uphold Dispute | ACT1 (RM7), with a reason → EV26 | - | PRD §5.6.3; reason model (PRD §2, F25) |
| CMD23 | Command | Reject Dispute | ACT1 (RM7), with a reason → EV27 | - | PRD §5.6.3; reason model (PRD §2, F25) |
| CMD24 | Command | Resume Reminders And Late Fee | POL19 → EV28 | - | PRD §5.6.3; D21; D22 |
| CMD25 | Command | Refund Overpayment | POL22 → EXT7 → EV30, paid to the invoiced business account | - | D12; D29; D38 |
| CMD26 | Command | Restart Billing Run | ACT1 (RM1), a completed run of any past billing month → EV33 | - | D8; D31 |
| CMD27 | Command | Mark Account Invoiced | POL24 → EV32 | - | D30 |
| CMD28 | Command | Register Incoming Bank Transfer | EXT7 → EV13 when it quotes an existing invoice number, otherwise EV14 | - | PRD §5.3.2, §5.3.4; D33 |
| CMD29 | Command | Request Late Fee Tax Lines | POL21 or POL26, on the overdue invoice that holds the late fee → EXT5 → EV37, or EV38 when EXT5 is unavailable | - | D25 |
| CMD30 | Command | Tell Collections Agency To Stop | POL29 → EXT4 → EV39 | - | D26; D42 |
| CMD31 | Command | Send Collection Failed Notice | POL32 → EXT1 → EV40 | - | D36 |
| CMD32 | Command | Send Dispute Outcome Notice | POL33 → EXT1 → EV41 | - | D37 |
| CMD33 | Command | Send Credit Note Notice | POL34 → EXT1 → EV42 | - | D37 |
| CMD34 | Command | Send Refund Notice | POL35 → EXT1 → EV43 | - | D37 |
| CMD35 | Command | Escalate Dispute | POL36 → EV44, once, refused once the dispute is resolved | - | D48; once model |
| EV1 | Event (pivotal) | Billing Run Started | CMD1 (time, POL1) → POL2 | - | PRD §5.1.1 |
| EV2 | Event | Account Charges Totalled | CMD2 → plan fee, prorated when the account opened or closed during the month, plus usage fees for one account and month → POL3 | - | PRD §5.1.2; D20; active days D45 |
| EV3 | Event | Account Skipped For Zero Charge | CMD2 → no invoice → POL5 | - | PRD §5.1.3 |
| EV4 | Event | Account Billing Failed | CMD2 → processed, listed with its reason in RM1 → POL5 · retried by ACT1 (CMD2) or a restart (CMD26) | - | PRD §5.1.4; D8; D28; D31 |
| EV5 | Event | Tax Lines Added | CMD3 via EXT5 → POL4 | - | D9 |
| EV6 | Event (pivotal) | Invoice Issued | CMD4 → number allocated, due date 14 days after issue, one line per fee and its tax lines, never edited → POL6, POL7, POL8, POL11, POL24, RM3, RM4 | - | PRD §5.2.1, §5.2.2; one legal entity D15; late fee invoices D5, D14, D17, D25; D30 |
| EV7 | Event | Billing Run Completed | CMD5 → run closed, can be restarted (CMD26) | - | model; D31 |
| EV8 | Event | Invoice Notice Sent | CMD6 via EXT1 → email and in-app notice to ACT2 | - | PRD §5.2.3 |
| EV9 | Event | Invoice PDF Rendered | CMD7 via EXT3 → PDF available in RM2 | - | model |
| EV10 | Event | Direct Debit Collection Requested | CMD8 via EXT2 | - | PRD §5.3.1; D11 |
| EV11 | Event | Direct Debit Collected | EXT2 → POL9 | - | PRD §5.3.1 |
| EV12 | Event | Direct Debit Collection Failed | EXT2 → POL20 on the first failure · POL32 on the second, after which the Account Owner pays manually (CMD10 or bank transfer) and POL11 applies · POL11 at once when reported after the grace period ended, with an outstanding amount | - | D7; D36; late report D47 |
| EV13 | Event | Bank Transfer Matched | CMD28, incoming transfer quoting an existing invoice number, assigned to it → POL10 | - | PRD §5.3.2; automatic matching implied by §5.3.4; D33 |
| EV14 | Event | Bank Transfer Unmatched | CMD28 → RM5 | - | PRD §5.3.4; D33 |
| EV15 | Event (pivotal) | Invoice Settled | CMD9 or CMD18 when payments, credit notes or both bring the outstanding amount to zero → no further in-app payment, POL29 when handed over; shown paid or credited by whichever cleared the last of the outstanding amount | - | PRD §5.3.3; D6; D41; list status D44 |
| EV16 | Event (pivotal) | Invoice Became Overdue | CMD12, at 23:59 UTC 5 days after the due date, or on a failed collection reported later → POL12, POL13, POL14, RM6 | - | PRD §5.4.1; D4; pending collection D47; time of day D49 |
| EV17 | Event | Late Fee Applied | CMD13 → one-time 2% of the outstanding amount when the invoice became overdue, rounded to the cent half up, charged on a separate invoice → POL21 | - | PRD §5.4.2; D5; D6; D14; D40 |
| EV18 | Event | Overdue Reminder Sent | CMD14 via EXT1 → once at 3, 7 and 14 days | - | PRD §5.4.3 |
| EV19 | Event | Invoice Handed To Collections Agency | CMD15 → sent to EXT4 → POL15, and POL29 later | - | PRD §5.4.4; held by an open dispute D43; D42 |
| EV20 | Event | Account Owner Told Of Collections Handover | CMD16 via EXT1 | - | PRD §5.4.4 |
| EV21 | Event | Invoice Written Off | CMD17 (ACT3), on an overdue invoice → no further reminder, late fee or handover → POL29 when handed over | - | PRD §5.4.5; D26; D46 |
| EV22 | Event (pivotal) | Credit Note Issued | CMD18 → credit note number allocated, outstanding amount reduced, credit note never edited or deleted → POL16, POL34 | - | PRD §5.5.1, §5.5.2, §5.5.3; D27; D41 |
| EV23 | Event | Credit Refunded To Business Account | CMD19 via EXT7, the part of the credit above the outstanding amount, paid to the invoiced business account → POL35 | - | PRD §5.5.2; D13; D38; name model |
| EV24 | Event (pivotal) | Invoice Disputed | CMD20 (ACT2) → POL17, POL36, RM7 | - | PRD §5.6.1; D24; D48 |
| EV25 | Event | Reminders And Late Fee Paused | CMD21 → reminders, late fee, direct debit collection and the handover held, also once the dispute is escalated | - | PRD §5.6.2; D23; handover D43; escalation D48 |
| EV26 | Event | Dispute Upheld | CMD22 (ACT1) → POL18, POL31, then POL19, POL30 · POL33 | - | PRD §5.6.3; D22; D23; D37; D39 |
| EV27 | Event | Dispute Rejected | CMD23 (ACT1) → POL19, POL30, POL33 | - | PRD §5.6.3; D21; D23; D37 |
| EV28 | Event | Reminders And Late Fee Resumed | CMD24 → POL12 when the invoice became overdue during the pause, POL13 for the reminders still ahead, POL14 when it reached 30 days overdue during the pause | - | PRD §5.6.3; D21; D22; handover D43 |
| EV29 | Event | Payment Recorded | CMD9 → date, method and amount recorded, once per collection, transfer, in-app payment or recovery; outstanding amount reduced, never below zero → RM2, POL22 for any excess | - | PRD §5.3.3; D6; D12; D29; once model (F23) |
| EV30 | Event | Overpayment Refunded To Business Account | CMD25 via EXT7 → the excess of a payment paid back to the invoiced business account → POL35 | - | D12; D29; D38; name model |
| EV31 | Event | Account Held For Tax Lines | CMD3 when EXT5 is unavailable → not processed, listed as held in RM1 → POL23 · retried by ACT1 (CMD3) | - | D9; D16; D28 |
| EV32 | Event | Account Invoiced | CMD27 → the account counts as invoiced for that billing month → POL5 | - | D30 |
| EV33 | Event | Billing Run Restarted | CMD26 (ACT1) → POL2 | - | D31 |
| EV34 | Event | In-App Payment Requested | CMD10 → EXT7 debits the chosen Brightwater account, then CMD9 | - | PRD §5.3.2; D32 |
| EV35 | Event | Bank Transfer Assigned | CMD11 (ACT1) → POL27, the transfer leaves RM5 | - | D33 |
| EV36 | Event | Invoice Recovered By Collections Agency | EXT4 reports money recovered on an invoice → POL28 | - | D42 |
| EV37 | Event | Late Fee Tax Lines Added | CMD29 via EXT5 → POL25 | - | D25 |
| EV38 | Event | Late Fee Held For Tax Lines | CMD29 when EXT5 is unavailable → no late fee invoice yet → POL26 | - | D25 |
| EV39 | Event | Collections Agency Told To Stop | CMD30 via EXT4 | - | D26; D42 |
| EV40 | Event | Collection Failed Notice Sent | CMD31 via EXT1 → email and in-app notice to ACT2 | - | D36 |
| EV41 | Event | Dispute Outcome Notice Sent | CMD32 via EXT1 → email and in-app notice to ACT2 | - | D37 |
| EV42 | Event | Credit Note Notice Sent | CMD33 via EXT1 → email and in-app notice to ACT2 | - | D37 |
| EV43 | Event | Refund Notice Sent | CMD34 via EXT1 → email and in-app notice to ACT2 | - | D37 |
| EV44 | Event | Dispute Escalated | CMD35 → the dispute stays open and flagged for ACT3 in RM7; the pause continues | - | D48; flagged in RM7 model; what follows Q32 |

## Aggregates

| ID | Aggregate | Commands | Events | Invariants | Context | Source |
|---|---|---|---|---|---|---|
| AGG1 | Billing Run (one per billing month, restartable) | CMD1, CMD5, CMD26 | EV1, EV7, EV33 | 1. Billing Run must cover the billing month that just ended, in UTC, when the schedule starts it (PRD §5.1.1; scheduled start only D31)<br>2. Billing Run can be restarted by Billing Admin for any past billing month only once it has completed, and a restart leaves alone the accounts already invoiced or skipped (D8, D31)<br>3. Billing Run cannot complete while an account it covers is neither invoiced, skipped nor failed, and an account held for tax lines is not processed (PRD §5.1.4; D9, D16, D28). Kept across AGG1 and AGG2 by POL5, eventually consistent (D30) | Billing | PRD §5.1; D8; D31; model |
| AGG2 | Account Billing (one per business account and billing month) | CMD2, CMD3 (calls EXT5), CMD27 | EV2, EV3, EV4, EV5, EV31, EV32 | 1. Account Billing cannot lead to a second invoice for the same business account and billing month, on a retry or a restart: it issues the invoice once and learns it is invoiced from EV32 (D8, D19, D30)<br>2. Account Billing must skip the account, with no invoice, when its plan fee and usage fees total zero (PRD §5.1.3)<br>3. Account Billing must hold the account as not processed when the Tax Service cannot add tax lines, and retry the tax lines until it answers (D9, D16, D28)<br>4. Account Billing cannot be retried once the account is invoiced or skipped for that billing month (D8, D30)<br>5. Account Billing must charge the plan fee prorated by the days the account was active over the days of the billing month, its opening and closing days counted, plus its usage, when the account opened or closed during the billing month (D20, D45; rounded to the cent half up model, as D40) | Billing | model (name); split from Invoice D19; PRD §5.1.2–§5.1.4; D8, D9, D20 |
| AGG3 | Invoice (holds its lines, payments, credit notes and late fee) | CMD4, CMD9, CMD10, CMD12, CMD13, CMD15, CMD17, CMD18, CMD21, CMD24, CMD29 (calls EXT5) | EV6, EV15, EV16, EV17, EV19, EV21, EV22, EV25, EV28, EV29, EV34, EV37, EV38 | 1. Invoice must take the next number of Brightwater's single invoice sequence, a due date 14 days after issue, one line per fee and the account's own currency when it is issued; its late fee invoice, credit notes and refunds stay in that currency (PRD §5.2.1, §3; one legal entity D15)<br>2. Invoice cannot be edited once issued: only payments, credit notes and state changes follow (PRD §5.2.2)<br>3. Invoice records every payment received, once per collection, transfer, in-app payment or recovery; the part above the outstanding amount, all of it when nothing is outstanding, is refunded to the invoiced business account; the invoice is settled when payments, credit notes or both bring the outstanding amount to zero (PRD §5.3.3; D6, D12, D29, D38, D41; once model, F23)<br>4. Invoice must become overdue when an outstanding amount remains at 23:59 UTC 5 days after the due date; while a direct debit collection is requested and not yet reported it waits, and becomes overdue when the collection is reported failed (PRD §5.4.1, D4, D47, D49)<br>5. Invoice cannot get the late fee more than once; the fee is 2% of the outstanding amount when it becomes overdue, rounded to the cent half up, charged on a late fee invoice with tax lines that never gets a late fee of its own; a Tax Service outage holds the late fee until it answers (PRD §5.4.2; D5, D14, D17, D25, D40)<br>6. Invoice must hold reminders, the late fee, direct debit collection and the handover to the Collections Agency while a dispute on it is open; on resolution, a late fee that fell due during the pause is applied on what remains outstanding, only the reminders still ahead are sent, and an invoice that reached 30 days overdue is handed over (PRD §5.6.2; kept across aggregates by POL17, POL19, POL30 and POL14, D18; D21, D22, D23, D43)<br>7. Invoice cannot take credit notes above its total, never edits or deletes a credit note, numbers each from the credit note sequence, and a credit note clears the outstanding amount first, the rest being refunded to the invoiced business account (PRD §5.5.1–§5.5.3; D13, D27, D38)<br>8. Invoice cannot be handed to the Collections Agency before it has been overdue for 30 days, nor while a dispute on it is open, nor when nothing is outstanding or it is written off (PRD §5.4.4, §5.4.5; D43)<br>9. Invoice cannot be written off unless it is overdue with an outstanding amount, and can be written off after the handover (PRD §5.4.5; overdue only D46; nothing outstanding model; D26)<br>10. Invoice cannot be issued as a monthly invoice for a business account and billing month that already has one (D19)<br>11. Invoice must refuse an in-app payment of zero or above the outstanding amount, or when nothing is outstanding, before any money moves (PRD §5.3.3; D32) | Billing | PRD §5.2–§5.6; credit notes inside Invoice model |
| AGG4 | Invoice Disputes (one per invoice, holds each dispute in turn) | CMD20, CMD22, CMD23, CMD35 | EV24, EV26, EV27, EV44 | 1. A dispute cannot be opened more than 30 days after the invoice was issued (PRD §5.6.1)<br>2. A dispute must name one or more lines of the invoice and carry a comment when it is opened (PRD §5.6.1)<br>3. A dispute cannot be upheld or rejected once it is resolved, and is resolved with a reason (model, PRD §2, §5.6.3)<br>4. Invoice Disputes cannot open a dispute while another on the same invoice is open; a new one may be opened once the previous is resolved (D24)<br>5. A dispute must be escalated to the Finance Controller, once, when it is still open 10 business days after it was opened, and stays open (D48; business days Q33; what the Finance Controller does Q32) | Billing | own aggregate D18; one per invoice model, so D24 stays inside one aggregate; PRD §5.6; escalation D48 |
| AGG5 | Incoming Bank Transfer (one per incoming transfer) | CMD11, CMD28 | EV13, EV14, EV35 | 1. Incoming Bank Transfer is assigned to at most one invoice, once: automatically when it quotes an existing invoice number, otherwise by Billing Admin (PRD §5.3.2, §5.3.4; D33)<br>2. Incoming Bank Transfer must stay listed as unmatched until it is assigned (PRD §5.3.4; D33) | Billing | D33 |

Commands on external systems: CMD6, CMD14, CMD16, CMD31, CMD32, CMD33, CMD34 → EXT1 · CMD7 → EXT3 · CMD8 → EXT2 · CMD19, CMD25 → EXT7 · CMD30 → EXT4. CMD3 (AGG2) and CMD29 (AGG3) call EXT5 while they decide.

Smells: all settled. One invoice per account and month: Account Billing issues it once, learns of it from EV32, and Invoice rejects a second (D19, D30). The dispute pause stays across Invoice Disputes and Invoice, kept consistent by POL17, POL19 and POL30, and by POL14 through EV28 for the handover (D18, D23, D43). Escalation stays inside AGG4 (D48). Run completion spans Billing Run and Account Billing, kept by POL5 (D30). One open dispute per invoice stays inside AGG4, now one per invoice (model, D24). CMD11 checks the chosen invoice's outstanding amount from RM5 and RM4 before assigning, and a race is absorbed by AGG3.3, which records and refunds (D29). Invoice numbers and credit note numbers each come from one sequence shared by all invoices: a mechanism for the technical plan.

## Contexts

| Context | Service (repo) | Aggregates | Upstream / downstream | Integration |
|---|---|---|---|---|
| Billing | NEW: billing service in billing-service (services/billing, greenfield) | AGG1, AGG2, AGG3, AGG4, AGG5 | Upstream: Usage Source (EXT6), Tax Service (EXT5), Direct Debit Provider (EXT2, mandate state and collection results), Payments System (EXT7, in-app payments and incoming transfers), Collections Agency (EXT4, money recovered) · Downstream: Notification Service (EXT1), Document Service (EXT3), Collections Agency (EXT4, handovers and stop requests), Payments System (EXT7, in-app debits and refunds) | Billing calls EXT5, EXT6 and EXT2 during its own steps, receives payment, transfer and recovery reports from EXT2, EXT7 and EXT4, and sends notices, PDF requests, handovers, stop requests, debits and refunds to EXT1, EXT3, EXT4 and EXT7 (model; mechanism for the technical plan) |

## Slices

<!--
### S<n>: <actor-visible outcome>
- Path: ACT → CMD → AGG → EV · Repos: … · Client: … · Depends on: … · Status: NOT READY | READY | HANDED OFF
- R1: <rule> (from AGG/POL id)
  - R1.E1 ✅ <concrete example>
  - R1.E2 ❌ <concrete example>
- Hand-off: <repo: change name, status>
-->

Order: walking skeleton S1; variants S2, S26, S3–S13, S14, S15, S24, S23, S16, S17, S18, S19, S28, S20, S29, S27; failures S21, S22, S25. Every event EV1–EV44 sits in exactly one slice, the one that first builds it; later slices reuse it. All slices land in billing-service. Account names, prices, amounts, dates, invoice and credit note numbers in the examples are illustrative, not business facts. Currency EUR, billing month September 2026 unless stated.

### S1: Account Owner sees the monthly invoice for the billing month that just ended (walking skeleton)
- Path: POL1 → CMD1 → AGG1 Billing Run → EV1 → POL2 → CMD2 (reads EXT6) → AGG2 Account Billing → EV2 → POL3 → CMD3 → EXT5 → EV5 → POL4 → CMD4 → AGG3 Invoice → EV6 → RM3 → ACT2 · Repos: billing-service · Client: web · Depends on: EXT6 Usage Source and EXT5 Tax Service contracts · Status: READY
- R1: The billing run starts at 00:00 UTC on the 1st and covers the calendar month that just ended (AGG1.1, POL1)
  - R1.E1 ✅ At 00:00 UTC on 1 Oct 2026 the run starts for billing month September 2026.
  - R1.E2 ❌ A run for October 2026 started on 1 Oct 2026 is refused: October has not ended.
- R2: Each business account active during the billing month gets one line for the plan fee and one per kind of usage fee: card payments above the plan's free quota, and international transfers (POL2, EV2, PRD §5.1.2, D20; proration in S26)
  - R2.E1 ✅ Harbour Bakery, plan fee 25.00, 130 card payments with 100 free, 3 international transfers → lines: plan fee 25.00, card payments 30 × 0.10 = 3.00, international transfers 3 × 2.00 = 6.00.
  - R2.E2 ❌ Fernhill Studio made 80 card payments with 100 free: no card payment line is added.
- R3: The invoice carries the tax lines returned by the Tax Service, added before issue, and billing calculates no tax (POL3, POL4, D9, PRD §3)
  - R3.E1 ✅ The Tax Service returns a 7.14 tax line → it appears on Harbour Bakery's invoice as returned, total 41.14.
  - R3.E2 ❌ Harbour Bakery's invoice is not issued before the Tax Service has returned its tax lines.
- R4: The invoice takes the next number of Brightwater's single sequence, a due date 14 days after issue, and the account's own currency (AGG3.1, D15, PRD §3)
  - R4.E1 ✅ Last number BW-000123 → Harbour Bakery, a EUR account, is issued BW-000124 in EUR on 1 Oct, due 15 Oct.
  - R4.E2 ❌ Kestrel Logistics, invoiced next in the same run, gets BW-000125: BW-000124 is never allocated twice.
  - R4.E3 ✅ Thistle Joinery, a GBP account, is invoiced in GBP, with no conversion.

### S2: Billing Admin sees an account with nothing to charge skipped, with no invoice
- Path: POL2 → CMD2 → AGG2 Account Billing → EV3 → RM1 → ACT1 · Repos: billing-service · Client: admin · Depends on: S1 · Status: READY
- R5: An account whose plan fee and usage fees total zero is skipped and gets no invoice (AGG2.2, PRD §5.1.3)
  - R5.E1 ✅ Fernhill Studio, plan fee 0.00, no usage above its quota → skipped, no invoice, no number used.
  - R5.E2 ❌ The same plan with 2 international transfers (4.00) is not skipped: it is invoiced.

### S26: Account Owner of an account opened or closed during the month is charged a prorated plan fee
- Path: POL2 → CMD2 → AGG2 Account Billing → EV2 → … → AGG3 Invoice → EV6 → RM3 → ACT2 · Repos: billing-service · Client: web · Depends on: S1 · Status: READY
- R58: An account opened or closed during the billing month is charged the plan fee prorated by the days it was active over the days of the month, its opening and closing days counted, rounded to the cent half up, plus its usage (AGG2.5, POL2, D20, D45; rounding model, as D40)
  - R58.E1 ✅ Willow Print, plan fee 30.00, closed on 15 Sep, 2 international transfers → active 1–15 Sep, 15 days of 30, invoiced on 1 Oct although closed: plan fee 15.00, international transfers 4.00.
  - R58.E2 ❌ Willow Print is not charged 14.00: its closing day, 15 Sep, counts.
  - R58.E3 ✅ Alder Café, plan fee 25.00, opened on 21 Sep → active 21–30 Sep, 10 days of 30: plan fee 8.33 (8.333 rounded).
  - R58.E4 ✅ Harbour Bakery, active the whole of September → plan fee 25.00 in full.
  - R58.E5 ❌ An account closed in August and not active in September gets no September invoice.

### S3: Billing Admin follows a billing run until it completes
- Path: EV3, EV6 → POL24 → CMD27 → AGG2 Account Billing → EV32 → RM1 → ACT1 · POL5 → CMD5 → AGG1 Billing Run → EV7 · Repos: billing-service · Client: admin · Depends on: S1, S2 · Status: READY
- R6: Billing Run Progress shows the accounts invoiced, skipped and remaining (RM1, PRD §5.1.4; failed and held accounts in S21, D35)
  - R6.E1 ✅ 200 accounts: 190 invoiced, 6 skipped, 4 remaining.
  - R6.E2 ❌ Harbour Bakery, invoiced BW-000124, is not shown as remaining.
- R7: The run completes only when every account it covers is invoiced, skipped or failed (AGG1.3, POL5, D28)
  - R7.E1 ✅ The last remaining account is invoiced → Billing Run Completed.
  - R7.E2 ❌ 3 accounts still remaining → the run stays in progress.
- R44: An account counts as invoiced once its monthly invoice is issued, and a late fee invoice never counts (POL24, EV32, D30)
  - R44.E1 ✅ BW-000124 issued for Harbour Bakery → Account Invoiced for September.
  - R44.E2 ❌ Late fee invoice BW-000311 for Kestrel Logistics, issued during the run of 1 Oct, marks no account invoiced and does not count towards the run.

### S4: Account Owner gets an email and in-app notice when an invoice is issued
- Path: EV6 → POL6 → CMD6 → EXT1 → EV8 → ACT2 · Repos: billing-service · Client: web (email and in-app) · Depends on: EXT1 Notification Service contract, S1 · Status: READY
- R8: Each issued invoice sends one notice, by email and in the app, to the Account Owner (POL6, PRD §5.2.3)
  - R8.E1 ✅ BW-000124 issued → Harbour Bakery's Account Owner gets an email and an in-app notice quoting BW-000124.
  - R8.E2 ❌ Fernhill Studio, skipped (S2), gets no notice.

### S5: Account Owner opens an invoice and downloads its PDF
- Path: EV6 → POL7 → CMD7 → EXT3 → EV9 → RM2 → ACT2 · Repos: billing-service · Client: web · Depends on: EXT3 Document Service contract, S1 · Status: READY
- R9: Invoice Detail shows the lines, tax lines, due date, status and outstanding amount to the Account Owner of that account (RM2, PRD §5.2.3, §5.3.3; access model)
  - R9.E1 ✅ BW-000124 shows its 3 fee lines, the 7.14 tax line, due 15 Oct, status issued, 41.14 outstanding.
  - R9.E2 ❌ Fernhill Studio's Account Owner cannot open BW-000124.
- R10: The PDF is rendered after issue and downloads from Invoice Detail (POL7, EV9, PRD §5.2.3)
  - R10.E1 ✅ Once rendered, the PDF of BW-000124 downloads from Invoice Detail.
  - R10.E2 ❌ Before it is rendered, Invoice Detail shows the invoice but offers no download.

### S6: Account Owner pays an invoice in the app and sees it settled
- Path: RM2 → ACT2 → CMD10 → AGG3 Invoice → EV34 → EXT7 → CMD9 → AGG3 Invoice → EV29, EV15 → RM2 · Repos: billing-service · Client: web · Depends on: EXT7 Payments System contract, S5 · Status: READY
- R11: Each payment reduces the outstanding amount, and the invoice is settled when it reaches zero (AGG3.3, D6, D41)
  - R11.E1 ✅ 41.14 outstanding, the Account Owner pays 41.14 in the app → Payment Recorded, Invoice Settled.
  - R11.E2 ❌ Pays 20.00 → Payment Recorded, 21.14 still outstanding, the invoice is not settled.
  - R11.E3 ✅ Harbour Bakery pays BW-000124 from its second Brightwater business account → Payment Recorded, method in app.
- R12: Invoice Detail shows each payment's date, method and amount (EV29, PRD §5.3.3)
  - R12.E1 ✅ Paid with 20.00 on 5 Oct and 21.14 on 10 Oct, both in the app → both payments shown.
  - R12.E2 ❌ Only the last payment is shown.
- R13: An in-app payment is above zero and at most the outstanding amount, and is refused when nothing is outstanding, before any money is taken (AGG3.11, D32, PRD §5.3.3)
  - R13.E1 ✅ 41.14 outstanding, the Account Owner enters 41.14 → In-App Payment Requested, the account is debited.
  - R13.E2 ❌ 41.14 outstanding, the Account Owner enters 50.00 → refused, no money taken.
  - R13.E3 ❌ BW-000124 is settled → Pay Invoice In App is refused, no money taken.

### S7: Account Owner with an active mandate sees the invoice collected on its due date
- Path: POL8 → CMD8 → EXT2 → EV10, EV11 → POL9 → CMD9 → AGG3 Invoice → RM2 → ACT2 · Repos: billing-service · Client: web · Depends on: EXT2 Direct Debit Provider contract, S6 · Status: READY
- R14: At 23:59 UTC on the due date, a collection of the outstanding amount is requested only when the invoiced business account's own mandate is active at the Direct Debit Provider (POL8, D6, D11, D49, D50; open dispute in S18)
  - R14.E1 ✅ Active mandate, 41.14 outstanding at 23:59 UTC on 15 Oct → collection of 41.14 requested.
  - R14.E2 ❌ Mandate cancelled at the provider, or the invoice already settled → no collection requested.
  - R14.E3 ❌ Harbour Bakery's second business account has an active mandate, the invoiced one has none → no collection requested for BW-000124.
  - R14.E4 ✅ 41.14 paid in the app at 10:00 UTC on 15 Oct → settled, no collection requested at 23:59.
- R15: A collected direct debit is recorded as a payment by direct debit (POL9, CMD9)
  - R15.E1 ✅ The provider reports 41.14 collected → Payment Recorded by direct debit, Invoice Settled.
  - R15.E2 ❌ A collection requested but not yet reported collected does not reduce the outstanding amount.

### S8: Account Owner's bank transfer quoting the invoice number pays the invoice
- Path: EXT7 → CMD28 → AGG5 Incoming Bank Transfer → EV13 → POL10 → CMD9 → AGG3 Invoice → EV29 → RM2 → ACT2 · Repos: billing-service · Client: web · Depends on: EXT7 Payments System contract, S6 · Status: READY
- R16: An incoming transfer quoting an invoice number is matched to that invoice and recorded as a payment (AGG5.1, EV13, POL10, PRD §5.3.2)
  - R16.E1 ✅ Incoming transfer of 41.14 quoting BW-000124 → matched, Payment Recorded by bank transfer.
  - R16.E2 ❌ A transfer quoting BW-999999, which does not exist, is not matched: it goes to S9.

### S9: Billing Admin assigns an unmatched bank transfer to an invoice
- Path: EXT7 → CMD28 → AGG5 Incoming Bank Transfer → EV14 → RM5 → ACT1 → CMD11 → AGG5 → EV35 → POL27 → CMD9 → AGG3 Invoice → EV29 · Repos: billing-service · Client: admin · Depends on: S8 · Status: READY
- R17: A transfer not matched automatically is listed under Unmatched Bank Transfers until it is assigned (AGG5.2, EV14, RM5, PRD §5.3.4)
  - R17.E1 ✅ Transfer of 41.14 with reference "October fees" → listed.
  - R17.E2 ❌ A transfer quoting BW-000124 is not listed: it was matched automatically.
- R18: Billing Admin assigns it, once, to one invoice with an outstanding amount, and it is recorded like any payment (AGG5.1, CMD11, POL27, D33, D29)
  - R18.E1 ✅ Billing Admin assigns the 41.14 transfer to BW-000124 → Bank Transfer Assigned, Payment Recorded, Invoice Settled, the transfer leaves the list.
  - R18.E2 ❌ The same transfer assigned a second time, to BW-000130 → refused.
  - R18.E3 ❌ Assigning it to a settled invoice → refused, the transfer stays listed.

### S10: Account Owner gets back the part of a payment above the outstanding amount, with a notice
- Path: CMD9 → AGG3 Invoice → EV29 → POL22 → CMD25 → EXT7 → EV30 → POL35 → CMD34 → EXT1 → EV43 → ACT2 · Repos: billing-service · Client: web (email and in-app) · Depends on: EXT1 Notification Service contract, S6, S7, S8, S9 · Status: READY
- R19: A payment above the outstanding amount settles the invoice, and the excess is refunded to the invoiced business account (AGG3.3, POL22, D12, D38)
  - R19.E1 ✅ 100.00 outstanding, transfer of 120.00 → Payment Recorded, Invoice Settled, 20.00 refunded to Harbour Bakery's business account.
  - R19.E2 ❌ The 20.00 is not kept as credit against the next invoice.
- R45: A payment received when nothing is outstanding is recorded and refunded in full, once (AGG3.3, POL22, D29; once model, F23)
  - R45.E1 ✅ BW-000124 paid 41.14 in the app on 15 Oct, and the direct debit of 41.14 is collected the same day → both recorded, 41.14 refunded.
  - R45.E2 ❌ The provider's report of that collection received twice → recorded once, refunded once.
- R46: The Account Owner gets a notice, by email and in the app, for each refund (POL35, D37)
  - R46.E1 ✅ 20.00 refunded → refund notice quoting BW-000124 and 20.00.
  - R46.E2 ❌ A transfer of exactly the outstanding amount → no refund, no refund notice.

### S11: Account Owner sees an unpaid invoice become overdue
- Path: POL11 → CMD12 → AGG3 Invoice → EV16 → RM3 → ACT2, RM6 → ACT3 · EV12 → POL11 · Repos: billing-service · Client: web, admin · Depends on: S6, S7 · Status: READY
- R20: An invoice with an outstanding amount at 23:59 UTC 5 days after its due date becomes overdue (AGG3.4, D4, D6, D49)
  - R20.E1 ✅ BW-000124 due 15 Oct, 21.14 still outstanding at 23:59 UTC on 20 Oct → Invoice Became Overdue, shown as overdue in Invoice List and Overdue Invoices.
  - R20.E2 ❌ Paid in full in the app at 10:00 UTC on 20 Oct → on time, never overdue.
- R63: While a direct debit collection is requested and not yet reported, the overdue mark waits; a failed report after the grace period makes the invoice overdue at once (AGG3.4, POL11, EV12, D47)
  - R63.E1 ✅ BW-000124, active mandate, collection of 41.14 requested at 23:59 UTC on 15 Oct, not reported by 23:59 UTC on 20 Oct → not overdue. The provider reports it failed on 22 Oct → overdue on 22 Oct.
  - R63.E2 ❌ The provider reports it collected on 22 Oct instead → Invoice Settled, never overdue, no late fee.

### S12: Account Owner gets a late fee invoice, with its tax lines, when an invoice becomes overdue
- Path: EV16 → POL12 → CMD13 → AGG3 Invoice → EV17 → POL21 → CMD29 → EXT5 → EV37 → POL25 → CMD4 → AGG3 Invoice → EV6 → RM3 → ACT2 · Repos: billing-service · Client: web · Depends on: EXT5 Tax Service contract, S1, S11 · Status: READY
- R21: The late fee is 2% of the outstanding amount when the invoice becomes overdue, rounded to the cent half up, charged on a separate late fee invoice (AGG3.5, D5, D17, D40)
  - R21.E1 ✅ Kestrel Logistics' BW-000140 becomes overdue on 20 Oct with 200.00 outstanding → late fee 4.00 on late fee invoice BW-000311, due 3 Nov.
  - R21.E2 ✅ 21.14 outstanding when overdue → late fee 0.42.
  - R21.E3 ❌ BW-000140 itself gets no late fee line: it is never edited.
- R22: An invoice gets the late fee at most once (AGG3.5, PRD §5.4.2)
  - R22.E1 ✅ BW-000140 gets its late fee on 20 Oct.
  - R22.E2 ❌ Still 200.00 outstanding on 3 Nov → no second late fee.
- R23: A late fee invoice follows the normal invoice rules but never gets a late fee of its own (AGG3.5, D14)
  - R23.E1 ✅ BW-000311 is issued on 20 Oct with the next number of the single sequence and a due date of 3 Nov.
  - R23.E2 ❌ BW-000311, still unpaid, becomes overdue on 8 Nov → no late fee invoice for it.
- R47: The late fee invoice carries the tax lines returned by the Tax Service, added before it is issued (POL21, POL25, D25, PRD §3)
  - R47.E1 ✅ The Tax Service returns a 0.84 tax line → BW-000311 shows the 4.00 late fee and the 0.84 tax line, total 4.84.
  - R47.E2 ❌ BW-000311 is not issued before the Tax Service has returned its tax lines.

### S13: Account Owner gets reminders 3, 7 and 14 days after the invoice becomes overdue
- Path: EV16 → POL13 → CMD14 → EXT1 → EV18 → ACT2 · Repos: billing-service · Client: web (email and in-app) · Depends on: EXT1 Notification Service contract, S11 · Status: READY
- R24: A reminder is sent 3, 7 and 14 days after the invoice becomes overdue, once each, while an outstanding amount remains (POL13, PRD §5.4.1, §5.4.3)
  - R24.E1 ✅ Overdue on 20 Oct → reminders on 23 Oct, 27 Oct and 3 Nov.
  - R24.E2 ❌ Paid in full on 25 Oct → no reminder on 27 Oct or 3 Nov.

### S14: Account Owner is told the invoice was handed to the Collections Agency after 30 days overdue
- Path: POL14 → CMD15 → AGG3 Invoice → EV19 → EXT4 · POL15 → CMD16 → EXT1 → EV20 → ACT2 · Repos: billing-service · Client: web (email and in-app) · Depends on: EXT4 Collections Agency contract, S11, S13, S15 · Status: READY
- R25: An invoice overdue for 30 days with an outstanding amount is handed to the Collections Agency (AGG3.8, PRD §5.4.4; held by an open dispute in S18 and S20, D43)
  - R25.E1 ✅ Overdue on 20 Oct, 200.00 still outstanding on 19 Nov → handed over.
  - R25.E2 ❌ Paid in full on 18 Nov → not handed over.
  - R25.E3 ❌ Written off on 1 Nov → not handed over on 19 Nov.
- R26: The Account Owner is told of the handover (POL15, PRD §5.4.4)
  - R26.E1 ✅ Handover on 19 Nov → the Account Owner gets an email and an in-app message.
  - R26.E2 ❌ An invoice paid before day 30 triggers no handover message.

### S15: Finance Controller writes off an invoice the bank will not pursue
- Path: RM6 → ACT3 → CMD17 → AGG3 Invoice → EV21 → RM3 · Repos: billing-service · Client: admin · Depends on: S11, S13 · Status: READY
- R27: An invoice can be written off only once it is overdue and while an outstanding amount remains (AGG3.9, D46)
  - R27.E1 ✅ BW-000140, overdue on 20 Oct, 200.00 outstanding → written off, status written off in Invoice List.
  - R27.E2 ❌ BW-000124, settled → write-off refused.
  - R27.E3 ❌ BW-000150, due 15 Oct, not yet overdue on 17 Oct → write-off refused.
- R28: A written-off invoice gets no further reminder (EV21, PRD §5.4.5; handover in S14, the agency told to stop in S24)
  - R28.E1 ✅ BW-000150, overdue on 20 Oct and not written off → reminder on 27 Oct.
  - R28.E2 ❌ BW-000140, overdue on 20 Oct and written off on 25 Oct → no reminder on 27 Oct or 3 Nov.

### S24: Billing records money the Collections Agency recovers, and tells the agency to stop once the invoice is settled or written off
- Path: EXT4 → EV36 → POL28 → CMD9 → AGG3 Invoice → EV29, EV15 · EV15 or EV21 → POL29 → CMD30 → EXT4 → EV39 · Repos: billing-service · Client: admin, web · Depends on: EXT4 Collections Agency contract, S6, S14, S15 · Status: READY
- R55: Money the Collections Agency recovers is recorded as a payment on the invoice (POL28, D42)
  - R55.E1 ✅ The agency reports 200.00 recovered on BW-000140 → Payment Recorded, method Collections Agency, Invoice Settled.
  - R55.E2 ❌ It reports 50.00 recovered → 150.00 still outstanding, the invoice is not settled.
- R56: When an invoice handed to the agency is settled or written off, billing tells the agency to stop (POL29, AGG3.9, D26, D42)
  - R56.E1 ✅ BW-000140 handed over on 19 Nov, the Account Owner pays 200.00 by bank transfer on 22 Nov → Invoice Settled, agency told to stop.
  - R56.E2 ✅ BW-000140 written off on 25 Nov instead → agency told to stop.
  - R56.E3 ❌ BW-000124, settled without ever being handed over → the agency is not told anything.

### S23: Billing Admin finds invoices by number, account or status
- Path: RM4 → ACT1 · Repos: billing-service · Client: admin · Depends on: S1, S11 · Status: READY
- R54: Invoice Search finds invoices by number, account or status, each with its total, outstanding amount and credit notes (RM4, PRD §5.7.2, D34)
  - R54.E1 ✅ "BW-000124" → that one invoice, total 41.14, 41.14 outstanding, no credit note.
  - R54.E2 ✅ Status overdue → only overdue invoices, BW-000140 among them.
  - R54.E3 ❌ "Fernhill Studio" → none of Harbour Bakery's invoices.

### S16: Billing Admin issues a credit note that reduces what the customer owes
- Path: RM4 → ACT1 → CMD18 → AGG3 Invoice → EV22 → RM2, RM4 · POL34 → CMD33 → EXT1 → EV42 → ACT2 · Repos: billing-service · Client: admin, web · Depends on: EXT1 Notification Service contract, S5, S23 · Status: READY
- R29: A credit note is for the full amount or part of it, with a reason, takes the next number of the credit note sequence, and the credit notes on an invoice never exceed its total (AGG3.7, PRD §5.5.1, D27)
  - R29.E1 ✅ BW-000124, total 41.14: credit note CN-000017 of 6.00, reason "international transfers charged twice" → issued.
  - R29.E2 ❌ A further credit note of 40.00 is refused: 46.00 would exceed 41.14.
  - R29.E3 ❌ A credit note of 6.00 with no reason is refused.
- R30: A credit note reduces the outstanding amount, and the invoice is settled when it reaches zero (EV22, EV15, PRD §5.5.2, D41)
  - R30.E1 ✅ Unpaid BW-000124: credit note of 6.00 → 35.14 outstanding. A credit note of 41.14 instead → Invoice Settled.
  - R30.E2 ✅ BW-000124 with 20.00 paid, then a credit note of 21.14 → Invoice Settled (its list status in S27).
  - R30.E3 ❌ The invoice's lines are not changed: the credit note shows beside them in Invoice Detail.
- R31: A credit note is never edited or deleted (AGG3.7, PRD §5.5.3)
  - R31.E1 ✅ CN-000017 shows unchanged in Invoice Detail and Invoice Search.
  - R31.E2 ❌ Editing or deleting it is refused.
- R48: The Account Owner gets a notice, by email and in the app, for each credit note (POL34, D37)
  - R48.E1 ✅ CN-000017 issued → notice quoting CN-000017, BW-000124 and 6.00.
  - R48.E2 ❌ A refused credit note sends no notice.

### S17: Account Owner is refunded the part of a credit note above what is still owed
- Path: EV22 → POL16 → CMD19 → EXT7 → EV23 → POL35 → CMD34 → ACT2 · Repos: billing-service · Client: web · Depends on: EXT7 Payments System contract, S10, S16 · Status: READY
- R32: The credit clears the outstanding amount first, and the rest is refunded to the invoiced business account, with a refund notice (AGG3.7, POL16, POL35, D13, D37, D38)
  - R32.E1 ✅ Invoice of 100.00, 60.00 paid, credit note of 50.00 → 40.00 cleared, 10.00 refunded to Harbour Bakery's business account, refund notice sent.
  - R32.E2 ❌ Unpaid invoice of 100.00, credit note of 50.00 → 50.00 still outstanding, nothing refunded.
  - R32.E3 ❌ The 10.00 is not paid to the external bank account the direct debit came from.

### S18: Account Owner disputes invoice lines, and reminders, the late fee, the direct debit and the handover pause
- Path: RM2 → ACT2 → CMD20 → AGG4 Invoice Disputes → EV24 → POL17 → CMD21 → AGG3 Invoice → EV25 · EV24 → RM7 → ACT1 · Repos: billing-service · Client: web, admin · Depends on: S5, S7, S12, S13, S14 · Status: READY
- R33: A dispute can be opened only within 30 days of issue (AGG4.1, PRD §5.6.1)
  - R33.E1 ✅ BW-000124 issued 1 Oct, disputed on 31 Oct → opened.
  - R33.E2 ❌ Disputed on 1 Nov → refused.
- R34: A dispute names one or more lines of the invoice and carries a comment (AGG4.2, PRD §5.6.1)
  - R34.E1 ✅ Line "international transfers 6.00", comment "we made 1 transfer, not 3" → opened, listed in Open Disputes.
  - R34.E2 ❌ No line named, or no comment → refused.
- R35: While a dispute is open, the invoice gets no reminder, no late fee, no direct debit collection and no handover to the Collections Agency (AGG3.6, AGG3.8, POL17, POL14, PRD §5.6.2, D23, D43; escalation in S29)
  - R35.E1 ✅ BW-000140, not disputed, overdue on 20 Oct → late fee invoice and a reminder on 23 Oct.
  - R35.E2 ❌ Disputed on 18 Oct and still open on 20 Oct → no late fee, no reminder on 23 Oct.
  - R35.E3 ❌ BW-000124, active mandate, disputed on 5 Oct and still open on 15 Oct → no collection requested on 15 Oct.
  - R35.E4 ❌ BW-000140, overdue on 20 Oct, disputed on 25 Oct and still open on 19 Nov → not handed over on 19 Nov.
- R49: Only one dispute per invoice is open at a time, and another can be opened once it is resolved, within the 30 days (AGG4.4, D24)
  - R49.E1 ✅ The dispute on BW-000124's 6.00 line is rejected on 12 Oct → a new dispute on its plan fee line on 20 Oct is opened.
  - R49.E2 ❌ While the first dispute is still open on 8 Oct, a second one on the plan fee line is refused.

### S19: Billing Admin upholds a dispute: the customer is credited and reminders and the late fee resume for what remains
- Path: RM7 → ACT1 → CMD22 → AGG4 Invoice Disputes → EV26 → POL18 → CMD18 → AGG3 Invoice → EV22 · POL19 → CMD24 → AGG3 Invoice → EV28 → POL12 · Repos: billing-service · Client: admin, web · Depends on: S16, S18 · Status: READY
- R36: Upholding a dispute issues a credit note for the disputed lines, minus what was already credited on them (POL18, PRD §5.6.3; minus credited model, F26)
  - R36.E1 ✅ Dispute on the 6.00 international transfers line upheld → credit note of 6.00 for that line, the dispute as reason.
  - R36.E2 ✅ The same line already credited 2.00 by Billing Admin → credit note of 4.00.
  - R36.E3 ❌ No credit note covers a line that was not disputed.
- R37: A dispute is resolved once, upheld or rejected, with a reason (AGG4.3)
  - R37.E1 ✅ The open dispute on BW-000124 is upheld on 12 Oct with reason "transfers counted twice" → resolved.
  - R37.E2 ❌ Rejecting it on 13 Oct is refused.
  - R37.E3 ❌ Upholding it with no reason is refused.
- R50: After an upheld dispute, reminders and the late fee resume for what remains outstanding: a late fee that fell due during the pause is applied on it, and only the reminders still ahead are sent (POL19, POL12, D21, D22)
  - R50.E1 ✅ BW-000140, 200.00, a 50.00 line disputed on 18 Oct, overdue on 20 Oct during the pause, upheld on 30 Oct → credit note of 50.00, late fee invoice of 3.00 (2% of 150.00) on 30 Oct, reminder on 3 Nov.
  - R50.E2 ❌ No reminder is sent for 23 Oct or 27 Oct.
  - R50.E3 ❌ The upheld lines cover all 41.14 of BW-000124 → Invoice Settled, nothing resumes.

### S28: Account Owner is credited the late fee share of an upheld dispute
- Path: EV26 → POL31 → CMD18 → AGG3 Invoice (the late fee invoice) → EV22 → ACT2 · Repos: billing-service · Client: web · Depends on: S12, S19 · Status: READY
- R61: When the late fee was charged before the dispute, its share of the upheld amount is credited on the late fee invoice, rounded to the cent half up (POL31, D39; rounding model, as D40)
  - R61.E1 ✅ BW-000140, 200.00 outstanding, late fee 4.00 on BW-000311 on 20 Oct. A 50.00 line disputed on 25 Oct is upheld → credit note of 1.00 on BW-000311.
  - R61.E2 ✅ A 21.14 line upheld on the same invoice instead → credit note of 0.42 on BW-000311.
  - R61.E3 ❌ A dispute upheld on an invoice whose late fee was not charged → no credit note on any late fee invoice.

### S20: Billing Admin rejects a dispute, and reminders, the late fee, the direct debit and the handover resume, with a notice of the outcome
- Path: RM7 → ACT1 → CMD23 → AGG4 Invoice Disputes → EV27 → POL19 → CMD24 → AGG3 Invoice → EV28 → POL12, POL14 → CMD15 · POL30 → CMD8 · POL33 → CMD32 → EXT1 → EV41 → ACT2 · Repos: billing-service · Client: admin, web · Depends on: EXT1 Notification Service contract, S7, S14, S18, S19 · Status: READY
- R38: Rejecting a dispute resumes reminders and the late fee: a late fee that fell due during the pause is applied on rejection, and only the reminders still ahead are sent (POL19, POL12, PRD §5.6.3, D21)
  - R38.E1 ✅ BW-000140, disputed on 18 Oct, overdue on 20 Oct, rejected on 30 Oct → late fee invoice of 4.00 on 30 Oct, reminder on 3 Nov.
  - R38.E2 ❌ No reminder is sent for 23 Oct or 27 Oct.
  - R38.E3 ✅ Disputed on 5 Oct, rejected on 12 Oct, still unpaid → overdue on 20 Oct, late fee invoice on 20 Oct, reminder on 23 Oct.
- R51: A direct debit collection held by an open dispute is requested when the dispute is resolved after the due date, if the mandate is active (POL30, D23)
  - R51.E1 ✅ BW-000124, active mandate, disputed on 5 Oct, rejected on 17 Oct → collection of 41.14 requested on 17 Oct.
  - R51.E2 ❌ Rejected on 10 Oct, before the 15 Oct due date → no collection on 10 Oct: it is collected on 15 Oct as usual.
- R52: The Account Owner gets a notice of each dispute's outcome, upheld or rejected (POL33, D37)
  - R52.E1 ✅ BW-000124's dispute upheld on 12 Oct → notice that it was upheld, quoting the credit note.
  - R52.E2 ✅ BW-000140's dispute rejected on 30 Oct → notice that it was rejected.
  - R52.E3 ❌ A dispute still open gets no outcome notice.
- R62: A handover held by an open dispute happens when the dispute is resolved, if the invoice reached 30 days overdue and an outstanding amount remains (POL14, EV28, AGG3.8, D43)
  - R62.E1 ✅ BW-000140, overdue on 20 Oct, disputed on 25 Oct, rejected on 24 Nov with 200.00 outstanding → handed to the Collections Agency on 24 Nov, the Account Owner told.
  - R62.E2 ❌ Rejected on 10 Nov, before 30 days overdue → not handed over on 10 Nov: it is handed over on 19 Nov as usual if still outstanding.

### S29: Finance Controller sees a dispute escalated after 10 business days unresolved
- Path: POL36 → CMD35 → AGG4 Invoice Disputes → EV44 → RM7 → ACT3 · Repos: billing-service · Client: admin · Depends on: S18 · Status: NOT READY (Q32, Q33, Product)
- R64: A dispute still open 10 business days after it was opened is escalated to the Finance Controller, once, and stays open with reminders, the late fee, the direct debit and the handover still paused (AGG4.5, POL36, D48; business days Q33, what the Finance Controller does Q32)
  - R64.E1 ✅ BW-000124 disputed on Monday 5 Oct, still open on 19 Oct → Dispute Escalated, flagged for the Finance Controller in Open Disputes, no collection requested (19 Oct assumes Monday to Friday, Q33).
  - R64.E2 ❌ Rejected by Billing Admin on 16 Oct → not escalated.
  - R64.E3 ❌ Still open on 26 Oct → not escalated a second time.

### S27: Account Owner sees one status per invoice in the Invoice List
- Path: EV15, EV16, EV21, EV24 → RM3 → ACT2 · Repos: billing-service · Client: web · Depends on: S6, S11, S15, S16, S17, S18 · Status: READY
- R59: The Invoice List shows disputed before overdue, and overdue before issued (RM3, PRD §5.7.1, D41)
  - R59.E1 ✅ BW-000140, overdue on 20 Oct and disputed on 25 Oct → disputed.
  - R59.E2 ✅ BW-000124, disputed on 5 Oct and rejected on 12 Oct, not yet due → issued.
  - R59.E3 ❌ BW-000140 is not shown as overdue while its dispute is open.
- R60: A settled invoice shows paid when a payment cleared the last of its outstanding amount and credited when a credit note did, and a written-off invoice shows written off (RM3, PRD §5.7.1, D41, D44)
  - R60.E1 ✅ BW-000124, paid 41.14 in the app → paid.
  - R60.E2 ✅ BW-000124, 41.14: 20.00 paid on 5 Oct, then a credit note of 21.14 on 8 Oct → credited.
  - R60.E3 ✅ BW-000130, 41.14: a credit note of 21.14 on 5 Oct, then 20.00 paid on 8 Oct → paid.
  - R60.E4 ❌ BW-000124 paid 41.14 in full, then credited 6.00 and refunded → not shown as credited: it stays paid.
  - R60.E5 ❌ BW-000140, written off on 25 Oct → not shown as overdue.

### S21: Billing Admin sees a failed or held account and has it billed again, never twice
- Path: CMD2 → AGG2 Account Billing → EV4 · CMD3 → AGG2 → EV31 → RM1 → ACT1 → CMD2 (retry), CMD3 (held) or CMD26 → AGG1 Billing Run → EV33 · POL23 → CMD3 · Repos: billing-service · Client: admin · Depends on: S3 · Status: READY
- R39: An account the run cannot process is listed as failed with its reason (EV4, RM1, PRD §5.1.4)
  - R39.E1 ✅ Kestrel Logistics' usage cannot be read → Account Billing Failed, listed with the reason.
  - R39.E2 ❌ A failed account gets no invoice and is not counted as invoiced.
- R40: An account held because the Tax Service is unavailable is listed as held, is not processed, and is retried automatically until it answers; Billing Admin can retry it too (AGG2.3, AGG1.3, POL23, D9, D16, D28)
  - R40.E1 ✅ Tax Service down at 00:20 → Harbour Bakery listed as held. It answers at 03:00 → tax lines added, invoice issued, the run can complete.
  - R40.E2 ❌ The last remaining account is held → the run stays in progress.
  - R40.E3 ❌ Harbour Bakery gets no invoice without tax lines while the Tax Service is down.
- R41: A retry or a restart never issues a second monthly invoice for the same account and billing month (AGG2.1, AGG2.4, AGG3.10, D8, D19, D30)
  - R41.E1 ✅ Restart of September: the 3 failed accounts are billed, the 197 invoiced or skipped are left alone.
  - R41.E2 ❌ Retry of Harbour Bakery, already invoiced BW-000124 for September → refused, no second invoice.
- R42: Billing Admin can restart the run of any past billing month once it has completed (AGG1.2, D31)
  - R42.E1 ✅ The September run completed on 1 Oct → Billing Admin restarts it on 5 Nov, after the October run started → its failed accounts are billed for September.
  - R42.E2 ❌ The September run is still in progress → the restart is refused.

### S22: Account Owner's failed direct debit is retried once, then the Account Owner is told to pay manually
- Path: EXT2 → EV12 → POL20 → CMD8 → EXT2 → EV12 → POL32 → CMD31 → EXT1 → EV40 → ACT2 · RM2 · Repos: billing-service · Client: web (email and in-app) · Depends on: EXT1 Notification Service contract, S7 · Status: READY
- R43: A first failed collection is retried once, 2 days later, while an outstanding amount remains (POL20, EV12, D7)
  - R43.E1 ✅ Collection fails on 15 Oct → retried on 17 Oct.
  - R43.E2 ❌ It fails again on 17 Oct → no third attempt: the Account Owner pays in the app or by transfer, and the invoice becomes overdue on 20 Oct if still outstanding.
  - R43.E3 ❌ Paid in the app on 16 Oct → no retry on 17 Oct.
- R53: After the second failed collection, the Account Owner gets a notice, and Invoice Detail shows the collection status (POL32, RM2, D36)
  - R53.E1 ✅ Fails again on 17 Oct → email and in-app notice to pay BW-000124 manually, Invoice Detail shows the direct debit failed.
  - R53.E2 ❌ After the first failure on 15 Oct, no notice is sent: Invoice Detail shows the retry due on 17 Oct.

### S25: A late fee is held while the Tax Service is unavailable, then invoiced
- Path: POL21 → CMD29 → AGG3 Invoice → EXT5 (unavailable) → EV38 → POL26 → CMD29 → EV37 → POL25 → CMD4 → EV6 · Repos: billing-service · Client: web · Depends on: S12 · Status: READY
- R57: A late fee held because the Tax Service is unavailable is retried automatically until it answers, at the amount fixed when the invoice became overdue (AGG3.5, POL26, D25, PRD §5.4.2)
  - R57.E1 ✅ Tax Service down on 20 Oct → BW-000140's late fee of 4.00 held. It answers on 21 Oct → BW-000311 issued on 21 Oct, late fee 4.00, due 4 Nov.
  - R57.E2 ❌ No late fee invoice is issued without its tax lines.
  - R57.E3 ❌ BW-000140 paid 50.00 on 21 Oct before the Tax Service answers → the late fee stays 4.00.

## Open questions

| ID | Kind | Question | Owner | Blocks | Status |
|---|---|---|---|---|---|
| Q1 | business | How long is the grace period between the due date and an invoice becoming overdue (PRD §5.4.1 gives no length)? D4: 5 days | me | EV16, EV17, EV18, EV19, POL11 | ANSWERED |
| Q2 | business | How is the 2% late fee charged, given an issued invoice is never edited (PRD §5.2.2, §5.4.2)? D5: a separate invoice for the fee | me | EV17, CMD13 | ANSWERED |
| Q3 | business | Can an invoice be paid in several partial payments? PRD §5.4.2 speaks of an outstanding amount, §5.3.3 only of paid or not paid. D6: yes, payments reduce the outstanding amount until it reaches zero | me | EV15, EV17, CMD9 | ANSWERED |
| Q4 | business | What happens to the invoice when a direct debit collection fails (PRD §5.3.1 states only the success case)? D7: retry once after 2 days, then manual payment and the normal overdue rule | me | EV12, EV16 | ANSWERED |
| Q5 | business | Can Billing Admin start a billing run again or retry one failed account, and what stops an account being invoiced twice for the same month (PRD §5.1.4)? D8: both | me | CMD2, EV1, EV4 | ANSWERED |
| Q6 | business | What happens to an account when the Tax Service is unavailable during the run? D9: hold the account as not processed and retry later | me | EV4, EV5, EV6, POL3, POL4 | ANSWERED |
| Q7 | business | When a dispute is open at 30 days overdue, is the handover to the Collections Agency paused too (PRD §5.6.2 pauses only reminders and the late fee)? D10: deferred to Product. D43: yes, the handover waits until the dispute is resolved | Product | S14, EV19, POL14, AGG3 | ANSWERED |
| Q8 | business | Is setting up and cancelling direct debit mandates part of this feature? D11: no, billing only reads the mandate state from the Direct Debit Provider | me | EV10, POL8 | ANSWERED |
| Q9 | business | Partial payments are allowed (D6). What happens when a payment exceeds the outstanding amount, for example a bank transfer of 120 on an invoice with 100 outstanding? D12: refund the excess to the customer's account | me | CMD9, CMD11, EV29, AGG3 | ANSWERED |
| Q10 | business | A credit note on a partly paid invoice: what is refunded (PRD §5.5.2 covers only a paid invoice, D6 allows partial payments)? D13: the credit clears the outstanding amount first, the rest is refunded | me | POL16, EV23, CMD18, AGG3 | ANSWERED |
| Q11 | business | The late fee is charged on a separate invoice (D5). Which rules does that invoice follow? D14: the normal rules, but it never gets a late fee of its own | me | POL21, EV17, CMD4, AGG3 | ANSWERED |
| Q12 | business | Invoice numbers are sequential per legal entity (PRD §5.2.1). Does Brightwater invoice from one legal entity or several, and how is an account's entity known? D15: one legal entity for all business accounts | me | CMD4, EV6, AGG3 | ANSWERED |
| Q13 | business | An account held because the Tax Service was unavailable is retried later (D9). Who retries it? D16: both, billing automatically and Billing Admin | me | EV4, CMD2, CMD3, POL5, AGG1 | ANSWERED |
| Q14 | model | The glossary defines Invoice as monthly, for one billing month. Is the late fee invoice (D5) an Invoice, which widens that definition, or a term of its own? D17: an Invoice, definition widened | me | POL21, CMD4, AGG3 | ANSWERED |
| Q15 | model | The dispute pause (AGG3.6) spans Dispute and Invoice. Keep Dispute as its own aggregate, with the pause applied by POL17 and POL19, or move it inside Invoice? D18: keep Dispute as its own aggregate | me | AGG3, AGG4, CMD20, CMD21, CMD24 | ANSWERED |
| Q16 | model | One invoice per business account and billing month (AGG2.1) spans Account Billing and Invoice. Where is it enforced? D19: Account Billing issues it once, and Invoice rejects a second one | me | AGG2, AGG3, CMD4 | ANSWERED |
| Q17 | business | PRD §5.1.2 bills "every active business account" without saying when it must be active. How is an account opened or closed during the billing month billed? D20: the plan fee prorated by the days it was active, plus its usage | me | S1, POL2, EV2, AGG2 | ANSWERED |
| Q18 | business | A dispute is rejected after the invoice became overdue during the pause. What happens to the late fee and to the reminders that fell during the pause? D21: the late fee is applied on rejection, and only the reminders still ahead are sent | me | S20, POL19, CMD24, EV28, AGG3 | ANSWERED |
| Q19 | business | A dispute on some lines is upheld while other lines are still owed. Do reminders and the late fee resume for what remains (PRD §5.6.3 resumes them only on rejection)? D22: yes, for the remaining outstanding amount | me | S19, POL18, EV26, AGG3 | ANSWERED |
| Q20 | business | While a dispute is open, is the direct debit still collected on the due date (PRD §5.6.2 pauses only reminders and the late fee)? D23: no, the collection waits until the dispute is resolved | me | S18, POL8, EV25 | ANSWERED |
| Q21 | business | Can the Account Owner open a second dispute on the same invoice within the 30 days? D24: yes, once the previous dispute is resolved | me | S18, CMD20, AGG4 | ANSWERED |
| Q22 | business | The late fee invoice follows the normal rules (D14). Does it carry tax lines from the Tax Service, like a monthly invoice? D25: yes, added before it is issued, and a Tax Service outage holds it | me | S12, POL21, CMD4, EV6 | ANSWERED |
| Q23 | business | Can an invoice already handed to the Collections Agency be written off, and is the agency told? D26: yes, and billing tells the agency to stop | me | S15, CMD17, EV21, AGG3 | ANSWERED |
| Q24 | business | Does a credit note carry its own number (PRD §5.5 gives none)? D27: yes, from its own sequence, separate from invoices | me | S16, CMD18, EV22, AGG3 | ANSWERED |
| Q25 | business | An invoice is settled partly by payments and partly by credit notes. Which status does the Invoice List show? Example: BW-000124, 41.14: 20.00 paid on 5 Oct, credit note of 21.14 on 8 Oct; or paid in full, then a 6.00 credit note refunded (D41 gives paid or credited). D44: whichever cleared the last of the outstanding amount | Product | S27, RM3, EV15 | ANSWERED |
| Q26 | business | Can the Finance Controller write off an invoice that is not yet overdue (from F19; RM6 lists only overdue invoices)? D46: no, only an overdue invoice | Product | AGG3.9, CMD17, RM6 | ANSWERED |
| Q27 | business | A direct debit collection is requested but not yet reported when the grace period ends. Is the invoice marked overdue, and the late fee charged (from F24)? D47: no, the overdue mark waits for the provider's report | Product | POL11, EV16, AGG3.4 | ANSWERED |
| Q28 | business | Does an open dispute expire or escalate when Billing Admin does not resolve it? Reminders, the late fee and the direct debit stay paused while it is open (from F25). D48: it is escalated to the Finance Controller after 10 business days | Product | AGG4, POL17, EV25 | ANSWERED |
| Q29 | business | At what time of day, in UTC, are the due-date collection requested and the invoice marked overdue, so a payment on the overdue day is on time or late (from F29)? D49: at the end of the day, 23:59 UTC | Product | POL8, POL11 | ANSWERED |
| Q30 | business | Does one direct debit mandate cover all the business accounts of a Customer, or one business account (from F30; PRD §5.3.1 says "the customer")? D50: each business account has its own mandate | Product | POL8, EXT2 | ANSWERED |
| Q31 | business | When an account opens or closes during the billing month (D20), which days count as active, and is the prorated plan fee rounded to the cent half up like the late fee (D40)? D45: both the opening and the closing day count; rounding to the cent half up kept as model, as D40 | Product | S26, AGG2.5, CMD2, EV2 | ANSWERED |
| Q32 | business | A dispute still open after 10 business days is escalated to the Finance Controller (D48). What can the Finance Controller then do with it? | Product | S29, ACT3, EV44, CMD22, CMD23 | OPEN |
| Q33 | business | Which days count as business days for the 10-day dispute escalation (D48)? | Product | S29, POL36, AGG4.5 | OPEN |

## Challenger findings

| # | Severity | Finding | Decision |
|---|---|---|---|
| F1 | blocking | EV4 means both failed (processed) and held for tax lines (not processed); POL5 completes the run on a held account | D28 accepted: EV31 Account Held For Tax Lines added, POL5 reacts to EV32, EV3, EV4 only, RM1 lists held apart (S21 R40) |
| F2 | blocking | A payment arriving with nothing outstanding is refused, losing money; Scope excluded duplicate payment refunds | D29 accepted: AGG3.3 records every payment and refunds any excess (POL22), refusal kept for CMD10 and CMD11 only, Scope narrowed, S10 R45 |
| F3 | major | Account Billing never learns its account was invoiced; POL5 counts late fee invoices | D30 accepted: POL24, CMD27, EV32 Account Invoiced; POL5 never counts EV6; AGG1.3 noted as kept by POL5 (S3 R44) |
| F4 | major | One run per month versus re-run as a second run; a past month cannot be re-run | D31 accepted: CMD26 Restart Billing Run, EV33; AGG1.1 scheduled start only; any past month can be restarted once completed, no extra question (S21 R42) |
| F5 | major | CMD10 goes straight to the Payments System; nothing caps the amount | D32 accepted: CMD10 decided by Invoice (AGG3.11), EV34 In-App Payment Requested, S6 R13 |
| F6 | major | No aggregate owns an incoming bank transfer | D33 accepted: AGG5 Incoming Bank Transfer, CMD28, CMD11 renamed Assign Bank Transfer, EV35, POL27, S9 R18 |
| F7 | major | No slice covers searching invoices (PRD §5.7.2) | D34 accepted: S23 before S16, which depends on it |
| F8 | major | S3 asserts failed and held accounts produced only in S21 | D35 accepted: S3 keeps invoiced, skipped and remaining; failed and held examples moved to S21 (R40.E2) |
| F9 | major | The Account Owner is not told after the second failed collection | D36 accepted, answer yes: POL32, CMD31, EV40, collection status in RM2 (S22 R53) |
| F10 | major | No notice of a dispute outcome, credit note or refund | D37 accepted, answer yes: POL33–POL35, CMD32–CMD34, EV41–EV43 (S10 R46, S16 R48, S17 R32, S20 R52) |
| F11 | major | "Refunded to the customer's account" is ambiguous | D38 accepted, answer the invoiced business account: EV23, EV30 renamed, glossary Refund, R19, R32 |
| F12 | major | Is the late fee corrected when a dispute is upheld? | D39 accepted, answer the late fee share is credited on the late fee invoice: POL31, S28 R61 |
| F13 | major | No rounding rule for the 2% late fee | D40 accepted, answer to the cent half up: AGG3.5, R21.E2 |
| F14 | major | No terminal event for a mixed settlement, no status precedence | D41 accepted: EV15 renamed Invoice Settled, fired by any means; precedence disputed, overdue, issued in RM3 (S27). The status of a mixed settlement, raised as Q25 (Product), settled by D44: whichever cleared the last of the outstanding amount (R60) |
| F15 | major | Nothing covers money the agency recovers or telling it to stop | D42 accepted, answer yes: EV36, POL28, POL29, CMD30, EV39 (S24) |
| F16 | minor | "Skipped" means zero charge and left alone on a re-run | Applied (model): "skipped" kept for zero charge, a restart "leaves alone" invoiced and skipped accounts; glossary Billing Run reworded under D31 |
| F17 | minor | Glossary gaps: Invoice Line, Outstanding Amount, missing terms | Applied (model; entries changed under D5, D13, D17, D25, D41): Invoice Line widened, Outstanding Amount includes credit notes; Late Fee Invoice, Tax Line, Refund, Settled, Held For Tax Lines, Unmatched Bank Transfer, Credit Note Number added. Account Billing left out: a model name, not a domain term |
| F18 | minor | Three verbs for one concept (Apply Payment, Record Bank Transfer Payment, Payment Recorded) | Applied (model): CMD9 renamed Record Payment, CMD11 now Assign Bank Transfer (D33) |
| F19 | minor | Business facts cited as model (AGG1.2, AGG3.9, R9 access) | Partly applied: AGG1.2 now rests on D31; AGG3.9 (nothing outstanding) and R9 access kept as model, low risk; write-off before overdue raised as Q26 (Product), settled by D46: only an overdue invoice (AGG3.9, R27.E3) |
| F20 | minor | Own-currency invoicing (PRD §3) has no rule | Applied (PRD §3): AGG3.1, R4.E3 |
| F21 | minor | No example of paying from another Brightwater account | Applied (model): R11.E3 |
| F22 | minor | Read models lack what the rules rely on | Applied (model): RM2, RM3, RM4, RM6 contents extended; disputed status asserted in S27 R59 |
| F23 | minor | Duplicate reports or policy runs could record a payment or pay a refund twice | Partly applied (model): AGG3.3 records each payment once, refunds follow from Invoice events decided once (R45.E2); delivery de-duplication carried to the technical plan |
| F24 | minor | No path when the provider never reports; retry after a payment | Partly applied: R43.E3 no retry once paid (model); overdue with a pending collection raised as Q27 (Product), settled by D47: the overdue mark waits for the report (AGG3.4, R63); a provider that never reports carried to the technical plan, now also a risk to the overdue mark |
| F25 | minor | A dispute has no time limit and no resolution reason | Partly applied: reason on CMD22, CMD23 (model, PRD §2, AGG4.3); expiry raised as Q28 (Product), settled by D48: escalated to the Finance Controller after 10 business days (POL36, CMD35, EV44, AGG4.5, S29); follow-ups Q32, Q33 (Product) |
| F26 | minor | POL18 can be refused when a disputed line was already partly credited | Applied (model): POL18 credits the disputed lines minus what was already credited, R36.E2 |
| F27 | minor | Missing slice dependencies | Applied (model): S10 depends on S7 and S9, R23.E1 narrowed, S15 depends on S13 with R28 narrowed to reminders, the written-off case of the handover moved to S14 (R25.E3) |
| F28 | minor | Examples too vague to assert | Applied (model): R4.E2, R13, R23.E1, R29.E3, R37.E1, R38 rewritten with data |
| F29 | minor | Time of day of the due-date collection and the overdue mark unstated | Raised as Q29 (Product), settled by D49: 23:59 UTC (POL8, POL11, R14, R20) |
| F30 | minor | Mandate per Customer or per business account unclear | Raised as Q30 (Product), settled by D50: one mandate per business account (POL8, R14.E3) |

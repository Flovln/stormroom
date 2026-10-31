# Event Storming notation

## Building blocks

| Block | Sticky | ID prefix | Grammar | Example |
|---|---|---|---|---|
| Domain event | orange | `EV` | Past tense business fact a domain expert recognises | Invoice Issued |
| Command | blue | `CMD` | Imperative intent | Issue Invoice |
| Actor | small yellow | `ACT` | A role, never a person | Billing Admin |
| Policy | lilac | `POL` | "Whenever `<event>`, `<command>`", or "At `<time>`, `<command>`" for time triggers | Whenever Invoice Issued, Send Invoice Notice |
| Read model | green | `RM` | The information an actor needs to decide, plus the client showing it: `web`, `mobile`, `admin` | Open Invoices (web) |
| External system | pink | `EXT` | A system outside the modelled contexts | Payment Provider |
| Aggregate | pale yellow | `AGG` | A noun that enforces invariants when it decides | Invoice |
| Hot spot | red | `Q` | An open question, conflict or assumption | Q3: Can an invoice be voided after a payment? |

The grammar chain reads: **Actor** sees **Read model** → issues **Command** → **Aggregate** decides → **Event** → **Policy** → next **Command**. **External systems** sit on either end of a command or an event.

IDs are stable for the whole session: slices, rules and examples cite them. Rules use `R<n>`, examples `R<n>.E<n>`, slices `S<n>`, questions `Q<n>`, findings `F<n>`, decisions `D<n>`, and technical decisions in the technical plan `TD<n>`.

## Sources

Every element's `Source` cell holds one of:

| Source | Meaning |
|---|---|
| `PRD §<section>` | Stated in the PRD |
| `code:<repo>/<path>:<line>` | Found in the code |
| `D<n>` | Decided by the user; see `log.md` |
| `model` | A modelling choice (name, grouping, boundary) not yet challenged |
| `Q<n>` | Assumed: the fact is open as question `Q<n>` |

Questions are `[business]` (asked with no recommendation, since a suggested business rule anchors the answer) or `[model]` (asked with a recommendation).

## Mermaid

One diagram per timeline segment, cut at pivotal events, at most ~25 nodes each. Pivotal events get a thick border (`pivotal` class added on top of `event`). Paste the class definitions into every diagram:

````markdown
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

  ACT1([Billing Admin]):::actor --> CMD1[Issue Invoice]:::command
  RM1[/Open Invoices - web/]:::readmodel --> ACT1
  CMD1 --> AGG1{{Invoice}}:::aggregate --> EV1(Invoice Issued):::event
  EV1 --> POL1>Whenever Invoice Issued, Send Invoice Notice]:::policy
  Q1[["Q1: Grace period before an invoice is overdue?"]]:::hotspot -.- EV1
  class EV1 pivotal
```
````

Node shapes: actor `([ ])`, command `[ ]`, aggregate `{{ }}`, event `( )`, policy `>]`, read model `[/ /]`, external `[( )]`, hot spot `[[ ]]`. Hot spots attach to the element they question with a dotted link `-.-`. Wrap any label containing `:`, `?`, `(` or quotes in double quotes. Never put `;` or `#` in any Mermaid text (labels, messages, notes): Mermaid reads `;` as the end of a statement and `#` as an entity. Write `,` or `—` instead. This applies to every Mermaid diagram, including `sequenceDiagram` in the technical plan.

## Gate file

At each gate the agent writes `work/gate-<n>.json` (gate 1 timeline, 2 design, 3 slice). The gate app shows it as cards; `server.mjs record` writes the answers. Keep it valid JSON.

```json
{
  "gate": 2,
  "step": "design",
  "title": "Design",
  "summary": ["+5 aggregates (AGG1–AGG5)", "3 contexts: 2 in api, 1 NEW in web"],
  "stats": { "events": 34, "aggregates": 5, "invariants": 12, "open questions": 7 },
  "questions": [
    { "id": "Q12", "kind": "business", "type": "choice", "owner": "me", "blocks": ["S2"],
      "text": "Can an invoice be voided after a partial payment?",
      "context": "EV7 Invoice Voided · AGG2 Invoice",
      "options": ["Yes", "No", "Only with a manager override"], "recommended": null },
    { "id": "Q13", "kind": "model", "type": "choice", "owner": "me", "blocks": [],
      "text": "Invoice and Payment: one aggregate or two?", "options": ["One: Invoice", "Two: Invoice and Payment"], "recommended": 1 },
    { "id": "Q14", "kind": "model", "type": "text", "owner": "me", "blocks": [],
      "text": "Define 'Invoice' for the glossary", "starters": ["An Invoice is"], "recommended": "An Invoice is a request for payment issued to one customer for one billing period." }
  ]
}
```

- `type`: `choice` (2–4 `options`; the app adds "Other…"), `yesno`, or `text` (optional `starters`). Prefer `choice`: clicking beats typing.
- `recommended`: an option index for `choice`, a string for `text`, always `null` for `business`.
- `preview` (optional): `{ "file": "<markdown file in the board folder>", "section": "<heading start, e.g. \"3.\" or \"S5\">" }`. The app renders that section under the card, so the gate file stays small: write the content once in its file and point to it.
- `noteRequired` (optional): option indexes that require a note, e.g. `[1]` on `["Approve", "Revise"]`. The app opens the note box and won't send until it's filled.
- Challenger findings join gate 3 as `F<n>` questions: `kind` `model`, `type` `choice`, options `["Accept fix", "Reject"]`, `recommended` 0, the fix in `context`.

The answers arrive in `work/answers-<n>.json`: `{ "gate", "step", "answers": [{ "id", "status": "answered" | "product" | "skipped", "decision": "D<n>", "value", "note" }] }`. `product` moves the question's owner to Product and keeps it open; `skipped` keeps it open unchanged.

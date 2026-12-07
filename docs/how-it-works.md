# How it works

## The session

```mermaid
flowchart TD
  A["/stormroom:storm feature prd"] --> B["Step 0: settings, repos, brownfield or greenfield"]
  B --> C["Step 1 Explore: stormer business + stormer edge + archaeologist per brownfield repo, in parallel"]
  C --> D["modeler: timeline"] --> G1{{"Gate 1: scope, events, questions"}}
  G1 --> E["Step 2: modeler design"] --> G2{{"Gate 2: aggregates, invariants, contexts"}}
  G2 --> F["Step 3: modeler slice, then challenger"] --> G3{{"Gate 3: slices, examples, findings"}}
  G3 --> H["Step 4: modeler finalize: summary, READY slices"]
  H --> I["Product gate for the questions only Product can answer"]
  H --> J["/stormroom:plan feature"]
```

| Step | Agents | You decide at the gate |
|---|---|---|
| 1 Explore | `stormer` ×2 (business, edge) and one `archaeologist` per brownfield repo, in parallel, then `modeler` timeline | Scope, events, pivotal events, PRD gaps |
| 2 Design | `modeler` design | Aggregates, invariants, contexts, modelling smells |
| 3 Slice | `modeler` slice, then `challenger` | Slices, example maps, challenger findings |
| 4 Finalize | `modeler` finalize | Product answers, whenever they arrive |
| Plan | `planner` draft, then finalize | Technical decisions, and an approve or revise per plan section |

Every answer becomes a decision `D<n>` in `log.md`, and the next `modeler` run applies it. Agents start with no context: the orchestrating command passes them paths, and they read and write the board, which keeps the main session small.

Every agent runs on your session's model, or on your default subagent model when you have one. To pick one per agent, set `agents` in the [configuration](configuration.md): `"agents": { "archaeologist": { "model": "sonnet" } }`. The `stormer` and `archaeologist` are good candidates for a faster, cheaper model: they gather raw material in parallel (candidate events from the PRD, what the code already does), and the archaeologists can read a lot of code. The judgment comes after them, from the `modeler`, the `challenger` and the `planner`.

## Files

Boards live in the configured folder (`docs/discovery` by default, see [configuration](configuration.md)):

| Path | Content |
|---|---|
| `glossary.md` | Shared by every feature: the source of truth for domain terms, one section per bounded context |
| `<feature>/board.md` | The current model and the session status |
| `<feature>/log.md` | Append-only: every decision `D<n>` and every agent run `R<n>` with its token count |
| `<feature>/tech-plan.md` | The technical plan, once `/stormroom:plan` has run |
| `<feature>/work/` | Agent reports, `gate-<n>.json` questions, `answers-<n>.json` answers, the app's chat and status |

All of it is plain markdown and JSON. Commit it with the project, or ignore it; `work/settings.json` and transient files are machine-specific and belong in `.gitignore`.

IDs are stable for the whole session: events `EV`, commands `CMD`, actors `ACT`, policies `POL`, read models `RM`, external systems `EXT`, aggregates `AGG`, questions `Q`, slices `S`, rules `R` and examples `R<n>.E<n>`, findings `F`, decisions `D`, technical decisions `TD`.

## Answering a gate

```mermaid
sequenceDiagram
  participant M as modeler / challenger
  participant S as storm (Claude Code)
  participant A as Gate app
  participant U as You
  M->>S: work/gate-n.json written
  S->>A: start the app if needed, open the browser
  S->>S: wait for the answers in the background (no tokens)
  U->>A: answer the cards
  A->>A: log decisions, mark them pending on the board, write answers-n.json
  A-->>S: the answers file appears, the wait ends
  S->>M: the next step applies the pending decisions
```

Prefer the terminal? Type `ask`: the questions come up in Claude Code, four at a time, and are recorded exactly as the app records them.

## Pause, resume, reopen

- **Pause:** type `pause`, or close the terminal. Answer in the app whenever you like; drafts survive closing the tab.
- **Resume:** rerun `/stormroom:storm <feature>`. An open gate shows its link again; answered gates are applied and the session moves on.
- **Product answers:** finalize writes a Product gate. Enter the answers in the app when they arrive and rerun the command: the slices they unblock become READY.
- **The model was wrong:** rerun the command with every step done; it asks which step to reopen, logs why, and reruns from there. Then rerun `/stormroom:plan` and hand the affected slices off again.
- **A repo joins mid-session:** a decision or the modeler can add one; its `archaeologist` runs before the next modelling step. A repo outside the session needs `/add-dir <path>`.

## Technical plan and hand-off

```mermaid
flowchart TD
  A["/stormroom:plan feature"] --> B["planner draft: tech-plan.md"]
  B --> G{{"Gate: technical decisions and section reviews"}}
  G --> C["planner finalize: TD decisions, Status READY"]
  C --> T["/stormroom:publish feature connector container: drafts, review in the app, create, link"]
  C --> O["/stormroom:to-openspec feature S1: proposal, specs, design"]
  C --> I["implementation integration on a slice brief, e.g. TDD"]
```

`tech-plan.md` has two levels. Sections 1 to 10 are the high-level design: context, domain, architecture, end-to-end flow, contracts and data, non-functional requirements, rollout, decisions, risks and spikes, and the delivery plan with a slice map of parallel waves. Section 11 has one brief per slice: user story, changes per repo, contracts, acceptance criteria in Given/When/Then, test approach, risks and terms.

Everything handed off reads on its own. Stories and OpenSpec changes carry their decisions and terms in full, with no IDs and no mention of the board, the glossary or the session; `publish` checks its drafts for leaks before anything is sent.

## Integrations

Skills from other plugins can take over a step of the flow. The slots and the mattpocock-skills preset are in [configuration](configuration.md#integrations).

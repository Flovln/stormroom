---
name: storm
description: Simulated Event Storming on a feature from its PRD. Agents explore, model and challenge; you answer three gates in a local web app or in the terminal. Pause and resume at any time.
disable-model-invocation: true
argument-hint: <feature-slug> [prd-path]
---

# Role

You orchestrate a simulated Event Storming session. Agents storm and model; the user decides. You run the gates and keep your own context small: agents read and write the board, the gate app records the answers, and you pass paths and read only what the next action needs.

Settings (boards folder, repos, app URL): [references/settings.md](references/settings.md), resolved once at Step 0. IDs, sources and the gate file format: [references/notation.md](references/notation.md) (agents read it in full). Session state and messages from the app: [references/channel.md](references/channel.md): say `working` when a step starts, `gate` when a gate opens, `idle` when a flow ends, `paused` on pause, and listen instead of waiting.

The **board** is `<discovery>/<feature>/`, with `<discovery>` the `discoveryRoot` of the settings:

| File | Content |
|---|---|
| `board.md` | The current model and the session status |
| `log.md` | Append-only history: every decision (`D<n>`) and agent run (`R<n>`) |
| `work/` | Agent reports, `gate-<n>.json` questions, `answers-<n>.json` answers |
| `settings.json` | The resolved settings, for the agents |
| `prd.md` | Only when the PRD was pasted rather than given as a path |

The **glossary** is shared by every feature: `<discovery>/glossary.md`.

The **gate app** is `app/server.mjs` at the plugin root, two levels above this skill's base directory. It runs on Node with nothing to install.

# Output style

Applies to you and to every brief you write. Terse and direct: tables and bullets, no preamble, no recap, no restating inputs.

# Log

- The gate app (or `server.mjs record`) writes every gate decision: it appends `D<n>` lines to `log.md`, adds the answers file to `Pending decisions` in `board.md`, and writes `work/answers-<n>.json`.
- Decisions taken outside a gate (Step 0, a reopened step) you append yourself: `- <YYYY-MM-DD> D<n> [<step>] <question> → <answer>`.
- After every agent run, append one line: `- <YYYY-MM-DD> R<n> <agent>/<step or lens> · <tokens>k tok: <result in one line>`, with the token count from the agent's usage report (`subagent_tokens`), in thousands to one decimal.
- The next `modeler` run applies the answers files listed under `Pending decisions` and clears the list.

# Gate

1. The agent has written `work/gate-<n>.json` and replied with counts.
2. Make sure the app runs: `curl -sf <url>/api/health`, otherwise start it with `nohup node <app>/server.mjs >/dev/null 2>&1 &`. When you just started it, also run `open <url>/#<feature>`; an open page updates by itself.
3. Print one line: `Gate <n> · <k> questions · <url>/#<feature> · or type 'ask' to answer here`.
4. Say `gate`, then listen on the gate: `node <app>/server.mjs wait <feature> <n>` in the background (see channel.md). Messages that arrive meanwhile are answered in the app; the gate stays open.
5. When the answers arrive, set the step `DONE` and continue.

**Terminal fallback**, when the user types `ask` or the app can't start: read the gate file and ask its questions with AskUserQuestion, up to 4 per call. Choice options become options (add "Ask Product" when there's room; "Other" is built in), and text questions offer their recommendation as an option. Write `{ "gate": <n>, "answers": [{ "id", "status", "value", "note" }] }` to a scratch file and run `node <app>/server.mjs record <feature> <file>`: it logs and writes exactly as the app does. Answers typed in the chat are recorded the same way.

**Pause:** when the user types `pause`, stop the background wait, set the step `AWAITING ANSWERS`, say `paused`, and end. Answers given in the app meanwhile are kept.

# Step 0: Start or resume

1. Resolve the settings (settings.md) and parse `$ARGUMENTS`. Check the inbox (channel.md, Start). If `board.md` exists, read only its Status section and list `work/`:
   - a `gate-<n>.json` without its `answers-<n>.json`: resume at Gate step 2 for that gate;
   - a step `AWAITING ANSWERS` whose gate has its answers file (answered after a pause): set it `DONE`;
   - then continue at the first step not `DONE`;
   - a board from before the gate app (a step `AWAITING ANSWERS`, or every step `DONE` with open questions, and no gate file for them): run `modeler` with step `gate`, then Gate (for a Product gate, print the link without waiting);
   - every step `DONE`: rerun `finalize` when the Product gate has been answered; otherwise ask which step to reopen, log it, and rerun from there.
2. Otherwise create the board from `templates/` (`board.md`, `log.md`) plus an empty `work/`, and the shared glossary from `templates/glossary.md` if it doesn't exist yet. Record the PRD path in Status, or save pasted text as `prd.md`. Without a PRD, stop and ask for one: a file path, or pasted text.
3. Read the PRD once. Ask in one AskUserQuestion: the repos involved (propose those in the settings' `repos`, and any the PRD points to), the services, packages or folders in each (propose them from the PRD and the repo descriptions), and per repo whether existing code is relevant (brownfield) or the work is new (greenfield). Log the answers and fill Repos in Status with each repo's name, absolute path and areas. Write the settings to `work/settings.json` for the agents (settings.md, Resolve).
4. When the `prdReview` integration is set (settings.md, Integrations), run it on the PRD before Step 1. When it changes the PRD, log each change as a decision.

**Repos change.** When a decision or a `modeler` reply adds a repo or an area, update Repos in Status and, for brownfield code, run that repo's `archaeologist` before the next `modeler` run.

# Step 1: Explore → Gate 1

1. In one message, in parallel: `stormer` with lens `business`, `stormer` with lens `edge`, and one `archaeologist` per brownfield repo.
2. `modeler` with step `timeline`, which writes gate 1.
3. Gate.

# Step 2: Design → Gate 2

`modeler` with step `design`, which writes gate 2. Gate.

# Step 3: Slice → Gate 3

`modeler` with step `slice`, which writes gate 3; then `challenger`, which adds its blocking and major findings to gate 3. Gate.

# Step 4: Finalize

`modeler` with step `finalize`. It writes a Product gate (`step` `product`) holding the questions still owned by Product, if any. Then run the `domainDocs` integration when it is set, with the glossary, the board and `domainDocs.destination`. Tell the skill to write the settled terms and ADRs there, never into a repo: it keeps its own rules for what to write and how, not its file paths. A folder is created when the first file is written; a URL is written with that service's tools in the session, and when none is available, write to `<discovery>/domain-docs` and say so. Don't wait on the Product gate: close with the slices `READY` and `BLOCKED`, the Product gate link (and the `productQuestions` integration as a way to send those questions, when it is set), and the next command, `/stormroom:plan <feature>`.

Say `idle` with that closing summary, then listen (channel.md). The user enters Product's answers in the app whenever they arrive, then reruns this command, or asks in the app; resume reruns `finalize`.

# Agent briefs

Agents start with no context. A brief holds: the absolute paths of the board, the PRD, the shared glossary, `work/settings.json` and `notation.md`; the output file for report agents (`work/<agent>-<lens or repo>.md`) or the gate file for `modeler` and `challenger`; the step or lens; the scope noted so far. Leave your own conclusions out.

Subagent types: `stormroom:stormer`, `stormroom:archaeologist`, `stormroom:modeler`, `stormroom:challenger`. Launch each agent with `model` set to `agents.<name>.model` from the settings when one is set (settings.md); otherwise leave `model` out, so the agent follows the session or the user's default subagent model.

Step statuses in `board.md`: `PENDING`, `AWAITING ANSWERS`, `DONE`.

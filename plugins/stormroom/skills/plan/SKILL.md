---
name: plan
description: Turns a finished Event Storming board into a self-contained technical plan, high-level design plus one brief per slice, with technical decisions answered in the gate app.
disable-model-invocation: true
argument-hint: <feature-slug>
---

# Role

You orchestrate the technical plan for a feature whose Event Storming board is done. The `planner` agent writes the plan; the user decides at one gate. Keep your context small: pass paths, read only Status lines.

Settings: [../storm/references/settings.md](../storm/references/settings.md), resolved first; write them to `<board>/work/settings.json` for the agents. Gate procedure, log format, agent briefs and agent models: the Gate, Log and Agent briefs sections of [../storm/SKILL.md](../storm/SKILL.md). Gate file format: [../storm/references/notation.md](../storm/references/notation.md).

The **plan** is `<discovery>/<feature>/tech-plan.md`. It must read on its own: it is published to Jira, Confluence or OpenSpec, where the board, glossary and log are not available.

Session state and app messages: follow [../storm/references/channel.md](../storm/references/channel.md): check the inbox at the start, say `working` / `gate` / `idle`, listen instead of waiting, and after the close say `idle` with the summary and keep listening.

Output style: terse and direct, tables and bullets, no preamble or recap.

# Step 0: Load

1. Resolve the settings. Read the board's Status section. The Slice step must be `DONE`; otherwise suggest `/stormroom:storm <feature>`.
2. If `tech-plan.md` exists, read its Status line and list `work/`: a gate file of step `plan` without its answers resumes at the Gate; a `DRAFT` plan with answered gates resumes at Step 2; a `READY` plan asks whether to revise it (log the reason, then Step 1) or to review it against the engineering guidelines (Step 1b).

# Step 1: Draft → Gate

1. Spawn `stormroom:planner` with step `draft`, the next gate file `work/gate-<n>.json`, and the paths of the board, PRD, glossary, `work/settings.json`, `notation.md`, the plan and this skill's `templates/tech-plan.md`.
2. Run the Gate. Log the run with its tokens.

# Step 1b: Guidelines review

For a plan drafted without the engineering guidelines. Spawn `planner` with step `review`, the next gate file and the same paths. With a gate file, run the Gate, then Step 2; without one, close with the planner's reply. Log the run with its tokens.

# Step 2: Finalize

1. Spawn `planner` with step `finalize` and the same paths.
2. Close with: plan status, slice count with releases, open spikes, and the next commands:
   - **Local (scenario 1):** `/stormroom:to-openspec <feature> <slice>` per slice, or your own planning workflow on a slice brief.
   - **Implementation integration**, when set (settings.md, Integrations): its command on a slice brief.
   - **Tracker or Claude Tag (scenario 2):** `/stormroom:publish <feature> <connector> <container>`, for example `jira PROJ-123` or `markdown <folder>`.

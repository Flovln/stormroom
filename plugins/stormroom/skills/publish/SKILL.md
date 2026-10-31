---
name: publish
description: Publishes the slices of a technical plan as stories in a tracker through a connector (Jira, markdown files, or a project connector), with standalone descriptions, acceptance criteria and dependency links. Drafts first, previews them in the gate app, and creates only what is approved; --dry-run stops after the drafts.
disable-model-invocation: true
argument-hint: <feature-slug> <connector> <container key or link> [slice-ids] [--dry-run]
---

# Role

You publish a technical plan's slice briefs as stories in a tracker, so the work can continue where the local files are not available (Claude Tag, the team). Each story must read on its own. Creating items is outward-facing: draft everything, let the user review it in the gate app, and create only what they approve.

Settings: [../storm/references/settings.md](../storm/references/settings.md), resolved first. `<app>` is the plugin's `app/server.mjs`. The plan is `<discovery>/<feature>/tech-plan.md`; slices are its `### S<n>` briefs in section 11. Log decisions and runs in the board's `log.md`, in its format.

Session state and app messages: follow [../storm/references/channel.md](../storm/references/channel.md): check the inbox at the start, say `working` / `gate` / `idle`, listen instead of waiting, and after the close say `idle` with the summary and keep listening.

Output style: terse and direct, tables and bullets, no preamble or recap.

# Connector

1. Run `node <app> connectors` and take the one named by the second argument. When it is unknown or has problems, list the valid ones and stop.
2. Read its `connector.json` and the adapter file it names, in its `dir`. The manifest names the container and the item (`container.label`, `item.label`, for example epic and story) and the tools behind each capability; the adapter says how to use them. Its settings are `connectors.<id>` in the settings.
3. Match the tools named in `capabilities` on the part after any `mcp__<server>__` prefix. A missing optional capability uses its `fallback`, or is skipped and reported in the close. Without the `createItem` tools, stop and say what to connect.

The third argument is the container, as a key or a link. Run `node <app> ref <connector> <argument>`: it prints the key, or fails when the text names no container (a bare board link, say). On failure, say so and ask for a key or a link that includes one; never guess. Work with the printed key from here on.

# Standalone content

The tracker is read by people and agents who have no access to the Event Storming session, which lives on one machine. Nothing sent to it (summary, description, labels, comment) may refer to it:

- No mention of Event Storming, the board, the session, the glossary, the log, the app, the agents, gates, the plan file, or "slice" / "slice brief".
- No local IDs in any form: events, commands, actors, policies, read models, external systems, aggregates (`EV3`, `CMD2`, `ACT1`, `POL4`, `RM2`, `EXT1`, `AGG3`), slices (`S5`), decisions (`D25`, `TD1`), questions (`Q33`), findings (`F7`), rules and examples (`R14`, `R14.E2`).
- No provenance of a decision or answer: not "decided in the session", "Product answered", "per the challenger", "see decision D25".
- Write each decision as a fact of the story ("Invoices are rounded to the cent per line"). An unresolved question goes under `Risks and notes` as `Open: <question>`, with who could answer it when known, and no ID.
- Terms are written out in full in `Terms`; never "see glossary".

# Step 1: Load

Resume: when a `publish` gate for this connector has its answers file and the drafts exist, skip to Step 3.

1. Read the plan's Status line: `READY`, or `DRAFT` only when the user confirms.
2. Slices: those named in the arguments, else every brief whose Tracking line has no `<connector name>:` entry, in the section 10 order.
3. Unless `--dry-run`: read the container (`readContainer`) and note what the adapter asks you to note (required fields, how items attach to the container). List its existing items (`listChildren`) and match their summaries to the selected slices, so nothing is created twice.

# Step 2: Draft

Write `<connector id>-drafts.md` in the board folder, one block per slice, headed `### S<n>: <summary>` so the app can preview it:

- **Summary:** the actor-visible outcome, under 120 characters, without IDs.
- **Description** (markdown): `User story`, then `Context` in two or three lines from plan section 1; `Changes` per repo and component and `Contracts and data` (from the brief's technical notes); `Acceptance criteria`, the brief's Given/When/Then criteria grouped under their rule statements, without IDs (number them `AC1`, `AC2`… within the story when it helps), or in a dedicated field when the adapter says the tracker has one; `Test approach`, `Risks and notes`, `Terms` (term: definition), `Out of scope`; `Depends on`, the summaries of the stories it depends on.
- **Labels** and **required fields** as the adapter says.

Then check the drafts with `node <app> leaks <drafts file>`, and rewrite every reported line that is not ordinary prose about the product (a story about a "board" feature is fine). Run the check again after applying card notes and before every create or comment call. The `### S<n>` headings are for the local preview and are never sent.

With `--dry-run`, stop here: close with the drafts path, the slice count and the check result.

Otherwise write the next gate file `work/gate-<n>.json` (format in the storm skill's `references/notation.md`), step `publish`, title `<connector name> <item label>s`:
- one card per story: id `S<n>`, `kind` `model`, `type` `choice`, text = the summary, `context` = `<criteria count> criteria · depends on <slices> · <repos>` (add `· matches <key>` for a duplicate), options `["Create", "Skip"]` (`["Skip", "Create"]` for a duplicate), `recommended` 0, `preview` `{ "file": "<drafts file>", "section": "S<n>" }`;
- when the connector has `comment`, one card `C1`: `Post the high-level plan as a comment on <key>?`, options `["Post", "Don't post"]`, `recommended` 0.

Run the Gate procedure of the storm skill (`../storm/SKILL.md`). A note on a card is an edit to that story (rename, add a criterion, merge): apply it to the drafts first. `skipped` or `product` cards are not created.

# Step 3: Create

1. Create the stories answered Create, in delivery order, each attached to the container. After each, add `<connector name>: <item key>` to the brief's Tracking line (entries separated by ` · `) and to the drafts file, and log an `R<n>` line.
2. Link each story to the stories it depends on (`linkBlocks`, or its fallback).
3. When `C1` says Post, add plan sections 1–10 condensed to the decisions, architecture, end-to-end flow, contracts, NFRs, rollout, risks and delivery order, as one comment on the container, under the Standalone content rules (the plan itself carries IDs and the session's name: strip them, state each decision as a fact).

4. Remove this gate's answers file from `Pending decisions` in the board's Status (none left: `none`): publish decisions need no modeler run.

Done when every selected slice has a key on its Tracking line and every dependency is linked or written into the description.

Close with a table `Slice | Key | Summary | Blocked by`, the container key, and any capability that was skipped.

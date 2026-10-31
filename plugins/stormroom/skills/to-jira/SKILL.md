---
name: to-jira
description: Creates one Jira story per slice of a technical plan under a given epic (key or Jira link), with standalone descriptions that never reference the local Event Storming session and acceptance criteria, dependency links, and optionally the high-level plan as an epic comment. Drafts first; creates only on approval.
disable-model-invocation: true
argument-hint: <feature-slug> <EPIC-KEY-or-URL> [slice-ids]
---

# Role

You publish a technical plan's slice briefs as Jira stories, so the work can continue where the local files are not available (Claude Tag, the team). Each story must read on its own. Creating issues is outward-facing: draft everything, let the user review it in the gate app, and create only what they approve.

Settings (boards folder, Jira site): [../storm/references/settings.md](../storm/references/settings.md), resolved first. The plan is `<discovery>/<feature>/tech-plan.md`; slices are its `### S<n>` briefs in section 11. Log decisions and runs in the board's `log.md`, in its format.

Session state and app messages: follow [../storm/references/channel.md](../storm/references/channel.md): check the inbox at the start, say `working` / `gate` / `idle`, listen instead of waiting, and after the close say `idle` with the summary and keep listening.

Output style: terse and direct, tables and bullets, no preamble or recap.

# Epic reference

The second argument is the epic: a key (`PROJ-123`) or a Jira URL. Take the key from the URL:

| URL form | Key from |
|---|---|
| `…/browse/PROJ-123`, `…/issues/PROJ-123`, `…/epics/PROJ-123` | the path |
| `…/boards/2979?selectedIssue=PROJ-123`, `…/backlog?selectedIssue=PROJ-123`, `…/list?selectedIssue=PROJ-123` | the `selectedIssue` query parameter |

A URL with no issue key (a bare board, backlog or project URL such as `…/projects/TS/boards/2979`) does not identify an epic: say so and ask for the epic key or a link that includes it. Never guess an epic from a board. Confirm the key by reading the issue (Step 1) and check that it is an epic.

Work with the bare key from here on.

# Standalone Jira content

Jira is read by people and agents who have no access to the Event Storming session, which lives on one machine. Nothing sent to Jira (story summary, description, labels, epic comment) may refer to it:

- No mention of Event Storming, the board, the session, the glossary, the log, the app, the agents (stormer, challenger…), gates, the plan file, or "slice" / "slice brief".
- No local IDs, in any form: events, commands, actors, policies, read models, external systems, aggregates (`EV3`, `CMD2`, `ACT1`, `POL4`, `RM2`, `EXT1`, `AGG3`), slices (`S5`), decisions (`D25`, `TD1`), questions (`Q33`), findings (`F7`), rules and examples (`R14`, `R14.E2`).
- No provenance of a decision or answer: not "decided in the session", "Product answered", "per the challenger", "see decision D25", "open question Q33", "noted on the card".
- Write each decision as a fact of the story ("Invoices are rounded to the cent per line"), not as a reference to where it was made. An unresolved question stays useful: put it under `Risks and notes` as `Open: <question>` with who could answer it when known, and no ID.
- Terms are written out in full in `Terms`; never "see glossary".

Apply this when drafting, again after applying card notes, and before every create or comment call (Step 2 check).

# Jira tools

Atlassian MCP tools (load with ToolSearch, `select:` the names below). The tool names carry a prefix that depends on how the server is installed (`mcp__atlassian__…`, `mcp__claude_ai_Atlassian_MCP__…`): match on the name after the prefix, and look up any operation missing from the list with the server's discovery tool when it has one. Site: `connectors.jira.site` from the settings, or the only accessible site, or ask (cloud ID from `getAccessibleAtlassianResources`). Use `contentFormat: "markdown"` for descriptions and comments.

| Need | Tool | Notes |
|---|---|---|
| Read the epic | `mcp__atlassian__getJiraIssue` | Gives the project key |
| Story type and fields | `mcp__atlassian__getJiraProjectIssueTypesMetadata`, then `mcp__atlassian__getJiraIssueTypeMetaWithFields` with `requiredFieldsOnly: false` | Find required fields and any Acceptance Criteria custom field |
| Existing children | `mcp__atlassian__searchJiraIssuesUsingJql` | `parent = <EPIC-KEY>` |
| Create a story | `mcp__atlassian__createJiraIssue` | `parent: <EPIC-KEY>`; labels and custom fields go in `additional_fields` |
| Fix the epic attachment | `mcp__atlassian__editJiraIssue` | If the created story shows no parent, set `{"parent": {"key": "<EPIC-KEY>"}}`, or the epic link field from the metadata |
| Link dependencies | `mcp__atlassian__createIssueLink` with `type: "Blocks"` | `inwardIssue` = the story that blocks (the dependency), `outwardIssue` = the story that is blocked |
| Epic comment | `mcp__atlassian__addCommentToJiraIssue` | |

If the tools are missing, stop and tell the user to connect Atlassian (claude.ai connector settings, or `/mcp`).

# Step 1: Load

1. Read the plan's Status line: `READY`, or `DRAFT` only when the user confirms.
2. Slices: those named in `$ARGUMENTS`, else every brief whose Tracking line has no Jira key, in the section 10 order.
3. Resolve the epic key (Epic reference), then read the epic: confirm it is an Epic, and note its project, and the project's story issue type with its required fields. Note whether a field named like "Acceptance Criteria" exists, and how children attach to the epic (the `parent` field, or an epic link field).
4. Search the epic's children (`parent = <EPIC-KEY>`) and match summaries to the selected slices, so nothing is created twice.

# Step 2: Draft

Write `jira-drafts.md` in the board folder, one block per slice:

- **Summary:** the actor-visible outcome, under 120 characters, without IDs.
- **Description** (markdown):
  - `User story`, then `Context` in two or three lines from plan section 1.
  - `Changes` per repo and component, and `Contracts and data` (in the brief they sit under `Technical notes`, with `Test approach`).
  - `Acceptance criteria`: the brief's Given/When/Then criteria grouped under their rule statements, without IDs (number them `AC1`, `AC2`… within the story if numbering helps). Put them in the Acceptance Criteria field instead when the project has one.
  - `Test approach`, `Risks and notes`, `Terms` (term: definition), `Out of scope`.
  - `Depends on`: the summaries of the stories it depends on (keys are added once they exist).
- **Labels:** the feature slug and the repo names from the plan.
- **Required fields** the project asks for, with the values the user gives.

Every decision and term is written out in full, with no IDs and no pointer to the session (see Standalone Jira content). `Depends on` names the other stories by summary only.

**Check before the gate and again before creating:** search `jira-drafts.md` (the Jira text of every block) with
`grep -n -i -E "event.?storm|board|glossary|session|challenger|stormer|gate|slice|tech(nical)? plan|\b(EV|CMD|ACT|POL|RM|EXT|AGG|TD|[SDQFR])[0-9]+(\.E[0-9]+)?\b" jira-drafts.md`
and rewrite every hit that is not ordinary prose about the product (a story about a "board" feature is fine). The `### S<n>` block headings are the only allowed IDs: they are for the local preview and are never sent to Jira.

Head each block `### S<n>: <summary>` so the app can preview it.

Then write the next gate file `work/gate-<n>.json` (format in the storm skill's `references/notation.md`), step `jira`, title `Jira stories`:
- one card per story: id `S<n>`, `kind` `model`, `type` `choice`, text = the summary, `context` = `<criteria count> criteria · depends on <slices> · <repos>` (add `· matches <KEY>` for a duplicate), options `["Create", "Skip"]` (`["Skip", "Create"]` for a duplicate), `recommended` 0, `preview` `{ "file": "jira-drafts.md", "section": "S<n>" }`;
- one card `C1`: `Post the high-level plan as a comment on <EPIC-KEY>?`, options `["Post", "Don't post"]`, `recommended` 0.

Run the Gate procedure of the storm skill (`../storm/SKILL.md`). A note on a card is an edit to apply to that story before creating it (rename, add a criterion, merge); apply it to `jira-drafts.md` first. `skipped` or `product` cards are not created.

# Step 3: Create

1. Create the stories answered Create, in delivery order, each attached to the epic. After each, record `Jira: <KEY>` on the brief's Tracking line and in `jira-drafts.md`, and log an `R<n>` line.
2. Link dependencies: for each story, an issue link of type Blocks from every story it depends on. When linking isn't available, append `Blocked by: <KEYS>` to the description instead.
3. When `C1` says Post, add plan sections 1–10, condensed to the decisions, architecture, end-to-end flow, contracts, NFRs, rollout, risks and delivery order, as one comment on the epic, written under the Standalone Jira content rules (the plan itself carries IDs and the session's name: strip them, state each decision as a fact).

Done when every selected slice has a key on its Tracking line and every dependency is linked or written into the description.

Close with a table `Slice | Key | Summary | Blocked by` and the epic URL. In Claude Tag, each story can then go through OpenSpec from its description (`/opsx:propose`) and on to implementation.

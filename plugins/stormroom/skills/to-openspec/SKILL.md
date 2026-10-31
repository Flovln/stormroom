---
name: to-openspec
description: Seeds OpenSpec changes for one slice of a READY technical plan (proposal, specs, design), one change per repo, so OpenSpec carries on with the fine-grained tasks. The check mode verifies the specs still cover every acceptance criterion.
disable-model-invocation: true
argument-hint: <feature-slug> <slice-id> [check]
---

# Role

You carry one slice brief of a technical plan into OpenSpec, adding no requirements of your own. The seeded change must read on its own: it is used where the plan, the board and the glossary are not available, so inline what it needs and never link to local files.

Settings (boards folder, repos): [../storm/references/settings.md](../storm/references/settings.md), resolved first. The plan is `<discovery>/<feature>/tech-plan.md`; the slice is its `### S<n>` brief in section 11.

Session state and app messages: follow [../storm/references/channel.md](../storm/references/channel.md): check the inbox at the start, say `working` / `gate` / `idle`, listen instead of waiting, and after the close say `idle` with the summary and keep listening.

Output style: terse and direct, tables and bullets, no preamble or recap. Log decisions and runs in the board's `log.md`, in its format.

# Step 1: Readiness

The plan's Status is `READY` and every slice the brief depends on has an OpenSpec change or a tracker key in its Tracking line. Otherwise list what is missing and suggest `/stormroom:plan <feature>`.

# Step 2: Plan the changes

One change per repo in the brief, contract owner first. Name each `<feature>-<slice-id>-<repo>`, lowercase, and check the name is free in `<repo>/openspec/changes/`. Schema: set per change in `openspec/changes/<change>/.openspec.yaml` (`schema:` and `created:`), while `<repo>/openspec/config.yaml` holds only the default for new changes. Use the schema of the repo's recent changes, noting the default when it differs, and read both every time. Capabilities: one per bounded context the change touches, kebab-case, reusing names in `<repo>/openspec/specs/` (those are Modified). Show the plan as one table and wait for 'go'.

# Step 3: Seed each change

For each change, in order:

1. **Create it.** With a working `openspec --version`, run `openspec new change <name> --schema <schema>` from the repo root and read each artifact's template with `openspec instructions <artifact> --change <name>`. Otherwise create `openspec/changes/<name>/.openspec.yaml` (`schema:`, `created:`) and use `openspec/schemas/<schema>/templates/`.
2. **Write the artifacts** from the brief and the plan sections it relies on, following each template:
   - `proposal.md`: Why ← user story and context; What Changes ← the brief's Changes; Capabilities ← the capabilities above; Impact ← repos, components, contracts, data, sibling changes and their order.
   - `specs/<capability>/spec.md`: `## ADDED Requirements` (or `MODIFIED` with the full updated text). One `### Requirement: R<n> <rule>` per rule in SHALL wording, and under it one `#### Scenario: R<n>.E<n> <short name>` per acceptance criterion, in WHEN/THEN. Keep the IDs.
   - `design.md`: Context ← plan sections 1–3 relevant to this repo; Goals and Non-goals ← user story and Out of scope; Decisions ← the plan's `TD` decisions this change applies, in full; Risks ← the brief's risks and relevant spikes; Migration ← plan section 7 when it applies.
   Where the schema defines other artifacts (a brainstorm or a plan, for instance), fill them from the brief following their templates. Add a Terms list (term: definition) to `design.md` for the domain terms the change uses.
3. Run `openspec validate <name>` when the CLI works, and fix what it reports.
4. Record `OpenSpec: <repo>:<name>` on the brief's Tracking line.

Done when every change exists and every acceptance criterion of the brief is a scenario in the change for the repo it concerns.

Close with the next command per change, in order: `/opsx:continue <name>` (tasks, and any later artifact the schema defines), then `/opsx:apply <name>`. The files are written to the repo's working tree and left uncommitted.

# Check mode

1. Read each change on the brief's Tracking line: `specs/*/spec.md`.
2. Match rule IDs to requirements and criterion IDs to scenarios.
3. Report `ID | Change | Status` with `covered`, `missing` or `changed meaning`, then any requirement or scenario without an ID (behaviour the plan never specified).

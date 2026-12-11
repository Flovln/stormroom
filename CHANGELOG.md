# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Until 1.0.0, a minor version may change the board, config or connector formats; each such change says how to migrate.

## [Unreleased]

### Added

- `agents` in `.stormroom/config.json` sets the model one agent runs on, for example `"agents": { "archaeologist": { "model": "sonnet" } }`.
- `domainDocs.destination` in `.stormroom/config.json` says where the `domainDocs` integration writes the glossary and ADRs: a folder or a page URL such as Confluence. `/stormroom:init` asks for it when the slot is set.

- Gate app: plan comments sit on the text they quote, highlighted with a pin in the margin; threads open in a popover, a Comments panel (<kbd>M</kbd>) lists and filters them all, and <kbd>]</kbd> / <kbd>[</kbd> step through them. <kbd>C</kbd> comments on the paragraph you are reading.
- Gate app: a Back pill (and <kbd>⌫</kbd>) returns to where you were after jumping from the outline, a change or a comment.
- Gate app: a connection pill in the nav (click to copy the listen command), optional desktop notifications when it is your turn, and a tab title and favicon that show the session state.
- Gate app: slice briefs read as user story, acceptance criteria (Given / When / Then), changes per repo and risks, with the rest folded; the Slices view and the side panel use the same layout, and slice statuses filter the list.
- Gate app: a sticky-note legend on the timeline, and long timeline segments scroll sideways instead of shrinking.

### Changed

- The `domainDocs` integration no longer writes into a repo: `mattpocock-skills:domain-modeling` used to create `GLOSSARY.md` and `docs/adr/` in the repo; it now writes to `domainDocs.destination`, by default `<discoveryRoot>/domain-docs`. A destination inside one of the configured repos is refused. To migrate, move an existing `GLOSSARY.md` and `docs/adr/` to the destination.
- No agent pins a model any more: the `stormer` and `archaeologist` ran on Sonnet, and now follow your session's model (or your default subagent model) like the others. To keep Sonnet for them, set it under `agents` in the config.
- Gate app: SVG nav icons, a type scale, counts highlighted only when they need you, plan view options in a View menu, lighter tables whose long cells break into clauses, and nested bullets on the overview.

## [0.1.0] - 2026-10-31

First public version.

### Added

- `/stormroom:storm`: simulated Event Storming from a PRD, with stormer, archaeologist, modeler and challenger agents and three gates, pause and resume, and a Product gate.
- `/stormroom:plan`: a self-contained technical plan with one brief per slice, reviewed section by section.
- `/stormroom:publish`: stories in a tracker through a connector, drafted, checked for leaks, approved, created and linked; `--dry-run` drafts only.
- Connectors: Jira (tested) and markdown files (example), and project connectors in `.stormroom/connectors/`.
- `/stormroom:to-openspec`: OpenSpec changes from a slice brief, with a coverage check.
- `/stormroom:init` and `.stormroom/config.json`: boards folder, repos, planner guidelines, integrations, port, connector settings.
- Integration slots for skills from other plugins (`prdReview`, `domainDocs`, `productQuestions`, `implementation`), with a mattpocock-skills preset.
- The gate app: answer cards, plan review with comments and change tracking, chat and Run buttons that drive the session, diagrams, glossary, log with token counts.
- A complete example (a fictional online bank's monthly fee invoicing) and `npm run demo`.

### Formats

- Config `schemaVersion` 1, connector manifest `schemaVersion` 1, board format 1 (`board.md`, `log.md`, `work/gate-<n>.json`, `work/answers-<n>.json`).

[Unreleased]: https://github.com/Flovln/stormroom/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Flovln/stormroom/releases/tag/v0.1.0

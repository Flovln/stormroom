# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Until 1.0.0, a minor version may change the board, config or connector formats; each such change says how to migrate.

## [Unreleased]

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

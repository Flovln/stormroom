# Contributing

Thanks for helping. Bug reports, connectors for other trackers, and improvements to the prompts are all welcome.

## Layout

| Path | Content |
|---|---|
| `plugins/stormroom/skills/` | The commands, one folder each (`SKILL.md`, templates, references) |
| `plugins/stormroom/agents/` | The agents the commands start |
| `plugins/stormroom/connectors/` | Bundled tracker connectors (`connector.json` and `adapter.md`) |
| `plugins/stormroom/app/` | The gate app: `server.mjs`, `lib/` (config, connectors), `public/` (the UI as ES modules) |
| `examples/online-bank/` | A complete example board, plan and published stories |
| `test/`, `e2e/` | Unit and server tests (`node --test`), browser smoke test (Playwright) |
| `docs/` | User documentation; `docs/reference.md` is generated |

## Setup

```
git clone https://github.com/Flovln/stormroom && cd stormroom
scripts/install-hooks.sh        # pre-commit checks and commit message format
npm install                     # dev only: Playwright for the browser test
npx playwright install chromium
```

Try your changes in a session without installing anything: `claude --plugin-dir ./plugins/stormroom`.

## Checks

| Command | What it runs |
|---|---|
| `scripts/check.sh` | Everything CI runs: no machine paths or personal emails, unit and server tests, a parse of every UI module, and the reference docs being up to date |
| `npm test` | Unit and server tests only |
| `npm run e2e` | The UI in Chromium on the example board: every view, diagrams, side panel, no page error |
| `npm run demo` | Serves the example board on port 4848 |
| `npm run record` | Re-records `docs/media/demo.webp` from the example (needs `img2webp`); the full video goes to `.demo/demo.webm` |
| `node scripts/gen-docs.mjs` | Regenerates `docs/reference.md` after changing a skill, agent or connector |

CI runs `scripts/check.sh` on every push and pull request. It makes no LLM call and needs no secret.

## Guidelines

- **Runtime has no dependencies.** The plugin must run with Node and nothing installed; dev tooling stays in `devDependencies`.
- **Prompts are code.** Keep skills and agents terse, one instruction per line of thought, and test a changed flow on the example (`--plugin-dir`, then a real run) before opening a pull request.
- **Nothing project-specific in the plugin.** Paths, repos, sites and conventions belong in `.stormroom/config.json`.
- **Commits:** small, one concern each, `type(scope): subject` in at most 72 characters (`feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci`, `chore`), with a body that says why.
- **Versioning:** [Semantic Versioning](https://semver.org). The version in `plugins/stormroom/.claude-plugin/plugin.json` is what installs update to; changes are listed in `CHANGELOG.md`.

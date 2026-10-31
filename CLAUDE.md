# stormroom

Claude Code plugin: simulated Event Storming (skills, agents, local gate app). Layout and checks: CONTRIBUTING.md. Releases: RELEASING.md.

## Working rules

- Run `scripts/install-hooks.sh` once per clone. Run `scripts/check.sh` before pushing, and `npm run e2e` after touching the gate app.
- After changing a skill, agent or connector, regenerate the reference: `node scripts/gen-docs.mjs`.
- The plugin has no runtime dependencies; dev tools only in `devDependencies`. Nothing project-specific in the plugin: it belongs in `.stormroom/config.json`.
- Commits: small, one concern each, `type(scope): subject` (72 chars max), body says what and why. List user-visible changes under Unreleased in CHANGELOG.md.
- Author identity is the repo-local GitHub noreply address; never override it. Keep the `Co-Authored-By` trailer on every commit and in every PR description.
- Never push or open a PR unless asked.
- Never commit machine-specific paths, personal emails, employer or customer names, or real data. Examples use the fictional bank in `examples/`.
- The private-pattern denylist lives outside the repo (`~/.config/stormroom/denylist.txt`); do not copy its content into any file.

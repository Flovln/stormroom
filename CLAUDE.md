# stormroom

Claude Code plugin: simulated Event Storming (skills, agents, local gate app). Work in progress.

## Working rules

- Run `scripts/install-hooks.sh` once per clone. Run `scripts/check.sh` before pushing.
- Commits: small, one concern each, `type(scope): subject` (72 chars max), body says what and why.
- Author identity is the repo-local GitHub noreply address; never override it. Keep the `Co-Authored-By` trailer on every commit and in every PR description.
- Never push or open a PR unless asked.
- Never commit machine-specific paths, personal emails, employer or customer names, or real data. Examples use the fictional bank in `examples/`.
- The private-pattern denylist lives outside the repo (`~/.config/stormroom/denylist.txt`); do not copy its content into any file.

# Releasing

## A release

1. Make sure `CHANGELOG.md` lists the changes under `## [Unreleased]`, with a migration note for any format change.
2. Run `npm run e2e`, and `npm run record` when the UI changed (commit the new `docs/media/demo.webp`).
3. `scripts/release.sh <version>`: bumps `plugins/stormroom/.claude-plugin/plugin.json`, dates the changelog section, runs the checks, commits and tags `v<version>`.
4. `git push origin main --follow-tags`.
5. `gh release create v<version> .demo/demo.webm --title "stormroom <version>" --notes "<the changelog section>"`.

Installed copies update to the version in `plugin.json`: users get it with `/plugin marketplace update stormroom`, or automatically at startup when auto-update is on.

## Going public (once)

1. **Nothing private in the history.** `git log --all -p | grep -inE -f ~/.config/stormroom/denylist.txt` prints nothing, and `git log --all --format='%ae %ce' | sort -u` shows only noreply addresses.
2. **Examples are fictional.** Read `examples/` once more for real names, customers or data.
3. **Repository settings:** enable private vulnerability reporting (Security), protect `main` with the `ci` check, add a description and topics (`claude-code`, `claude-code-plugin`, `event-storming`, `ddd`), and check that the Actions spending limit is $0.
4. **Flip the visibility:** `gh repo edit Flovln/stormroom --visibility public --accept-visibility-change-consequences`. Then upload `docs/media/social-preview.png` under Settings → General → Social preview → Edit: the section only appears once the repo is public.
5. **Install from a clean config:** `/plugin marketplace add Flovln/stormroom`, `/plugin install stormroom@stormroom`, then `/stormroom:init` in an empty folder.
6. **Optional:** submit the plugin to the Claude Code plugin directory.

#!/usr/bin/env bash
# Cuts a release locally: scripts/release.sh <version>
# Bumps plugins/stormroom/.claude-plugin/plugin.json, dates the Unreleased section of CHANGELOG.md,
# runs the checks, commits and tags v<version>. Pushing stays a separate, deliberate step.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

version="${1:?usage: scripts/release.sh <version, e.g. 0.2.0>}"
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "version must be MAJOR.MINOR.PATCH" >&2; exit 1; }
[[ -z $(git status --porcelain) ]] || { echo "working tree is not clean" >&2; exit 1; }
git rev-parse -q --verify "refs/tags/v$version" >/dev/null && { echo "tag v$version already exists" >&2; exit 1; }
grep -q '^## \[Unreleased\]' CHANGELOG.md || { echo "CHANGELOG.md has no Unreleased section" >&2; exit 1; }

manifest=plugins/stormroom/.claude-plugin/plugin.json
node -e '
  const fs = require("fs"); const [file, v] = process.argv.slice(1);
  const m = JSON.parse(fs.readFileSync(file, "utf8")); m.version = v;
  fs.writeFileSync(file, JSON.stringify(m, null, 2) + "\n");
' "$manifest" "$version"

today=$(date +%Y-%m-%d)
previous=$(git describe --tags --abbrev=0 2>/dev/null || true)
node -e '
  const fs = require("fs"); const [v, day, prev] = process.argv.slice(1);
  let s = fs.readFileSync("CHANGELOG.md", "utf8");
  s = s.replace("## [Unreleased]\n", `## [Unreleased]\n\n## [${v}] - ${day}\n`);
  s = s.replace(/^\[Unreleased\]: .*$/m, `[Unreleased]: https://github.com/Flovln/stormroom/compare/v${v}...HEAD\n[${v}]: https://github.com/Flovln/stormroom/${prev ? `compare/${prev}...v${v}` : `releases/tag/v${v}`}`);
  fs.writeFileSync("CHANGELOG.md", s);
' "$version" "$today" "$previous"

scripts/check.sh
git add "$manifest" CHANGELOG.md
git commit -m "chore(release): $version" -m "Bump the plugin to $version and date its changelog section."
git tag -a "v$version" -m "stormroom $version"
echo "Tagged v$version. Publish with: git push origin main --follow-tags, then a GitHub release with .demo/demo.webm attached."

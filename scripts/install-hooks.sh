#!/usr/bin/env bash
# Points git at the versioned hooks. Run once per clone: scripts/install-hooks.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
git config core.hooksPath scripts/hooks
chmod +x scripts/check.sh scripts/hooks/*
echo "hooks installed (core.hooksPath = scripts/hooks)"

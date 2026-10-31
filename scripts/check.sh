#!/usr/bin/env bash
# Repo checks. Run by the pre-commit hook, by CI, and by hand: scripts/check.sh
#   scripts/check.sh --message <file>   only scan a commit message (commit-msg hook)
#
# Add a new check as a function and call it from the bottom of the file.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

only_message=""
if [[ ${1:-} == "--message" ]]; then
  only_message="${2:?--message needs a file}"
fi

failed=0
fail() { echo "FAIL: $*" >&2; failed=1; }

# Tracked and untracked (not ignored) files, NUL-separated.
files() {
  if [[ -n $only_message ]]; then printf '%s\0' "$only_message"; else git ls-files -co --exclude-standard -z; fi
}

# No machine-specific paths and no personal email addresses in committed content.
check_generic() {
  local hits
  hits=$(files | xargs -0 grep -nIE '/Users/[A-Za-z0-9._-]+|/home/[a-z][a-z0-9_-]+/' 2>/dev/null || true)
  [[ -z $hits ]] || fail $'machine-specific absolute path:\n'"$hits"

  hits=$(files | xargs -0 grep -nIoE '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}' 2>/dev/null \
    | grep -vE 'noreply|@example\.|git@github\.com' || true)
  [[ -z $hits ]] || fail $'email address (only noreply and example.* are allowed):\n'"$hits"
}

# Private patterns that must never reach the repo. The list is NOT committed
# (it would publish the very strings it guards): it lives on this machine.
check_denylist() {
  local list="${STORMROOM_DENYLIST:-$HOME/.config/stormroom/denylist.txt}"
  if [[ ! -f $list ]]; then
    echo "note: no local denylist at $list, private-pattern check skipped" >&2
    return 0
  fi
  local hits
  hits=$(files | xargs -0 grep -nIiE -f <(grep -vE '^[[:space:]]*(#|$)' "$list") 2>/dev/null || true)
  [[ -z $hits ]] || fail $'matches the local denylist:\n'"$hits"
}

check_generic
check_denylist

if [[ $failed -eq 0 ]]; then echo "checks passed"; fi
exit $failed

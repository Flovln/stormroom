#!/usr/bin/env bash
# Repo checks. Run by the git hooks, by CI, and by hand: scripts/check.sh
#   scripts/check.sh                    scan the working tree (tracked and untracked files)
#   scripts/check.sh --staged           scan only what is staged (pre-commit hook)
#   scripts/check.sh --message <file>   scan only a commit message (commit-msg hook)
#
# Add a new check as a function and call it from the bottom of the file.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

mode=worktree
message_file=""
case "${1:-}" in
  --staged) mode=staged ;;
  --message) mode=message; message_file="${2:?--message needs a file}" ;;
  "") ;;
  *) echo "usage: scripts/check.sh [--staged | --message <file>]" >&2; exit 2 ;;
esac

failed=0
fail() { echo "FAIL: $*" >&2; failed=1; }

# grep over the selected content; prints nothing and succeeds when there is no match.
scan() {
  case $mode in
    staged) git grep --cached -nI "$@" || true ;;
    worktree) git grep --untracked -nI "$@" || true ;;
    message) grep -nI "$@" "$message_file" || true ;;
  esac
}

# No machine-specific paths and no personal email addresses in committed content.
check_generic() {
  local hits
  hits=$(scan -E -e '/Users/[A-Za-z0-9._-]+' -e '/home/[a-z][a-z0-9_-]+/')
  [[ -z $hits ]] || fail $'machine-specific absolute path:\n'"$hits"

  hits=$(scan -oE -e '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}' \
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
  hits=$(scan -iE -f <(grep -vE '^[[:space:]]*(#|$)' "$list"))
  [[ -z $hits ]] || fail $'matches the local denylist:\n'"$hits"
}

# Unit tests (Node >= 20, no dependencies). Skipped when checking a commit message only.
check_tests() {
  [[ $mode == message ]] && return 0
  if ! command -v node >/dev/null; then
    echo "note: node not found, tests skipped" >&2
    return 0
  fi
  local out f
  out=$(node --test 2>&1) || fail $'unit tests failed:\n'"$out"
  # The UI modules run in the browser, which CI does not start: at least parse them.
  for f in plugins/stormroom/app/public/js/*.js; do
    out=$(node --check "$f" 2>&1) || fail "syntax error in $f:"$'\n'"$out"
  done
}

# docs/reference.md is generated from the plugin's files and must match them.
check_docs() {
  [[ $mode == message ]] && return 0
  command -v node >/dev/null || return 0
  local out
  out=$(node scripts/gen-docs.mjs --check 2>&1) || fail "$out"
}

check_generic
check_denylist
check_tests
check_docs

if [[ $failed -eq 0 ]]; then echo "checks passed"; fi
exit $failed

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# The checks reviews keep rejecting, run before the first push (docs/dev/02-workflow.md §2.5); the title is $1 or the first commit subject.
set -uo pipefail

base=${BASE_REF:-origin/main}
dir=$(cd "$(dirname "$0")" && pwd)
markdownlint=${MARKDOWNLINT_CMD:-"npx --yes markdownlint-cli2@0.24.0"}

case $(git branch --show-current) in release-please--branches--* | dependabot/*) exit 0 ;; esac

failed=0
fail() {
  echo "$1"
  failed=1
}

title=${1-}
[ -n "$title" ] || title=$(git log --no-merges --reverse --format=%s "$base..HEAD" | head -n 1)
PULL_REQUEST_TITLE=$title "$dir/check-pr-title.sh" >/dev/null || failed=1

# Test first: the first commit that touches production code must come after a commit that touches tests.
tests_seen=false
while IFS= read -r sha; do
  code=false tests=false
  while IFS= read -r path; do
    case $path in
      lib/* | src/* | appinfo/* | templates/* | css/*) code=true ;;
      tests/*) tests=true ;;
    esac
  done < <(git diff-tree --no-commit-id --name-only -r "$sha")
  if $code; then
    $tests_seen || fail "Commit $(git log -1 --format='%h %s' "$sha") changes code before a test commit: commit the failing test first (§2.3)."
  fi
  ! $tests || tests_seen=true
done < <(git log --no-merges --reverse --format=%H "$base..HEAD")

files=$(git diff --name-only "$base...HEAD")
mapfile -t markdown < <(printf '%s\n' "$files" | grep -E '\.md$' | while IFS= read -r f; do [ -f "$f" ] && echo "$f"; done)
if [ "${#markdown[@]}" -gt 0 ]; then
  # shellcheck disable=SC2086
  $markdownlint --no-globs "${markdown[@]}" || failed=1
fi

messages=$(git log --no-merges --format=%B "$base..HEAD")

# Code changes owe a docs or TODO.md change, or a Docs-Unchanged line in a commit message.
if printf '%s\n' "$files" | grep -qE '^(lib|src|appinfo|templates|css)/'; then
  if ! grep -qE '^(docs/|TODO\.md$)' <<<"$files" && ! grep -qE '^Docs-Unchanged: *[^ ]' <<<"$messages"; then
    fail "Code changed but neither docs/ nor TODO.md did: update them, or add 'Docs-Unchanged: <document> <reason>' to a commit body."
  fi
fi

# The pull request's doc-duty map (§2.5), judged on the commit messages.
printf '%s\n' "$files" | SPEC_MESSAGE=$messages "$dir/doc-duty.sh" ||
  fail "Before the push, add the 'Docs-Unchanged:' line to a commit body: this check does not read the description."

[ "$failed" -eq 0 ] && echo "ok: pre-push checks"
exit $failed

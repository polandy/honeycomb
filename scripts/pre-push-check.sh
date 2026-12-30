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

"$dir/commit-order.sh" || failed=1

files=$(git diff --name-only "$base...HEAD")
mapfile -t markdown < <(printf '%s\n' "$files" | grep -E '\.md$' | while IFS= read -r f; do [ -f "$f" ] && echo "$f"; done)
if [ "${#markdown[@]}" -gt 0 ]; then
  # shellcheck disable=SC2086
  $markdownlint --no-globs "${markdown[@]}" || failed=1
fi

messages=$(git log --no-merges --format=%B "$base..HEAD")

# Code changes owe a docs or TODO.md change, or a Docs-Unchanged line in a commit message.
if grep -qE '^(lib|src|appinfo|templates|css)/' <<<"$files"; then
  if ! grep -qE '^(docs/|TODO\.md$)' <<<"$files" && ! grep -qE '^Docs-Unchanged: *[^ ]' <<<"$messages"; then
    fail "Code changed but neither docs/ nor TODO.md did: update them, or add 'Docs-Unchanged: <document> <reason>' to a commit body."
  fi
fi

# The pull request's doc-duty map (§2.5), judged on the commit messages.
printf '%s\n' "$files" | SPEC_MESSAGE=$messages "$dir/doc-duty.sh" ||
  fail "Before the push, add the 'Docs-Unchanged:' line to a commit body: this check does not read the description."

# A push to an open pull request starts the screenshots check at once, so what it reads must be there already (§2.7);
# PRE_PUSH_SCREENSHOTS=skip leaves it to that CI check: the Stop hook must not go red over GitHub.
branch=$(git branch --show-current)
shots() { printf '%s\n' "$files" | SPEC_HEAD_REF=$branch PULL_REQUEST_BODY=$1 SCREENSHOT_COMMENTS=$2 "$dir/check-pr-screenshots.sh"; }
if [ "${PRE_PUSH_SCREENSHOTS-}" != skip ] && git rev-parse -q --verify "refs/remotes/origin/$branch" >/dev/null && ! shots '' '' >/dev/null; then
  if pr=$(gh pr list --head "$branch" --state open --json number --jq '.[0].number // empty') &&
    { [ -z "$pr" ] || { body=$(gh pr view "$pr" --json body --jq .body) &&
      comments=$(gh pr view "$pr" --json comments --jq '.comments[].body'); }; }; then
    [ -z "$pr" ] || shots "$body" "$comments" || failed=1
  else
    fail "UI paths changed on a pushed branch, but gh could not read its pull request: the screenshots are unchecked."
  fi
fi

[ "$failed" -eq 0 ] && echo "ok: pre-push checks"
exit $failed

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Exits 0 when main commit COMMIT_SHA may reuse its merged pull request's CI: the PR head has the same tree and a green `CI gate`,
# and the parent's `CI gate` on main is green; exits 1 (full run) otherwise, and on any API doubt (docs/dev/02-workflow.md §2.6).
set -uo pipefail

GATE_NAME="CI gate"
BASE_BRANCH=main
repo=${GH_REPO:?}
sha=${COMMIT_SHA:?}

full() {
  echo "full run: $1" >&2
  exit 1
}

# Prints "done <conclusion>", "pending" or "none" for the newest gate run of commit $1; fails on any API doubt.
gate_of() {
  gh api "repos/$repo/commits/$1/check-runs?per_page=100" 2>/dev/null | jq -er --arg name "$GATE_NAME" '
    [.check_runs[] | select(.name == $name)] | sort_by(.id) | last
    | if . == null then "none" elif .status != "completed" then "pending" else "done \(.conclusion)" end' 2>/dev/null
}

# Prints the commit object of $1; fails on any API doubt.
commit_of() {
  gh api "repos/$repo/git/commits/$1" 2>/dev/null | jq -ec 'select(.tree.sha | strings)' 2>/dev/null
}

commit=$(commit_of "$sha") || full "could not read the commit $sha"
tree=$(jq -r '.tree.sha' <<<"$commit")
parent=$(jq -r '.parents[0].sha // empty' <<<"$commit")
pulls=$(gh api "repos/$repo/commits/$sha/pulls?per_page=100" 2>/dev/null | jq -r --arg sha "$sha" --arg base "$BASE_BRANCH" '
  .[] | select(.merged_at != null and .merge_commit_sha == $sha and .base.ref == $base) | "\(.number) \(.head.sha)"' 2>/dev/null)
[ $? -eq 0 ] || full "could not read the pull requests of $sha"

# The parent's green gate on main proves the paths the pull request did not touch, which its own CI skipped.
[ -n "$parent" ] && [ "$(gate_of "$parent")" = "done success" ] || full "the $GATE_NAME of the parent ${parent:-(none)} is not green"

while read -r number head; do
  [ -n "$head" ] || continue
  [ "$(commit_of "$head" | jq -r '.tree.sha' 2>/dev/null)" = "$tree" ] || continue
  [ "$(gate_of "$head")" = "done success" ] || continue
  echo "$GATE_NAME passed on pull request #$number ($head), whose head has the tree of $sha" >&2
  exit 0
done <<<"$pulls"

full "no merged pull request of $sha has its tree and a green $GATE_NAME"

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Exits 0 when main commit COMMIT_SHA may reuse its merged pull request's CI: the PR head, or a commit pushed to fanin/train,
# has the same tree and a green `CI gate` and `full set`, and so has the parent on main; exits 1 (full run) otherwise, and on any API doubt (docs/dev/02-workflow.md §2.6).
set -uo pipefail

# Each check proves only half of the jobs once the costly ones run at the merge turn.
CHECKS=("CI gate" "full set")
CHECK_NAMES="CI gate and full set"
TRAIN_BRANCH=fanin/train
BASE_BRANCH=main
repo=${GH_REPO:?}
sha=${COMMIT_SHA:?}

full() {
  echo "full run: $1" >&2
  exit 1
}

# Prints "done <conclusion>", "pending" or "none" for the newest run of check $2 on commit $1; fails on any API doubt.
check_of() {
  gh api "repos/$repo/commits/$1/check-runs?check_name=${2// /%20}&per_page=100" 2>/dev/null | jq -er --arg name "$2" '
    [.check_runs[] | select(.name == $name)] | sort_by(.id) | last
    | if . == null then "none" elif .status != "completed" then "pending" else "done \(.conclusion)" end' 2>/dev/null
}

# Passes when the newest run of every check on commit $1 succeeded.
checks_green() {
  local name
  for name in "${CHECKS[@]}"; do [ "$(check_of "$1" "$name")" = "done success" ] || return 1; done
}

# Passes when no check on commit $1 speaks against its tree: each is green or missing, never red, unfinished or unreadable.
checks_silent() {
  local name
  for name in "${CHECKS[@]}"; do case $(check_of "$1" "$name") in "done success" | none) ;; *) return 1 ;; esac; done
}

# jq: the newest of a list of runs, only when every one finished and the newest succeeded; a re-run keeps its id, so the start decides.
NEWEST_SUCCESS='def newest_success: if all(.[]; .status == "completed" and (.run_started_at | type) == "string")
  then max_by([.run_started_at, .id]) | select(.conclusion == "success") else empty end;'

# Passes when every CI run of commit $1 finished and the newest succeeded: a run still going lists neither check yet.
runs_succeeded() {
  gh api "repos/$repo/actions/workflows/ci.yml/runs?head_sha=$1&per_page=100" 2>/dev/null | jq -e "$NEWEST_SUCCESS"'
    select(.total_count == (.workflow_runs | length)) | .workflow_runs | newest_success' >/dev/null 2>&1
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

# The parent's green checks on main prove the paths the pull request did not touch, which its own CI skipped.
[ -n "$parent" ] && checks_green "$parent" || full "$CHECK_NAMES of the parent ${parent:-(none)} are not both green"

train_allowed=true
while read -r number head; do
  [ -n "$head" ] || continue
  head_tree=$(commit_of "$head" | jq -r '.tree.sha' 2>/dev/null)
  [ -n "$head_tree" ] || train_allowed=false
  [ "$head_tree" = "$tree" ] || continue
  if ! checks_green "$head"; then
    checks_silent "$head" && runs_succeeded "$head" || train_allowed=false
    continue
  fi
  echo "$CHECK_NAMES passed on pull request #$number ($head), whose head has the tree of $sha" >&2
  exit 0
done <<<"$pulls"

# The newest push run of this tree on the train decides alone, even after the branch moved on; a fork cannot start a push run here.
if [ "$train_allowed" = true ]; then
  head=$(gh api "repos/$repo/actions/workflows/ci.yml/runs?branch=$TRAIN_BRANCH&event=push&per_page=100" 2>/dev/null | jq -r --arg tree "$tree" --arg branch "$TRAIN_BRANCH" "$NEWEST_SUCCESS"'
    [.workflow_runs[] | select(.event == "push" and .head_branch == $branch and .head_commit.tree_id == $tree)]
    | newest_success | .head_sha // empty' 2>/dev/null)
  if [ -n "$head" ] && checks_green "$head"; then
    echo "$CHECK_NAMES passed on the $TRAIN_BRANCH commit $head, which has the tree of $sha" >&2
    exit 0
  fi
fi

full "no merged pull request of $sha has its tree and a green $CHECK_NAMES, and no $TRAIN_BRANCH commit has"

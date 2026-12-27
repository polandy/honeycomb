#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Passes at once on the green `CI gate` and `full set` of the merged release pull request whose head has RELEASE_SHA's tree; otherwise waits for
# the newest run of both checks on RELEASE_SHA to appear and finish, then fails unless both succeeded; any API doubt fails closed.
set -uo pipefail

CHECKS=("CI gate" "full set")
CHECK_NAMES="CI gate and full set"
RELEASE_BRANCH_PREFIX="release-please--"
repo=${GH_REPO:?}
sha=${RELEASE_SHA:?}

polls=${RELEASE_GATE_POLLS:-90}
interval=${RELEASE_GATE_INTERVAL:-20}
sleep_cmd=${RELEASE_GATE_SLEEP:-sleep}

# Prints "none", "pending" or "done <conclusion>" for the newest run of check $2 on commit $1; exits 1 on any API doubt.
read_verdict() {
  local answer commit=$1 name=$2
  answer=$(gh api "repos/$repo/commits/$commit/check-runs?check_name=${name// /%20}&per_page=100" 2>&1) || {
    echo "could not read the check runs of $commit: $answer" >&2
    exit 1
  }
  # The newest run (highest id) of the check decides.
  jq -r --arg name "$name" '
    [.check_runs[] | select(.name == $name)] | sort_by(.id) | last
    | if . == null then "none"
      elif .status != "completed" then "pending"
      else "done \(.conclusion)" end' <<<"$answer" 2>/dev/null || {
    echo "could not read the check runs of $commit: unexpected answer" >&2
    exit 1
  }
}

# Prints "<verdict>|<check>" of the check that decides on commit $1: a red one first, then an unfinished one; exits 1 on any API doubt.
deciding_verdict() {
  local name verdict open=
  for name in "${CHECKS[@]}"; do
    verdict=$(read_verdict "$1" "$name") || exit 1
    case "$verdict" in
      "done success") ;;
      none | pending) open=${open:-$verdict|$name} ;;
      *) echo "$verdict|$name"; return ;;
    esac
  done
  echo "${open:-done success|$CHECK_NAMES}"
}

# Prints the tree hash of commit $1; fails on any API doubt.
tree_of() {
  gh api "repos/$repo/git/commits/$1" 2>/dev/null | jq -er '.tree.sha | strings' 2>/dev/null
}

# Passes when a merged release pull request's head has the released tree and both checks green; any doubt falls back to the wait.
release_pr_gate() {
  local pulls tree number head
  pulls=$(gh api "repos/$repo/commits/$sha/pulls?per_page=100" 2>/dev/null) || return 1
  tree=$(tree_of "$sha") || return 1
  while read -r number head; do
    [ "$(tree_of "$head")" = "$tree" ] || continue
    [[ $(deciding_verdict "$head" 2>/dev/null) == "done success|"* ]] || continue
    echo "$CHECK_NAMES passed on the release pull request #$number ($head), whose head has the tree of $sha"
    return 0
  done < <(jq -r --arg prefix "$RELEASE_BRANCH_PREFIX" '.[]
    | select(.merged_at != null and (.head.ref | startswith($prefix)))
    | "\(.number) \(.head.sha)"' <<<"$pulls" 2>/dev/null)
  return 1
}

release_pr_gate && exit 0

for ((attempt = 1; ; attempt++)); do
  verdict=$(deciding_verdict "$sha") || exit 1
  check=${verdict#*|} verdict=${verdict%%|*}
  case "$verdict" in none | pending) ;; *) break ;; esac
  [ "$attempt" -lt "$polls" ] && { echo "$check is $verdict on $sha; waiting ($attempt/$polls)" >&2; "$sleep_cmd" "$interval"; continue; }
  break
done

case "$verdict" in
  "done success") echo "$check passed on $sha" ;;
  none) echo "no $check check run on $sha; run the CI workflow for it (workflow_dispatch) before releasing" >&2; exit 1 ;;
  pending) echo "$check did not finish on $sha in time; re-run this job when it has" >&2; exit 1 ;;
  *) echo "$check did not succeed (${verdict#done }) on $sha" >&2; exit 1 ;;
esac

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Waits for the newest `CI gate` check run of RELEASE_SHA to appear and finish, then fails unless it succeeded; any API doubt fails closed.
set -uo pipefail

GATE_NAME="CI gate"
repo=${GH_REPO:?}
sha=${RELEASE_SHA:?}

polls=${RELEASE_GATE_POLLS:-180}
interval=${RELEASE_GATE_INTERVAL:-20}
sleep_cmd=${RELEASE_GATE_SLEEP:-sleep}

# Prints "none", "pending" or "done <conclusion>" for the newest gate run; exits 1 on any API doubt.
read_verdict() {
  local answer
  answer=$(gh api "repos/$repo/commits/$sha/check-runs?per_page=100" 2>&1) || {
    echo "could not read the check runs of $sha: $answer" >&2
    exit 1
  }
  # The newest run (highest id) of the gate decides.
  jq -r --arg name "$GATE_NAME" '
    [.check_runs[] | select(.name == $name)] | sort_by(.id) | last
    | if . == null then "none"
      elif .status != "completed" then "pending"
      else "done \(.conclusion)" end' <<<"$answer" 2>/dev/null || {
    echo "could not read the check runs of $sha: unexpected answer" >&2
    exit 1
  }
}

for ((attempt = 1; ; attempt++)); do
  verdict=$(read_verdict) || exit 1
  case "$verdict" in none | pending) ;; *) break ;; esac
  [ "$attempt" -lt "$polls" ] && { echo "$GATE_NAME is $verdict on $sha; waiting ($attempt/$polls)" >&2; "$sleep_cmd" "$interval"; continue; }
  break
done

case "$verdict" in
  "done success") echo "$GATE_NAME passed on $sha" ;;
  none) echo "no $GATE_NAME check run on $sha; run the CI workflow for it (workflow_dispatch) before releasing" >&2; exit 1 ;;
  pending) echo "$GATE_NAME did not finish on $sha in time; re-run this job when it has" >&2; exit 1 ;;
  *) echo "$GATE_NAME did not succeed (${verdict#done }) on $sha" >&2; exit 1 ;;
esac

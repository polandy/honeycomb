#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Reports the red rate of the last CI runs by root cause, and the runtime of green e2e jobs per shard or runner count.
# Usage: scripts/ci-report.sh [runs, default 100]; --label, --split and --stats are the pure parts, read from stdin.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

# Failed step name -> cause: the environment steps are the ones that talk to a mirror, registry or cache.
label_step() {
  case "$1" in
    "") echo cancelled ;;
    *"playwright test"*) echo e2e-test ;;
    *"npm ci"*) echo dependency-install ;;
    *"playwright install"* | *webkit-debs* | *e2e-image* | *checkout* | *setup-node* | *actions/cache*) echo environment ;;
    *) echo code ;;
  esac
}

# Seconds, one per line -> n, min, median, p90 and max (nearest rank).
stats() {
  sort -n | awk '{ a[NR] = $1 } END {
    if (NR == 0) { print "n=0"; exit }
    printf "n=%d min=%d p50=%d p90=%d max=%d\n", NR, a[1], a[int((NR + 1) / 2)], a[int((NR * 9 + 9) / 10)], a[NR] }'
}

# e2e job name -> how its run split the suite: "10 shards" (one per job) or "8 runners" (two shards each).
split_of() { sed -nE 's|^Build and e2e .*, (shard\|runner) [0-9]+/([0-9]+)$|\2 \1s|p'; }

case "${1:-}" in
  --split) split_of; exit 0 ;;
  --label) while IFS= read -r step; do label_step "$step"; done; exit 0 ;;
  --stats) stats; exit 0 ;;
esac

limit=${1:-100}
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
runs=$(gh run list --workflow ci.yml --limit "$limit" --json databaseId,conclusion)
echo "runs: $(jq 'length' <<< "$runs"), red: $(jq '[.[] | select(.conclusion == "failure")] | length' <<< "$runs"), cancelled: $(jq '[.[] | select(.conclusion == "cancelled")] | length' <<< "$runs")"

echo "red runs by root cause (first failed step of each failed job):"
for id in $(jq -r '.[] | select(.conclusion == "failure") | .databaseId' <<< "$runs"); do
  gh api "repos/$repo/actions/runs/$id/jobs" --paginate \
    --jq '.jobs[] | select(.conclusion == "failure" and (.name | test("^(CI gate|full set)") | not)) | ([.steps[] | select(.conclusion == "failure") | .name][0] // "")' |
    while IFS= read -r step; do echo "$id $(label_step "$step")"; done
done | sort -u | awk '{ n[$2]++ } END { for (k in n) printf "  %s: %d run(s)\n", k, n[k] }' | sort

echo "green e2e job runtime in seconds, by shard or runner count:"
durations=$(mktemp)
trap 'rm -f "$durations"' EXIT
for id in $(jq -r '.[] | select(.conclusion == "success") | .databaseId' <<< "$runs"); do
  gh api "repos/$repo/actions/runs/$id/jobs" --paginate \
    --jq '.jobs[] | select((.name | startswith("Build and e2e")) and .conclusion == "success") | "\((.completed_at | fromdate) - (.started_at | fromdate)) \(.name)"'
done | while read -r seconds name; do echo "$(split_of <<< "$name") $seconds"; done > "$durations"
cut -d' ' -f1,2 "$durations" | sort -u | while read -r n unit; do
  echo "  $n $unit: $(awk -v n="$n" -v unit="$unit" '$1 == n && $2 == unit { print $3 }' "$durations" | stats)"
done

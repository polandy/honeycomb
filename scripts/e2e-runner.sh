#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs the e2e shards of one CI runner side by side, each a Playwright process with its own Nextcloud (docs/dev/02-workflow.md §2.4).
# Usage: scripts/e2e-runner.sh <n>/<N>, or --list <n>/<N> for the spec files of all its shards. E2E_PLAYWRIGHT is a test seam.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/e2e-names.sh
source scripts/verify-steps.sh

PLAYWRIGHT=${E2E_PLAYWRIGHT:-node_modules/.bin/playwright}
# Playwright gives Nextcloud 10 s to stop, so a process still there after 30 polls hangs.
STOP_POLLS=30
# Playwright names this key in every message about a Nextcloud that did not start.
SERVER_FAILURE='config\.webServer'

list=false
[ "${1-}" != --list ] || { list=true; shift; }
shard_numbers=$(scripts/e2e-shards.sh runner "${1-}") || exit 2
mapfile -t shards <<<"$shard_numbers"
shard_count=$((${1#*/} * ${#shards[@]}))

# Every listing is computed before anything starts, so a broken one never runs half the suite.
declare -A specs=()
filled=()
for shard in "${shards[@]}"; do
  specs[$shard]=$(scripts/e2e-shards.sh files "$shard") || exit 1
  [ -z "${specs[$shard]}" ] || filled+=("$shard")
done
if $list; then
  for shard in "${filled[@]}"; do echo "${specs[$shard]}"; done
  exit 0
fi

work=$(mktemp -d)
declare -A running=() writers=() started=() results=()
stopping=false

# Prefixes each line with its shard; a workflow command (::error) stays bare, as GitHub reads it only at the line start.
prefix() { sed -u -E "/^::/!s|^|[shard $1/$shard_count] |"; }

start_shard() {
  local shard=$1 port=$2 files
  mapfile -t files <<<"${specs[$shard]}"
  mkfifo "$work/$shard.pipe"
  prefix "$shard" <"$work/$shard.pipe" | tee "$work/$shard.log" &
  writers[$shard]=$!
  # Job control gives the process its own group; a background job may inherit an ignored SIGINT, which env resets.
  set -m
  env --default-signal=INT HONEYCOMB_E2E_PORT="$port" "$PLAYWRIGHT" test "${files[@]}" >"$work/$shard.pipe" 2>&1 </dev/null &
  running[$!]=$shard
  set +m
  started[$shard]=$SECONDS
}

# SIGINT lets Playwright stop its Nextcloud; on SIGTERM it would leave the container to run on.
stop_running() {
  local pid polls
  stopping=true
  for pid in "${!running[@]}"; do kill -INT "$pid" 2>/dev/null; done
  for pid in "${!running[@]}"; do
    for ((polls = 0; polls < STOP_POLLS; polls++)); do
      kill -0 "$pid" 2>/dev/null || break
      $VERIFY_POLL
    done
    kill -KILL -- "-$pid" 2>/dev/null
  done
}

# Runs at every end, by a result or by a signal: no process and no container outlives the runner.
cleanup() {
  trap '' HUP INT TERM
  stop_running
  e2e_remove_own
  rm -rf "${work:?}"
}
e2e_remove_on_exit
trap cleanup EXIT

[ "${#filled[@]}" -eq 0 ] || e2e_ports_choose_row "${#filled[@]}" || exit 1
for i in "${!filled[@]}"; do start_shard "${filled[$i]}" "${e2e_ports[$i]}"; done

while [ "${#running[@]}" -gt 0 ]; do
  status=0
  wait -n -p pid "${!running[@]}" || status=$?
  shard=${running[$pid]}
  unset "running[$pid]"
  # A child left in the process group would keep the pipe open; the shard's last lines are written before its result is judged.
  kill -KILL -- "-$pid" 2>/dev/null
  wait "${writers[$shard]}"
  seconds=$((SECONDS - started[$shard]))
  if [ "$status" -eq 0 ]; then
    results[$shard]="passed (${seconds}s)"
  elif $stopping; then
    results[$shard]="stopped (${seconds}s)"
  elif grep -q "$SERVER_FAILURE" "$work/$shard.log"; then
    results[$shard]="FAILED (${seconds}s): its Nextcloud did not start"
    stop_running
  else
    results[$shard]="FAILED (${seconds}s)"
  fi
  [ "$status" -eq 0 ] || failed=1
done

e2e_remove_own || failed=1
for shard in "${shards[@]}"; do echo "shard $shard/$shard_count: ${results[$shard]:-no spec file}"; done
exit "$failed"

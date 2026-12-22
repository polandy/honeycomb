#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Which spec files a CI shard runs: tests/e2e/shards.txt by measured duration, an unlisted spec by its name (docs/dev/02-workflow.md §2.4).
# Usage: e2e-shards.sh files <n or n/16> | runner <n>/<N> | check | rebalance | timings <CI job log>... | generate <CI job log>...
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
# Sorting and hashing must not depend on the machine's locale.
export LC_ALL=C

E2E_DIR=${E2E_DIR:-tests/e2e}
SHARDS_FILE=${SHARDS_FILE:-tests/e2e/shards.txt}
SHARD_COUNT=${SHARD_COUNT:-16}
# Each CI runner has four cores and a shard keeps about one busy (docs/dev/decisions.md, 2026-12-22).
SHARDS_PER_RUNNER=2
RUNNER_COUNT=$((SHARD_COUNT / SHARDS_PER_RUNNER))
WORKFLOW=${WORKFLOW:-.github/workflows/ci.yml}
LIST_HEADER="# Written by scripts/e2e-shards.sh rebalance or generate, by hand only: <shard> <seconds> <spec file>; an unlisted spec is placed by its name"

# Every spec file, one path per line; none at all is an error, as the suite would pass without a test.
specs() {
  local found
  found=$(find "$E2E_DIR" -name '*.spec.ts' 2>/dev/null | sort)
  [ -n "$found" ] || { echo "no spec files under $E2E_DIR" >&2; return 1; }
  echo "$found"
}

# <shard> <seconds> <file> per line, without comments.
entries() {
  [ -r "$SHARDS_FILE" ] || { echo "cannot read $SHARDS_FILE" >&2; return 1; }
  awk 'NF && !/^#/' "$SHARDS_FILE"
}

# The shard of an unlisted spec: the checksum of its path below E2E_DIR, so every machine agrees.
shard_by_name() {
  local sum
  sum=$(printf '%s' "${1#"$E2E_DIR"/}" | cksum) || return 1
  echo $((${sum%% *} % SHARD_COUNT + 1))
}

# <shard> <file> of every spec file on disk: its listed shard, else the one its name gives.
placements() {
  local all listed file shard
  all=$(specs) && listed=$(entries) || return 1
  awk 'NR == FNR { shards[$3] = shards[$3] " " $1; next }
    { n = split(shards[$0], s, " "); if (n == 0) print "-", $0; for (i = 1; i <= n; i++) print s[i], $0 }' \
    <(echo "$listed") <(echo "$all") |
    while read -r shard file; do
      [ "$shard" != - ] || shard=$(shard_by_name "$file") || return 1
      echo "$shard $file"
    done
}

# The spec files of one shard, one path per line; an empty shard prints nothing and succeeds.
files() {
  local n=${1%%/*} placed
  if ! [[ $1 =~ ^[1-9][0-9]*(/$SHARD_COUNT)?$ ]] || [ "$n" -gt "$SHARD_COUNT" ]; then
    echo "shard '$1' is not 1 to $SHARD_COUNT, or <n>/$SHARD_COUNT" >&2
    return 2
  fi
  placed=$(placements) || return 1
  awk -v n="$n" '$1 == n { print $2 }' <<<"$placed"
}

# The shards CI runner <n>/<N> runs side by side, one number per line.
runner() {
  local n=${1%%/*}
  if ! [[ $1 =~ ^[1-9][0-9]*/$RUNNER_COUNT$ ]] || [ "$n" -gt "$RUNNER_COUNT" ]; then
    echo "runner '$1' is not 1/$RUNNER_COUNT to $RUNNER_COUNT/$RUNNER_COUNT" >&2
    return 2
  fi
  seq $(((n - 1) * SHARDS_PER_RUNNER + 1)) $((n * SHARDS_PER_RUNNER))
}

# Fails when a spec file would run on no shard or on two, a listed file is gone, or the CI matrix leaves a shard out.
check() {
  local failed=0 placed listed file shard want got
  placed=$(placements) && listed=$(entries) || return 1
  while IFS= read -r file; do
    echo "$file is listed more than once in $SHARDS_FILE"
    failed=1
  done < <(awk 'NF { print $3 }' <<<"$listed" | sort | uniq -d)
  while IFS= read -r file; do
    [ -f "$file" ] || { echo "$file is in $SHARDS_FILE but does not exist"; failed=1; }
  done < <(awk 'NF { print $3 }' <<<"$listed" | sort -u)
  while read -r shard file; do
    [[ $shard =~ ^[1-9][0-9]*$ ]] && [ "$shard" -le "$SHARD_COUNT" ] && continue
    echo "$file runs on no shard: $SHARDS_FILE lists shard '$shard', want 1 to $SHARD_COUNT"
    failed=1
  done <<<"$placed"
  # The CI matrix lists exactly runners 1/N .. N/N, which together run every shard.
  [ $((SHARD_COUNT % SHARDS_PER_RUNNER)) -eq 0 ] || { echo "$SHARD_COUNT shards do not fill runners of $SHARDS_PER_RUNNER"; failed=1; }
  want=$(seq -s ', ' -f "%g/$RUNNER_COUNT" 1 "$RUNNER_COUNT")
  got=$(sed -nE 's/^ *runner: \[(.*)\]$/\1/p' "$WORKFLOW")
  [ "$got" = "$want" ] || { echo "$WORKFLOW lists runners '$got', want '$want'"; failed=1; }
  return "$failed"
}

# Per-file seconds averaged over the logs, from Playwright's list reporter lines such as "✓ 2 [desktop] › tests/e2e/a.spec.ts:5:1 › name (1.2s)".
timings() {
  awk '
    match($0, /\[[a-z-]+\] › [^ :]+\.spec\.ts:/) && match($0, /\(([0-9.]+)(ms|s|m)\)$/) {
      d = substr($0, RSTART + 1, RLENGTH - 2)
      unit = d; sub(/^[0-9.]+/, "", unit); sub(/(ms|s|m)$/, "", d)
      secs = d + 0; if (unit == "ms") secs /= 1000; if (unit == "m") secs *= 60
      f = $0; sub(/^.*\] › /, "", f); sub(/:.*$/, "", f)
      sum[f, FILENAME] += secs
      if (!((f, FILENAME) in seen)) { seen[f, FILENAME] = 1; logs[f]++ }
      total[f] += secs
    }
    END { for (f in total) printf "%s %.1f\n", f, total[f] / logs[f] }' "$@"
}

# Spec files with seconds on stdin ("<file> <seconds>") -> shard lines, longest first onto the lightest shard.
balance() {
  sort -k2,2nr -k1,1 | awk -v shards="$SHARD_COUNT" '
    { best = 1
      for (i = 2; i <= shards; i++) if (load[i] < load[best]) best = i
      load[best] += $2; printf "%d %.1f %s\n", best, $2, $1 }' | sort -k1,1n -k3,3
}

# Writes the shard lines on stdin as the new list.
write_list() {
  local lines
  lines=$(cat)
  [ -n "$lines" ] || { echo "no shard lines to write to $SHARDS_FILE" >&2; return 1; }
  printf '%s\n' "$LIST_HEADER" "$lines" >"$SHARDS_FILE"
}

generate() {
  [ "$#" -gt 0 ] || { echo "usage: e2e-shards.sh generate <CI job log>..." >&2; return 2; }
  local timed mean all file
  timed=$(timings "$@") && all=$(specs) || return 1
  # A spec file without a timing gets the mean, so a new one lands in a shard without skewing it.
  mean=$(awk 'NF { s += $2; n++ } END { printf "%.1f", n ? s / n : 1 }' <<<"$timed")
  while IFS= read -r file; do
    awk -v f="$file" -v mean="$mean" '$1 == f { print; found = 1 } END { if (!found) print f, mean }' <<<"$timed"
  done <<<"$all" | balance | write_list || return 1
  awk '!/^#/ { load[$1] += $2 } END { for (n in load) printf "shard %s: %.0fs\n", n, load[n] }' "$SHARDS_FILE" | sort
}

# Deals the files of the current list again over SHARD_COUNT shards, keeping their measured seconds.
rebalance() { entries | awk '{ print $3, $2 }' | balance | write_list; }

case "${1:-}" in
  files) files "${2-}" ;;
  runner) runner "${2-}" ;;
  check) check ;;
  rebalance) rebalance ;;
  timings) shift; timings "$@" ;;
  generate) shift; generate "$@" ;;
  *) echo "usage: e2e-shards.sh files <n or n/$SHARD_COUNT> | runner <n>/$RUNNER_COUNT | check | rebalance | timings <CI job log>... | generate <CI job log>..." >&2; exit 2 ;;
esac

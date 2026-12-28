#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Merges the blob-<i>-<n>.json reports of all n Vitest shards in <directory> and reads the coverage floors on the whole; RESULTS holds the upstream jobs' results.
set -euo pipefail

blobs=${1:?usage: scripts/vitest-merge.sh <directory>}
read -ra results <<<"${RESULTS:?RESULTS holds no job result}"
for result in "${results[@]}"; do
  [ "$result" = success ] || { echo "a TypeScript job is not green: $RESULTS"; exit 1; }
done

shopt -s nullglob
found=("$blobs"/blob-*-*.json)
[ "${#found[@]}" -gt 0 ] || { echo "no blob report in $blobs"; exit 1; }
count=${found[0]##*-}
count=${count%.json}
for i in $(seq 1 "$count"); do
  [ -f "$blobs/blob-$i-$count.json" ] || { echo "$blobs/blob-$i-$count.json is missing"; exit 1; }
done
[ "${#found[@]}" -eq "$count" ] || { echo "want $count blob reports, got ${#found[@]}"; exit 1; }

npx vitest run --merge-reports="$blobs" --coverage

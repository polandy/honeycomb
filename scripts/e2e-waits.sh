#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails on a timed wait in the e2e specs and on a poll the allow-list does not give a reason for (docs/dev/03-coding-standards.md).
# Usage: scripts/e2e-waits.sh [<spec dir> [<allow-list>]]
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

dir=${1:-tests/e2e}
allowed=${2:-tests/e2e/waits-allowed.txt}
POLL='expect\.poll\(|\.toPass\('

failed=0
while IFS=: read -r file line _; do
  echo "$file:$line: waitForTimeout waits on time; wait on a settled seam instead"
  failed=1
done < <(grep -rn --include='*.ts' 'waitForTimeout(' "$dir")

number=0
listed=()
while IFS= read -r entry; do
  number=$((number + 1))
  case $entry in '#'* | '') continue ;; esac
  if [[ ! $entry =~ ^([^[:space:]]+):[[:space:]]+[^[:space:]] ]]; then
    echo "$allowed:$number: '$entry' gives no reason; write '<file>: <reason>'"
    failed=1
    continue
  fi
  listed+=("${BASH_REMATCH[1]}")
done <"$allowed"

polled=$(grep -rlE --include='*.ts' "$POLL" "$dir")
for file in $( { printf '%s\n' "$polled"; [ ${#listed[@]} -eq 0 ] || printf '%s\n' "${listed[@]}"; } | grep -v '^$' | sort -u); do
  polls=0
  [ -f "$file" ] && polls=$(grep -oE "$POLL" "$file" | wc -l)
  lines=0
  for each in ${listed[@]+"${listed[@]}"}; do [ "$each" = "$file" ] && lines=$((lines + 1)); done
  if [ "$polls" -gt "$lines" ]; then
    echo "$file: $polls polls, $lines in $allowed; wait on a settled seam or list each with its reason"
    failed=1
  elif [ "$polls" -lt "$lines" ]; then
    echo "$file: $polls polls, $lines in $allowed; remove the lines of the polls that are gone"
    failed=1
  fi
done
exit $failed

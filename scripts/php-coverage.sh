#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when PHPUnit's Clover report puts a file-safety directory or lib/ below its line-coverage floor (docs/dev/02-workflow.md §2.3).
# Usage: scripts/php-coverage.sh [clover.xml]; PHP_COVERAGE_ROOT is the checkout the directories are looked up in.
set -uo pipefail

SAFETY_FLOOR=95
SAFETY_DIRS=(lib/Service/Sidecar lib/Service/Trash lib/Service/Move lib/Service/Safety)
# Line coverage of lib/ measured on main on 2026-12-07; its floor sits LIB_MARGIN points lower.
LIB_BASE=72.9
LIB_MARGIN=2

report=${1:-build/coverage/clover.xml}
root=${PHP_COVERAGE_ROOT:-$(dirname "$0")/..}

[ -f "$report" ] || {
  echo "$report is missing: run PHPUnit with --coverage-clover first." >&2
  exit 1
}
# One line per file: <path from lib/> <statements> <covered>; file-level metrics are the ones with loc.
files=$(awk '
  /<coverage[ >]/ { root = 1 }
  /<\/coverage>/ { closed = 1 }
  /<file name="/ { match($0, /name="[^"]*"/); name = substr($0, RSTART + 6, RLENGTH - 7); sub(/^.*\/lib\//, "lib/", name) }
  /<metrics loc=/ && name != "" {
    match($0, / statements="[0-9]+"/); statements = substr($0, RSTART + 13, RLENGTH - 14)
    match($0, / coveredstatements="[0-9]+"/); covered = substr($0, RSTART + 20, RLENGTH - 21)
    print name, statements, covered
    name = ""
  }
  END { exit !(root && closed) }
' "$report") && [ -n "$files" ] || {
  echo "$report is not a Clover report with files; failing closed." >&2
  exit 1
}

failed=0
# row <directory> <floor in %>: prints the table row and fails below the floor.
row() {
  local dir=$1 floor=$2 line
  line=$(awk -v dir="$dir/" -v floor="$floor" '
    index($1, dir) == 1 { statements += $2; covered += $3 }
    END {
      if (statements == 0) exit 2
      percent = 100 * covered / statements
      printf "%-22s %6d %7.2f %% %5s %%  %s\n", substr(dir, 1, length(dir) - 1) (dir == "lib/" ? "/" : ""), statements, percent, floor, percent < floor ? "FAIL" : "ok"
    }' <<<"$files")
  case $? in
    2) echo "$dir has no line in the report"; failed=1 ;;
    *) echo "$line"; [[ $line == *FAIL ]] && failed=1 ;;
  esac
}

printf '%-22s %6s %9s %7s  %s\n' directory lines covered floor result
for dir in "${SAFETY_DIRS[@]}"; do
  if [ -d "$root/$dir" ]; then
    row "$dir" "$SAFETY_FLOOR"
  else
    echo "$dir does not exist yet; skipped"
  fi
done
row lib "$(awk -v base="$LIB_BASE" -v margin="$LIB_MARGIN" 'BEGIN { print base - margin }')"
exit $failed

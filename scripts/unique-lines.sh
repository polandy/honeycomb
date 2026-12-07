#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when a file merged with the union driver (.gitattributes) repeats an entry line (docs/dev/02-workflow.md §2.8).
set -uo pipefail

failed=0
fail() {
  echo "$1"
  failed=1
}

[ -f .gitattributes ] || { fail ".gitattributes: missing"; exit 1; }

while read -r path attrs; do
  case " $attrs " in *' merge=union '*) ;; *) continue ;; esac
  case $path in
    *[*?[]*) fail ".gitattributes: $path: list each union-merged file by name, no glob"; continue ;;
  esac
  [ -f "$path" ] || { fail ".gitattributes: $path: the file does not exist"; continue; }
  # An entry line is a list item or a table row; headings and blank lines may repeat.
  while IFS= read -r line; do
    fail "$path: duplicated entry: $line"
  done < <(grep -E '^(- |\| )' "$path" | sort | uniq -d)
done < <(grep -vE '^[[:space:]]*(#|$)' .gitattributes)

exit $failed

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Ends once Apache has answered every request that arrived before the one with the marker in its URL; prints those still open then.
# Reads the journal of request-log.sh. Usage: open-requests.sh <marker>
set -uo pipefail
[ -n "${1:-}" ] || { echo "open-requests.sh: name the marker of the request to wait up to" >&2; exit 1; }

declare -A open=()
marker=''
journal=${REQUEST_JOURNAL:-/tmp/honeycomb-requests.log}
# A whole run logs hundreds of thousands of lines, so awk drops what was answered before the marker; read takes them one by one.
lines=$(wc -l <"$journal") || exit 1
exec 3< <(
  head -n "$lines" "$journal" | awk -v marker="$1" '
    found { print; next }
    { id = substr($1, 2) }
    /^-/ { delete open[id]; next }
    index($0, marker) { for (i in open) print open[i]; print; found = 1; next }
    { open[id] = $0 }
    END { if (!found) for (i in open) print open[i] }'
  exec tail -n "+$((lines + 1))" -f "$journal"
)
trap 'kill "$!"' EXIT

while read -r entry request <&3; do
  id=${entry#?}
  if [[ $entry == -* ]]; then
    unset "open[$id]"
  elif [ -z "$marker" ]; then
    if [[ $request == *"$1"* ]]; then
      marker=$id
      [ "${#open[@]}" -eq 0 ] || printf '%s\n' "${open[@]}"
    fi
    open[$id]=$request
  fi
  if [ -n "$marker" ] && [ "${#open[@]}" -eq 0 ]; then
    exit 0
  fi
done
echo "open-requests.sh: the request journal ended before the marker's requests did" >&2
exit 1

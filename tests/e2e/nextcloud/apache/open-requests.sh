#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Ends once Apache has answered every request that arrived before the one with the marker in its URL; prints those still open then.
# Reads the journal of request-log.sh. Usage: open-requests.sh <marker>
set -uo pipefail
[ -n "${1:-}" ] || { echo "open-requests.sh: name the marker of the request to wait up to" >&2; exit 1; }

declare -A open=()
marker=''
exec 3< <(exec tail -n +1 -f "${REQUEST_JOURNAL:-/tmp/honeycomb-requests.log}")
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

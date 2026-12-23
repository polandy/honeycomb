#!/bin/sh
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Apache's piped logger in the e2e Nextcloud (request-timing.conf): reads log lines on stdin, writes the diagnostic lines to stderr.
# start: forensic lines "+<id>|<method> <uri> <protocol>|<headers>" become "[request-start] <time> <id> <method> <path>" for the honeycomb API,
#   and the journal open-requests.sh reads gets every request's "+<id> <method> <uri>" on arrival and "-<id>" at its end.
# slow: "<start> <µs> <status> <connection> <id> <method> <path>" of any request becomes "[slow-request] <start> <ms> ms ..." from SLOW_US on.
SLOW_US=1000000
US_PER_MS=1000

case "${1:-}" in
  start)
    exec 3>>"${REQUEST_JOURNAL:-/tmp/honeycomb-requests.log}"
    while IFS='|' read -r id request _headers; do
      case "$id" in
        +*) ;;
        -*) printf '%s\n' "$id" >&3; continue ;;
        *) continue ;;
      esac
      method=${request%% *}
      uri=${request#* }
      uri=${uri%% *}
      printf '%s\n' "$id $method $uri" >&3
      path=${uri%%\?*}
      case "$path" in
        /apps/honeycomb/api/* | /index.php/apps/honeycomb/api/*)
          echo "[request-start] $(date +%Y-%m-%dT%H:%M:%S.%3N) ${id#+} $method $path" >&2
          ;;
      esac
    done
    ;;
  slow)
    while read -r start micros rest; do
      [ "$micros" -ge "$SLOW_US" ] || continue
      echo "[slow-request] $start $((micros / US_PER_MS)) ms $rest" >&2
    done
    ;;
  *)
    echo "request-log.sh: mode must be start or slow" >&2
    exit 1
    ;;
esac

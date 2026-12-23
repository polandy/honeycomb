#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for tests/e2e/nextcloud/apache/request-log.sh: Apache log lines in, the e2e diagnostic lines out.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# A fixed clock: the arrival line takes its time from date.
printf '#!/bin/sh\necho 2026-11-29T08:00:00.123\n' >"$work/date"
chmod +x "$work/date"

failed=0
expect() {
  local name=$1 mode=$2 input=$3 want=$4 got
  got=$(printf '%s\n' "$input" | REQUEST_JOURNAL="$work/journal" PATH="$work:$PATH" sh tests/e2e/nextcloud/apache/request-log.sh "$mode" 2>&1 >/dev/null)
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want '$want' got '$got'"
    failed=1
  fi
}

expect start-api start '+YkV1|POST /apps/honeycomb/api/v1/move HTTP/1.1|Host:localhost' \
  '[request-start] 2026-11-29T08:00:00.123 YkV1 POST /apps/honeycomb/api/v1/move'
expect start-index-php-drops-query start '+YkV2|GET /index.php/apps/honeycomb/api/v1/pictures?folder=a%20b HTTP/1.1|Host:localhost' \
  '[request-start] 2026-11-29T08:00:00.123 YkV2 GET /index.php/apps/honeycomb/api/v1/pictures'
expect start-other-app start '+YkV3|GET /apps/files/ HTTP/1.1|Host:localhost' ''
expect start-api-lookalike start '+YkV4|GET /apps/honeycomb/api-docs HTTP/1.1|Host:localhost' ''
expect start-api-not-at-root start '+YkV5|GET /x/apps/honeycomb/api/v1/move HTTP/1.1|Host:localhost' ''
expect start-end-marker start '-YkV1' ''
expect start-several start "$(printf '%s\n' '+A|GET /apps/files/ HTTP/1.1|H:x' '+B|PUT /apps/honeycomb/api/v1/rating HTTP/1.1|H:x' '-A')" \
  '[request-start] 2026-11-29T08:00:00.123 B PUT /apps/honeycomb/api/v1/rating'

rm -f "$work/journal"
expect start-journal start "$(printf '%s\n' '+A|GET /apps/files/?a=b\n HTTP/1.1|H:x' '+B|PUT /remote.php/dav/x HTTP/1.1|H:x' '-A')" ''
journal=$(cat "$work/journal")
want=$(printf '%s\n' '+A GET /apps/files/?a=b\n' '+B PUT /remote.php/dav/x' '-A')
if [ "$journal" != "$want" ]; then
  echo "FAIL journal-of-every-request: want '$want' got '$journal'"
  failed=1
fi

expect slow-under-threshold slow '2026-11-29T08:00:01.500 999999 200 + YkV1 POST /apps/honeycomb/api/v1/move' ''
expect slow-at-threshold slow '2026-11-29T08:00:01.500 1000000 200 + YkV1 POST /apps/honeycomb/api/v1/move' \
  '[slow-request] 2026-11-29T08:00:01.500 1000 ms 200 + YkV1 POST /apps/honeycomb/api/v1/move'
expect slow-any-url-multi-digit slow '2026-11-29T08:00:02.000 61234567 500 - YkV6 PUT /remote.php/dav/files/alice/a.jpg' \
  '[slow-request] 2026-11-29T08:00:02.000 61234 ms 500 - YkV6 PUT /remote.php/dav/files/alice/a.jpg'
expect slow-several slow "$(printf '%s\n' 't1 12 200 + A GET /a' 't2 2500000 200 + B GET /b' 't3 999 200 + C GET /c')" \
  '[slow-request] t2 2500 ms 200 + B GET /b'
expect unknown-mode other 'x' 'request-log.sh: mode must be start or slow'

exit "$failed"

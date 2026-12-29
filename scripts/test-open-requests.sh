#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for tests/e2e/nextcloud/apache/open-requests.sh: it ends once every request before the marker is answered.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export REQUEST_JOURNAL="$work/journal"
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$2' got '$3'"
    failed=1
  fi
}
run() { bash tests/e2e/nextcloud/apache/open-requests.sh "$@" 2>&1; echo "|$?"; }

printf '%s\n' '+A GET /a' '-A' '+M GET /robots.txt?settled=1' '-M' >"$REQUEST_JOURNAL"
check answered-before "|0" "$(run settled=1)"

printf '%s\n' '+A GET /a' '+M GET /robots.txt?settled=1' '+B GET /b' '-M' '-A' >"$REQUEST_JOURNAL"
check ignores-later-requests "$(printf 'GET /a\n|0')" "$(run settled=1)"

printf '%s\n' '+M GET /robots.txt?settled=1' '-M' '+A GET /a?b=1' '+B PUT /b' '-B' '+N GET /robots.txt?settled=2' '-N' >"$REQUEST_JOURNAL"
mkfifo "$work/out"
bash tests/e2e/nextcloud/apache/open-requests.sh settled=2 >"$work/out" &
waiter=$!
exec 4<"$work/out"
read -r named <&4
check names-open-request 'GET /a?b=1' "$named"
kill -0 "$waiter" 2>/dev/null
check waits-while-open 0 $?
echo '-A' >>"$REQUEST_JOURNAL"
wait "$waiter"
check ends-once-answered 0 $?

# The logger may be halfway through a line when the waiter starts.
printf '%s\n' '+A GET /a' '+M GET /robots.txt?settled=3' >"$REQUEST_JOURNAL"
printf '%s' '-' >>"$REQUEST_JOURNAL"
mkfifo "$work/half"
bash tests/e2e/nextcloud/apache/open-requests.sh settled=3 >"$work/half" &
waiter=$!
exec 5<"$work/half"
read -r named <&5
printf '%s\n' 'A' '-M' >>"$REQUEST_JOURNAL"
wait "$waiter"
check completes-a-half-written-line 'GET /a|0' "$named|$?"

check needs-marker "open-requests.sh: name the marker of the request to wait up to|1" "$(run | tr -d '\n')"

exit $failed

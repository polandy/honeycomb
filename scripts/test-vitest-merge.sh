#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/vitest-merge.sh with a fake npx that logs its arguments and exits with FAKE_EXIT.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
mkdir "$work/bin"
printf '%s\n' '#!/usr/bin/env bash' 'echo "$*" >>"$NPX_LOG"' 'exit "${FAKE_EXIT:-0}"' >"$work/bin/npx"
chmod +x "$work/bin/npx"
export PATH="$work/bin:$PATH" NPX_LOG="$work/npx.log"

failed=0
# check <name> <want exit> <want merge: yes|no> <fragment> <results> [blob file]...
check() {
  local name=$1 want=$2 merge=$3 fragment=$4 results=$5 got merged=no blobs="$work/$1" out
  shift 5
  mkdir "$blobs"
  for blob in "$@"; do echo '[]' >"$blobs/$blob"; done
  : >"$NPX_LOG"
  out=$(RESULTS=$results scripts/vitest-merge.sh "$blobs" 2>&1)
  got=$?
  ! grep -qxF -- "vitest run --merge-reports=$blobs --coverage" "$NPX_LOG" || merged=yes
  if [ "$got" != "$want" ] || [ "$merged" != "$merge" ] || ! grep -qF -- "$fragment" <<<"$out"; then
    echo "FAIL $name: want exit $want merge $merge '$fragment', got exit $got merge $merged '$out'"
    failed=1
  fi
}

check complete 0 yes "" "success success" blob-1-3.json blob-2-3.json blob-3-3.json
check ten-shards 0 yes "" "success success" blob-{1,2,3,4,5,6,7,8,9,10}-10.json
FAKE_EXIT=1 check floor-missed 1 yes "" "success success" blob-1-1.json
check static-failed 1 no "not green: failure success" "failure success" blob-1-1.json
check shard-cancelled 1 no "not green: success cancelled" "success cancelled" blob-1-1.json
check shard-skipped 1 no "not green: success skipped" "success skipped" blob-1-1.json
check no-results 1 no "RESULTS" "" blob-1-1.json
check shard-missing 1 no "blob-2-3.json is missing" "success success" blob-1-3.json blob-3-3.json
check last-shard-missing 1 no "blob-3-3.json is missing" "success success" blob-1-3.json blob-2-3.json
check mixed-counts 1 no "want 2 blob reports, got 3" "success success" blob-1-2.json blob-2-2.json blob-1-3.json
check no-blobs 1 no "no blob report" "success success"
check foreign-file 1 no "no blob report" "success success" other.json
exit $failed

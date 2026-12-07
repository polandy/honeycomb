#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/php-coverage.sh against the recorded Clover reports in tests/fixtures/php-coverage/.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

reports=tests/fixtures/php-coverage
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
mkdir -p "$work/all/lib/Service/"{Sidecar,Trash,Move,Safety} "$work/no-safety/lib/Service/"{Sidecar,Trash,Move}

failed=0
# check <name> <want exit> <root> <report> [pattern the output must hold]...
check() {
  local name=$1 want=$2 root=$3 report=$4 got pattern
  shift 4
  PHP_COVERAGE_ROOT="$work/$root" scripts/php-coverage.sh "$report" >"$work/out" 2>&1
  got=$?
  [ "$got" = "$want" ] || { echo "FAIL $name: want exit $want got $got: $(cat "$work/out")"; failed=1; }
  for pattern in "$@"; do
    grep -qE "$pattern" "$work/out" || { echo "FAIL $name: output lacks '$pattern': $(cat "$work/out")"; failed=1; }
  done
}

check above 0 all "$reports/above.xml" \
  '^lib/Service/Sidecar +100 +97\.00 % +95 % +ok$' '^lib/Service/Move +100 +95\.00 % +95 % +ok$' '^lib/ +420 +82\.86 % +70\.9 % +ok$'
check safety-below 1 all "$reports/safety-below.xml" \
  '^lib/Service/Trash +200 +94\.50 % +95 % +FAIL$' '^lib/Service/Sidecar +100 +97\.00 % +95 % +ok$' '^lib/ +520 +88\.65 % +70\.9 % +ok$'
check lib-below 1 all "$reports/lib-below.xml" '^lib/ +720 +44\.17 % +70\.9 % +FAIL$' '^lib/Service/Trash +100 +96\.00 % +95 % +ok$'
check missing-directory 0 no-safety "$reports/no-safety.xml" '^lib/Service/Safety does not exist yet; skipped$' '^lib/ +400 +82\.00 % +70\.9 % +ok$'
check directory-without-coverage 1 all "$reports/no-safety.xml" '^lib/Service/Safety has no line in the report$'
check malformed 1 all "$reports/malformed.xml" 'not a Clover report'
check truncated 1 all "$reports/truncated.xml" 'not a Clover report'
check missing-report 1 all "$work/none.xml" 'is missing'
exit $failed

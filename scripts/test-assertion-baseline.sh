#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/assertion-baseline.sh: a base and a current baseline in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
script=$PWD/assertion-baseline.sh

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

failed=0
entry() { printf '{"src/a.ts":{"%s":{"count":%s}}}' "$1" "$2"; }
# expect <name> <pass|fail> <output substring or ''> <base json> <current json>
expect() {
  local name=$1 want=$2 needle=$3 got
  printf '%s' "$4" >"$work/base.json"
  printf '%s' "$5" >"$work/now.json"
  if BASE_FILE=$work/base.json BASELINE=$work/now.json BASELINE_SEEDS=${SEEDS:-} "$script" >"$work/out" 2>&1; then got=pass; else got=fail; fi
  [ "$got" = "$want" ] || { echo "FAIL $name: want $want got $got"; failed=1; }
  if [ -n "$needle" ]; then
    grep -qF -- "$needle" "$work/out" || { echo "FAIL $name: output lacks $needle"; failed=1; }
  fi
}

plain=assertions/no-plain-assertion
expect same pass '' "$(entry $plain 3)" "$(entry $plain 3)"
expect shrunk pass '' "$(entry $plain 3)" "$(entry $plain 2)"
expect removed pass '' "$(entry $plain 3)" '{}'
expect count-grew fail "src/a.ts: $plain 3 -> 10" "$(entry $plain 3)" "$(entry $plain 10)"
expect multi-digit-grew fail "$plain 9 -> 10" "$(entry $plain 9)" "$(entry $plain 10)"
expect new-file fail "src/b.ts: $plain 0 -> 1" "$(entry $plain 1)" "{\"src/a.ts\":{\"$plain\":{\"count\":1}},\"src/b.ts\":{\"$plain\":{\"count\":1}}}"
expect new-rule fail 'assertions/no-double-assertion 0 -> 1' "$(entry $plain 1)" "{\"src/a.ts\":{\"$plain\":{\"count\":1},\"assertions/no-double-assertion\":{\"count\":1}}}"
expect mock-grew fail 'Inject the dependency' "$(entry no-restricted-syntax 1)" "$(entry no-restricted-syntax 2)"
expect mock-new-file fail 'src/b.ts: no-restricted-syntax 0 -> 1' "$(entry no-restricted-syntax 1)" '{"src/a.ts":{"no-restricted-syntax":{"count":1}},"src/b.ts":{"no-restricted-syntax":{"count":1}}}'
SEEDS=no-restricted-syntax expect seeded-rule pass '' "$(entry $plain 1)" "{\"src/a.ts\":{\"$plain\":{\"count\":1},\"no-restricted-syntax\":{\"count\":4}}}"
SEEDS=no-restricted-syntax expect seed-spares-others fail "$plain 1 -> 2" "$(entry $plain 1)" "$(entry $plain 2)"
expect empty-base fail "$plain 0 -> 1" '{}' "$(entry $plain 1)"
expect both-empty pass '' '{}' '{}'

[ "$failed" -eq 0 ] && echo "assertion-baseline tests passed"
exit "$failed"

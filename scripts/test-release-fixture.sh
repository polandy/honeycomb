#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/release-fixture.sh: the released version needs a schema fixture and a rows fixture in tests/fixtures/schema.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
script=$PWD/release-fixture.sh

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0
# Runs the script in a tree with manifest version $2 and the fixtures listed in $3; compares status and message fragment.
expect() {
  local name=$1 version=$2 files=$3 want=$4 fragment=$5 got=pass out file
  rm -rf "${work:?}/tree" && mkdir -p "$work/tree/tests/fixtures/schema"
  printf '{\n  ".": "%s"\n}\n' "$version" >"$work/tree/.release-please-manifest.json"
  for file in $files; do : >"$work/tree/tests/fixtures/schema/$file"; done
  out=$(cd "$work/tree" && "$script" 2>&1) || got=fail
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out"; then
    echo "FAIL $name: want $want '$fragment' got $got '$out'"
    failed=1
  fi
}

expect both-present 0.6.0 "honeycomb-0.6.0.json release-0.6.0.php" pass ""
expect schema-missing 0.7.0 "honeycomb-0.6.0.json release-0.6.0.php release-0.7.0.php" fail "tests/fixtures/schema/honeycomb-0.7.0.json is missing"
expect rows-missing 0.7.0 "honeycomb-0.7.0.json" fail "tests/fixtures/schema/release-0.7.0.php is missing"
expect other-version-is-no-fixture 0.10.0 "honeycomb-0.1.0.json release-0.1.0.php" fail "honeycomb-0.10.0.json is missing"
expect no-fixtures-at-all 0.6.0 "" fail "honeycomb-0.6.0.json is missing"
expect manifest-missing "" "honeycomb-0.6.0.json release-0.6.0.php" fail "no version"

exit $failed

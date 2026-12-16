#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/release-fixture-pr.sh (cases in tests/fixtures/release-fixture-pr/cases.txt): a migration in the pull request needs it listed in a pending release fixture.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
script=$PWD/release-fixture-pr.sh

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0
# Builds a repo whose base has release 0.14.0, then a branch adding migration $2 and the fixture files of $3 ("name=migration").
expect() {
  local name=$1 migration=$2 fixtures=$3 want=$4 fragment=$5 got=pass out entry
  rm -rf "${work:?}/tree" && mkdir -p "$work/tree/lib/Migration" "$work/tree/tests/fixtures/schema"
  (
    cd "$work/tree" || exit 1
    git init -q -b main && git config user.email t@t && git config user.name t
    printf '{\n  ".": "0.14.0"\n}\n' >.release-please-manifest.json
    echo "<?php 'old';" >lib/Migration/Version000200Date1.php
    echo "<?php return ['migrations' => ['000200Date1']];" >tests/fixtures/schema/release-0.14.0.php
    git add -A && git commit -q -m "chore: base" && git branch base
    git checkout -q -b pr
    [ -n "$migration" ] && echo "<?php 'new';" >"lib/Migration/Version$migration.php"
    for entry in $fixtures; do echo "<?php return ['migrations' => ['${entry#*=}']];" >"tests/fixtures/schema/${entry%%=*}"; done
    git add -A && git commit -q --allow-empty -m "chore: pr"
  ) || { echo "FAIL $name: setup"; failed=1; return; }
  out=$(cd "$work/tree" && BASE_REF=base "$script" 2>&1) || got=fail
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out"; then
    echo "FAIL $name: want $want '$fragment' got $got '$out'"
    failed=1
  fi
}

while IFS="|" read -r name migration fixtures want fragment; do
  case $name in "" | "#"*) continue ;; esac
  expect "$name" "$migration" "$fixtures" "$want" "$fragment"
done <"$(dirname "$PWD")/tests/fixtures/release-fixture-pr/cases.txt"

exit $failed

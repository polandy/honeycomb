#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/adr-numbers.sh: an ADR folder in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
script=$PWD/adr-numbers.sh

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

failed=0
# expect <name> <pass|fail> <expected output substring or ''> <files...>
expect() {
  local name=$1 want=$2 needle=$3 got dir="$work/$1"
  shift 3
  mkdir -p "$dir/superseded"
  for f in "$@"; do touch "$dir/$f"; done
  if ADR_DIR=$dir "$script" >"$work/out" 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
  local part
  for part in $needle; do
    grep -qF -- "$part" "$work/out" || { echo "FAIL $name: output lacks $part"; failed=1; }
  done
}

expect empty pass ''
expect clean pass '' 0001-a.md 0002-b.md README.md superseded/0003-c.md
expect duplicate fail '0078-a.md 0078-b.md' 0078-a.md 0078-b.md
expect superseded-counts fail '0005-a.md superseded/0005-b.md' 0005-a.md superseded/0005-b.md
expect two-in-superseded fail 'superseded/0006-a.md superseded/0006-b.md' superseded/0006-a.md superseded/0006-b.md
expect both-reported fail '0007-a.md 0007-b.md 0009-a.md 0009-b.md' 0007-a.md 0007-b.md 0009-a.md 0009-b.md
expect multi-digit pass '' 0002-a.md 0010-b.md 0020-c.md
expect same-slug-other-number pass '' 0001-same.md 0002-same.md

[ "$failed" -eq 0 ] && echo "adr-numbers tests passed"
exit "$failed"

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/audit.sh: the exit codes of npm and composer in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
printf '#!/bin/sh\nexit "$FAKE_NPM"\n' >"$work/npm"
printf '#!/bin/sh\necho "$@" >"$FAKE_ARGS"\nexit "$FAKE_COMPOSER"\n' >"$work/composer"
chmod +x "$work/npm" "$work/composer"

failed=0
expect() {
  local name=$1 want=$2 got
  if PATH="$work:$PATH" AUDIT_COMPOSER="$work/composer" FAKE_ARGS="$work/args" FAKE_NPM=$3 FAKE_COMPOSER=$4 ./audit.sh >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}

expect both-clean pass 0 0
expect npm-advisory fail 1 0
expect composer-advisory fail 0 1
expect both-advisory fail 1 1
if [ "$(cat "$work/args")" != "audit --locked --abandoned=report" ]; then
  echo "FAIL composer-args: $(cat "$work/args")"
  failed=1
fi
exit $failed

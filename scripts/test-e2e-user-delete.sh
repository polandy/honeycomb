#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/e2e-user-delete.sh: only the shared helpers run user:add and user:delete.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$2' got '$3'"
    failed=1
  fi
}
# Runs the script on the specs in $work; prints its output and then its exit code.
run() {
  local out
  out=$(scripts/e2e-user-delete.sh "$work/e2e" 2>&1)
  echo "$out|$?"
}
HINT='delete the user with deleteUser of tests/e2e/server.ts, which waits for the open requests first'
ADD_HINT='add the user with addUser of tests/e2e/server.ts, which waits for the open requests first'

mkdir -p "$work/e2e/nested"
printf "occ(['user:delete', username])\n" >"$work/e2e/server.ts"
printf 'await deleteUser(user.username, page)\n' >"$work/e2e/a.spec.ts"
check helper-passes "|0" "$(run)"

printf "\nocc(['user:delete', user.username])\n" >>"$work/e2e/a.spec.ts"
check refuses-spec "$work/e2e/a.spec.ts:3: $HINT|1" "$(run)"

printf 'await deleteUser(user.username, page)\n' >"$work/e2e/a.spec.ts"
printf 'occ(["user:delete", name])\n' >"$work/e2e/search.ts"
check refuses-shared-setup "$work/e2e/search.ts:1: $HINT|1" "$(run)"

printf '' >"$work/e2e/search.ts"
printf "occ(['user:delete', name])\n" >"$work/e2e/nested/server.ts"
check refuses-namesake-of-the-helper "$work/e2e/nested/server.ts:1: $HINT|1" "$(run)"

printf '' >"$work/e2e/nested/server.ts"
printf "occ(['user:add', username])\n" >"$work/e2e/server.ts"
printf 'await addUser(user)\n' >"$work/e2e/a.spec.ts"
check allows-add-through-the-helper "|0" "$(run)"

printf "occ(['user:add', '--password-from-env', user.username])\n" >>"$work/e2e/a.spec.ts"
check refuses-add-in-a-spec "$work/e2e/a.spec.ts:2: $ADD_HINT|1" "$(run)"

check refuses-missing-directory 1 "$(scripts/e2e-user-delete.sh "$work/none" >/dev/null 2>&1; echo $?)"

check repository-passes 0 "$(scripts/e2e-user-delete.sh >/dev/null 2>&1; echo $?)"

exit $failed

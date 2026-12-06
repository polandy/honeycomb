#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/e2e-waits.sh: no timed wait, and every poll in the allow-list with a reason.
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
# Runs the script on the specs and allow-list in $work; prints its output and then its exit code.
run() {
  local out
  out=$(scripts/e2e-waits.sh "$work/e2e" "$work/allowed.txt" 2>&1)
  echo "$out|$?"
}

mkdir "$work/e2e"
printf 'await expect(state).toHaveAttribute("data-settled", "true")\n' >"$work/e2e/a.spec.ts"
printf '# The header.\n\n' >"$work/allowed.txt"
check clean-passes "|0" "$(run)"

printf 'await page.waitForTimeout(500)\n' >>"$work/e2e/a.spec.ts"
check refuses-timed-wait "$work/e2e/a.spec.ts:2: waitForTimeout waits on time; wait on a settled seam instead|1" "$(run)"

printf 'await expect(state).toBeVisible()\n' >"$work/e2e/a.spec.ts"
printf 'await expect.poll(() => scrollTop()).toBe(0)\nawait expect(async () => read()).toPass()\n' >"$work/e2e/b.ts"
check refuses-unlisted-polls "$work/e2e/b.ts: 2 polls, 0 in $work/allowed.txt; wait on a settled seam or list each with its reason|1" "$(run)"

printf '%s: the browser scrolls\n' "$work/e2e/b.ts" >>"$work/allowed.txt"
check refuses-one-poll-too-many "$work/e2e/b.ts: 2 polls, 1 in $work/allowed.txt; wait on a settled seam or list each with its reason|1" "$(run)"

printf '%s: the focus trap starts after mount\n' "$work/e2e/b.ts" >>"$work/allowed.txt"
check listed-polls-pass "|0" "$(run)"

printf 'await expect(state).toBeVisible()\n' >"$work/e2e/b.ts"
check refuses-stale-lines "$work/e2e/b.ts: 0 polls, 2 in $work/allowed.txt; remove the lines of the polls that are gone|1" "$(run)"

printf '# The header.\n%s:\n' "$work/e2e/b.ts" >"$work/allowed.txt"
check refuses-line-without-reason "$work/allowed.txt:2: '$work/e2e/b.ts:' gives no reason; write '<file>: <reason>'|1" "$(run)"

check repository-passes 0 "$(scripts/e2e-waits.sh >/dev/null 2>&1; echo $?)"

exit $failed

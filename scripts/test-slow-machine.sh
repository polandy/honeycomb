#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/slow-machine.sh (seconds in, message and exit code out), then the build step of the e2e job in ci.yml, played with a fake npx.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

WORKFLOW=.github/workflows/ci.yml
failed=0
fail() { echo "FAIL $1"; failed=1; }
slow() { echo "::error::Slow machine: the build took $1 s (normal 14 s, limit 35 s). No test ran."; }
unreadable() { echo "::error::The build time '$1' is not a whole number of seconds."; }

# name, wanted exit code, wanted output, then the arguments.
expect() {
  local name=$1 want=$2 message=$3 out code=0
  shift 3
  out=$(scripts/slow-machine.sh "$@" 2>&1) || code=$?
  [ "$code" = "$want" ] && [ "$out" = "$message" ] || fail "$name: want $want '$message' got $code '$out'"
}
expect zero 0 "" 0
expect normal 0 "" 14
expect at-the-limit 0 "" 35
expect over-the-limit 1 "$(slow 36)" 36
expect far-over-the-limit 1 "$(slow 120)" 120
expect no-value 2 "$(unreadable "")"
for value in "" abc -1 14.5 14s "1 4" 99999999999999999999; do expect "unreadable-'$value'" 2 "$(unreadable "$value")" "$value"; done

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
job=$(awk '$0 == "  e2e:" { on = 1; next } on && /^  [^ #]/ { exit } on' "$WORKFLOW")
awk '/^      - / { on = $0 == "      - run: |"; text = ""; next } on { text = text substr($0, 11) "\n" } on && /npx vite build/ { found = 1 } found && on { step = text } END { printf "%s", step }' \
  <<<"$job" >"$work/step.sh"
grep -qx 'npx vite build' "$work/step.sh" || fail "the e2e job has no plain step that runs npx vite build"
build_line=$(grep -n 'npx vite build' <<<"$job" | cut -d: -f1)
test_line=$(grep -n 'scripts/e2e-runner.sh "\$RUNNER"$' <<<"$job" | cut -d: -f1)
[ "${build_line:-0}" -gt 0 ] && [ "$build_line" -lt "${test_line:-0}" ] || fail "the build (line '$build_line' of the job) does not run before the tests (line '$test_line')"

# A condition could skip the build check, or start the tests after it went red.
for command in 'npx vite build' 'scripts/e2e-runner.sh "RUNNER"$'; do
  step=$(awk -v command="$command" '/^      - / { if (found) exit; text = "" } { text = text $0 "\n" } $0 ~ command { found = 1 } END { if (found) printf "%s", text }' <<<"${job//\$RUNNER/RUNNER}")
  [ -n "$step" ] && ! grep -qE '^ {6}(- |  )if:' <<<"$step" || fail "the step '$command' has a condition or cannot be read"
done

# name, wanted exit code, wanted output, seconds the shell starts its clock at, exit code of the build.
play() {
  local name=$1 want=$2 message=$3 seconds=$4 build=$5 out code=0
  printf '#!/bin/sh\nexit %s\n' "$build" >"$work/npx"
  chmod +x "$work/npx"
  out=$(SECONDS=$seconds PATH="$work:$PATH" bash -e "$work/step.sh" 2>&1) || code=$?
  [ "$code" = "$want" ] && grep -qE -- "$message" <<<"$out" || fail "step $name: want $want '$message' got $code '$out'"
}
play good-build 0 '^$' 0 0
play slow-machine 1 '^::error::Slow machine: the build took 10[0-9] s ' 100 0
play failed-build 3 '^$' 0 3
play failed-build-on-a-slow-machine 3 '^$' 100 3

exit $failed

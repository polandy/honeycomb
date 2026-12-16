#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Tests scripts/mirror.sh with fake step commands on PATH.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
mkdir "$work/bin"
cat >"$work/bin/step-ok" <<'FAKE'
#!/bin/sh
echo "$1" >>"$MIRROR_TEST_RAN"
FAKE
cat >"$work/bin/step-bad" <<'FAKE'
#!/bin/sh
echo "$1" >>"$MIRROR_TEST_RAN"
i=1
while [ "$i" -le 60 ]; do echo "noise $i"; i=$((i + 1)); done
exit 3
FAKE
chmod +x "$work/bin/step-ok" "$work/bin/step-bad"
cat >"$work/steps" <<'LIST'
both|alpha|step-ok alpha
full|slow|step-ok slow
both|beta|step-ok beta
fast|quick|step-ok quick
both|gamma|step-ok gamma
LIST
sed 's/^both|beta|step-ok/both|beta|step-bad/' "$work/steps" >"$work/steps-bad"

export PATH="$work/bin:$PATH" MIRROR_TEST_RAN="$work/ran"
failed=0
check() {
  if ! "$@"; then failed=1; fi
}
expect() { # name, want, got
  [ "$2" = "$3" ] || { echo "FAIL $1: want [$2] got [$3]"; failed=1; }
}
run() { # steps file, args...; sets out, code, ran
  local steps=$1
  shift
  : >"$work/ran"
  out=$(MIRROR_STEPS=$steps scripts/mirror.sh "$@" 2>&1)
  code=$?
  ran=$(tr '\n' ' ' <"$work/ran")
}
shape() { sed -E 's/ [0-9]+s$/ Ns/' <<<"$out"; }

run "$work/steps"
expect all-pass-exit 0 "$code"
expect all-pass-lines $'PASS alpha Ns\nPASS slow Ns\nPASS beta Ns\nPASS gamma Ns' "$(shape)"

run "$work/steps" --fast
expect fast-exit 0 "$code"
expect fast-lines $'PASS alpha Ns\nPASS beta Ns\nPASS quick Ns\nPASS gamma Ns' "$(shape)"

run "$work/steps-bad"
expect fail-exit 1 "$code"
expect fail-first-line 'FAIL beta Ns' "$(shape | sed -n 3p)"
expect fail-tail-length 43 "$(shape | wc -l | tr -d ' ')"
expect fail-tail-last 'noise 60' "$(tail -n 1 <<<"$out")"
expect fail-tail-cut 'noise 21' "$(sed -n 4p <<<"$out")"
expect fail-later-not-run 'alpha slow beta ' "$ran"

run "$work/steps" --from beta
expect from-exit 0 "$code"
expect from-lines $'PASS beta Ns\nPASS gamma Ns' "$(shape)"
expect from-ran 'beta gamma ' "$ran"

run "$work/steps-bad" --from gamma
expect from-after-failure-exit 0 "$code"

run "$work/steps" --from nope
expect from-unknown-exit 2 "$code"
expect from-unknown-ran '' "$ran"

run "$work/steps" --bogus
expect bad-flag-exit 2 "$code"

# The real list names the contract steps, in CI order.
expect default-order 'gate-tests source-sizes' "$(MIRROR_STEPS= bash -c 'source <(sed -n "/^default_steps()/,/^}/p" scripts/mirror.sh); default_steps' | cut -d'|' -f2 | head -2 | tr '\n' ' ' | sed 's/ $//')"

exit $failed

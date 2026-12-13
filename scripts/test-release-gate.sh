#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/release-gate.sh against a fake gh that answers a recorded check-runs response.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
cat >"$work/bin/gh" <<'FAKE'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_GH_LOG"
[ -z "${FAKE_GH_FAILS:-}" ] || { echo "HTTP 502" >&2; exit 1; }
n=$(($(cat "$FAKE_GH_COUNT" 2>/dev/null || echo 0) + 1))
echo "$n" >"$FAKE_GH_COUNT"
if [ -f "$FAKE_GH_ANSWER.$n" ]; then cat "$FAKE_GH_ANSWER.$n"; else cat "$FAKE_GH_ANSWER"; fi
FAKE
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" FAKE_GH_LOG="$work/log" FAKE_GH_ANSWER="$work/answer.json" FAKE_GH_COUNT="$work/count"
# The wait never really sleeps: the fake records each requested pause.
cat >"$work/sleep" <<'SLEEP'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_SLEEP_LOG"
SLEEP
chmod +x "$work/sleep"
export RELEASE_GATE_SLEEP="$work/sleep" FAKE_SLEEP_LOG="$work/sleeps" RELEASE_GATE_POLLS=3 RELEASE_GATE_INTERVAL=7

failed=0
# Runs the script on the recorded answer in $2 and compares status and the message fragment.
expect() {
  local name=$1 answer=$2 want=$3 fragment=$4 got=pass out
  printf '%s' "$answer" >"$FAKE_GH_ANSWER"
  rm -f "$FAKE_GH_COUNT" "$FAKE_SLEEP_LOG" "$FAKE_GH_ANSWER".[0-9]*
  out=$(GH_REPO=polandy/honeycomb RELEASE_SHA=abc123 ./release-gate.sh 2>&1) || got=fail
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out"; then
    echo "FAIL $name: want $want '$fragment' got $got '$out'"
    failed=1
  fi
}

run() { echo "{\"id\":$1,\"name\":\"$2\",\"status\":\"$3\",\"conclusion\":$4}"; }
answer() { local IFS=,; echo "{\"total_count\":$#,\"check_runs\":[$*]}"; }

expect success "$(answer "$(run 1 'CI gate' completed '"success"')")" pass "CI gate passed"
expect missing "$(answer "$(run 1 'other job' completed '"success"')")" fail "no CI gate check run"
expect empty "$(answer)" fail "no CI gate check run"
expect failed "$(answer "$(run 1 'CI gate' completed '"failure"')")" fail "CI gate did not succeed (failure)"
expect cancelled "$(answer "$(run 1 'CI gate' completed '"cancelled"')")" fail "CI gate did not succeed (cancelled)"
expect pending "$(answer "$(run 1 'CI gate' in_progress null)")" fail "CI gate did not finish"
expect queued "$(answer "$(run 1 'CI gate' queued null)")" fail "CI gate did not finish"
expect newest-green-after-red "$(answer "$(run 1 'CI gate' completed '"failure"')" "$(run 2 'CI gate' completed '"success"')")" pass "CI gate passed"
expect newest-red-after-green "$(answer "$(run 2 'CI gate' completed '"failure"')" "$(run 1 'CI gate' completed '"success"')")" fail "CI gate did not succeed (failure)"
expect newest-pending-after-green "$(answer "$(run 1 'CI gate' completed '"success"')" "$(run 2 'CI gate' in_progress null)")" fail "CI gate did not finish"
# Waiting: answers 1..n come in order, the last one repeats; a pause is 7 s and at most POLLS-1 pauses happen.
sequence() { # $1.. = answers for call 1..n
  local i=1
  for a in "$@"; do printf '%s' "$a" >"$FAKE_GH_ANSWER.$i"; i=$((i + 1)); done
}
sleeps() { if [ -f "$FAKE_SLEEP_LOG" ]; then wc -l <"$FAKE_SLEEP_LOG"; else echo 0; fi; }
expect_sequence() { # name want fragment sleeps answers...
  local name=$1 want=$2 fragment=$3 pauses=$4 got=pass out
  shift 4
  printf '%s' "$1" >"$FAKE_GH_ANSWER"
  rm -f "$FAKE_GH_COUNT" "$FAKE_SLEEP_LOG" "$FAKE_GH_ANSWER".[0-9]*
  sequence "$@"
  out=$(GH_REPO=polandy/honeycomb RELEASE_SHA=abc123 ./release-gate.sh 2>&1) || got=fail
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out" || [ "$(sleeps | tr -d ' ')" != "$pauses" ]; then
    echo "FAIL $name: want $want '$fragment' with $pauses pauses, got $got '$out' with $(sleeps) pauses"
    failed=1
  fi
}
none=$(answer)
queued=$(answer "$(run 1 'CI gate' queued null)")
green=$(answer "$(run 1 'CI gate' completed '"success"')")
red=$(answer "$(run 1 'CI gate' completed '"failure"')")
expect_sequence late-green pass "CI gate passed" 2 "$none" "$queued" "$green"
expect_sequence late-red fail "CI gate did not succeed (failure)" 1 "$queued" "$red"
expect_sequence never-appears fail "no CI gate check run" 2 "$none"
expect_sequence never-finishes fail "CI gate did not finish" 2 "$queued"
expect_sequence already-green pass "CI gate passed" 0 "$green"

expect malformed-answer 'not json' fail "could not read"

FAKE_GH_FAILS=1 expect api-error '' fail "could not read"

grep -q "commits/abc123/check-runs" "$work/log" || { echo "FAIL asks-for-the-released-commit"; failed=1; }

# The default wait outlasts a slow CI run (60 minutes): 180 polls, 179 pauses of 20 s.
printf '%s' "$none" >"$FAKE_GH_ANSWER"
rm -f "$FAKE_GH_COUNT" "$FAKE_SLEEP_LOG" "$FAKE_GH_ANSWER".[0-9]*
GH_REPO=polandy/honeycomb RELEASE_SHA=abc123 RELEASE_GATE_POLLS='' RELEASE_GATE_INTERVAL='' ./release-gate.sh >/dev/null 2>&1
if [ "$(sleeps | tr -d ' ')" != 179 ] || ! sort -u "$FAKE_SLEEP_LOG" | grep -qx 20; then
  echo "FAIL default-budget: want 179 pauses of 20 s, got $(sleeps)"
  failed=1
fi
exit $failed

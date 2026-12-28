#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/release-gate.sh against a fake gh that answers a recorded check-runs response.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
# The fake answers the release pull request lookups from FAKE_PULLS, FAKE_TREE_<sha> and FAKE_PR_RUNS; the released commit's check runs from the answer files.
cat >"$work/bin/gh" <<'FAKE'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_GH_LOG"
[ -z "${FAKE_GH_FAILS:-}" ] || { echo "HTTP 502" >&2; exit 1; }
case "$*" in
  *commits/abc123/pulls*) echo "${FAKE_PULLS:-[]}"; exit 0 ;;
  *git/commits/*) sha=${2##*git/commits/}; var=FAKE_TREE_$sha; echo "{\"sha\":\"$sha\",\"tree\":{\"sha\":\"${!var:-tree-of-$sha}\"}}"; exit 0 ;;
  *commits/def456/check-runs*) echo "$FAKE_PR_RUNS"; exit 0 ;;
esac
# A poll asks for both checks and gets one answer; the first of them, the gate, starts the poll.
n=$(cat "$FAKE_GH_COUNT" 2>/dev/null || echo 0)
case "$*" in *check_name=CI%20gate*) n=$((n + 1)); echo "$n" >"$FAKE_GH_COUNT" ;; esac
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
# Both checks with the same status and conclusion.
both() { echo "$(run "$1" 'CI gate' "$2" "$3"),$(run "$1" 'full set' "$2" "$3")"; }
answer() { local IFS=,; echo "{\"total_count\":$#,\"check_runs\":[$*]}"; }

expect success "$(answer "$(both 1 completed '"success"')")" pass "CI gate and full set passed"
expect missing "$(answer "$(run 1 'other job' completed '"success"')")" fail "no CI gate check run"
expect empty "$(answer)" fail "no CI gate check run"
expect failed "$(answer "$(both 1 completed '"failure"')")" fail "CI gate did not succeed (failure)"
expect cancelled "$(answer "$(both 1 completed '"cancelled"')")" fail "CI gate did not succeed (cancelled)"
expect pending "$(answer "$(both 1 in_progress null)")" fail "CI gate did not finish"
expect queued "$(answer "$(both 1 queued null)")" fail "CI gate did not finish"
expect newest-green-after-red "$(answer "$(both 1 completed '"failure"')" "$(both 2 completed '"success"')")" pass "CI gate and full set passed"
expect newest-red-after-green "$(answer "$(both 2 completed '"failure"')" "$(both 1 completed '"success"')")" fail "CI gate did not succeed (failure)"
expect newest-pending-after-green "$(answer "$(both 1 completed '"success"')" "$(both 2 in_progress null)")" fail "CI gate did not finish"
# The gate alone proves only the quick jobs.
expect full-set-missing "$(answer "$(run 1 'CI gate' completed '"success"')")" fail "no full set check run on abc123"
expect full-set-failed "$(answer "$(run 1 'CI gate' completed '"success"')" "$(run 2 'full set' completed '"failure"')")" fail "full set did not succeed (failure)"
expect full-set-skipped "$(answer "$(run 1 'CI gate' completed '"success"')" "$(run 2 'full set' completed '"skipped"')")" fail "full set did not succeed (skipped)"
expect full-set-pending "$(answer "$(run 1 'CI gate' completed '"success"')" "$(run 2 'full set' queued null)")" fail "full set did not finish"
expect full-set-without-gate "$(answer "$(run 1 'full set' completed '"success"')")" fail "no CI gate check run on abc123"
expect gate-failed-full-set-green "$(answer "$(run 1 'CI gate' completed '"failure"')" "$(run 2 'full set' completed '"success"')")" fail "CI gate did not succeed (failure)"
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
queued=$(answer "$(both 1 queued null)")
green=$(answer "$(both 1 completed '"success"')")
red=$(answer "$(both 1 completed '"failure"')")
expect_sequence late-green pass "CI gate and full set passed" 2 "$none" "$queued" "$green"
expect_sequence late-red fail "CI gate did not succeed (failure)" 1 "$queued" "$red"
expect_sequence full-set-late-green pass "CI gate and full set passed" 1 "$(answer "$(run 1 'CI gate' completed '"success"')" "$(run 2 'full set' in_progress null)")" "$green"
expect_sequence full-set-red-while-gate-pending fail "full set did not succeed (failure)" 0 "$(answer "$(run 1 'CI gate' in_progress null)" "$(run 2 'full set' completed '"failure"')")"
expect_sequence never-appears fail "no CI gate check run" 2 "$none"
expect_sequence never-finishes fail "CI gate did not finish" 2 "$queued"
expect_sequence already-green pass "CI gate and full set passed" 0 "$green"

expect malformed-answer 'not json' fail "could not read"

FAKE_GH_FAILS=1 expect api-error '' fail "could not read"

grep -q "commits/abc123/check-runs" "$work/log" || { echo "FAIL asks-for-the-released-commit"; failed=1; }

# The release pull request: its head def456 has the released tree and a gate; answer.json is the released commit's own gate.
pull() { echo "{\"number\":$1,\"merged_at\":$2,\"head\":{\"sha\":\"def456\",\"ref\":\"$3\"}}"; }
release_ref=release-please--branches--main
merged=$(pull 770 '"2026-12-12T10:00:00Z"' "$release_ref")
expect_release() { # name pulls released-tree pr-runs want fragment pauses
  local name=$1 want=$5 fragment=$6 pauses=$7 got=pass out
  printf '%s' "$queued" >"$FAKE_GH_ANSWER"
  rm -f "$FAKE_GH_COUNT" "$FAKE_SLEEP_LOG" "$FAKE_GH_ANSWER".[0-9]* "$FAKE_GH_LOG"
  out=$(FAKE_PULLS=$2 FAKE_TREE_abc123=$3 FAKE_TREE_def456=same-tree FAKE_PR_RUNS=$4 \
    GH_REPO=polandy/honeycomb RELEASE_SHA=abc123 ./release-gate.sh 2>&1) || got=fail
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out" || [ "$(sleeps | tr -d ' ')" != "$pauses" ]; then
    echo "FAIL $name: want $want '$fragment' with $pauses pauses, got $got '$out' with $(sleeps) pauses"
    failed=1
  fi
}
expect_release tree-match-green-pr "[$merged]" same-tree "$green" pass "CI gate and full set passed on the release pull request #770 (def456)" 0
grep -q "commits/abc123/check-runs" "$work/log" && { echo "FAIL tree-match-green-pr: still read the released commit's gate"; failed=1; }
expect_release tree-mismatch "[$merged]" other-tree "$green" fail "CI gate did not finish on abc123" 2
expect_release pr-gate-red "[$merged]" same-tree "$red" fail "CI gate did not finish on abc123" 2
expect_release pr-gate-pending "[$merged]" same-tree "$queued" fail "CI gate did not finish on abc123" 2
expect_release pr-gate-missing "[$merged]" same-tree "$none" fail "CI gate did not finish on abc123" 2
expect_release pr-newest-gate-red "[$merged]" same-tree "$(answer "$(both 1 completed '"success"')" "$(both 2 completed '"failure"')")" fail "CI gate did not finish on abc123" 2
expect_release pr-newest-is-red-light-run "[$merged]" same-tree "$(answer "$(both 7 completed '"success"')" "$(both 8 completed '"failure"')")" fail "CI gate did not finish on abc123" 2
expect_release pr-without-full-set "[$merged]" same-tree "$(answer "$(run 1 'CI gate' completed '"success"')")" fail "CI gate did not finish on abc123" 2
expect_release no-pr "[]" same-tree "$green" fail "CI gate did not finish on abc123" 2
expect_release pr-not-merged "[$(pull 770 null "$release_ref")]" same-tree "$green" fail "CI gate did not finish on abc123" 2
expect_release not-a-release-pr "[$(pull 771 '"2026-12-12T10:00:00Z"' feat/x)]" same-tree "$green" fail "CI gate did not finish on abc123" 2
expect_release pulls-malformed "not json" same-tree "$green" fail "CI gate did not finish on abc123" 2
# With no shortcut the released commit's own gate still decides.
printf '%s' "$green" >"$FAKE_GH_ANSWER"
rm -f "$FAKE_GH_COUNT" "$FAKE_SLEEP_LOG" "$FAKE_GH_ANSWER".[0-9]*
out=$(FAKE_PULLS="[$merged]" FAKE_TREE_abc123=other-tree FAKE_TREE_def456=same-tree FAKE_PR_RUNS="$green" \
  GH_REPO=polandy/honeycomb RELEASE_SHA=abc123 ./release-gate.sh 2>&1) || out="FAILED $out"
[ "$out" = "CI gate and full set passed on abc123" ] || { echo "FAIL tree-mismatch-commit-gate-green: got '$out'"; failed=1; }

exit $failed

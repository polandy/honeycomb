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
cat "$FAKE_GH_ANSWER"
FAKE
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" FAKE_GH_LOG="$work/log" FAKE_GH_ANSWER="$work/answer.json"

failed=0
# Runs the script on the recorded answer in $2 and compares status and the message fragment.
expect() {
  local name=$1 answer=$2 want=$3 fragment=$4 got=pass out
  printf '%s' "$answer" >"$FAKE_GH_ANSWER"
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
expect pending "$(answer "$(run 1 'CI gate' in_progress null)")" fail "CI gate has not finished"
expect queued "$(answer "$(run 1 'CI gate' queued null)")" fail "CI gate has not finished"
expect newest-green-after-red "$(answer "$(run 1 'CI gate' completed '"failure"')" "$(run 2 'CI gate' completed '"success"')")" pass "CI gate passed"
expect newest-red-after-green "$(answer "$(run 2 'CI gate' completed '"failure"')" "$(run 1 'CI gate' completed '"success"')")" fail "CI gate did not succeed (failure)"
expect newest-pending-after-green "$(answer "$(run 1 'CI gate' completed '"success"')" "$(run 2 'CI gate' in_progress null)")" fail "CI gate has not finished"
expect malformed-answer 'not json' fail "could not read"

FAKE_GH_FAILS=1 expect api-error '' fail "could not read"

grep -q "commits/abc123/check-runs" "$work/log" || { echo "FAIL asks-for-the-released-commit"; failed=1; }

exit $failed

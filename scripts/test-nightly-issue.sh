#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/nightly-issue.sh against a fake gh that logs its calls and answers from FAKE_* variables.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
mkdir "$work/bin"
cat >"$work/bin/gh" <<'FAKE'
#!/usr/bin/env bash
echo "gh $*" >>"$GH_LOG"
[ -z "${FAKE_FAILS:-}" ] || case "$*" in *"$FAKE_FAILS"*) echo "HTTP 502" >&2; exit 1 ;; esac
case "$1 $2" in
  "issue list") echo "${FAKE_OPEN:-[]}" ;;
  "api --paginate") echo "$FAKE_JOBS" ;;
esac
FAKE
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" GH_LOG="$work/log"

job() { echo "{\"name\":\"$1\",\"conclusion\":$2}"; }
export FAKE_JOBS="{\"jobs\":[$(job 'e2e oldest 1/8' '"failure"'),$(job 'TypeScript' '"success"'),$(job 'PHP 8.3' '"cancelled"'),$(job 'mutation' '"timed_out"'),$(job 'nightly run issue' null)]}"
open='[{"number":41,"title":"Nightly CI run failed"}]'
other='[{"number":9,"title":"Something else"}]'

failed=0
fail() {
  echo "FAIL $1: $2"
  failed=1
}

# Runs the script with the FAKE_* assignments given after the gate result; leaves the calls in $GH_LOG and the status in $status.
run() {
  local event=$1 gate=$2
  shift 2
  : >"$GH_LOG"
  status=0
  env GH_REPO=polandy/honeycomb RUN_ID=7 RUN_URL=https://example.test/runs/7 COMMIT_SHA=abc123 "$@" \
    ./nightly-issue.sh "$event" "$gate" >/dev/null 2>&1 || status=$?
}
# The verbs of the writing gh calls, in order.
writes() { grep -oE '^gh (label create|issue (create|comment|close))' "$GH_LOG" | sed 's/^gh //' | paste -sd, -; }
check() {
  local name=$1 want_status=$2 want_writes=$3
  [ "$status" = "$want_status" ] || fail "$name" "want status $want_status got $status"
  [ "$(writes)" = "$want_writes" ] || fail "$name" "want calls '$want_writes' got '$(writes)'"
}
logged() { grep -qF -- "$2" "$GH_LOG" || fail "$1" "'$2' is not in the calls: $(cat "$GH_LOG")"; }

run schedule failure
check red-without-issue 0 "label create,issue create"
logged red-without-issue "issue create --title Nightly CI run failed --label nightly-red"
logged red-without-issue "https://example.test/runs/7"
logged red-without-issue "abc123"
logged red-without-issue "- e2e oldest 1/8"
logged red-without-issue "- PHP 8.3"
logged red-without-issue "- mutation"
! grep -qF -- "- TypeScript" "$GH_LOG" || fail red-without-issue "a green job is listed"

run schedule failure FAKE_OPEN="$open"
check second-red 0 "issue comment"
logged second-red "issue comment 41"
logged second-red "https://example.test/runs/7"

run schedule cancelled FAKE_OPEN="$open"
check cancelled-gate 0 "issue comment"

run schedule failure FAKE_OPEN="$other"
check red-with-unrelated-issue 0 "label create,issue create"

run schedule success FAKE_OPEN="$open"
check green-after-red 0 "issue comment,issue close"
logged green-after-red "issue close 41"

run schedule success
check green-without-issue 0 ""

for event in push pull_request workflow_dispatch; do
  run "$event" failure FAKE_OPEN="$open"
  check "$event-red" 0 ""
  [ ! -s "$GH_LOG" ] || fail "$event-red" "gh was called"
done

for call in "issue list" "api --paginate" "label create" "issue create"; do
  run schedule failure FAKE_FAILS="$call"
  [ "$status" != 0 ] || fail "gh-fails-on-$call" "the script passed"
done
for call in "issue comment" "issue close"; do
  run schedule success FAKE_OPEN="$open" FAKE_FAILS="$call"
  [ "$status" != 0 ] || fail "gh-fails-on-$call" "the script passed"
done

exit $failed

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
# The jobs answer: the two summary checks with the given conclusions (empty: not in the run) behind other jobs.
jobs() {
  local summary=""
  [ -z "$1" ] || summary+=",$(job 'CI gate' "\"$1\"")"
  [ -z "$2" ] || summary+=",$(job 'full set' "\"$2\"")"
  echo "{\"jobs\":[$others$summary]}"
}
others="$(job 'e2e oldest 1/8' '"failure"'),$(job 'TypeScript' '"success"'),$(job 'PHP 8.3' '"cancelled"'),$(job 'mutation' '"timed_out"'),$(job 'nightly run issue' null)"
open='[{"number":41,"title":"Nightly CI run failed"}]'
other='[{"number":9,"title":"Something else"}]'

failed=0
fail() {
  echo "FAIL $1: $2"
  failed=1
}

# Runs the script with the FAKE_* assignments given after the gate result; the run's checks default to CI gate = that result, full set green.
run() {
  local event=$1 gate=$2
  shift 2
  : >"$GH_LOG"
  status=0
  env FAKE_JOBS="$(jobs "$gate" success)" GH_REPO=polandy/honeycomb RUN_ID=7 RUN_URL=https://example.test/runs/7 COMMIT_SHA=abc123 "$@" \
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

# The workflow hands over one value for both checks: the first that did not succeed. The text names each.
for row in "success success" "failure success" "success failure" "cancelled success" "success skipped"; do
  read -r gate full <<<"$row"
  [ "$row" != "success success" ] || continue
  handed=$gate
  [ "$gate" != success ] || handed=$full
  run schedule "$handed" FAKE_JOBS="$(jobs "$gate" "$full")"
  check "$gate-$full" 0 "label create,issue create"
  logged "$gate-$full" "(CI gate: $gate, full set: $full)"
done

# Each check is read from the run itself, so a green value handed over does not hide a red or missing one.
for row in "success failure" "failure success" "success missing" "missing success"; do
  read -r gate full <<<"$row"
  run schedule success FAKE_JOBS="$(jobs "${gate#missing}" "${full#missing}")" FAKE_OPEN="$open"
  check "read-$gate-$full" 0 "issue comment"
  logged "read-$gate-$full" "(CI gate: $gate, full set: $full)"
done

# A value that is not green still opens the issue when both checks read green.
run schedule failure FAKE_JOBS="$(jobs success success)"
check handed-red 0 "label create,issue create"

run schedule failure FAKE_OPEN="$other"
check red-with-unrelated-issue 0 "label create,issue create"

run schedule success FAKE_OPEN="$open"
check green-after-red 0 "issue comment,issue close"
logged green-after-red "issue close 41"

run schedule success
check green-without-issue 0 ""

# The mutation report of the Nightly workflow: its jobs may fail without failing the run, so each is read from the run.
report() {
  local event=$1
  shift
  : >"$GH_LOG"
  status=0
  env GH_REPO=polandy/honeycomb RUN_ID=7 RUN_URL=https://example.test/runs/7 COMMIT_SHA=abc123 "$@" \
    ./nightly-issue.sh "$event" --mutation-report >/dev/null 2>&1 || status=$?
}
# A run with the PHP report, one TypeScript shard and another red job, the two reports with the given conclusions.
reports() { echo "{\"jobs\":[$(job 'Mutation report, PHP (Infection)' "\"$1\""),$(job 'Mutation report, TypeScript (StrykerJS, shard 2/4)' "\"$2\""),$(job 'Immich contract' '"failure"')]}"; }
mutation_open='[{"number":41,"title":"Nightly CI run failed"},{"number":52,"title":"Nightly mutation report failed"}]'

report schedule FAKE_JOBS="$(reports success failure)" FAKE_OPEN="$open"
check red-shard 0 "label create,issue create"
logged red-shard "issue create --title Nightly mutation report failed --label nightly-red"
logged red-shard "- Mutation report, TypeScript (StrykerJS, shard 2/4)"
logged red-shard "https://example.test/runs/7"
logged red-shard "abc123"
! grep -qE -- "- (Immich|Mutation report, PHP)" "$GH_LOG" || fail red-shard "a job that is green or no report is listed"

report schedule FAKE_JOBS="$(reports timed_out success)" FAKE_OPEN="$mutation_open"
check second-red-report 0 "issue comment"
logged second-red-report "issue comment 52"

report schedule FAKE_JOBS="$(reports success success)" FAKE_OPEN="$mutation_open"
check report-green-again 0 "issue comment,issue close"
logged report-green-again "issue close 52"

report schedule FAKE_JOBS="$(reports success success)" FAKE_OPEN="$open"
check report-leaves-the-ci-issue 0 ""

# A run without any report job proves nothing green.
report schedule FAKE_JOBS='{"jobs":[]}'
check no-report-job 0 "label create,issue create"

report workflow_dispatch FAKE_JOBS="$(reports failure failure)"
check dispatched-report 0 ""
[ ! -s "$GH_LOG" ] || fail dispatched-report "gh was called"

# The issue job waits for every report job, so none is read while it still runs.
nightly=../.github/workflows/nightly.yml
report_jobs=$(awk '/^  [a-z0-9-]+:$/ { id = substr($1, 1, length($1) - 1) } /^    name: Mutation report/ { print id }' "$nightly" | sort | paste -sd' ' -)
needed=$(sed -n '/^  mutation-issue:$/,/^    needs:/s/^    needs: \[\(.*\)\]$/\1/p' "$nightly" | tr -d ' ' | tr , '\n' | sort | paste -sd' ' -)
[ -n "$report_jobs" ] && [ "$needed" = "$report_jobs" ] || fail report-needs "mutation-issue needs '$needed', want '$report_jobs'"

for event in push pull_request workflow_dispatch; do
  run "$event" failure FAKE_OPEN="$open"
  check "$event-red" 0 ""
  [ ! -s "$GH_LOG" ] || fail "$event-red" "gh was called"
done

for call in "issue list" "api --paginate" "label create" "issue create"; do
  run schedule failure FAKE_FAILS="$call"
  [ "$status" != 0 ] || fail "gh-fails-on-$call" "the script passed"
done
run schedule success FAKE_OPEN="$open" FAKE_FAILS="api --paginate"
[ "$status" != 0 ] || fail "gh-fails-reading-a-green-run" "the script passed"
check gh-fails-reading-a-green-run "$status" ""
for call in "issue comment" "issue close"; do
  run schedule success FAKE_OPEN="$open" FAKE_FAILS="$call"
  [ "$status" != 0 ] || fail "gh-fails-on-$call" "the script passed"
done

exit $failed

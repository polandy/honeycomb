#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/ci-tree-reuse.sh against a fake gh that answers from FAKE_* variables.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
# Commit m1 on main has parent p1; FAKE_TREE_<sha> and FAKE_RUNS_<sha> answer per commit, FAKE_PULLS the pull requests of m1,
# FAKE_TRAIN the runs of fanin/train and FAKE_HEAD_RUNS those of the pull request head h1.
cat >"$work/bin/gh" <<'FAKE'
#!/usr/bin/env bash
[ -z "${FAKE_FAILS:-}" ] || case "$*" in *$FAKE_FAILS*) echo "HTTP 502" >&2; exit 1 ;; esac
case "$*" in
  *commits/m1/pulls*) echo "${FAKE_PULLS:-[]}" ;;
  *actions/workflows/ci.yml/runs*branch=fanin/train*) echo "${FAKE_TRAIN:-$FAKE_NO_TRAIN}" ;;
  *actions/workflows/ci.yml/runs*head_sha=h1*) echo "${FAKE_HEAD_RUNS:-$FAKE_NO_TRAIN}" ;;
  *git/commits/*)
    sha=${2##*git/commits/} tree=FAKE_TREE_${2##*git/commits/}
    echo "{\"sha\":\"$sha\",\"tree\":{\"sha\":\"${!tree:-tree-of-$sha}\"},\"parents\":[{\"sha\":\"p1\"}]}" ;;
  *check-runs*) sha=${2##*commits/} sha=${sha%%/*} runs=FAKE_RUNS_$sha; echo "${!runs:-$FAKE_NO_RUNS}" ;;
  *) echo "unexpected call: $*" >&2; exit 1 ;;
esac
FAKE
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" FAKE_NO_RUNS='{"check_runs":[]}' FAKE_NO_TRAIN='{"total_count":0,"workflow_runs":[]}'

run() { echo "{\"id\":$1,\"name\":\"$2\",\"status\":\"$3\",\"conclusion\":$4}"; }
runs() { local IFS=,; echo "{\"check_runs\":[$*]}"; }
pull() { echo "{\"number\":$1,\"merged_at\":$2,\"merge_commit_sha\":\"$3\",\"base\":{\"ref\":\"$4\"},\"head\":{\"sha\":\"$5\"}}"; }
# Both checks with the same status and conclusion.
both() { echo "$(run "$1" 'CI gate' "$2" "$3"),$(run "$1" 'full set' "$2" "$3")"; }
green=$(runs "$(both 1 completed '"success"')")
red=$(runs "$(both 1 completed '"failure"')")
gate_only=$(runs "$(run 1 'CI gate' completed '"success"')")
set_only=$(runs "$(run 1 'full set' completed '"success"')")
# What a run that has not reached its summary jobs yet really lists: neither check.
unfinished=$(runs "$(run 3 'changed paths' in_progress null)")
# A run of the train: commit, tree, event, branch, then id, status and conclusion where they are not those of a first green run,
# and the minute it started (default its id, a re-run starts later).
train() { echo "{\"id\":${5:-1},\"status\":\"${6:-completed}\",\"conclusion\":${7:-\"success\"},\"run_started_at\":\"2026-12-13T10:0${8:-${5:-1}}:00Z\",\"event\":\"$3\",\"head_branch\":\"$4\",\"head_sha\":\"$1\",\"head_commit\":{\"id\":\"$1\",\"tree_id\":\"$2\"}}"; }
trains() { local IFS=,; echo "{\"total_count\":$#,\"workflow_runs\":[$*]}"; }
merged=$(pull 7 '"2026-12-13T10:00:00Z"' m1 main h1)

failed=0
# Runs the script with the given FAKE_* assignments on top of a reusable baseline and compares status and message fragment.
expect() {
  local name=$1 want=$2 fragment=$3 got=reuse out
  shift 3
  out=$(env FAKE_TREE_m1=t1 FAKE_TREE_h1=t1 FAKE_RUNS_h1="$green" FAKE_RUNS_p1="$green" FAKE_PULLS="[$merged]" \
    GH_REPO=polandy/honeycomb COMMIT_SHA=m1 "$@" ./ci-tree-reuse.sh 2>&1) || got=full
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out"; then
    echo "FAIL $name: want $want '$fragment' got $got '$out'"
    failed=1
  fi
}

expect match-and-green reuse "CI gate and full set passed on pull request #7 (h1), whose head has the tree of m1"
expect tree-mismatch full "no merged pull request of m1 has its tree and a green CI gate and full set" FAKE_TREE_h1=t2
expect pr-gate-red full "no merged pull request" FAKE_RUNS_h1="$red"
expect pr-gate-missing full "no merged pull request" FAKE_RUNS_h1="$(runs "$(run 1 'other job' completed '"success"')")"
expect pr-gate-pending full "no merged pull request" FAKE_RUNS_h1="$(runs "$(both 1 in_progress null)")"
expect pr-gate-newest-red full "no merged pull request" \
  FAKE_RUNS_h1="$(runs "$(both 1 completed '"success"')" "$(both 2 completed '"failure"')")"
expect pr-newest-is-red-light-run full "no merged pull request" \
  FAKE_RUNS_h1="$(runs "$(both 1 completed '"success"')" "$(both 2 completed '"failure"')")"
expect pr-gate-newest-green reuse "CI gate and full set passed on pull request #7" \
  FAKE_RUNS_h1="$(runs "$(both 2 completed '"success"')" "$(both 1 completed '"failure"')")"
expect no-pr full "no merged pull request" FAKE_PULLS="[]"
expect pr-not-merged full "no merged pull request" FAKE_PULLS="[$(pull 7 null m1 main h1)]"
expect pr-merged-as-other-commit full "no merged pull request" FAKE_PULLS="[$(pull 7 '"2026-12-13T10:00:00Z"' x9 main h1)]"
expect pr-into-other-branch full "no merged pull request" FAKE_PULLS="[$(pull 7 '"2026-12-13T10:00:00Z"' m1 next h1)]"
expect second-pr-matches reuse "pull request #8 (h2)" FAKE_TREE_h2=t1 FAKE_RUNS_h2="$green" \
  FAKE_PULLS="[$(pull 7 '"2026-12-13T10:00:00Z"' m1 main h3),$(pull 8 '"2026-12-13T10:00:00Z"' m1 main h2)]"
expect parent-red full "CI gate and full set of the parent p1 are not both green" FAKE_RUNS_p1="$red"
expect parent-missing full "CI gate and full set of the parent p1 are not both green" FAKE_RUNS_p1="$(runs)"
expect pr-run-unfinished full "no merged pull request" FAKE_RUNS_h1="$unfinished"
expect parent-run-unfinished full "CI gate and full set of the parent p1 are not both green" FAKE_RUNS_p1="$unfinished"
expect parent-pending full "CI gate and full set of the parent p1 are not both green" FAKE_RUNS_p1="$(runs "$(both 1 queued null)")"
# One green check of the two proves only half of the jobs.
expect pr-without-full-set full "no merged pull request" FAKE_RUNS_h1="$gate_only"
expect pr-without-gate full "no merged pull request" FAKE_RUNS_h1="$set_only"
for state in 'completed "failure"' 'completed "cancelled"' 'completed "skipped"' 'in_progress null'; do
  expect "pr-full-set-$state" full "no merged pull request" \
    FAKE_RUNS_h1="$(runs "$(run 1 'CI gate' completed '"success"')" "$(run 2 'full set' "${state% *}" "${state#* }")")"
done
expect pr-full-set-put-off full "no merged pull request" \
  FAKE_RUNS_h1="$(runs "$(run 1 'CI gate' completed '"success"')" "$(run 2 'full set (at the merge turn)' completed '"success"')")"
expect parent-without-full-set full "of the parent p1 are not both green" FAKE_RUNS_p1="$gate_only"
expect parent-without-gate full "of the parent p1 are not both green" FAKE_RUNS_p1="$set_only"
# The commit pushed to fanin/train counts like a pull request head.
no_pr=(FAKE_TREE_h1=t2)
expect train-matches reuse "CI gate and full set passed on the fanin/train commit w1, which has the tree of m1" "${no_pr[@]}" \
  FAKE_RUNS_w1="$green" FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/train)")"
expect older-train-matches reuse "fanin/train commit w1" "${no_pr[@]}" \
  FAKE_RUNS_w1="$green" FAKE_RUNS_w2="$green" FAKE_TRAIN="$(trains "$(train w2 t9 push fanin/train)" "$(train w1 t1 push fanin/train)")"
expect train-other-tree full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" FAKE_TRAIN="$(trains "$(train w1 t9 push fanin/train)")"
expect train-red full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$red" FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/train)")"
expect train-without-full-set full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$gate_only" FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/train)")"
expect train-named-by-a-fork full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" FAKE_TRAIN="$(trains "$(train w1 t1 pull_request fanin/train)")"
expect other-branch full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/full)")"
expect train-parent-red full "of the parent p1 are not both green" "${no_pr[@]}" FAKE_RUNS_p1="$red" FAKE_RUNS_w1="$green" \
  FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/train)")"
expect train-api-fails full "no fanin/train commit" "${no_pr[@]}" FAKE_FAILS=actions/workflows FAKE_RUNS_w1="$green" \
  FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/train)")"
# Only the newest train run of the tree counts, whatever an older one proved and in whatever order the API lists them.
older=$(train w1 t1 push fanin/train 1)
for state in 'completed "failure"' 'completed "cancelled"' 'completed "skipped"' 'completed null' 'in_progress null' 'in_progress "success"' 'queued null'; do
  newer=$(train w2 t1 push fanin/train 2 "${state% *}" "${state#* }")
  expect "train-newer-commit-$state" full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" FAKE_RUNS_w2="$unfinished" \
    FAKE_TRAIN="$(trains "$newer" "$older")"
  expect "train-newer-commit-$state-listed-last" full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" FAKE_RUNS_w2="$red" \
    FAKE_TRAIN="$(trains "$older" "$newer")"
  # The older run of the same commit, or a pull request run on it, left a green pair of checks.
  expect "train-same-commit-again-$state" full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" \
    FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/train 2 "${state% *}" "${state#* }")" "$older")"
  expect "train-only-run-$state-with-green-checks" full "no fanin/train commit" "${no_pr[@]}" \
    FAKE_RUNS_w1="$(runs "$(both 1 completed '"failure"')" "$(both 2 completed '"success"')")" \
    FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/train 1 "${state% *}" "${state#* }")")"
done
expect train-newer-green-with-red-checks full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" FAKE_RUNS_w2="$red" \
  FAKE_TRAIN="$(trains "$(train w2 t1 push fanin/train 2)" "$older")"
expect train-newer-green-after-red reuse "fanin/train commit w2" "${no_pr[@]}" FAKE_RUNS_w1="$red" FAKE_RUNS_w2="$green" \
  FAKE_TRAIN="$(trains "$(train w1 t1 push fanin/train 1 completed '"failure"')" "$(train w2 t1 push fanin/train 2)")"
expect train-newer-red-of-another-tree reuse "fanin/train commit w1" "${no_pr[@]}" FAKE_RUNS_w1="$green" \
  FAKE_TRAIN="$(trains "$(train w2 t9 push fanin/train 2 completed '"failure"')" "$older")"
expect train-run-without-status full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" \
  FAKE_TRAIN='{"workflow_runs":[{"id":1,"event":"push","head_branch":"fanin/train","head_sha":"w1","head_commit":{"tree_id":"t1"}}]}'
# A re-run keeps its id and starts later, so the start decides, not the id; an unfinished run always leaves a doubt.
for state in 'completed "failure"' 'completed "cancelled"' 'in_progress null' 'queued null'; do
  expect "train-older-run-again-$state" full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$unfinished" FAKE_RUNS_w2="$green" \
    FAKE_TRAIN="$(trains "$(train w2 t1 push fanin/train 2)" "$(train w1 t1 push fanin/train 1 "${state% *}" "${state#* }" 3)")"
done
expect train-older-run-again-green reuse "fanin/train commit w1" "${no_pr[@]}" FAKE_RUNS_w1="$green" FAKE_RUNS_w2="$red" \
  FAKE_TRAIN="$(trains "$(train w2 t1 push fanin/train 2 completed '"failure"')" "$(train w1 t1 push fanin/train 1 completed '"success"' 3)")"
expect train-older-run-still-going full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$unfinished" FAKE_RUNS_w2="$green" \
  FAKE_TRAIN="$(trains "$(train w2 t1 push fanin/train 2)" "$(train w1 t1 push fanin/train 1 in_progress null)")"
expect train-run-without-start full "no fanin/train commit" "${no_pr[@]}" FAKE_RUNS_w1="$green" \
  FAKE_TRAIN="$(trains "$older" | sed 's/"run_started_at":"[^"]*",//')"
# A pull request head of the same tree outweighs the train, unless its runs all finished, the newest with success, and its checks are only missing.
head_run() { train h1 t1 pull_request feat/x "$@"; }
green_train=(FAKE_RUNS_w1="$green" FAKE_TRAIN="$(trains "$older")" FAKE_HEAD_RUNS="$(trains "$(head_run 1)")")
expect train-after-red-pr full "no merged pull request" "${green_train[@]}" FAKE_RUNS_h1="$red"
expect train-after-newest-red-pr full "no merged pull request" "${green_train[@]}" \
  FAKE_RUNS_h1="$(runs "$(both 1 completed '"success"')" "$(both 2 completed '"failure"')")"
for name in 'CI gate' 'full set'; do
  for state in 'completed "failure"' 'completed "cancelled"'; do
    expect "train-after-pr-$name-$state" full "no merged pull request" "${green_train[@]}" \
      FAKE_RUNS_h1="$(runs "$(both 1 completed '"success"')" "$(run 2 "$name" "${state% *}" "${state#* }")")"
  done
done
expect train-after-unreadable-pr-checks full "no merged pull request" "${green_train[@]}" FAKE_FAILS=h1/check-runs
expect train-after-unreadable-pr-tree full "no merged pull request" "${green_train[@]}" FAKE_FAILS=git/commits/h1
expect train-after-pr-without-full-set reuse "fanin/train commit w1" "${green_train[@]}" FAKE_RUNS_h1="$gate_only"
# The two checks wait for every other job, so a run that is still going lists neither, even with a red quick job.
red_quick_job=$(runs "$(run 3 'PHP 8.3' completed '"failure"')" "$(run 4 'PHP 8.5' in_progress null)")
for state in in_progress queued waiting; do
  for listed in "$unfinished" "$red_quick_job" "$(runs)"; do
    expect "train-while-pr-run-$state" full "no merged pull request" "${green_train[@]}" FAKE_RUNS_h1="$listed" \
      FAKE_HEAD_RUNS="$(trains "$(head_run 1 "$state" null)")"
  done
done
expect train-while-a-second-pr-run-goes full "no merged pull request" "${green_train[@]}" FAKE_RUNS_h1="$gate_only" \
  FAKE_HEAD_RUNS="$(trains "$(head_run 2)" "$(head_run 1 in_progress null)")"
for conclusion in '"failure"' '"cancelled"' null; do
  expect "train-after-pr-run-$conclusion" full "no merged pull request" "${green_train[@]}" FAKE_RUNS_h1="$unfinished" \
    FAKE_HEAD_RUNS="$(trains "$(head_run 2)" "$(head_run 1 completed "$conclusion" 3)")"
done
expect train-after-pr-green-after-red reuse "fanin/train commit w1" "${green_train[@]}" FAKE_RUNS_h1="$gate_only" \
  FAKE_HEAD_RUNS="$(trains "$(head_run 2)" "$(head_run 1 completed '"failure"')")"
expect train-after-pr-without-runs full "no merged pull request" "${green_train[@]}" FAKE_RUNS_h1="$gate_only" FAKE_HEAD_RUNS="$(trains)"
expect train-after-cut-off-pr-runs full "no merged pull request" "${green_train[@]}" FAKE_RUNS_h1="$gate_only" \
  FAKE_HEAD_RUNS="$(trains "$(head_run 1)" | sed 's/"total_count":1/"total_count":2/')"
expect train-after-unreadable-pr-runs full "no merged pull request" "${green_train[@]}" FAKE_RUNS_h1="$gate_only" FAKE_FAILS=head_sha=h1
expect train-after-garbage-pr-runs full "no merged pull request" "${green_train[@]}" FAKE_RUNS_h1="$gate_only" FAKE_HEAD_RUNS="not json"
expect train-garbage full "no fanin/train commit" "${no_pr[@]}" FAKE_TRAIN="not json"
expect pulls-api-fails full "could not read" FAKE_FAILS=pulls
expect commit-api-fails full "could not read" FAKE_FAILS=git/commits/m1
expect head-tree-api-fails full "no merged pull request" FAKE_FAILS=git/commits/h1
expect check-runs-api-fails full "no merged pull request" FAKE_FAILS=h1/check-runs
expect parent-check-runs-api-fails full "CI gate and full set of the parent p1 are not both green" FAKE_FAILS=p1/check-runs
expect garbage-answer full "could not read" FAKE_PULLS="not json"
expect no-commit full "COMMIT_SHA" COMMIT_SHA=

# ci.yml appends this script's stdout to GITHUB_OUTPUT, so every message must go to stderr.
stdout=$(env FAKE_TREE_m1=t1 FAKE_TREE_h1=t1 FAKE_RUNS_h1="$green" FAKE_RUNS_p1="$green" FAKE_PULLS="[$merged]" \
  GH_REPO=polandy/honeycomb COMMIT_SHA=m1 ./ci-tree-reuse.sh 2>/dev/null)
[ -z "$stdout" ] || { echo "FAIL stdout-clean: wrote to stdout: $stdout"; failed=1; }
stdout=$(env FAKE_TREE_m1=t1 FAKE_TREE_h1=t2 FAKE_RUNS_h1="$green" FAKE_RUNS_p1="$green" FAKE_PULLS="[$merged]" \
  GH_REPO=polandy/honeycomb COMMIT_SHA=m1 ./ci-tree-reuse.sh 2>/dev/null)
[ -z "$stdout" ] || { echo "FAIL stdout-clean-full: wrote to stdout: $stdout"; failed=1; }

exit $failed

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/ci-tree-reuse.sh against a fake gh that answers from FAKE_* variables.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
# Commit m1 on main has parent p1; FAKE_TREE_<sha> and FAKE_RUNS_<sha> answer per commit, FAKE_PULLS the pull requests of m1.
cat >"$work/bin/gh" <<'FAKE'
#!/usr/bin/env bash
[ -z "${FAKE_FAILS:-}" ] || case "$*" in *$FAKE_FAILS*) echo "HTTP 502" >&2; exit 1 ;; esac
case "$*" in
  *commits/m1/pulls*) echo "${FAKE_PULLS:-[]}" ;;
  *git/commits/*)
    sha=${2##*git/commits/} tree=FAKE_TREE_${2##*git/commits/}
    echo "{\"sha\":\"$sha\",\"tree\":{\"sha\":\"${!tree:-tree-of-$sha}\"},\"parents\":[{\"sha\":\"p1\"}]}" ;;
  *check-runs*) sha=${2##*commits/} sha=${sha%%/*} runs=FAKE_RUNS_$sha; echo "${!runs:-$FAKE_NO_RUNS}" ;;
  *) echo "unexpected call: $*" >&2; exit 1 ;;
esac
FAKE
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" FAKE_NO_RUNS='{"check_runs":[]}'

run() { echo "{\"id\":$1,\"name\":\"$2\",\"status\":\"$3\",\"conclusion\":$4}"; }
runs() { local IFS=,; echo "{\"check_runs\":[$*]}"; }
pull() { echo "{\"number\":$1,\"merged_at\":$2,\"merge_commit_sha\":\"$3\",\"base\":{\"ref\":\"$4\"},\"head\":{\"sha\":\"$5\"}}"; }
green=$(runs "$(run 1 'CI gate' completed '"success"')")
red=$(runs "$(run 1 'CI gate' completed '"failure"')")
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

expect match-and-green reuse "CI gate passed on pull request #7 (h1), whose head has the tree of m1"
expect tree-mismatch full "no merged pull request of m1 has its tree and a green CI gate" FAKE_TREE_h1=t2
expect pr-gate-red full "no merged pull request" FAKE_RUNS_h1="$red"
expect pr-gate-missing full "no merged pull request" FAKE_RUNS_h1="$(runs "$(run 1 'other job' completed '"success"')")"
expect pr-gate-pending full "no merged pull request" FAKE_RUNS_h1="$(runs "$(run 1 'CI gate' in_progress null)")"
expect pr-gate-newest-red full "no merged pull request" \
  FAKE_RUNS_h1="$(runs "$(run 1 'CI gate' completed '"success"')" "$(run 2 'CI gate' completed '"failure"')")"
expect pr-newest-is-red-light-run full "no merged pull request" \
  FAKE_RUNS_h1="$(runs "$(run 1 'CI gate' completed '"success"')" "$(run 2 'CI gate' completed '"failure"')")"
expect pr-gate-newest-green reuse "CI gate passed on pull request #7" \
  FAKE_RUNS_h1="$(runs "$(run 2 'CI gate' completed '"success"')" "$(run 1 'CI gate' completed '"failure"')")"
expect no-pr full "no merged pull request" FAKE_PULLS="[]"
expect pr-not-merged full "no merged pull request" FAKE_PULLS="[$(pull 7 null m1 main h1)]"
expect pr-merged-as-other-commit full "no merged pull request" FAKE_PULLS="[$(pull 7 '"2026-12-13T10:00:00Z"' x9 main h1)]"
expect pr-into-other-branch full "no merged pull request" FAKE_PULLS="[$(pull 7 '"2026-12-13T10:00:00Z"' m1 next h1)]"
expect second-pr-matches reuse "pull request #8 (h2)" FAKE_TREE_h2=t1 FAKE_RUNS_h2="$green" \
  FAKE_PULLS="[$(pull 7 '"2026-12-13T10:00:00Z"' m1 main h3),$(pull 8 '"2026-12-13T10:00:00Z"' m1 main h2)]"
expect parent-red full "CI gate of the parent p1 is not green" FAKE_RUNS_p1="$red"
expect parent-missing full "CI gate of the parent p1 is not green" FAKE_RUNS_p1="$(runs)"
expect parent-pending full "CI gate of the parent p1 is not green" FAKE_RUNS_p1="$(runs "$(run 1 'CI gate' queued null)")"
expect pulls-api-fails full "could not read" FAKE_FAILS=pulls
expect commit-api-fails full "could not read" FAKE_FAILS=git/commits/m1
expect head-tree-api-fails full "no merged pull request" FAKE_FAILS=git/commits/h1
expect check-runs-api-fails full "no merged pull request" FAKE_FAILS=h1/check-runs
expect parent-check-runs-api-fails full "CI gate of the parent p1 is not green" FAKE_FAILS=p1/check-runs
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

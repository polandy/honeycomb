#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/ci-turn.sh: whether a run starts the costly CI jobs, and the changed paths of a merge turn (fake gh).
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
cat >"$work/gh" <<'FAKE'
#!/usr/bin/env bash
[ "$2" = "repos/polandy/honeycomb/compare/main...c1" ] || { echo "unexpected call: $*" >&2; exit 1; }
printf '%s' "$FAKE_COMPARE"
exit "${FAKE_STATUS:-0}"
FAKE
chmod +x "$work/gh"
export PATH="$work:$PATH" GH_REPO=polandy/honeycomb COMMIT_SHA=c1

full=refs/heads/fanin/full train=refs/heads/fanin/train main=refs/heads/main pr=refs/pull/7/merge
failed=0
check() { [ "$2" = "$3" ] || { echo "FAIL $1: want '$2' got '$3'"; failed=1; }; }
# name, switch, event, ref, head repository, head branch, wanted line.
mode() {
  check "$1" "$7" "$(FULL_AT_TURN=$2 EVENT=$3 REF=$4 HEAD_REPO=$5 HEAD_BRANCH=$6 ./ci-turn.sh mode 2>&1 | tr '\n' ' ' | sed 's/ $//')"
}
all="costly=true" quick="costly=false"
own=polandy/honeycomb release=release-please--branches--main

mode pr-on true pull_request "$pr" "$own" feat/x "$quick"
mode full-ref-on true push "$full" "" "" "$all"
mode train-ref-on true push "$train" "" "" "$all"
mode main-on true push "$main" "" "" "$all"
mode nightly-on true schedule "$main" "" "" "$all"
mode manual-on true workflow_dispatch "$full" "" "" "$all"
mode other-branch-on true push refs/heads/fanin/full-x "" "" "$all"
mode fork-on true pull_request "$pr" someone/honeycomb feat/x "$all"
mode deleted-fork-on true pull_request "$pr" "" feat/x "$all"
mode release-pr-on true pull_request "$pr" "$own" "$release" "$all"
# Only the exact word switches on; everything else runs everything.
for value in "" release false TRUE True 1 yes " true" "true "; do
  mode "pr-switch-'$value'" "$value" pull_request "$pr" "$own" feat/x "$all"
  mode "full-ref-switch-'$value'" "$value" push "$full" "" "" "$all"
done
check pr-switch-unset "$all" "$(env -u FULL_AT_TURN EVENT=pull_request REF="$pr" HEAD_REPO="$own" HEAD_BRANCH=feat/x ./ci-turn.sh mode | tr '\n' ' ' | sed 's/ $//')"

! EVENT='' REF=$pr ./ci-turn.sh mode >/dev/null 2>&1 || { echo "FAIL no-event: passed"; failed=1; }
! EVENT=push REF='' ./ci-turn.sh mode >/dev/null 2>&1 || { echo "FAIL no-ref: passed"; failed=1; }
! EVENT=push REF=$full ./ci-turn.sh modes >/dev/null 2>&1 || { echo "FAIL unknown-verb: passed"; failed=1; }

# name, switch, ref, compare answer, wanted paths; no path means that every job group runs.
paths() { check "$1" "$5" "$(FULL_AT_TURN=$2 EVENT=${FAKE_EVENT:-push} REF=$3 FAKE_COMPARE=$4 ./ci-turn.sh paths 2>/dev/null)"; }
files() { jq -nc --argjson n "$1" '{files: [range($n) | {filename: "docs/\(.).md"}]}'; }
one='{"files":[{"filename":"docs/a.md"}]}'
paths one-file true "$full" "$one" docs/a.md
paths renamed-file true "$full" '{"files":[{"filename":"docs/a.md","previous_filename":"lib/A.php"}]}' $'docs/a.md\nlib/A.php'
paths most-files-the-api-tells-apart true "$full" "$(files 299)" "$(seq -f 'docs/%g.md' 0 298)"
paths list-at-the-api-limit true "$full" "$(files 300)" ""
# The release version changed: a release head never skips a group.
manifest='{"filename":".release-please-manifest.json"}'
paths release-manifest true "$full" "{\"files\":[{\"filename\":\"docs/a.md\"},$manifest]}" ""
paths release-manifest-alone true "$full" "{\"files\":[$manifest]}" ""
paths release-manifest-renamed true "$full" '{"files":[{"filename":"docs/a.json","previous_filename":".release-please-manifest.json"}]}' ""
paths release-config-is-no-release true "$full" '{"files":[{"filename":"release-please-config.json"}]}' release-please-config.json
paths no-files true "$full" '{"files":[]}' ""
paths no-file-list true "$full" '{"message":"Not Found"}' ""
paths garbage true "$full" 'not json' ""
FAKE_STATUS=1 paths api-error-after-an-answer true "$full" "$one" ""
paths train-runs-everything true "$train" "$one" ""
paths main-runs-everything true "$main" "$one" ""
paths switch-off "" "$full" "$one" ""
paths switch-release release "$full" "$one" ""
paths switch-upper-case TRUE "$full" "$one" ""
FAKE_EVENT=workflow_dispatch paths manual-run-runs-everything true "$full" "$one" ""

exit $failed

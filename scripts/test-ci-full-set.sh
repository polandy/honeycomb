#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Proves that no check named `full set` is green or skipped unless every job, quick and costly, is proven on this commit: the verdict of scripts/ci-full-set.sh as a table,
# then whole runs of ci.yml, played with its own `if:`, `name:` and `env:` lines and its real changed-paths step (fake gh).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

WORKFLOW=.github/workflows/ci.yml
COSTLY="e2e mutation-safety-php mutation-safety-ts package-install php-db"
FULL_REF=refs/heads/fanin/full TRAIN_REF=refs/heads/fanin/train MAIN_REF=refs/heads/main PR_REF=refs/pull/7/merge
q="'"

failed=0
fail() { echo "FAIL $1"; failed=1; }

# --- The verdict ---

declare -A GROUP=([workflows]="" [reuse]="" [conventions]="" [markdown]=markdown [php]=php [php-coverage]=php [php-db]=php
  [typescript-static]=ts [typescript-tests]=ts [typescript]=ts [xmp-interop]=ts [e2e]=app [package-install]=app
  [mutation-safety-php]=safety [mutation-safety-ts]=safety)
ALL_JOBS=$(printf '%s\n' "${!GROUP[@]}" | sort)
green_needs=$(jq -nc '[$ARGS.positional[] | {key: ., value: {result: "success", outputs: {}}}] | from_entries
  | .changes = {result: "success", outputs: {costly: "true", reuse: "false", markdown: "true", php: "true", ts: "true", app: "true", safety: "true"}}' --args $ALL_JOBS)

# name, pass or fail, output fragment, event, ref, then a jq filter on the needs of a green run.
verdict() {
  local name=$1 want=$2 fragment=$3 event=$4 ref=$5 needs got=pass out
  needs=$(jq -c "${6:-.}" <<<"$green_needs")
  out=$(EVENT=$event REF=$ref NEEDS=$needs RUN_ID=4242 scripts/ci-full-set.sh 2>&1) || got=fail
  [ "$got" = "$want" ] && grep -qF -- "$fragment" <<<"$out" || fail "$name: want $want '$fragment' got $got '$out'"
}
pr=(pull_request "$PR_REF") turn=(push "$FULL_REF") train=(push "$TRAIN_REF") main=(push "$MAIN_REF")
skip_all='with_entries(if .key == "changes" then . else .value.result = "skipped" end)'
no_paths='.changes.outputs += {markdown: "false", php: "false", ts: "false", app: "false", safety: "false"}'
always_ran='.workflows.result = "success" | .reuse.result = "success" | .conventions.result = "success"'
verdict all-green pass "every job of the full set" "${pr[@]}"
for job in $ALL_JOBS; do
  result=".\"$job\".result" group=${GROUP[$job]}
  verdict "$job-failure" fail "$job is 'failure'" "${turn[@]}" "$result = \"failure\""
  verdict "$job-cancelled" fail "$job is 'cancelled'" "${turn[@]}" "$result = \"cancelled\""
  verdict "$job-skipped" fail "$job is 'skipped'" "${turn[@]}" "$result = \"skipped\""
  verdict "$job-missing" fail "$job is ''" "${turn[@]}" "del(.\"$job\")"
  if [ -z "$group" ]; then
    verdict "$job-skipped-without-paths" fail "$job is 'skipped'" "${turn[@]}" "$result = \"skipped\" | $no_paths"
    continue
  fi
  unneeded="$result = \"skipped\" | .changes.outputs.$group = \"false\""
  verdict "$job-not-needed" pass "$job: not needed" "${turn[@]}" "$unneeded"
  verdict "$job-failed-though-not-needed" fail "$job is 'failure'" "${turn[@]}" "$unneeded | $result = \"failure\""
  verdict "$job-skipped-with-unknown-paths" fail "$job is 'skipped'" "${turn[@]}" "$result = \"skipped\" | del(.changes.outputs.$group)"
  # Only a pull request and fanin/full read changed paths; elsewhere a skip has no reason.
  verdict "$job-skipped-on-the-train" fail "$job is 'skipped'" "${train[@]}" "$unneeded"
  verdict "$job-skipped-on-main" fail "$job is 'skipped'" "${main[@]}" "$unneeded"
done
verdict skipped-nightly fail "e2e is 'skipped'" schedule "$MAIN_REF" "$skip_all | $always_ran | $no_paths"
verdict skipped-manual fail "e2e is 'skipped'" workflow_dispatch "$FULL_REF" "$skip_all | $always_ran | $no_paths"
verdict docs-only pass "e2e: not needed" "${pr[@]}" "$skip_all | $always_ran | $no_paths"
verdict unknown-job fail "new-job" "${pr[@]}" '."new-job" = {result: "success"}'
verdict changes-failed fail "changed paths" "${pr[@]}" "$skip_all | $no_paths | .changes.result = \"failure\""
verdict changes-cancelled fail "changed paths" "${pr[@]}" "$skip_all | .changes = {result: \"cancelled\", outputs: {}}"
verdict no-mode fail "whether the costly jobs run" "${pr[@]}" "$skip_all | del(.changes.outputs.costly)"
verdict release-light fail "gh run rerun 4242" "${pr[@]}" "$skip_all | $always_ran | $no_paths | .changes.outputs.light = \"true\""
verdict reused-main pass "reused" "${main[@]}" "$skip_all | $always_ran | $no_paths | .changes.outputs.reuse = \"true\""
verdict reused-main-red-always-on-job fail "conventions is 'failure'" "${main[@]}" "$skip_all | $always_ran | $no_paths | .changes.outputs.reuse = \"true\" | .conventions.result = \"failure\""
verdict reuse-mark-on-a-pull-request fail "e2e is 'skipped'" "${pr[@]}" "$skip_all | $always_ran | .changes.outputs.reuse = \"true\""
verdict reuse-mark-on-the-train fail "e2e is 'skipped'" "${train[@]}" "$skip_all | $always_ran | $no_paths | .changes.outputs.reuse = \"true\""
verdict put-off pass "the full set did not run" "${pr[@]}" "$skip_all | .changes.outputs.costly = \"false\""
verdict put-off-on-the-full-ref fail "only a pull request" "${turn[@]}" "$skip_all | .changes.outputs.costly = \"false\""
verdict no-needs fail "changed paths" "${pr[@]}" 'empty'
verdict empty-needs fail "changed paths" "${pr[@]}" '{}'

# --- The workflow ---

# The lines of job $1, without its key.
job() { awk -v key="  $1:" '$0 == key { on = 1; next } on && /^  [^ #]/ { exit } on' "$WORKFLOW"; }
# Whether job $1 has exactly the line $2; a job that cannot be read has none.
job_has() {
  local text
  text=$(job "$1") && grep -qxF -- "$2" <<<"$text"
}
# The value of the job-level key $2 of job $1.
field() { job "$1" | sed -nE "s/^    $2: (.*)\$/\1/p"; }
jobs=$(sed '1,/^jobs:$/d' "$WORKFLOW" | sed -nE 's/^  ([a-z0-9-]+):$/\1/p')

needed=$(field full-set needs | tr -d '[] ' | tr ',' '\n' | sort | xargs)
wanted=$(grep -vxE 'gate|full-set|nightly-issue' <<<"$jobs" | sort | xargs)
[ "$needed" = "$wanted" ] || fail "full-set needs '$needed', want '$wanted'"
[ "$(field gate name)" = "CI gate" ] || fail "gate: the name is '$(field gate name)', want CI gate in every run"
[ "$(field full-set if)" = "always()" ] || fail "full-set: if is '$(field full-set if)', want always()"
for name in full-set $COSTLY; do
  text=$(job "$name") && ! grep -q continue-on-error <<<"$text" || fail "$name has continue-on-error or cannot be read"
done
grep -qxF '    branches: [main, fanin/full, fanin/train]' "$WORKFLOW" || fail "ci.yml does not run on pushes to main, fanin/full and fanin/train"
# shellcheck disable=SC2016
{
  grep -qxF '  group: ci-${{ github.ref }}${{ github.event_name == '"'schedule'"' && '"'-nightly'"' || '"''"' }}' "$WORKFLOW" || fail "the runs are not grouped by ref"
  grep -qxF "  cancel-in-progress: \${{ github.event_name == 'pull_request' || github.ref == 'refs/heads/fanin/full' || github.ref == 'refs/heads/fanin/train' }}" "$WORKFLOW" ||
    fail "a newer push does not cancel exactly the runs of a pull request, fanin/full and fanin/train"
  job_has changes '          FULL_AT_TURN: ${{ vars.FULL_AT_TURN }}' || fail "changes does not read the variable FULL_AT_TURN"
  job_has changes '          HEAD_AUTHOR: ${{ github.event.pull_request.user.login }}' || fail "changes does not read the author of the pull request"
  # `Convention gates` on fanin/full replaces the one of the pull request run on this commit, so it must run the same steps.
  for script in assertion-baseline commit-order release-fixture-pr; do
    step=$(job conventions | grep -A2 "run: scripts/$script.sh" -B1) || fail "conventions: no step runs $script.sh"
    grep -qF "if: github.event_name == 'pull_request' || github.ref == 'refs/heads/fanin/full'" <<<"$step" || fail "conventions: $script.sh does not run on fanin/full"
    grep -qF "BASE_REF: origin/\${{ github.base_ref || 'main' }}" <<<"$step" || fail "conventions: $script.sh has no base on fanin/full"
  done
  job_has changes '      actions: read' || fail "changes may not list the runs of fanin/train"
  job_has changes '          REF: ${{ github.ref }}' || fail "changes does not read the ref"
}

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
cat >"$work/gh" <<'FAKE'
#!/usr/bin/env bash
both='{"check_runs":[{"id":1,"name":"CI gate","status":"completed","conclusion":"success"},{"id":2,"name":"full set","status":"completed","conclusion":"success"}]}'
case "$*" in
  *pulls/7/files*) echo "$FAKE_PATH" ;;
  *compare/main...c1*) echo "{\"files\":[{\"filename\":\"$FAKE_PATH\"}]}" ;;
  *) [ -n "${FAKE_REUSE:-}" ] || exit 1
    case "$*" in
      *commits/c1/pulls*) echo '[{"number":7,"merged_at":"2026-12-13T10:00:00Z","merge_commit_sha":"c1","base":{"ref":"main"},"head":{"sha":"h1"}}]' ;;
      *git/commits/*) echo '{"tree":{"sha":"t1"},"parents":[{"sha":"p1"}]}' ;;
      *check-runs*) echo "$both" ;;
      *) exit 1 ;;
    esac ;;
esac
FAKE
chmod +x "$work/gh"
job changes | sed '1,/^        run: |$/d' | sed 's/^          //' >"$work/changes.sh"

# Every play reads the same lines, so they are read once.
declare -A OUT RESULT IF ENV_LINES NEEDS NAME
for name in $jobs; do IF[$name]=$(field "$name" if) NEEDS[$name]=$(field "$name" needs | tr -d '[],'); done
for name in gate full-set; do
  NAME[$name]=$(field "$name" name)
  ENV_LINES[$name]=$(job "$name" | sed -nE 's/^          ([A-Z_0-9]+: .*)$/\1/p')
done
quick_jobs=$(grep -vxE "changes|gate|full-set|nightly-issue|${COSTLY// /|}" <<<"$jobs")
# Replaces the contexts in an expression by their quoted values.
expand() {
  local text=$1 key
  text=${text//always()/${q}a$q == ${q}a$q}
  for key in "${!OUT[@]}"; do text=${text//needs.changes.outputs.$key/$q${OUT[$key]}$q}; done
  for key in "${!RESULT[@]}"; do text=${text//needs.$key.result/$q${RESULT[$key]}$q}; done
  text=${text//github.event_name/$q$EVENT$q}
  text=${text//github.ref/$q$REF$q}
  text=${text//github.run_id/${q}4242$q}
  while [[ $text =~ needs\.changes\.outputs\.[a-z]+ ]]; do text=${text/"${BASH_REMATCH[0]}"/$q$q}; done
  echo "$text"
}
# The value of a plain text, `${{ value }}` or `${{ condition && 'a' || 'b' }}`.
value() {
  local text=$1 rest
  [[ $text == '${{ '*' }}' ]] || { echo "$text"; return; }
  text=$(expand "${text:4:-3}")
  if [[ $text == *" || "* ]]; then
    rest=${text#* && }
    if eval "[[ ${text%% && *} ]]"; then text=${rest%% || *}; else text=${rest#* || }; fi
  fi
  text=${text#"$q"}
  echo "${text%"$q"}"
}
# The `needs` context of the played run.
needs_json() {
  { for name in "${!RESULT[@]}"; do echo "result $name ${RESULT[$name]}"; done; for name in "${!OUT[@]}"; do echo "output $name ${OUT[$name]}"; done; } |
    jq -Rnc 'reduce (inputs | split(" ")) as [$kind, $key, $value] ({};
      if $kind == "result" then .[$key].result = $value else .changes.outputs[$key] = $value end)'
}
# Runs the script of the summary job $1 with the job's own env lines.
summary() {
  local -a vars=()
  local line all="" name
  for name in ${NEEDS[$1]}; do all+="${RESULT[$name]} "; done
  while IFS= read -r line; do
    case $line in
      *'join(needs.*.result'*) vars+=("${line%%:*}=$all") ;;
      *'toJSON(needs)'*) vars+=("${line%%:*}=$(needs_json)") ;;
      *) vars+=("${line%%:*}=$(value "${line#*: }")") ;; esac
  done <<<"${ENV_LINES[$1]}"
  env -i PATH="$PATH" "${vars[@]}" "$2" >"$work/$1.out" 2>&1 && echo green || echo red
}
# Plays a run; $BROKEN is `<job>=<result>`. Prints the costly and quick jobs that ran and every summary check with its result.
play() {
  local name condition ran_costly="" ran_quick="" count_costly=0 count_quick=0
  OUT=() RESULT=()
  : >"$work/output"
  if PATH="$work:$PATH" GITHUB_OUTPUT="$work/output" GITHUB_REPOSITORY=polandy/honeycomb GH_REPO=polandy/honeycomb COMMIT_SHA=c1 \
    PR=$([ "$EVENT" != pull_request ] || echo 7) RELEASE_PR=$([[ $HEAD_BRANCH == release-please--* ]] && echo true || echo false) \
    EVENT=$EVENT REF=$REF FULL_AT_TURN=$SWITCH HEAD_BRANCH=$HEAD_BRANCH HEAD_REPO=$HEAD_REPO HEAD_AUTHOR=$AUTHOR RUN_ATTEMPT=$ATTEMPT \
    FAKE_PATH=$CHANGED FAKE_REUSE=$REUSABLE bash -e "$work/changes.sh" 2>"$work/log"; then RESULT[changes]=success; else RESULT[changes]=failure; fi
  while IFS='=' read -r name condition; do OUT[$name]=$condition; done <"$work/output"
  [ "${BROKEN%%=*}" != changes ] || { RESULT[changes]=${BROKEN#*=}; OUT=(); }
  for name in $quick_jobs $COSTLY; do
    condition=${IF[$name]}
    RESULT[$name]=skipped
    if [[ $condition == *'always()'* || ${RESULT[changes]} = success || -z ${NEEDS[$name]} ]] && { [ -z "$condition" ] || eval "[[ $(expand "$condition") ]]"; }; then RESULT[$name]=success; fi
    [ "${BROKEN%%=*}" != "$name" ] || RESULT[$name]=${BROKEN#*=}
  done
  for name in $quick_jobs; do [ "${RESULT[$name]}" = skipped ] || { ran_quick+=" $name"; count_quick=$((count_quick + 1)); }; done
  for name in $COSTLY; do [ "${RESULT[$name]}" = skipped ] || { ran_costly+=" $name"; count_costly=$((count_costly + 1)); }; done
  [ "$count_costly" != 5 ] || ran_costly=" all"
  [ "$count_quick" != "$(wc -w <<<"$quick_jobs")" ] || ran_quick=" all"
  echo "costly:${ran_costly:- none}; quick:${ran_quick:- none}; $(value "${NAME[gate]}"): $(summary gate scripts/ci-gate.sh); $(value "${NAME[full-set]}"): $(summary full-set scripts/ci-full-set.sh)"
}
# name, wanted line, then the settings that differ from an ordinary pull request that changes ci.yml with the switch off.
run() {
  local name=$1 want=$2 got setting
  shift 2
  local EVENT=pull_request REF=$PR_REF SWITCH="" HEAD_REPO=polandy/honeycomb HEAD_BRANCH=feat/x AUTHOR=someone ATTEMPT=1 CHANGED=$WORKFLOW REUSABLE="" BROKEN=""
  for setting in "$@"; do printf -v "${setting%%=*}" '%s' "${setting#*=}"; done
  got=$(play)
  [ "$got" = "$want" ] || fail "$name:
  want $want
  got  $got"
}
everything="costly: all; quick: all; CI gate: green; full set: green"
put_off="CI gate: green; full set (at the merge turn): green"
both_green="CI gate: green; full set: green"
always="workflows reuse conventions"
push_full=(EVENT=push "REF=$FULL_REF" HEAD_BRANCH= HEAD_REPO=)
push_train=(EVENT=push "REF=$TRAIN_REF" HEAD_BRANCH= HEAD_REPO=)
push_main=(EVENT=push "REF=$MAIN_REF" HEAD_BRANCH= HEAD_REPO=)
release=(HEAD_BRANCH=release-please--branches--main--components--honeycomb 'AUTHOR=polandy-release[bot]')

for value in "" false TRUE 1 release Release; do
  run "off-'$value'-pr" "$everything" "SWITCH=$value"
  run "off-'$value'-full-ref" "$everything" "SWITCH=$value" "${push_full[@]}" CHANGED=docs/a.md
  run "off-'$value'-train-ref" "$everything" "SWITCH=$value" "${push_train[@]}" CHANGED=docs/a.md
done
run off-pr-docs-only "costly: none; quick: markdown $always; CI gate: green; full set: green" CHANGED=docs/a.md
run on-pr "costly: none; quick: all; $put_off" SWITCH=true
run on-pr-docs-only "costly: none; quick: markdown $always; $put_off" SWITCH=true CHANGED=docs/a.md
run on-pr-red-quick-job "costly: none; quick: all; CI gate: red; full set (at the merge turn): green" SWITCH=true BROKEN=php=failure
run on-fork "$everything" SWITCH=true HEAD_REPO=someone/honeycomb
run on-full-ref "$everything" SWITCH=true "${push_full[@]}"
run on-full-ref-php "costly: e2e package-install php-db; quick: $always php php-coverage; $both_green" SWITCH=true "${push_full[@]}" CHANGED=lib/Db/A.php
run on-full-ref-docs-only "costly: none; quick: markdown $always; $both_green" SWITCH=true "${push_full[@]}" CHANGED=docs/a.md
run on-full-ref-red-quick-job "costly: all; quick: all; CI gate: red; full set: red" SWITCH=true "${push_full[@]}" BROKEN=php=failure
run on-train-ref "$everything" SWITCH=true "${push_train[@]}" CHANGED=docs/a.md
run on-train-ref-is-never-reused "$everything" SWITCH=true "${push_train[@]}" REUSABLE=true
run on-full-ref-is-never-reused "$everything" SWITCH=true "${push_full[@]}" REUSABLE=true
light="costly: none; quick: markdown $always; CI gate: red; full set: red"
for value in "" release true; do
  run "switch-'$value'-main" "$everything" "SWITCH=$value" "${push_main[@]}" CHANGED=docs/a.md
  run "switch-'$value'-main-reused" "costly: none; quick: $always; $both_green" "SWITCH=$value" "${push_main[@]}" REUSABLE=true
  run "switch-'$value'-nightly" "$everything" "SWITCH=$value" "${push_main[@]}" EVENT=schedule
  run "switch-'$value'-manual" "$everything" "SWITCH=$value" "${push_main[@]}" EVENT=workflow_dispatch
  run "switch-'$value'-release-rerun" "$everything" "SWITCH=$value" "${release[@]}" ATTEMPT=2
done
# The release pull request is light only once the switch says so, and only the real one.
for value in "" false TRUE Release 1; do run "switch-'$value'-release" "$everything" "SWITCH=$value" "${release[@]}"; done
for value in release true; do
  run "switch-'$value'-release" "$light" "SWITCH=$value" "${release[@]}"
  run "switch-'$value'-release-by-someone" "$everything" "SWITCH=$value" "${release[@]}" AUTHOR=someone
  run "switch-'$value'-release-like-branch" "$everything" "SWITCH=$value" "${release[@]}" HEAD_BRANCH=release-please--branches--main
  run "switch-'$value'-release-from-a-fork" "$everything" "SWITCH=$value" "${release[@]}" HEAD_REPO=someone/honeycomb
done
# A job that was skipped without a reason, quick or costly, leaves no green `full set` in any run that should have it.
for job in $quick_jobs $COSTLY; do
  for place in "${push_full[1]}" "${push_train[1]}"; do
    got=$(run probe - SWITCH=true "${push_full[@]}" "$place" "BROKEN=$job=skipped" | sed -n 's/^  got  //p')
    [[ $got == *'; full set: red' ]] || fail "$job skipped on ${place#REF=}: got $got"
  done
done
for result in failure cancelled; do
  run "changed-paths-$result" "costly: none; quick: workflows reuse; CI gate: red; full set: red" SWITCH=true "BROKEN=changes=$result"
done

# The nightly issue hears of either summary check that is not green.
[ "${NEEDS[nightly-issue]}" = "gate full-set" ] || fail "nightly-issue needs '${NEEDS[nightly-issue]}', want gate and full-set"
nightly_gate=$(job nightly-issue | sed -nE 's/^          GATE: (.*)$/\1/p')
OUT=()
while read -r gate full want; do
  RESULT=([gate]=$gate [full-set]=$full)
  got=$(EVENT=schedule REF=$MAIN_REF value "$nightly_gate")
  [ "$got" = "$want" ] || fail "nightly issue with gate $gate and full set $full: want $want got $got"
done <<'ROWS'
success success success
success failure failure
success cancelled cancelled
success skipped skipped
failure success failure
cancelled success cancelled
failure failure failure
ROWS

exit $failed

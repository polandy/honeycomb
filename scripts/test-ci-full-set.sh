#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Proves that no check named `full set` is green or skipped unless the costly jobs ran: the verdict of scripts/ci-full-set.sh as a table,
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

# name, pass or fail, output fragment, then the variables that differ from a green pull request run.
verdict() {
  local name=$1 want=$2 fragment=$3 got=pass out
  shift 3
  out=$(env EVENT=pull_request REF="$PR_REF" CHANGES=success COSTLY=true REUSE=false LIGHT='' RUN_ID=4242 APP=true PHP=true SAFETY=true \
    E2E=success PACKAGE_INSTALL=success PHP_DB=success MUTATION_SAFETY_PHP=success MUTATION_SAFETY_TS=success "$@" scripts/ci-full-set.sh 2>&1) || got=fail
  [ "$got" = "$want" ] && grep -qF -- "$fragment" <<<"$out" || fail "$name: want $want '$fragment' got $got '$out'"
}
verdict all-green pass "every costly job"
for job in E2E:APP PACKAGE_INSTALL:APP PHP_DB:PHP MUTATION_SAFETY_PHP:SAFETY MUTATION_SAFETY_TS:SAFETY; do
  result=${job%:*} group=${job#*:}
  for bad in failure cancelled skipped ""; do verdict "$result-'$bad'" fail "is '$bad'" "$result=$bad"; done
  verdict "$result-skipped-without-its-paths" pass "not needed" "$result=skipped" "$group=false"
  verdict "$result-failed-without-its-paths" fail "is 'failure'" "$result=failure" "$group=false"
  verdict "$result-skipped-with-unknown-paths" fail "is 'skipped'" "$result=skipped" "$group="
  verdict "$result-skipped-on-the-full-ref" pass "not needed" EVENT=push "REF=$FULL_REF" "$result=skipped" "$group=false"
  # Only a pull request and fanin/full read changed paths; elsewhere a skip has no reason.
  for run in "push $MAIN_REF" "push $TRAIN_REF" "schedule $MAIN_REF" "workflow_dispatch $FULL_REF"; do
    verdict "$result-skipped-on-$run" fail "is 'skipped'" "EVENT=${run% *}" "REF=${run#* }" "$result=skipped" "$group=false"
  done
done
none=(E2E=skipped PACKAGE_INSTALL=skipped PHP_DB=skipped MUTATION_SAFETY_PHP=skipped MUTATION_SAFETY_TS=skipped)
no_paths=(APP=false PHP=false SAFETY=false)
verdict docs-only pass "not needed" "${none[@]}" "${no_paths[@]}"
verdict changes-failed fail "changed paths" CHANGES=failure "${none[@]}" "${no_paths[@]}"
verdict changes-cancelled fail "changed paths" CHANGES=cancelled "${none[@]}" APP= PHP= SAFETY= COSTLY=
verdict no-mode fail "whether the costly jobs run" COSTLY= "${none[@]}" "${no_paths[@]}"
verdict release-light fail "gh run rerun 4242" LIGHT=true "${none[@]}" "${no_paths[@]}"
verdict reused-main pass "reused" EVENT=push "REF=$MAIN_REF" REUSE=true "${none[@]}" "${no_paths[@]}"
verdict reuse-mark-on-a-pull-request fail "is 'skipped'" REUSE=true "${none[@]}"
verdict reuse-mark-on-the-train fail "is 'skipped'" EVENT=push "REF=$TRAIN_REF" REUSE=true "${none[@]}" "${no_paths[@]}"
verdict put-off pass "the full set did not run" COSTLY=false "${none[@]}"
verdict put-off-on-the-full-ref fail "only a pull request" EVENT=push "REF=$FULL_REF" COSTLY=false "${none[@]}"

# --- The workflow ---

# The lines of job $1, without its key.
job() { awk -v key="  $1:" '$0 == key { on = 1; next } on && /^  [^ #]/ { exit } on' "$WORKFLOW"; }
# The value of the job-level key $2 of job $1.
field() { job "$1" | sed -nE "s/^    $2: (.*)\$/\1/p"; }
jobs=$(sed '1,/^jobs:$/d' "$WORKFLOW" | sed -nE 's/^  ([a-z0-9-]+):$/\1/p')

needed=$(field full-set needs | tr -d '[] ' | tr ',' '\n' | sort | xargs)
[ "$needed" = "$(tr ' ' '\n' <<<"changes $COSTLY" | sort | xargs)" ] || fail "full-set needs '$needed', want changes $COSTLY"
[ "$(field full-set if)" = "always()" ] || fail "full-set: if is '$(field full-set if)', want always()"
for name in full-set $COSTLY; do ! job "$name" | grep -q continue-on-error || fail "$name has continue-on-error"; done
grep -qxF '    branches: [main, fanin/full, fanin/train]' "$WORKFLOW" || fail "ci.yml does not run on pushes to main, fanin/full and fanin/train"
# shellcheck disable=SC2016
{
  grep -qxF '  group: ci-${{ github.ref }}${{ github.event_name == '"'schedule'"' && '"'-nightly'"' || '"''"' }}' "$WORKFLOW" || fail "the runs are not grouped by ref"
  grep -qxF "  cancel-in-progress: \${{ github.event_name == 'pull_request' || github.ref == 'refs/heads/fanin/full' || github.ref == 'refs/heads/fanin/train' }}" "$WORKFLOW" ||
    fail "a newer push does not cancel exactly the runs of a pull request, fanin/full and fanin/train"
  job changes | grep -qxF '          FULL_AT_TURN: ${{ vars.FULL_AT_TURN }}' || fail "changes does not read the variable FULL_AT_TURN"
  job changes | grep -qxF '          REF: ${{ github.ref }}' || fail "changes does not read the ref"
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
for name in $jobs; do IF[$name]=$(field "$name" if); done
for name in gate full-set; do
  NAME[$name]=$(field "$name" name) NEEDS[$name]=$(field "$name" needs | tr -d '[],')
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
# Runs the script of the summary job $1 with the job's own env lines.
summary() {
  local -a vars=()
  local line all="" name
  for name in ${NEEDS[$1]}; do all+="${RESULT[$name]} "; done
  while IFS= read -r line; do
    case $line in *'join(needs.*.result'*) vars+=("${line%%:*}=$all") ;; *) vars+=("${line%%:*}=$(value "${line#*: }")") ;; esac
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
    EVENT=$EVENT REF=$REF FULL_AT_TURN=$SWITCH HEAD_BRANCH=$HEAD_BRANCH HEAD_REPO=$HEAD_REPO RUN_ATTEMPT=$ATTEMPT \
    FAKE_PATH=$CHANGED FAKE_REUSE=$REUSABLE bash -e "$work/changes.sh" 2>"$work/log"; then RESULT[changes]=success; else RESULT[changes]=failure; fi
  while IFS='=' read -r name condition; do OUT[$name]=$condition; done <"$work/output"
  [ "${BROKEN%%=*}" != changes ] || { RESULT[changes]=${BROKEN#*=}; OUT=(); }
  for name in $quick_jobs $COSTLY; do
    condition=${IF[$name]}
    RESULT[$name]=skipped
    if [[ $condition == *'always()'* || ${RESULT[changes]} = success ]] && { [ -z "$condition" ] || eval "[[ $(expand "$condition") ]]"; }; then RESULT[$name]=success; fi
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
  local EVENT=pull_request REF=$PR_REF SWITCH="" HEAD_REPO=polandy/honeycomb HEAD_BRANCH=feat/x ATTEMPT=1 CHANGED=$WORKFLOW REUSABLE="" BROKEN=""
  for setting in "$@"; do printf -v "${setting%%=*}" '%s' "${setting#*=}"; done
  got=$(play)
  [ "$got" = "$want" ] || fail "$name:
  want $want
  got  $got"
}
everything="costly: all; quick: all; CI gate: green; full set: green"
put_off="CI gate: green; full set (at the merge turn): green"
turn_only="CI gate (quick jobs not run): green"
always="workflows reuse conventions"
push_full=(EVENT=push "REF=$FULL_REF" HEAD_BRANCH= HEAD_REPO=)
push_train=(EVENT=push "REF=$TRAIN_REF" HEAD_BRANCH= HEAD_REPO=)
push_main=(EVENT=push "REF=$MAIN_REF" HEAD_BRANCH= HEAD_REPO=)
release=HEAD_BRANCH=release-please--branches--main

for value in "" false TRUE 1; do
  run "off-'$value'-pr" "$everything" "SWITCH=$value"
  run "off-'$value'-full-ref" "$everything" "SWITCH=$value" "${push_full[@]}" CHANGED=docs/a.md
  run "off-'$value'-train-ref" "$everything" "SWITCH=$value" "${push_train[@]}" CHANGED=docs/a.md
done
run off-pr-docs-only "costly: none; quick: markdown $always; CI gate: green; full set: green" CHANGED=docs/a.md
run on-pr "costly: none; quick: all; $put_off" SWITCH=true
run on-pr-docs-only "costly: none; quick: markdown $always; $put_off" SWITCH=true CHANGED=docs/a.md
run on-pr-red-quick-job "costly: none; quick: all; CI gate: red; full set (at the merge turn): green" SWITCH=true BROKEN=php=failure
run on-fork "$everything" SWITCH=true HEAD_REPO=someone/honeycomb
run on-full-ref "costly: all; quick: none; $turn_only; full set: green" SWITCH=true "${push_full[@]}"
run on-full-ref-php "costly: e2e package-install php-db; quick: none; $turn_only; full set: green" SWITCH=true "${push_full[@]}" CHANGED=lib/Db/A.php
run on-full-ref-docs-only "costly: none; quick: none; $turn_only; full set: green" SWITCH=true "${push_full[@]}" CHANGED=docs/a.md
run on-train-ref "$everything" SWITCH=true "${push_train[@]}" CHANGED=docs/a.md
run on-train-ref-is-never-reused "$everything" SWITCH=true "${push_train[@]}" REUSABLE=true
run on-full-ref-is-never-reused "costly: all; quick: none; $turn_only; full set: green" SWITCH=true "${push_full[@]}" REUSABLE=true
for value in "" true; do
  run "switch-'$value'-main" "$everything" "SWITCH=$value" "${push_main[@]}" CHANGED=docs/a.md
  run "switch-'$value'-main-reused" "costly: none; quick: $always; CI gate: green; full set: green" "SWITCH=$value" "${push_main[@]}" REUSABLE=true
  run "switch-'$value'-nightly" "$everything" "SWITCH=$value" "${push_main[@]}" EVENT=schedule
  run "switch-'$value'-manual" "$everything" "SWITCH=$value" "${push_main[@]}" EVENT=workflow_dispatch
  run "switch-'$value'-release-light" "costly: none; quick: markdown $always; CI gate: red; full set: red" "SWITCH=$value" "$release"
  run "switch-'$value'-release-rerun" "$everything" "SWITCH=$value" "$release" ATTEMPT=2
done
# A costly job that did not succeed, for whatever reason, leaves no green `full set` in any run that should have it.
for job in $COSTLY; do
  for result in failure cancelled skipped; do
    for place in "${push_full[1]}" "${push_train[1]}"; do
      got=$(run probe - SWITCH=true "${push_full[@]}" "$place" "BROKEN=$job=$result" | sed -n 's/^  got  //p')
      [[ $got == *'; full set: red' ]] || fail "$job $result on ${place#REF=}: got $got"
    done
  done
done
for result in failure cancelled; do
  run "changed-paths-$result" "costly: none; quick: none; CI gate: red; full set: red" SWITCH=true "BROKEN=changes=$result"
done

exit $failed

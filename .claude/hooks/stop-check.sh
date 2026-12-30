#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Keeps the agent going until scripts/mirror.sh --fast is green for the code its session changed (docs/dev/02-workflow.md §2.4).
set -uo pipefail

MAX_BLOCKS=5
LIMIT_SECONDS=${STOP_CHECK_LIMIT:-420} # below the hook's timeout in settings.json, which would count as a pass
GRACE_SECONDS=${STOP_CHECK_GRACE:-10}
MAX_TEXT=7000
WAYS_OUT='If it is not your change, end with `BLOCKED: not my change`; if you were only to write the tests, with `BLOCKED: tests ready`; if you need an answer, with a line `BLOCKED: <question>`.'
NOT_GREEN='Fast check: not run; the code is not known to be green.'

input=$(cat)
decided=false state='' work=''

# Whatever ends this script without a decision is not a pass; needs neither jq nor the state folder.
on_exit() {
  [ -z "$work" ] || rm -rf "${work:?}"
  $decided && return
  if ! grep -qE '"hook_event_name" *: *"Stop"' <<<"$input"; then
    echo 'The stop-check hook failed; the end of this session may be NOT CHECKED.' >&2
    exit 1
  fi
  local again=false
  if [ -n "$state" ] && [ -e "$state/crashed" ]; then
    again=true
  elif [ -n "$state" ] && touch "$state/crashed" 2>/dev/null; then
    again=false
  elif grep -qE '"stop_hook_active" *: *true' <<<"$input"; then
    again=true
  fi
  if $again; then
    echo '{"systemMessage":"The Stop hook itself failed: the code is NOT CHECKED."}'
  else
    echo '{"decision":"block","reason":"The Stop hook itself failed: the code is NOT CHECKED. It needs jq. If you broke it, repair it, then finish; otherwise end with `BLOCKED: Stop hook broken`."}'
  fi
  exit 0
}
trap on_exit EXIT

cd "${CLAUDE_PROJECT_DIR:?}" || exit 1
common_dir() { git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null; }
session=$(sed -nE 's/.*"session_id" *: *"([A-Za-z0-9_-]+)".*/\1/p' <<<"$input" | head -n 1)
project_git=$(common_dir .) || exit 1
state=$project_git/honeycomb-stop/${session:-unknown}
mkdir -p "$state" || exit 1
work=$(mktemp -d) || exit 1
unset MIRROR_STEPS MIRROR_BASE VERIFY_BASE
BASE=refs/remotes/origin/main

field() { jq -r "$1 // empty" <<<"$input"; }
event=$(field .hook_event_name) || exit 1

# The top folder of the checkout $1 lies in, if it belongs to this repository.
checkout() {
  [ "$(common_dir "$1")" = "$project_git" ] && git -C "$1" rev-parse --show-toplevel 2>/dev/null
}

# Keeps the lines whose path, all of it or after a tab, is no document; whatsnew.md is app content.
code_only() {
  awk '{ path = $0; sub(/^.*\t/, "", path); gsub(/^"|"$/, "", path) } path != "" && (path == "whatsnew.md" || path !~ /^docs\/|\.md$/)'
}

# Lists all files of the current checkout with their content ids, ignored ones aside; fails when git cannot read it.
all_files() {
  local -x GIT_INDEX_FILE=$work/index
  rm -f "$work/index"
  git add -A >/dev/null 2>&1 && git ls-files -s
}

# Prints a hash of the current checkout without its documents; nothing when git cannot read it.
code_hash() {
  local files
  files=$(all_files) && code_only <<<"$files" | sha1sum
}

# Reads the reflog of this checkout, which the author of a branch cannot write, unlike a commit's date. Prints since the start
# `made <commit>` for each commit of the session, and `left <commit>` for each one a later reset moved off: its files may still be here.
# A checkout, fast-forward or the ends of a rebase bring the work of others.
session_steps() {
  awk -v start="$start_time" '{
    sha = $1; at = $2; gsub(/^.*@\{|\}$/, "", at); sub(/^[^ ]+ [^ ]+ /, "")
    if (reset) print "left", sha
    reset = 0
    if (at + 0 < start) next
    if (/^(commit|cherry-pick|revert|am)( \([a-z]+\))?:|^(merge|pull)( .*)?: Merge made|^(rebase|pull)( .*)? \((pick|reword|edit|squash|fixup|continue)\):/) { print "made", sha; made = 1 }
    else reset = !made && /^reset:/
  }'
}

# Sets owner for the code changed in the current checkout: none (nothing changed), session (its scripts may run) or unknown, with the reason in text.
judge_checkout() {
  local dirty hash start_code='' head commits log='' steps='' made='' left='' own='' sha files foreign changed=false
  owner=unknown text='git cannot tell whose work this is, so no script of it ran.'
  dirty=$(git --no-optional-locks status --porcelain --no-renames --untracked-files=all 2>/dev/null) || return 0
  if [ -n "$(cut -c4- <<<"$dirty" | code_only)" ]; then
    [ "$PWD" != "$start_root" ] || start_code=$(cat "$state/start-code")
    hash=$(code_hash)
    [ -n "$hash" ] && [ "$hash" = "$start_code" ] || changed=true
  fi
  head=$(git rev-parse -q --verify HEAD) && commits=$(git rev-list "$BASE..HEAD" 2>/dev/null) || return 0
  if [ -n "$commits" ] || $changed; then
    git reflog exists HEAD && log=$(git reflog show --date=unix --format='%H %gd %gs' HEAD --) || return 0
    [ "${log%% *}" = "$head" ] || return 0
    steps=$(session_steps <<<"$log")
    made=$(sed -n 's/^made //p' <<<"$steps") left=$(sed -n 's/^left //p' <<<"$steps")
    [ -z "$commits" ] || own=$(grep -xF "$commits" <<<"$made")
    for sha in $own; do
      files=$(git show -m --no-renames --format= --name-only "$sha") || return 0
      [ -z "$(code_only <<<"$files")" ] || changed=true
    done
  fi
  if ! $changed; then owner=none; return 0; fi
  # What the session made, began on or edited code on is its place of work, with all it rests on.
  # shellcheck disable=SC2086
  foreign=$(git rev-list HEAD $left --not "$BASE" $made $(cat "$state/start-head" "$state/edited-heads" 2>/dev/null)) || return 0
  if [ -z "$foreign" ]; then
    owner=session
  else
    text='It holds, or held before a reset, commits this session did not make, and no edit or commit shows that it worked there, so no script of it ran. If you changed code there through the shell, commit it.'
  fi
}

# Prints a key for all the check judges here, installs and HEAD included; nothing when git cannot name it.
state_key() {
  local files heads
  files=$(all_files) && heads=$(git rev-parse HEAD "$BASE") || return 0
  { echo "$files"; echo "$heads"; sha1sum node_modules/.package-lock.json vendor/composer/installed.json 2>/dev/null; } | sha1sum | cut -d' ' -f1
}

# Runs the check in the current checkout; sets verdict (green, red, unchecked) and text.
run_check() {
  local key=$1 left=$((LIMIT_SECONDS - SECONDS)) code last step
  verdict=unchecked text='No time left within the time limit.'
  [ "$left" -gt 0 ] || return 0
  # Into a file: a substitution would wait for a child that outlives the time limit.
  PRE_PUSH_SCREENSHOTS=skip timeout --kill-after="$GRACE_SECONDS" "$left" scripts/mirror.sh --fast >"$work/out" 2>&1 </dev/null
  code=$?
  last=$(tail -n 1 "$work/out")
  step=$(sed -nE 's/^FAIL ([a-z0-9-]+) [0-9]+s$/\1/p' "$work/out" | head -n 1)
  text=$(sed '/^PASS [a-z0-9-]* [0-9]*s$/d' "$work/out" | tail -c "$MAX_TEXT")
  if [ "$code" -eq 124 ]; then
    text="The check did not end within the time limit."$'\n'$text
  elif [ "$code" -eq 1 ] && [[ -n $step && $step != changed-files && $step != *-ready ]]; then
    verdict=red
  elif [ "$code" -eq 0 ] && [[ $last == 'NOT CHECKED here'* ]]; then
    if ! grep -q '^PASS js-ready ' "$work/out"; then
      text='scripts/mirror.sh is an older version, which checks less: merge origin/main.'
    elif [ -z "$key" ]; then
      text='git cannot name this state (a nested repository?).'
    elif [ "$(state_key)" != "$key" ]; then
      text='The code changed during the check.'
    else
      verdict=green
    fi
  else
    text="scripts/mirror.sh --fast ended with exit code $code and no result:"$'\n'$(tail -n 15 "$work/out" | grep . || echo 'It said nothing.')
  fi
}

# Whether the answer opens with BLOCKED: or has a line of its last paragraph do so.
is_blocked_answer() {
  local lines
  lines=$(field .last_assistant_message | sed -E 's/[[:space:]]+$//' |
    awk 'BEGIN { RS = "" } NR == 1 { split($0, first, "\n") } { last = $0 } END { print first[1]; print last }')
  grep -qE '^[[:space:]*#>`_]*BLOCKED:' <<<"$lines"
}

block() { jq -nc --arg reason "$1" '{decision: "block", reason: $reason}' && decided=true; exit; }
tell() { jq -nc --arg text "$1" '{systemMessage: $text}' && decided=true; exit; }

case $event in
  SessionStart)
    # `compact` and `resume` come with the same id; the beginning stays the beginning.
    if [ ! -e "$state/start-time" ]; then
      root=$(checkout "$(field .cwd)") || root=$PWD
      cd "$root" || exit 1
      echo "$root" >"$state/start-root"
      code_hash >"$state/start-code"
      git rev-parse -q --verify HEAD >"$state/start-head"
      date +%s >"$state/start-time"
    fi
    ;;
  PostToolUse)
    file=$(field .tool_input.file_path) || exit 1
    if [ -n "$file" ] && root=$(checkout "$(dirname "$file")") && [ -n "$(code_only <<<"${file#"$root"/}")" ]; then
      grep -qxF -- "$root" "$state/edited" 2>/dev/null || echo "$root" >>"$state/edited"
      head=$(git -C "$root" rev-parse -q --verify HEAD) || exit 1
      grep -qxF "$head" "$state/edited-heads" 2>/dev/null || echo "$head" >>"$state/edited-heads"
    fi
    ;;
esac
[ "$event" = Stop ] || { decided=true; exit 0; }

start_time=$(cat "$state/start-time" 2>/dev/null || echo 0)
start_root=$(cat "$state/start-root" 2>/dev/null)
blocks=$(cat "$state/blocks" 2>/dev/null || echo 0)
own=$(checkout "$(field .cwd)") || own=$PWD
mapfile -t roots < <({ echo "$own"; echo "$start_root"; cat "$state/edited" 2>/dev/null; } | grep . | sort -u)

pending=()
declare -A not_ours=()
for root in "${roots[@]}"; do
  cd "$root" 2>/dev/null || continue # a removed worktree
  judge_checkout
  case $owner in
    unknown) not_ours[$root]=$text pending+=(" $root") ;;
    session)
      key=$(state_key)
      [ -n "$key" ] && [ "$key" = "$(cat "$state/green${root//\//%}" 2>/dev/null)" ] || pending+=("$key $root")
      ;;
  esac
done
if [ "${#pending[@]}" -eq 0 ]; then
  rm -f "$state/blocks" "$state/unchecked" "$state/crashed"
  decided=true
  exit 0
fi
! is_blocked_answer || tell "$NOT_GREEN"
background=$(field '[.background_tasks[]?.type] | join(" ")') || exit 1
[[ ! " $background " =~ \ (subagent|workflow|teammate)\  ]] || tell "$NOT_GREEN Work goes on in the background."

red='' unchecked=''
for entry in "${pending[@]}"; do
  key=${entry%% *} root=${entry#* }
  cd "$root" || exit 1
  # The last verdict that is not green here: its key, the verdict, the text.
  known=$state/known${root//\//%}
  if [ -n "${not_ours[$root]-}" ]; then
    verdict=unchecked text=${not_ours[$root]}
  elif [ -n "$key" ] && [ "$(head -n 1 "$known" 2>/dev/null)" = "$key" ]; then
    verdict=$(sed -n 2p "$known") text=$(tail -n +3 "$known")
    [[ $verdict != red || " $background " != *' shell '* ]] || tell 'Fast check: RED for this state; work goes on in the background.'
  else
    run_check "$key"
    case $verdict in
      green) echo "$key" >"$state/green${root//\//%}"; rm -f "$known" ;;
      # A check that could not run is tried a second time in the same state: Docker may be back.
      unchecked) [ ! -e "$state/unchecked" ] || printf '%s\n' "$key" unchecked "$text" >"$known" ;;
      red) printf '%s\n' "$key" red "$text" >"$known" ;;
    esac
  fi
  case $verdict in
    red) red+="In $root:"$'\n'"$text"$'\n\n' ;;
    unchecked) unchecked+="NOT CHECKED: $root. $text"$'\n\n' ;;
  esac
done

if [ -z "$red$unchecked" ]; then
  rm -f "$state/blocks" "$state/unchecked" "$state/crashed"
  decided=true
  exit 0
fi
if [ "$blocks" -ge "$MAX_BLOCKS" ]; then
  tell "Fast check: ${red:+RED after $MAX_BLOCKS attempts. }$red$unchecked"
fi
if [ -z "$red" ]; then
  [ ! -e "$state/unchecked" ] || tell "Fast check: $unchecked"
  touch "$state/unchecked" || exit 1
else
  rm -f "$state/unchecked"
fi
blocks=$((blocks + 1))
echo "$blocks" >"$state/blocks" || exit 1
if [ "$blocks" -eq "$MAX_BLOCKS" ]; then
  result='not finished'
  [ -z "$red" ] || result=red
  block "Stop fixing. End now with the line \`BLOCKED: fast check $result after $MAX_BLOCKS attempts\` and the failures below."$'\n\n'"$red$unchecked"
fi
[ -n "$red" ] || block "The fast check could not finish, which need not be your code. Try once to get it running, then finish."$'\n\n'"$unchecked$WAYS_OUT"
block "You are not done: the fast check is red (attempt $blocks of $MAX_BLOCKS). Fix this, then finish."$'\n\n'"$red$unchecked$WAYS_OUT"

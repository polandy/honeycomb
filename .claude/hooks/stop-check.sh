#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Blocks a stop once while a checkout holds code that no green scripts/mirror.sh has read (docs/dev/02-workflow.md §2.4).
# stop-check.sh id | mark <id> (scripts/mirror.sh), start | edited | stop (Claude Code, hook input on stdin)
set -uo pipefail
unset "${!GIT_@}"

# Exit 1 lets the stop through and shows the error; git's own code could be 2, which blocks.
fail() { echo "stop check: $1" >&2; exit 1; }

# Prints the hash of mode, blob and path of every code file in checkout $1, or in its commit $2; git runs no hook or filter a branch brings.
code_id() (
  cd "$1" || exit 1
  objects=$(git rev-parse --path-format=absolute --git-path objects) || exit 1
  no_attributes=$(git hash-object -t tree /dev/null) || exit 1
  scratch=$(mktemp -d) || exit 1
  trap 'rm -rf "${scratch:?}"' EXIT
  mkdir "$scratch/objects" || exit 1
  export GIT_INDEX_FILE=$scratch/index GIT_OBJECT_DIRECTORY=$scratch/objects GIT_ALTERNATE_OBJECT_DIRECTORIES=$objects
  safe=(git -c core.hooksPath=/dev/null -c core.fsmonitor=false -c core.splitIndex=false --attr-source="$no_attributes")
  if [ $# -gt 1 ]; then "${safe[@]}" read-tree "$2"; else "${safe[@]}" add -A; fi || exit 1
  { "${safe[@]}" ls-files -sz -- . ':(exclude)docs/' ':(exclude)*.md' && "${safe[@]}" ls-files -sz -- whatsnew.md; } | git hash-object --stdin
)

# Prints the root of the checkout that holds folder $1, if it is one of this repository.
checkout_of() {
  local root common
  { IFS= read -r root && IFS= read -r common; } < <(git -C "$1" rev-parse --path-format=absolute --show-toplevel --git-common-dir 2>/dev/null)
  [ "${common-}" = "$common_dir" ] && echo "$root"
}

event=${1-} input='{}'
case $event in
  id | mark) project=. ;;
  start | edited | stop) project=${CLAUDE_PROJECT_DIR:-.} input=$(cat) ;;
  *) fail "usage: stop-check.sh id | mark <id> | start | edited | stop" ;;
esac
common_dir=$(git -C "$project" rev-parse --path-format=absolute --git-common-dir) || fail "$project is no git checkout"
project=$(checkout_of "$project") || fail "$project has no files"
marks=$common_dir/honeycomb-checked

case $event in
  id) code_id "$project" || fail "cannot read the code"; exit ;;
  mark)
    [ "$(code_id "$project")" = "${2-}" ] || fail "no mark for the Stop hook, the code changed during the run"
    mkdir -p "$marks" && : >"$marks/$2" || fail "cannot write the mark"
    exit ;;
esac

session=$(jq -er .session_id <<<"$input") || fail "no session id in the input, or no jq"
state=$marks/sessions/$session
mkdir -p "$marks/sessions" || fail "cannot write the session state"

case $event in
  start)
    # Also fires after compact and resume, where a new id would hide this session's own code.
    [ ! -e "$state.start" ] || exit 0
    # Stays empty after a failure or a timeout, so that a later start does not take the session's own code.
    : >"$state.start" || fail "cannot write the session state"
    id=$(code_id "$project") && echo "$id" >"$state.start" || fail "cannot note the code at the start"
    exit ;;
  edited)
    file=$(jq -r '.tool_input.file_path // empty' <<<"$input") || fail "cannot read the input"
    root=$(checkout_of "$(dirname "$file")") || exit 0
    grep -qsxF "$root" "$state.edited" || echo "$root" >>"$state.edited" || fail "cannot note the edited checkout"
    exit ;;
esac

cwd=$(jq -r '.cwd // empty' <<<"$input") || fail "cannot read the input"
start_id=$(cat "$state.start" 2>/dev/null)
mapfile -t roots < <({ printf '%s\n' "$project" "$cwd"; cat "$state.edited" 2>/dev/null; } | while IFS= read -r folder; do checkout_of "$folder"; done | sort -u)
unchecked='' old=''
for root in "${roots[@]}"; do
  id=$(code_id "$root") || fail "cannot read the code of $root"
  if [ -e "$marks/$id" ] || [ "$id" = "$start_id" ]; then continue; fi
  base=$(git -C "$root" merge-base HEAD origin/main) || fail "no merge base with origin/main in $root"
  base_id=$(code_id "$root" "$base") || fail "cannot read the merge base of $root"
  [ "$id" != "$base_id" ] || continue
  if grep -qsF stop-check.sh "$root/scripts/mirror.sh"; then unchecked+=" $root"; else old+=" $root"; fi
done
[ -n "$unchecked$old" ] || exit 0

let_go=$(jq '.stop_hook_active == true
  or any(.background_tasks[]?; .status == "running" and (.type == "subagent" or (.type == "shell" and (.command // "" | contains("mirror.sh")))))
  or ((.last_assistant_message // "") | sub("\\s+$"; "") | [splits("\n\\s*\n")] | last // "" | split("\n") | any(test("^\\W*BLOCKED:")))' <<<"$input") \
  || fail "cannot read the input"
if [ -n "$unchecked" ] && [ "$let_go" != true ]; then
  jq -n --arg roots "$unchecked" '{decision: "block", reason: ("No green check for the code in:" + $roots + ". "
    + "If you changed it, run `scripts/mirror.sh --fast` there and fix what is red. If you only read it, run nothing of it. "
    + "To stop without a green check (you only read it, a failing test comes first, a question to the owner), write a line `BLOCKED: <reason>` in your last paragraph; "
    + "a last line your task demands stays last, with BLOCKED on the line above.")}'
  exit
fi
jq -n --arg unchecked "$unchecked" --arg old "$old" '{systemMessage: (
  (if $unchecked != "" then "Code not known to be green (no complete scripts/mirror.sh run) in:" + $unchecked + ". " else "" end)
  + (if $old != "" then "Code not known to be green, and its scripts/mirror.sh leaves no mark, merge origin/main first, in:" + $old + "." else "" end))}'

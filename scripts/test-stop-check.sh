#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Tests .claude/hooks/stop-check.sh in throwaway repositories, with hook input written by hand.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

hook=$PWD/.claude/hooks/stop-check.sh
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
repo=$work/repo tree=$work/tree trace=$work/trace
marks=$repo/.git/honeycomb-checked
# The hook unsets GIT_*, so a git on PATH shuts out the developer's own git config.
mkdir "$work/git"
printf '#!/bin/sh\nXDG_CONFIG_HOME="%s" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null exec "%s" "$@"\n' "$work/no-config" "$(command -v git)" >"$work/git/git"
chmod +x "$work/git/git"; PATH=$work/git:$PATH
failed=0
expect() { # name, want, got
  [ "$2" = "$3" ] || { echo "FAIL $1: want [$2] got [$3]"; failed=1; }
}
has() { [[ $3 == *"$2"* ]] || { echo "FAIL $1: [$2] missing in [$3]"; failed=1; }; }
in_repo() { git -C "$repo" -c user.name=t -c user.email=t@example.org -c commit.gpgsign=false "$@"; }
id() { (cd "${1-$repo}" && "$hook" id); }
call() { # event, extra input as JSON; sets out, code
  out=$(jq -n --arg cwd "$repo" --argjson extra "${2-{\}}" '{session_id: "s1", cwd: $cwd} + $extra' \
    | CLAUDE_PROJECT_DIR=$repo "$hook" "$1" 2>&1)
  code=$?
}
answer() { # name, want (silent, block, told), extra input
  call stop "${3-{\}}"
  local got
  got=$(jq -r 'if .decision == "block" then "block" elif .systemMessage then "told" else "?" end' <<<"${out:-null}" 2>&1)
  expect "$1" "0 $2" "$code $([ -n "$out" ] && echo "$got" || echo silent)"
}
edited() { call edited "$(jq -n --arg file "$1" '{tool_input: {file_path: $file}}')"; }

mkdir -p "$repo/scripts" "$repo/docs" "$repo/src"
printf '#!/bin/sh\necho "$0" >>"%s" # calls stop-check.sh\n' "$trace" >"$repo/scripts/mirror.sh"
chmod +x "$repo/scripts/mirror.sh"
touch "$repo/src/a.ts" "$repo/docs/a.md" "$repo/README.md" "$repo/whatsnew.md"
in_repo init -q -b main && in_repo add -A && in_repo commit -qm base && in_repo update-ref refs/remotes/origin/main HEAD
reset_repo() { in_repo reset -q --hard main && in_repo clean -qfd; }

# The id: the same code gives the same id, any other code another one.
base=$(id)
expect id-shape 40 "${#base}"
echo x >"$repo/docs/a.md"; echo x >"$repo/README.md"
expect id-documents "$base" "$(id)"
reset_repo
differs() { # name; the working tree holds the change
  local new
  new=$(id)
  [ -n "$new" ] && [ "$new" != "$base" ] || { echo "FAIL id-$1: [$new]"; failed=1; }
  in_repo add -A; expect "id-$1-staged" "$new" "$(id)"
  in_repo commit -qm "$1"; expect "id-$1-committed" "$new" "$(id)"
  in_repo reset -q --hard refs/remotes/origin/main
}
echo x >"$repo/src/a.ts"; differs edit
rm "$repo/src/a.ts"; differs delete
mv "$repo/src/a.ts" "$repo/src/b.ts"; differs rename
chmod +x "$repo/src/a.ts"; differs mode
echo x >"$repo/src/new.ts"; differs untracked
echo x >"$repo/whatsnew.md"; differs whatsnew
in_repo update-index --skip-worktree src/a.ts; echo x >"$repo/src/a.ts"
[ "$(id)" != "$base" ] || { echo "FAIL id-skip-worktree"; failed=1; }
in_repo update-index --no-skip-worktree src/a.ts; reset_repo

# Stop: code of the merge base, the session start or a mark is silent.
answer unchanged silent
echo start >"$repo/src/a.ts"; call start
answer session-start silent
echo later >"$repo/src/a.ts"; call start
answer second-start-keeps-the-first block
touch "$marks/$(id)"
answer marked silent
echo new >"$repo/src/a.ts"
answer changed block
has block-command 'scripts/mirror.sh --fast' "$out"
has block-path "$repo" "$out"
has block-foreign 'run nothing of it' "$out"
has block-way-out 'BLOCKED: <reason>' "$out"

# What lets go of unchecked code tells the user.
answer second-stop told '{"stop_hook_active": true}'
has told-text 'not known to be green' "$out"
answer blocked-line told '{"last_assistant_message": "Read it.\n\nBLOCKED: not my change\nDONE"}'
answer blocked-earlier block '{"last_assistant_message": "BLOCKED: was so\n\nNow done."}'
answer blocked-inside block '{"last_assistant_message": "No line says BLOCKED: here."}'
task() { printf '{"background_tasks": [{"type": "%s", "status": "%s", "command": "%s"}]}' "$@"; }
answer subagent told "$(task subagent running '')"
answer subagent-ended block "$(task subagent completed '')"
answer background-mirror told "$(task shell running 'scripts/mirror.sh --fast')"
answer background-server block "$(task shell running 'npm run dev')"
echo '#!/bin/sh' >"$repo/scripts/mirror.sh"
answer old-mirror told
has old-mirror-text 'merge origin/main first' "$out"
reset_repo

# A branch behind origin/main, with documents only, has the code of its merge base.
in_repo switch -qc ahead; echo ahead >"$repo/src/a.ts"; in_repo commit -qam ahead
in_repo update-ref refs/remotes/origin/main HEAD; in_repo switch -q main; echo x >"$repo/docs/a.md"
answer behind silent
in_repo update-ref refs/remotes/origin/main main; reset_repo

# Every checkout counts: the edited worktree and the current folder, but no other repository.
in_repo worktree add -q "$tree" -b other; echo x >"$tree/src/a.ts"
answer worktree-not-edited silent
answer worktree-current block "$(jq -n --arg cwd "$tree/src" '{cwd: $cwd}')"
edited "$tree/src/a.ts"; expect edited-exit '0 ' "$code $out"
answer worktree-edited block
has worktree-path "$tree" "$out"
in_repo worktree remove --force "$tree"
answer worktree-removed silent
in_repo worktree add -q "$tree " other; echo x >"$tree /src/a.ts"; edited "$tree /src/a.ts"
answer worktree-ending-in-a-space block
in_repo worktree remove --force "$tree "
git init -q "$work/foreign"; echo x >"$work/foreign/a.ts"; edited "$work/foreign/a.ts"
answer other-repository silent "$(jq -n --arg cwd "$work/foreign" '{cwd: $cwd}')"
answer no-repository silent '{"cwd": "/"}'

# An error never blocks: exit 1, not git's own code, which could be the blocking 2.
real_git=$(command -v git)
mkdir "$work/bin"
break_git() { # the command that fails
  printf '#!/bin/sh\ncase " $* " in *" %s "*) exit 2 ;; esac\nexec "%s" "$@"\n' "$1" "$real_git" >"$work/bin/git"
  chmod +x "$work/bin/git"
}
for part in rev-parse add merge-base; do
  break_git "$part"
  echo x >"$repo/src/a.ts"
  PATH=$work/bin:$PATH call stop
  expect "failing-git-$part" 1 "$code"
done

# A start after a failed one must not take the session's own code for the code at the start.
rm -f "$marks/sessions/s1.start"; break_git add
PATH=$work/bin:$PATH call start; expect failed-start 1 "$code"
call start; expect start-after-a-failed-one 0 "$code"
answer own-code-after-a-failed-start block
reset_repo

# With a split index git deletes expired shared index files, the live one of the checkout too.
in_repo config core.splitIndex true; in_repo config splitIndex.sharedIndexExpire now
in_repo update-index --split-index; echo x >"$repo/src/a.ts"
shared=$(cd "$repo/.git" && ls sharedindex.*)
has split-index-live sharedindex. "$shared"
rm -f "$marks/sessions/s1.start"; call start; expect split-index-start 0 "$code"
echo y >"$repo/src/a.ts"; answer split-index block
expect split-index-kept "$shared" "$(cd "$repo/.git" && ls sharedindex.* 2>&1)"
expect split-index-status ' M src/a.ts' "$(in_repo status --porcelain 2>&1)"
in_repo config --unset core.splitIndex; in_repo update-index --no-split-index; reset_repo

# Nothing of the checkout and nothing git is configured with runs.
printf '#!/bin/sh\necho "$0" >>"%s"\n' "$trace" | tee "$work/program" "$repo/.git/hooks/post-index-change" >"$repo/scripts/other.sh"
chmod +x "$work/program" "$repo/.git/hooks/post-index-change" "$repo/scripts/other.sh"
mkdir -p "$repo/.claude/hooks"; cp "$work/program" "$repo/.claude/hooks/stop-check.sh"
echo '* filter=trace' >"$repo/.gitattributes"
in_repo config filter.trace.clean "$work/program"; in_repo config core.fsmonitor "$work/program"
rm -f "$trace"
call start; edited "$repo/src/a.ts"
answer hostile-checkout block
(export GIT_DIR=$work/foreign/.git; answer inherited-git-dir block; exit "$failed") || failed=1
expect no-foreign-code '' "$(cat "$trace" 2>/dev/null)"

exit $failed

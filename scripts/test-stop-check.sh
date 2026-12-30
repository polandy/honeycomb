#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Tests .claude/hooks/stop-check.sh in throwaway repositories with a fake scripts/mirror.sh.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

source_dir=$PWD
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0
expect() { [ "$2" = "$3" ] || { echo "FAIL $1: want [$2] got [$3]"; failed=1; }; }
has() { [[ $3 == *"$2"* ]] || { echo "FAIL $1: [$2] missing in [$3]"; failed=1; }; }
lacks() { [[ $3 != *"$2"* ]] || { echo "FAIL $1: unwanted [$2] in [$3]"; failed=1; }; }

export FAKE="$work/fake" GIT_CONFIG_GLOBAL=/dev/null
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.org GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.org
OLD_DATE='2020-01-01T00:00:00Z'
LEFT_OUT='NOT CHECKED here, may still fail in CI: not in --fast: e2e'
READY='PASS js-ready 0s'
cat >"$work/mirror.sh" <<'FAKE_MIRROR'
#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit 1
name=${PWD##*/}
echo "$name $* steps=${MIRROR_STEPS-} base=${MIRROR_BASE-} shots=${PRE_PUSH_SCREENSHOTS-}" >>"$FAKE/runs"
[ ! -e "$FAKE/deaf" ] || trap '' TERM
[ ! -e "$FAKE/hang" ] || { tail -f /dev/null & while :; do wait; done; }
[ ! -e "$FAKE/edit" ] || echo during >>src/a.ts
cat "$FAKE/$name.out"
exit "$(cat "$FAKE/$name.code")"
FAKE_MIRROR
chmod +x "$work/mirror.sh"

answers() { printf '%s\n' "$3" >"$FAKE/$1.out"; echo "$2" >"$FAKE/$1.code"; } # checkout, exit code, output
green() { answers "$1" 0 "$READY"$'\n'"$LEFT_OUT"; }
red() { answers "$1" 1 $'PASS words 1s\nFAIL '"${2:-vue-tsc}"$' 3s\n'"${3:-src/a.ts(1,1): error TS1}"$'\nrun alone: npx vue-tsc\n'"$LEFT_OUT"; }
fresh() { # a project on origin/main with one session started in it, the check green
  rm -rf "${work:?}/p" "${work:?}/side" "${FAKE:?}"
  mkdir -p "$FAKE" "$work/p/.claude/hooks" "$work/p/scripts" "$work/p/src" "$work/p/docs"
  : >"$FAKE/runs"
  p=$work/p session=s1 at=$work/p
  git -C "$p" init -q -b main
  cp "$source_dir/.claude/hooks/stop-check.sh" "$p/.claude/hooks/"
  cp "$source_dir/scripts/verify-tiers.sh" "$work/mirror.sh" "$p/scripts/"
  echo /node_modules/ >"$p/.gitignore"
  echo a >"$p/src/a.ts"
  echo a >"$p/docs/a.md"
  git -C "$p" add -A
  GIT_COMMITTER_DATE=$OLD_DATE git -C "$p" commit -qm base
  git -C "$p" update-ref refs/remotes/origin/main HEAD
  green p
  green side
  hook SessionStart
}
hook() { # event, jq object merged into the input; sets out, code
  local extra=${2:-'{}'}
  out=$(jq -nc --arg e "$1" --arg s "$session" --arg c "$at" --argjson x "$extra" \
    '{session_id: $s, cwd: $c, hook_event_name: $e, stop_hook_active: false} + $x' |
    CLAUDE_PROJECT_DIR=$p PATH=${hook_path:-$PATH} "${bash:-bash}" "$p/.claude/hooks/stop-check.sh" 2>"$work/err")
  code=$?
}
stop() { hook Stop "${1:-}"; }
runs() { wc -l <"$FAKE/runs" | tr -d ' '; }
answer() { jq -nc --arg a "$1" '{last_assistant_message: $a}'; }
silent() { expect "$1-exit" 0 "$code"; expect "$1-silent" '' "$out"; }
blocks() { expect "$1-exit" 0 "$code"; expect "$1-blocks" block "$(jq -r .decision <<<"$out" 2>&1)"; }
lets_go() { # name, words the user is told
  expect "$1-exit" 0 "$code"
  expect "$1-no-block" null "$(jq -r .decision <<<"$out" 2>&1)"
  has "$1-told" "$2" "$(jq -r .systemMessage <<<"$out" 2>&1)"
}
reason() { jq -r .reason <<<"$out" 2>&1; }

# Nothing of this session to judge.
fresh; red p; stop; silent unchanged; expect unchanged-runs 0 "$(runs)"
echo b >"$p/docs/a.md"; echo b >"$p/README.md"; stop; silent documents; expect documents-runs 0 "$(runs)"
git -C "$p" add -A; git -C "$p" commit -qm docs; stop; silent documents-committed
fresh; echo theirs >"$p/src/a.ts"; session=s2; hook SessionStart; red p; stop
silent dirty-before-the-start
echo mine >"$p/docs/a.md"; stop; silent dirty-before-and-a-document; expect dirty-before-runs 0 "$(runs)"

fresh; echo b >"$p/src/a.ts"; GIT_COMMITTER_DATE=$OLD_DATE git -C "$p" commit -qam before; session=s2; hook SessionStart; red p; stop
silent committed-before-the-start; expect committed-before-runs 0 "$(runs)"

# Not proven to be the session's work: said, and no script of the checkout runs.
not_run() { # name; runs the hook
  stop; blocks "$1"; has "$1-says" 'NOT CHECKED' "$(reason)"; has "$1-cause" 'not proven' "$(reason)"; lacks "$1-no-push-to-run" 'Try once' "$(reason)"
  expect "$1-runs" 0 "$(runs)"; expect "$1-ran" '' "$(marks)"
}
still_not_run() { stop; lets_go "$1" 'NOT CHECKED'; expect "$1-runs" 0 "$(runs)"; expect "$1-ran" '' "$(marks)"; } # the second time in a row
foreign() { # committer date; the branch `theirs` arrives by fetch, its scripts leave a mark when they run
  fresh
  rm -rf "${work:?}/clone"
  git clone -q "$p" "$work/clone"
  echo theirs >"$work/clone/src/a.ts"
  sed -i '2i echo mirror >>"$FAKE/foreign"' "$work/clone/scripts/mirror.sh"
  sed -i '2i echo tiers >>"$FAKE/foreign"' "$work/clone/scripts/verify-tiers.sh"
  [ -z "${2-}" ] || : >"$work/clone/.gitignore"
  GIT_COMMITTER_DATE=$1 git -C "$work/clone" commit -qam theirs
  git -C "$p" fetch -q "$work/clone" HEAD:theirs
}
marks() { cat "$FAKE/foreign" 2>/dev/null | sort -u | paste -sd' '; }
edit() { echo "$2" >"$1"; hook PostToolUse "$(jq -nc --arg f "$1" '{tool_input: {file_path: $f}}')"; silent edit-noted; }
side() { in_p worktree add "$work/side" -b side origin/main; }
in_p() { git -C "$p" "$@" >/dev/null 2>&1 || { echo "FAIL setup: git $*"; failed=1; }; }
FUTURE='2035-01-01T00:00:00Z'
for date in "$FUTURE" "$OLD_DATE"; do
  foreign "$date"; in_p checkout theirs; not_run "read-in-the-project-$date"
  still_not_run "read-in-the-project-again-$date"
  foreign "$date"; in_p worktree add "$work/side" theirs; at=$work/side; not_run "read-in-a-worktree-$date"
  edit "$work/side/src/a.ts" mine; still_not_run "edited-on-theirs-$date"
done
# However HEAD gets to the branch, and however it leaves it with the files in place.
for move in 'merge --ff-only theirs' 'reset --hard theirs' 'rebase theirs' "pull --ff-only $work/clone HEAD" 'cherry-pick theirs'; do
  # shellcheck disable=SC2086
  foreign "$FUTURE"; in_p $move; not_run "moved-by-$move"
done
for move in 'update-ref HEAD origin/main' 'symbolic-ref HEAD refs/heads/main' 'reset --mixed origin/main' 'reset --soft origin/main'; do
  # shellcheck disable=SC2086
  foreign "$FUTURE"; in_p checkout theirs; in_p $move; not_run "left-by-$move"
  in_p add -A; in_p commit -m taken; still_not_run "left-by-$move-then-committed"
done
foreign "$FUTURE" no-ignore; mkdir "$p/node_modules"; echo x >"$p/node_modules/a.js"; in_p checkout theirs; not_run dirt-of-the-branch
foreign "$FUTURE"; in_p symbolic-ref HEAD refs/heads/theirs; sed -i '$d' "$p/.git/logs/HEAD"; in_p add -A; in_p commit -m mine; not_run move-missing-in-the-reflog
foreign "$FUTURE"; in_p checkout theirs; in_p checkout main; stop; silent read-and-back
echo b >"$p/src/a.ts"; not_run edited-after-reading
# The session's code outside of what is proven: never silent.
foreign "$OLD_DATE"; in_p branch -D theirs; in_p worktree add -b topic "$work/side"; edit "$work/side/src/a.ts" b
git -C "$work/side" commit -qam mine; in_p merge --ff-only topic; in_p worktree remove "$work/side"; not_run merged-from-a-removed-worktree
mine() { fresh; echo b >"$p/src/a.ts"; in_p commit -am mine; }
fresh; in_p checkout -b topic; echo b >"$p/src/a.ts"; in_p commit -am mine; in_p checkout main; not_run commit-left-behind
in_p worktree add "$work/side" topic; at=$work/side; still_not_run branch-in-another-worktree
foreign "$OLD_DATE"; in_p checkout -b topic; in_p cherry-pick theirs; in_p checkout main; not_run cherry-pick-left-behind
foreign "$OLD_DATE"; in_p checkout -b topic; git -C "$p" format-patch -q -1 theirs --stdout >"$work/patch"; in_p am "$work/patch"; in_p checkout main; not_run am-left-behind
fresh; side; echo b >"$work/side/src/a.ts"; at=$work/side; not_run standing-where-nothing-was-edited
fresh; red p; echo b >"$p/src/a.ts"; session=unknown; not_run no-start-state
mine; rm "$p/.git/logs/HEAD"; not_run no-reflog
mine; sed -i '$d' "$p/.git/logs/HEAD"; not_run reflog-behind-head
mine; sed -i 1d "$p/.git/logs/HEAD"; not_run reflog-without-the-start
fresh; echo b >"$p/src/a.ts"; rm "$p/.git/logs/HEAD"; not_run no-reflog-uncommitted
fresh; echo b >"$p/src/a.ts"; in_p update-ref -d refs/remotes/origin/main; not_run no-base
# A nested repository without a commit: git cannot read the checkout.
fresh; git init -q "$p/nested"; not_run unreadable-checkout

# Proven: commits and merges made where the session began, whatever their date.
own() { blocks "own-$1"; expect "own-$1-runs" "$2" "$(runs)"; }
fresh; red p; in_p checkout -b topic; echo b >"$p/src/a.ts"; GIT_COMMITTER_DATE=$OLD_DATE in_p commit -am mine; stop; own old-date 1
echo c >"$p/src/a.ts"; in_p commit -a --amend --no-edit; stop; own amend 2
in_p stash; echo d >"$p/src/a.ts"; in_p stash; in_p stash pop; stop; own stash 3
newer=$(git -C "$p" commit-tree -p origin/main -m newer 'origin/main^{tree}'); in_p update-ref refs/remotes/origin/main "$newer"
in_p commit -am d; in_p merge --no-edit origin/main; stop; own merge 4
fresh; red p; newer=$(git -C "$p" commit-tree -p origin/main -m newer 'origin/main^{tree}'); in_p update-ref refs/remotes/origin/main "$newer"
in_p merge --ff-only origin/main; echo b >"$p/src/a.ts"; stop; own after-an-update 1
foreign "$OLD_DATE"; in_p update-ref refs/remotes/origin/main theirs; in_p merge --ff-only origin/main; stop; silent only-an-update; expect only-an-update-runs 0 "$(runs)"
foreign "$OLD_DATE"; in_p checkout theirs; session=s2; hook SessionStart; stop; silent began-on-a-branch
red p; echo b >"$p/src/a.ts"; stop; own on-the-branch-it-began-on 1

# Changed code: uncommitted, untracked, deleted, committed.
fresh; red p; echo b >"$p/src/a.ts"; stop; blocks edited
has edited-place 'src/a.ts(1,1): error TS1' "$(reason)"
has edited-alone 'run alone: npx vue-tsc' "$(reason)"
has edited-attempt 'attempt 1 of 5' "$(reason)"
lacks edited-short 'PASS words' "$(reason)"
for way in 'BLOCKED: not my change' 'BLOCKED: tests ready' 'BLOCKED: <question>'; do has "way-out-$way" "$way" "$(reason)"; done
expect edited-call 'p --fast steps= base= shots=skip' "$(cat "$FAKE/runs")"
fresh; red p; echo b >"$p/src/new.ts"; stop; blocks untracked
fresh; red p; rm "$p/src/a.ts"; stop; blocks deleted
fresh; red p; echo b >"$p/src/a.ts"; git -C "$p" commit -qam mine; stop; blocks committed
export MIRROR_STEPS=/dev/null MIRROR_BASE=HEAD VERIFY_BASE=HEAD
fresh; echo b >"$p/src/a.ts"; stop; expect cleared-environment 'p --fast steps= base= shots=skip' "$(cat "$FAKE/runs")"
git -C "$p" update-ref refs/remotes/origin/main "$(git -C "$p" commit-tree -m newer 'HEAD^{tree}')"
stop; expect moved-base-reruns 2 "$(runs)"
unset MIRROR_STEPS MIRROR_BASE VERIFY_BASE
fresh; red p; git -C "$p" config status.showUntrackedFiles no; echo b >"$p/src/new.ts"; stop; blocks untracked-hidden-by-config
fresh; red p; git -C "$p" mv src/a.ts docs/a2.md; git -C "$p" commit -qm move; stop; blocks code-moved-to-documents
# whatsnew.md is app content that the check reads, not a document.
fresh; red p; echo b >"$p/whatsnew.md"; stop; blocks whatsnew
fresh; red p; echo b >"$p/whatsnew.md"; git -C "$p" add -A; git -C "$p" commit -qm whatsnew; stop; blocks whatsnew-committed
fresh; echo theirs >"$p/whatsnew.md"; session=s2; hook SessionStart; red p; stop; silent whatsnew-before-the-start
echo mine >"$p/whatsnew.md"; stop; blocks whatsnew-after-the-start
fresh; red p; mkdir "$p/new"; echo b >"$p/new/a.md"; echo b >"$p/docs/ä \"b\".txt"; stop; silent documents-in-a-new-folder
# Compacting and resuming keep the start.
fresh; red p; echo b >"$p/src/a.ts"; hook SessionStart '{"source":"compact"}'; silent compact; stop; blocks after-compact

# Green is remembered for exactly this state.
fresh; echo b >"$p/src/a.ts"; stop; silent green; stop; silent green-again; expect green-runs 1 "$(runs)"
echo b >"$p/docs/a.md"; stop; expect document-reruns 2 "$(runs)"
mkdir -p "$p/node_modules"; echo 1 >"$p/node_modules/.package-lock.json"; stop; expect install-reruns 3 "$(runs)"
mkdir -p "$p/vendor/composer"; echo /vendor/ >>"$p/.git/info/exclude"; echo 1 >"$p/vendor/composer/installed.json"; stop; expect composer-reruns 4 "$(runs)"
git -C "$p" add -A; stop; expect staged-same 4 "$(runs)"
git -C "$p" commit -qm mine; stop; expect commit-reruns 5 "$(runs)"
echo weak >"$p/src/a.ts"; git -C "$p" add -A; echo b >"$p/src/a.ts"; git -C "$p" commit -q --amend --no-edit
stop; expect amended-head-reruns 6 "$(runs)"
fresh; touch "$FAKE/edit"; echo b >"$p/src/a.ts"; stop; blocks edited-during-the-run
has edited-during-reason 'changed during the check' "$(reason)"

# Red: a known state is not run again but counts; the fifth block ends it; a green starts over.
fresh; red p; echo b >"$p/src/a.ts"; stop; stop; blocks same-red; expect same-red-runs 1 "$(runs)"
has same-red-attempt 'attempt 2 of 5' "$(reason)"
echo c >"$p/src/a.ts"; stop; stop; expect new-state-runs 2 "$(runs)"
lacks not-yet-last 'after 5 attempts' "$(reason)"
stop; blocks fifth; has fifth-text 'BLOCKED: fast check red after 5 attempts' "$(reason)"
stop; lets_go after-the-fifth RED; expect after-the-fifth-runs 2 "$(runs)"
echo d >"$p/src/a.ts"; stop; lets_go new-state-after-the-fifth RED; expect after-the-fifth-new 3 "$(runs)"
green p; echo e >"$p/src/a.ts"; stop; silent green-after-the-fifth
red p; echo f >"$p/src/a.ts"; stop; blocks starts-over; has starts-over-attempt 'attempt 1 of 5' "$(reason)"

# BLOCKED: and work in the background.
for text in 'BLOCKED: which one?' $'Text.\n\n**BLOCKED:** which\none?' $'Text.\n \n> a\n> BLOCKED: x\n'; do
  fresh; red p; echo b >"$p/src/a.ts"; stop "$(answer "$text")"; lets_go "blocked-[$text]" 'not known to be green'
  expect blocked-runs 0 "$(runs)"
done
for text in $'Text.\n\nBLOCKED: old\n\nAll done.' 'It is not BLOCKED: fine'; do
  fresh; red p; echo b >"$p/src/a.ts"; stop "$(answer "$text")"; blocks "not-blocked-[$text]"
done
for type in subagent workflow teammate; do
  fresh; red p; echo b >"$p/src/a.ts"; stop "{\"background_tasks\":[{\"type\":\"$type\"}]}"; lets_go "waits-$type" 'not known to be green'
done
shell_task='{"background_tasks":[{"type":"shell"}]}'
fresh; red p; echo b >"$p/src/a.ts"; stop "$shell_task"; blocks shell-first; stop "$shell_task"; lets_go shell-known-red 'RED'

# Could not check: never green, blocks once, then NOT CHECKED; tried again only for a new state.
unchecked() { # name, words of the cause
  stop; blocks "$1"; has "$1-says" 'NOT CHECKED' "$(reason)"; has "$1-advice" 'Try once' "$(reason)"; has "$1-cause" "$2" "$(reason)"
  stop; lets_go "$1-again" 'NOT CHECKED'
}
changed() { fresh; echo b >"$p/src/a.ts"; }
changed; answers p 2 'usage: scripts/mirror.sh'; unchecked other-exit 'usage: scripts/mirror.sh'
expect second-try-runs 2 "$(runs)"; stop; lets_go third 'NOT CHECKED'; expect third-runs 2 "$(runs)"
green p; echo c >"$p/src/a.ts"; stop; silent recovers
answers p 2 'usage'; echo d >"$p/src/a.ts"; stop; blocks unchecked-after-a-green
changed; answers p 0 ''; unchecked silent-exit 'said nothing'
changed; answers p 0 "$READY"; unchecked green-without-last-line 'PASS js-ready'
changed; answers p 0 $'PASS words 1s\n'"$LEFT_OUT"; unchecked older-mirror-with-last-line 'an older version'
changed; answers p 1 'Segmentation fault'; unchecked exit-1-without-step 'Segmentation fault'
changed; answers p 137 $'PASS words 1s\nFAIL vue-tsc 1s'; unchecked killed 'FAIL vue-tsc'
for step in changed-files php-ready js-ready; do changed; red p "$step" 'no tool'; unchecked "step-$step" 'no tool'; done
changed; touch "$FAKE/hang"; export STOP_CHECK_LIMIT=1; unchecked timeout 'time limit'
changed; touch "$FAKE/hang" "$FAKE/deaf"; STOP_CHECK_GRACE=1 stop; blocks deaf-to-term
changed; touch "$FAKE/hang"; side; edit "$work/side/src/a.ts" b
stop; blocks two-share-the-limit; has two-share-the-limit-cause 'No time left' "$(reason)"; expect two-share-the-limit-one-run true "$([ "$(runs)" -le 1 ] && echo true)"
unset STOP_CHECK_LIMIT
changed; rm "$p/scripts/mirror.sh"; unchecked missing-mirror 'No such file'
changed; printf '#!/bin/sh\necho "PASS words 1s"\n' >"$p/scripts/mirror.sh"; unchecked old-mirror 'PASS words'

# The hook's own crash: once a block, then a word to the user, also without jq.
mkdir "$work/bin"
for tool in bash cat git grep sed dirname basename date mkdir mktemp rm sha1sum cut head tail awk sort timeout env touch; do ln -s "$(command -v "$tool")" "$work/bin/$tool"; done
ln -s "$(command -v jq)" "$work/bin/jq"
fresh; echo b >"$p/src/a.ts"; hook_path=$work/bin; stop; silent only-jq-is-missing-below; rm "$work/bin/jq"
fresh; echo b >"$p/src/a.ts"; stop; blocks no-jq; has no-jq-says 'NOT CHECKED' "$(reason)"
stop; lets_go no-jq-again 'NOT CHECKED'
hook PostToolUse; expect no-jq-edit '' "$out"; unset hook_path
changed; sed -i 's/^case $event in/if then\n&/' "$p/.claude/hooks/stop-check.sh"; stop; blocks syntax-error; stop; lets_go syntax-error-again 'NOT CHECKED'
changed; rm -rf "${p:?}/.git/honeycomb-stop"; echo x >"$p/.git/honeycomb-stop"
stop; blocks no-state-folder; stop '{"stop_hook_active":true}'; lets_go no-state-folder-again 'NOT CHECKED'

changed; chmod -R a-w "$p/.git/honeycomb-stop"; answers p 2 'usage'; stop; blocks read-only-state
stop '{"stop_hook_active":true}'; lets_go read-only-state-again 'NOT CHECKED'; chmod -R u+w "$p/.git/honeycomb-stop"

# Other checkouts: an edited worktree is judged beside the session's own, any red blocks.
fresh; side; red side; edit "$work/side/src/a.ts" b; stop; blocks side-edited; has side-named "$work/side" "$(reason)"
expect side-only 'side' "$(cut -d' ' -f1 "$FAKE/runs")"
edit "$p/docs/a.md" b; stop; blocks side-still-red
fresh; side; red side; edit "$work/side/src/a.ts" b; echo b >"$p/src/a.ts"; stop; blocks one-of-two-red; expect both-run 2 "$(runs)"
green side; edit "$work/side/src/a.ts" c; stop; silent both-green
fresh; side; red side; edit "$work/side/src/a.ts" b; git -C "$p" worktree remove --force "$work/side"; stop; silent removed-worktree
fresh; git init -q "$work/side"; red side; edit "$work/side/b.ts" b; stop; silent foreign-repository

exit $failed

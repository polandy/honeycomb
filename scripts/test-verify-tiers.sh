#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/verify-tiers.sh: the tier, the per-tree record and the skipped-stage list.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
root=$(pwd)

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$3', got '$2'"
    failed=1
  fi
}

check "default tier" "$(source scripts/verify-tiers.sh; verify_mode)" tiered
check "--full tier" "$(source scripts/verify-tiers.sh; verify_mode --full)" full
check "VERIFY_FULL tier" "$(VERIFY_FULL=1 bash -c 'source scripts/verify-tiers.sh; verify_mode')" full
check "other argument" "$(source scripts/verify-tiers.sh; verify_mode --other)" tiered

# A scratch repository: the record follows the working tree and the commit messages.
repo="$work/repo"
git init -q -b main "$repo"
git -C "$repo" config user.email t@example.com
git -C "$repo" config user.name t
echo one >"$repo/a"
git -C "$repo" add a
git -C "$repo" commit -q -m first
run() { (cd "$repo" && VERIFY_BASE=main bash -c "source '$root/scripts/verify-tiers.sh'; $1"); }

check "unrecorded tree" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
run 'verify_finish tiered 0 "$(verify_key)"'
check "recorded tree" "$(run 'verify_reuse tiered "$(verify_key)"')" "reused: this tree already passed verify (tiered); VERIFY_FORCE=1 runs it again"
check "tiered record skips no full run" "$(run 'verify_reuse full "$(verify_key)"; echo $?')" 1
check "VERIFY_FORCE" "$(VERIFY_FORCE=1 run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1

echo two >>"$repo/a"
check "edited tracked file" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
run 'verify_finish tiered 0 "$(verify_key)"'
echo new >"$repo/untracked"
check "new untracked file" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
rm "$repo/untracked"
check "tree back to a recorded one" "$(run 'verify_reuse tiered "$(verify_key)"' | cut -c1-6)" reused

# A full pass covers the tiered tier, and a commit message other than the recorded ones does not reuse.
run 'verify_finish full 0 "$(verify_key)"'
check "full record covers tiered" "$(run 'verify_reuse tiered "$(verify_key)"' | cut -c1-6)" reused
git -C "$repo" checkout -q -b feature
git -C "$repo" commit -q --allow-empty -m "feat: x"
check "new commit message" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1

# A red run is never recorded, and a tree that cannot be keyed is neither reused nor recorded.
git -C "$repo" commit -q --allow-empty -m "feat: y"
run 'verify_finish tiered 1 "$(verify_key)"'
check "red run not recorded" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
run 'verify_finish tiered 0 "$(verify_key)"'
check "green run recorded" "$(run 'verify_reuse tiered "$(verify_key)"' | cut -c1-6)" reused
check "green run recorded silently" "$(run 'verify_finish tiered 0 "$(verify_key)"')" ""
# The key is taken before the first step; a tree edited during the run was not what the later steps
# tested, so neither the edited tree nor the one the run started from is recorded.
git -C "$repo" commit -q --allow-empty -m "feat: z"
key=$(run 'verify_key')
echo three >>"$repo/a"
check "edit during the run is named" "$(run "verify_finish tiered 0 $key")" "not recorded: the tree changed during the run"
check "tree edited during the run" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
sed -i '$d' "$repo/a"
check "tree the run started from" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
check "no key, no record" "$(run 'verify_finish tiered 0 ""; echo $?; ls -A "$(verify_record_dir)" | grep -c "^\.tiered$"')" "0
0"
key_line=$(grep -n -m1 '^key=$(verify_key)' scripts/verify.sh | cut -d: -f1)
first_step=$(grep -n -m1 '^step ' scripts/verify.sh | cut -d: -f1)
check "verify.sh keys the tree before the first step" "$([ -n "$key_line" ] && [ "$key_line" -lt "$first_step" ] && echo yes)" yes
check "verify.sh records the key it started from" "$(grep -c '^verify_finish "$mode" "$failed" "$key"$' scripts/verify.sh)" 1
# A moved base changes which tests --changed picks, so the record does not outlive it.
git -C "$repo" branch -f main "$(git -C "$repo" commit-tree -m moved -p main "$(git -C "$repo" rev-parse 'main^{tree}')")"
check "moved base" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
# With a split index git deletes expired shared index files, the live one of the checkout too.
git -C "$repo" config core.splitIndex true
git -C "$repo" config splitIndex.sharedIndexExpire now
git -C "$repo" update-index --split-index
shared=$(cd "$repo/.git" && ls sharedindex.*)
check "a split index is live" "${shared%%.*}" sharedindex
echo four >>"$repo/a"
check "a split index can be keyed" "$(run 'verify_key >/dev/null; echo $?')" 0
check "the key keeps the shared index" "$(cd "$repo/.git" && ls sharedindex.* 2>&1)" "$shared"
check "the checkout stays readable" "$(git -C "$repo" status --porcelain --untracked-files=no 2>&1)" " M a"
nogit="$work/nogit"
mkdir "$nogit"
check "unkeyable tree: no reuse" "$(cd "$nogit" && bash -c "source '$root/scripts/verify-tiers.sh'; verify_reuse tiered \"\$(verify_key)\" 2>/dev/null; echo \$?")" 1
check "unkeyable tree: no record" "$(cd "$nogit" && bash -c "source '$root/scripts/verify-tiers.sh'; verify_finish tiered 0 \"\$(verify_key)\" 2>/dev/null; echo \$?; ls -A")" "0"

# The eslint step: a faked npx records what it is asked to lint and fails on a file holding LINT_ERROR.
lint="$work/lint"
mkdir "$work/bin"
cat >"$work/bin/npx" <<'NPX'
#!/usr/bin/env bash
printf '%s\n' "$@" >"$NPX_LOG"
files=0
for arg in "$@"; do
  [ -f "$arg" ] || continue
  files=1
  grep -q LINT_ERROR "$arg" && { echo "lint error in $arg"; exit 1; }
done
[ "$files" -eq 1 ] || ! grep -rq LINT_ERROR src tests || { echo "lint error somewhere"; exit 1; }
NPX
chmod +x "$work/bin/npx"
git init -q -b main "$lint"
git -C "$lint" config user.email t@example.com
git -C "$lint" config user.name t
mkdir -p "$lint/src" "$lint/tests/e2e" "$lint/docs/dev/mockup" "$lint/scripts/eslint-rules" "$lint/appinfo"
for file in src/store.ts src/View.vue src/data.json tests/helper.ts .gitignore eslint.config.mjs eslint-suppressions.json scripts/eslint-rules/rule.mjs tsconfig.json package.json package-lock.json appinfo/info.xml docs/dev/lint-rules.md docs/dev/mockup/app.js docs/notes.md; do
  echo one >"$lint/$file"
done
# A test file is a module, so its names stay its own.
test_code="import { test } from 'vitest'"
for file in tests/changed.test.ts tests/unchanged.test.ts tests/gone.test.ts tests/e2e/Größe.spec.ts; do
  echo "$test_code" >"$lint/$file"
done
cp scripts/ci-changes.sh "$lint/scripts/"
printf '#!/bin/sh\necho ran\n' >"$lint/scripts/gate-tests.sh"
chmod +x "$lint/scripts/gate-tests.sh"
git -C "$lint" add -A
git -C "$lint" commit -q -m "chore: base"
# Runs the step in tier $1 against base $2 and prints its result lines, the exit code and the linted paths.
lint_run() {
  local base=${2:-main}
  rm -f "$work/npx.log"
  (cd "$lint" && PATH="$work/bin:$PATH" NPX_LOG="$work/npx.log" VERIFY_CLOCK="echo 0" VERIFY_BASE=$base bash -c "
    source '$root/scripts/verify-steps.sh'
    source '$root/scripts/verify-tiers.sh'
    eslint_step $1
    parallel_wait
    verify_total
    echo exit \$failed")
  if [ -f "$work/npx.log" ]; then
    echo "linted: $(sed '1,/^--cache-location$/d' "$work/npx.log" | sed '1d;/^--$/d' | paste -sd' ')"
  else
    echo "npx not run"
  fi
}
lint_reset() {
  git -C "$lint" reset -q --hard
  git -C "$lint" clean -qfd
}
lint_all="ok   eslint (all files) (0s)
total 0s
exit 0
linted: "
lint_skipped="skipped (CI runs them): eslint (no changed file to lint)
total 0s
exit 0
npx not run"

check "nothing changed: skipped, not passed" "$(lint_run tiered)" "$lint_skipped"
check "--full lints everything" "$(lint_run full)" "$lint_all"
echo two >>"$lint/tests/changed.test.ts"
check "only the changed test file is linted" "$(lint_run tiered)" "ok   eslint (changed test files: 1) (0s)
total 0s
exit 0
linted: tests/changed.test.ts"
check "--full lints everything beside a changed file" "$(lint_run full)" "$lint_all"
echo "$test_code" >"$lint/tests/untracked.test.ts"
echo two >>"$lint/tests/e2e/Größe.spec.ts"
rm "$lint/tests/gone.test.ts"
check "untracked and non-ASCII test files are linted, a deleted one is not" "$(lint_run tiered)" "ok   eslint (changed test files: 3) (0s)
total 0s
exit 0
linted: tests/changed.test.ts tests/e2e/Größe.spec.ts tests/untracked.test.ts"
lint_reset

git -C "$lint" checkout -q -b feature
echo two >>"$lint/tests/changed.test.ts"
git -C "$lint" commit -qa -m "feat: x"
check "a committed change is linted" "$(lint_run tiered | tail -n 1)" "linted: tests/changed.test.ts"
echo LINT_ERROR >>"$lint/tests/unchanged.test.ts"
check "an eslint error in a changed file makes the run red" "$(lint_run tiered)" "FAIL eslint (changed test files: 2) (0s)
lint error in tests/unchanged.test.ts
total 0s
exit 1
linted: tests/changed.test.ts tests/unchanged.test.ts"
check "an eslint error makes the full run red" "$(lint_run full | grep -E '^(FAIL|exit)')" "FAIL eslint (all files) (0s)
exit 1"
lint_reset
check "an unknown base lints everything" "$(lint_run tiered no-such-ref 2>/dev/null)" "$lint_all"
git -C "$lint" checkout -q main

for input in .gitignore eslint.config.mjs eslint-suppressions.json scripts/eslint-rules/rule.mjs tsconfig.json package.json package-lock.json appinfo/info.xml docs/dev/lint-rules.md; do
  echo two >>"$lint/$input"
  check "changed $input lints everything" "$(lint_run tiered)" "$lint_all"
  lint_reset
done
echo new >"$lint/tsconfig.build.json"
check "a new tsconfig lints everything" "$(lint_run tiered)" "$lint_all"
lint_reset
git -C "$lint" mv scripts/eslint-rules/rule.mjs docs/rule.txt
check "a rule moved away lints everything" "$(lint_run tiered)" "$lint_all"
lint_reset

# A type-aware rule can turn an unchanged file red, so only a test file nothing else can see is linted alone.
for shared in src/store.ts src/View.vue src/data.json tests/helper.ts; do
  echo two >>"$lint/$shared"
  echo two >>"$lint/tests/changed.test.ts"
  check "changed $shared lints everything" "$(lint_run tiered)" "$lint_all"
  lint_reset
  rm "$lint/$shared"
  check "deleted $shared lints everything" "$(lint_run tiered)" "$lint_all"
  lint_reset
done
for new in src/new.ts src/New.vue src/new.d.ts tests/new.setup.ts tests/new.mjs tests/test.ts; do
  echo "$test_code" >"$lint/$new"
  check "new $new lints everything" "$(lint_run tiered)" "$lint_all"
  lint_reset
done
echo LINT_ERROR >>"$lint/tests/helper.ts"
git -C "$lint" commit -qam "chore: a file only the change breaks"
echo two >>"$lint/src/store.ts"
check "an error in an unchanged file makes the run red" "$(lint_run tiered | grep -E '^(FAIL|lint|exit)')" "FAIL eslint (all files) (0s)
lint error somewhere
exit 1
linted: "
git -C "$lint" reset -q --hard HEAD~1
for import in "'./changed.test.ts'" "'../tests/changed.test'" '"./changed.test.js"'; do
  echo "import { x } from $import" >"$lint/tests/helper.ts"
  git -C "$lint" commit -qam "chore: import a test file"
  echo two >>"$lint/tests/changed.test.ts"
  check "a changed test file imported as $import lints everything" "$(lint_run tiered)" "$lint_all"
  rm "$lint/tests/changed.test.ts"
  check "a deleted test file imported as $import lints everything" "$(lint_run tiered)" "$lint_all"
  git -C "$lint" reset -q --hard HEAD~1
done
echo "import './new.test.ts'" >"$lint/tests/other.test.ts"
echo "$test_code" >"$lint/tests/new.test.ts"
check "an untracked test file another one imports lints everything" "$(lint_run tiered)" "$lint_all"
lint_reset
for global in 'declare global { interface Window { x: number } }' "declare module 'vue' {}" '/// <reference types="node" />'; do
  echo "$global" >>"$lint/tests/changed.test.ts"
  check "a test file with $global lints everything" "$(lint_run tiered)" "$lint_all"
  git -C "$lint" commit -qam "chore: global type"
  echo "$test_code" >"$lint/tests/changed.test.ts"
  check "a test file that drops $global lints everything" "$(lint_run tiered)" "$lint_all"
  git -C "$lint" reset -q --hard HEAD~1
done
echo 'interface Window { x: number }' >"$lint/tests/changed.test.ts"
check "a test file that is no module lints everything" "$(lint_run tiered)" "$lint_all"
lint_reset
echo two >>"$lint/docs/dev/mockup/app.js"
echo two >>"$lint/docs/notes.md"
check "files eslint ignores do not count" "$(lint_run tiered)" "$lint_skipped"
lint_reset
# Git prints these names in quotes, so their type and folder cannot be read from the list.
for name in 'a"b' 'a\b' $'a\tb'; do
  echo "$test_code" >"$lint/docs/dev/$name.test.ts"
  check "an untracked $name.test.ts lints everything" "$(lint_run tiered)" "$lint_all"
  git -C "$lint" add -A
  check "a tracked $name.test.ts lints everything" "$(lint_run tiered)" "$lint_all"
  lint_reset
done
# Git prints a byte that is not UTF-8 as it is, and in a UTF-8 locale grep reads such a path as binary.
printf '%s\n' "$test_code" LINT_ERROR >"$lint/docs/dev/"$'LICENSE-\xff.test.ts'
check "a name with a non-UTF-8 byte is linted" "$(LC_ALL=C.UTF-8 lint_run tiered)" "FAIL eslint (changed test files: 1) (0s)
lint error in docs/dev/"$'LICENSE-\xff.test.ts'"
total 0s
exit 1
linted: docs/dev/"$'LICENSE-\xff.test.ts'
echo two >>"$lint/tests/changed.test.ts"
check "a name with a non-UTF-8 byte hides no other file" "$(LC_ALL=C.UTF-8 lint_run tiered | tail -n 1)" "linted: docs/dev/"$'LICENSE-\xff.test.ts'" tests/changed.test.ts"
lint_reset
mkdir "$lint/docs/dev/"$'a\xffb'
echo new >"$lint/docs/dev/"$'a\xffb/tsconfig.json'
check "a tsconfig in a folder with a non-UTF-8 byte lints everything" "$(LC_ALL=C.UTF-8 lint_run tiered)" "$lint_all"
lint_reset
mkdir "$lint/docs/dev/mockup/"$'a\xffb'
echo new >"$lint/docs/dev/mockup/"$'a\xffb/app.js'
check "the mockup stays ignored with a non-UTF-8 byte" "$(LC_ALL=C.UTF-8 lint_run tiered)" "$lint_skipped"
lint_reset

# Runs the gate tests step in tier $1 against base $2 and prints its result line.
gate_run() {
  (cd "$lint" && VERIFY_CLOCK="echo 0" VERIFY_BASE=${2:-main} bash -c "
    set -o pipefail
    source '$root/scripts/verify-steps.sh'
    source '$root/scripts/verify-tiers.sh'
    gate_tests_step $1
    verify_total" | head -n 1)
}
gate_ok="ok   gate tests (0s)"
echo two >>"$lint/src/store.ts"
check "gate tests are skipped without a script change" "$(gate_run tiered)" "skipped (CI runs them): gate tests"
check "--full runs the gate tests" "$(gate_run full)" "$gate_ok"
check "an unknown base runs the gate tests" "$(gate_run tiered no-such-ref 2>/dev/null)" "$gate_ok"
echo new >"$lint/scripts/new.sh"
check "an untracked script runs the gate tests" "$(gate_run tiered)" "$gate_ok"
lint_reset
# In a UTF-8 locale bash 5.2 reads a path ending in a cut-off character together with the next line; red there only.
echo new >"$lint/docs/dev/"$'LICENSE-\xe2'
echo new >"$lint/scripts/new.sh"
check "a cut-off character hides no script from the gate tests" "$(LC_ALL=C.UTF-8 gate_run tiered)" "$gate_ok"
lint_reset
# Red on any bash: the stub names a script change only when it reads the paths as bytes.
printf '#!/bin/sh\n[ "$LC_ALL" = C ] && echo scripts=true || echo scripts=false\n' >"$lint/scripts/ci-changes.sh"
check "ci-changes.sh reads the paths as bytes" "$(LC_ALL=C.UTF-8 gate_run tiered)" "$gate_ok"
lint_reset

check "verify.sh runs the gate tests step for its tier" "$(grep -c '^gate_tests_step "$mode"$' scripts/verify.sh)" 1
check "verify.sh runs the eslint step for its tier" "$(grep -c '^eslint_step "$mode"$' scripts/verify.sh)" 1
check "verify.sh has no other eslint run" "$(grep -c 'npx eslint' scripts/verify.sh)" 0
check "eslint.config.mjs still ignores the mockup" "$(grep -c "ignores: \[.*'docs/dev/mockup/\*\*'" eslint.config.mjs)" 1

# Skipped stages are named at the end of the run.
skipped_got=$(VERIFY_CLOCK="echo 0" bash -c 'source scripts/verify-steps.sh; skip "phpunit db"; skip "e2e oldest"; verify_total')
check "skipped list" "$skipped_got" "skipped (CI runs them): phpunit db, e2e oldest
total 0s"
check "no skipped line" "$(VERIFY_CLOCK='echo 0' bash -c 'source scripts/verify-steps.sh; verify_total')" "total 0s"

# Two worktrees take different slots by default, and one worktree always the same.
slot_of() { (cd "$1" && env -u HONEYCOMB_E2E_LOCK bash -c "source '$root/scripts/verify-steps.sh'; e2e_lock_path"); }
mkdir "$work/w1" "$work/w2"
a=$(slot_of "$work/w1") b=$(slot_of "$work/w2") c=$(slot_of "$work/w1")
check "same worktree, same slot" "$a" "$c"
if [ "$a" = "$b" ]; then
  echo "FAIL two worktrees must not share an e2e slot: $a"
  failed=1
fi
check "HONEYCOMB_E2E_LOCK wins" "$(HONEYCOMB_E2E_LOCK=/x bash -c 'source scripts/verify-steps.sh; e2e_lock_path')" /x
# The ports lock is one per host: it keeps two worktrees from choosing the same still-silent port.
check "ports lock is host-wide" "$(cd "$work/w1" && env -u HONEYCOMB_E2E_PORTS_LOCK bash -c "source '$root/scripts/verify-steps.sh'; e2e_ports_lock_path")" /tmp/honeycomb-e2e-ports.lock
check "HONEYCOMB_E2E_PORTS_LOCK wins" "$(HONEYCOMB_E2E_PORTS_LOCK=/y bash -c 'source scripts/verify-steps.sh; e2e_ports_lock_path')" /y

exit $failed

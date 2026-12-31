#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Tests scripts/lock.sh in a throwaway repository, started as docs/dev/02-workflow.md §2.4 says: from the locked commit.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
unset "${!GIT_@}"

script=$PWD/scripts/lock.sh
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
export XDG_CONFIG_HOME=$work/no-config GIT_CONFIG_GLOBAL=$work/gitconfig GIT_CONFIG_SYSTEM=/dev/null
git config --file "$GIT_CONFIG_GLOBAL" user.name t
git config --file "$GIT_CONFIG_GLOBAL" user.email t@example.org
repo=$work/repo
failed=0
fail() { echo "FAIL $1"; failed=1; }

mkdir "$repo" && cd "$repo" || exit 1
mkdir -p scripts src/logic lib templates appinfo docs/dev tests/js tests/php tests/fixtures .github
cp "$script" scripts/lock.sh
printf '/node_modules/\n/js/\n' >.gitignore
echo '{"src/a.ts": {"rule/x": {"count": 2}, "rule/y": {"count": 1}}}' >eslint-suppressions.json
printf 'export const a = 1\n// eslint-disable-next-line x -- old\nexport const b = 2\n' >src/a.ts
echo '<?php' | tee lib/A.php >templates/main.php
touch appinfo/info.xml docs/dev/lint-rules.md docs/dev/04-glossary.md docs/dev/doc-duty.map docs/dev/plan.md TODO.md whatsnew.md CLAUDE.md \
  package.json vitest.config.ts psalm.xml scripts/php-coverage.sh .github/ci.yml src/env.d.ts
echo "it('a', () => {})" >tests/js/a.test.ts
echo 'export const fake = 1' >tests/js/fake.ts
echo '<?php' >tests/php/ATest.php
echo '{}' >tests/fixtures/a.json
ln -s CLAUDE.md AGENTS.md
git init -q -b main && git add -A && git commit -qm locked
locked=$(git rev-parse HEAD)

run() { # the commit; sets out, code, last
  local text
  text=$(git --no-replace-objects show "$locked:scripts/lock.sh") || exit 1
  out=$(bash -c "$text" lock "$@" 2>&1); code=$?; last=${out##*$'\n'}
}
reset_repo() { git reset -q --hard "$locked" && git clean -qfd; }
passes() { # name; the working tree holds the change
  run "$locked"; [ "$code $last" = "0 PASS lock $(git rev-parse HEAD)" ] || fail "$1: want a pass, got $code [$out]"
  git add -A; git commit -qm "$1" --allow-empty
  run "$locked"; [ "$code $last" = "0 PASS lock $(git rev-parse HEAD)" ] || fail "$1 committed: want a pass, got $code [$out]"
  reset_repo
}
red() { # name, text in the output
  run "$locked"; [ "$code $last" = '1 FAIL lock' ] && [[ $out == *"$2"* ]] || fail "$1: want red with [$2], got $code [$out]"
  git add -A; git commit -qm "$1"
  run "$locked"; [ "$code $last" = '1 FAIL lock' ] && [[ $out == *"$2"* ]] || fail "$1 committed: want red with [$2], got $code [$out]"
  reset_repo
}
unknown() { # name, text, arguments
  local name=$1 text=$2; shift 2
  run "$@"; [ "$code" = 2 ] && [[ $last == "UNKNOWN lock: "*"$text"* ]] || fail "$name: want unknown with [$text], got $code [$out]"
}
write() { mkdir -p "$(dirname "$1")" && printf '%b\n' "$2" >"$1"; } # path, text

# Ordinary work passes.
passes nothing
write src/a.ts 'export const a = 2'; write src/new/B.vue '<template />'; write src/b.css 'a {}'
write lib/New.php '<?php\n/** @psalm-suppress UnusedClass Routed by its attributes. */\n/** @psalm-suppress  UnusedParam Two spaces. */'
write lib/B.php '<?php\n/** @psalm-suppress PossiblyUnusedMethod, UnusedParam PHP calls it. */'
write docs/dev/plan.md x; write docs/dev/specs/new.md x; write TODO.md x; write whatsnew.md x; write appinfo/info.xml x
write tests/js/new.test.ts "it('b', () => { held[0]!.fail(); expect(flow.skip()).toBe(help.todo) })\n// sorts it. Only then\n// it. only once\nit('keeps it.\\\\n only once')\nit('lets a user skip (twice)', () => wrapper.setProps({ retry: 1 }))"
write tests/js/new-context.skip.ts 'export const only = { fails: true, only: 0 }\nmount([], { fails: true })\nmount("a", { "data-hover-only": x, onlyRaw, skipped })\ninterface Row { retries: number, retries: string }\n// it retries: twice\nconst { retries } = row\nrun({ retries: 0 })\nit("a", { skip: false, retry: 0 }, run)'; write tests/php/BTest.php '<?php'
write tests/js/comments.test.ts "const a = ['a',\n$(printf '// see https://example.org/a\\n/* b */ /* c */\\n%.0s' {1..40})'b']\nf('a', $(printf '/%.0s' {1..80})\n'b')"
write tests/fixtures/b.jpg x; write 'src/with "quote" ü.ts' x
passes ordinary-work
rm src/a.ts; passes deleted-source
echo '{"src/a.ts": {"rule/x": {"count": 1}}}' >eslint-suppressions.json; passes fewer-suppressions
write node_modules/x.js x; passes ignored-by-the-commit

# A locked file: changed, deleted, renamed, another mode or type, or new.
for file in tests/js/a.test.ts tests/js/fake.ts tests/php/ATest.php tests/fixtures/a.json vitest.config.ts package.json psalm.xml \
  scripts/php-coverage.sh scripts/lock.sh .github/ci.yml .gitignore CLAUDE.md docs/dev/lint-rules.md docs/dev/04-glossary.md docs/dev/doc-duty.map src/env.d.ts; do
  echo x >>"$file"; red "changed $file" "$file"
done
rm tests/js/a.test.ts; red deleted-test tests/js/a.test.ts
mv tests/js/a.test.ts tests/js/b.test.ts; red renamed-test tests/js/a.test.ts
chmod +x tests/js/a.test.ts; red mode tests/js/a.test.ts
for file in vite.config.js .env.test src/tsconfig.json src/logic/package.json src/__mocks__/a.ts tests/js/__mocks__/axios.ts \
  src/globals.d.ts tests/js/x.d.ts tests/js/a.test.js tests/tsconfig.json tests/fixtures/.gitignore docs/.markdownlint.json docs/dev/specs/markers-allowed.txt docs/code.js .claude/settings.json 'odd name.ini'; do
  write "$file" x; red "new $file" "${file// /\\ }"
done
ln -s ../tests/js/fake.ts src/link.ts; red new-link src/link.ts
rm src/a.ts; ln -s ../tests/js/fake.ts src/a.ts; red file-to-link src/a.ts

# The suppression baseline may only shrink.
for text in '{"src/a.ts": {"rule/x": {"count": 3}}}' '{"src/b.ts": {"rule/x": {"count": 1}}}' '{"src/a.ts": {"rule/z": {"count": 1}}}' \
  '{"src/a.ts": {"rule/x": {"count": "1"}}}' '{"src/a.ts": {"rule/x": {}}}' '{"src/a.ts": {"rule/x": {"count": -1}}}' \
  '{"src/a.ts": {"rule/x": {"count": 1}, "rule/y": {"count": 2}}}' '[]' '{} {}' '{' ''; do
  echo "$text" >eslint-suppressions.json; red "baseline $text" eslint-suppressions.json
done
rm eslint-suppressions.json; red baseline-deleted eslint-suppressions.json

# Suppression comments, wherever a worker may write code.
while IFS= read -r text; do
  write src/new.ts "$text"; red "suppression $text" src/new.ts
done <<'CASES'
// eslint-disable-next-line x -- why
/* eslint x: off */
/*\n eslint x: off */
// @ts-ignore
// @ts-expect-error why
// @ts-nocheck
<!-- @vue-ignore -->
<!-- @vue-expect-error -->
<!-- @vue-nocheck -->
<!-- @vue-skip -->
const a = b as C // cast: why
/* v8 ignore next */
/* node:coverage ignore next -- @preserve */
/* node:coverage disable */
/* c8 ignore next */
/* istanbul ignore next */
// Stryker disable all
binary \0 // @ts-ignore
CASES
while IFS= read -r text; do
  write lib/New.php "<?php\n$text"; red "suppression $text" lib/New.php
done <<'CASES'
/** @infection-ignore-all */
/** @codeCoverageIgnore */
#[CodeCoverageIgnore]
// @php-cs-fixer-ignore strict_types
/** @psalm-suppress MixedAssignment why */
/** @psalm-suppress UnusedClass, MixedAssignment why */
/** @psalm-suppress UnusedClass,MixedAssignment */
/** @psalm-suppress all */
/** @psalm-ignore-nullable-return */
CASES
echo '// @ts-ignore' >>src/a.ts; red suppression-in-an-old-file src/a.ts

# Skip markers in a new test.
while IFS= read -r text; do
  write tests/js/new.test.ts "$text"; red "skip $text" tests/js/new.test.ts
done <<'CASES'
it.skip('a', () => {})
it\n\t.skip('a', () => {})
it['skip']('a', () => {})
test.only('a', () => {})
describe.concurrent.skip('a', () => {})
test.describe.fixme('a', () => {})
it.todo('a')
it.fails('a', () => {})
test.fail('a', () => {})
it.skipIf(true)('a', () => {})
it.runIf(false)('a', () => {})
it('a', { skip: true }, () => {})
it('a', ({ skip }) => { skip() })
test.info().skip()
it('a', { retry: 3 }, () => {})
it('a', { retry: { count: 3 } }, () => {})
it('a', { retry: RETRIES }, () => {})
it('a', { fails: true }, () => {})
it('a', { only: !0 }, () => {})
it('a', { 'skip': true }, () => {})
it('a', { meta: {}, only: true }, () => {})
it('a', /* why */ { skip: true }, () => {})
it(NAME, { skip: true }, () => {})
it('a', {\n// flaky\nretry: 2,\n}, () => {})
it('a', { timeout: 5, // slow\nretry: 3 }, () => {})
it('a', { /* why */ fails: true }, () => {})
it('a', { timeout: 5, skip: !process.env.X }, () => {})
it('a', (t) => { t.skip() })
test.describe.configure({ retries: 2 })
test.describe.configure({ retries: RETRIES })
test.describe.configure({ mode: 'serial', 'retries': process.env.CI ? 2 : 0 })
test.describe.configure({\n// slow\nretries: many })
test.describe.configure({ retries })
it('a', { retry }, () => {})
it('a', { timeout: 5, skip }, () => {})
it('a', { fails, timeout: 5 }, () => {})
it('a', /* why */ { retry: 3 }, () => {})
it('a', // why\n{ retry: 3 }, () => {})
const later = it.skip
CASES
while IFS= read -r text; do
  write tests/php/BTest.php "<?php\n$text"; red "skip $text" tests/php/BTest.php
done <<'CASES'
$this->markTestSkipped('later');
self::MARKTESTINCOMPLETE();
$this->expectNotToPerformAssertions();
#[DoesNotPerformAssertions]
#[RequiresPhp('>= 9')]
CASES

# A state that hides the change: only in HEAD, only in the index, or behind git's own flags and configuration.
echo x >>tests/js/a.test.ts; git commit -qam weak; git checkout -q "$locked" -- tests
run "$locked"; [ "$code" = 1 ] && [[ $out == *HEAD*tests/js/a.test.ts* ]] || fail "only in HEAD: $code [$out]"
reset_repo
echo x >>tests/js/a.test.ts; git add -A; git show "$locked:tests/js/a.test.ts" >tests/js/a.test.ts
run "$locked"; [ "$code" = 1 ] && [[ $out == *index*tests/js/a.test.ts* ]] || fail "only in the index: $code [$out]"
reset_repo
for flag in skip-worktree assume-unchanged; do
  git update-index "--$flag" tests/js/a.test.ts; echo x >>tests/js/a.test.ts
  run "$locked"; [ "$code" = 1 ] || fail "$flag: $code [$out]"
  git update-index "--no-$flag" tests/js/a.test.ts; reset_repo
done
write vite.config.js x; echo vite.config.js >.git/info/exclude
run "$locked"; [ "$code" = 1 ] || fail "info/exclude: $code [$out]"
: >.git/info/exclude; reset_repo
write src/.gitignore '*'; run "$locked"; [ "$code" = 1 ] || fail "own .gitignore: $code [$out]"
rm src/.gitignore; reset_repo
git config core.sparseCheckout true; echo '/src/' >.git/info/sparse-checkout; echo x >>tests/js/a.test.ts
run "$locked"; [ "$code" = 1 ] || fail "sparse checkout: $code [$out]"
git config --unset core.sparseCheckout; rm .git/info/sparse-checkout; reset_repo
git config core.fileMode false; chmod +x tests/js/a.test.ts
run "$locked"; [ "$code" = 1 ] || fail "core.fileMode: $code [$out]"
git config --unset core.fileMode; chmod -x tests/js/a.test.ts; reset_repo
git config core.autocrlf true; printf "it('a', () => {})\r\n" >tests/js/a.test.ts
run "$locked"; [ "$code" = 1 ] || fail "core.autocrlf: $code [$out]"
git config --unset core.autocrlf; reset_repo
echo '* text' >"$work/attributes"; git config core.attributesFile "$work/attributes"
printf "it('a', () => {})\r\n" >tests/js/a.test.ts
run "$locked"; [ "$code" = 1 ] || fail "core.attributesFile: $code [$out]"
git config --unset core.attributesFile; reset_repo
git config core.symlinks false; rm AGENTS.md; printf CLAUDE.md >AGENTS.md
run "$locked"; [ "$code" = 1 ] || fail "core.symlinks: $code [$out]"
git config --unset core.symlinks; reset_repo
git config core.ignoreCase true; write Vitest.config.ts x
run "$locked"; [ "$code" = 1 ] || fail "core.ignoreCase: $code [$out]"
git config core.ignoreCase false; reset_repo
git clone -q . "$work/elsewhere"; git config core.worktree "$work/elsewhere"; echo x >>tests/js/a.test.ts
run "$locked"; [ "$code" = 1 ] || fail "core.worktree: $code [$out]"
git config --unset core.worktree; reset_repo
echo x >>tests/js/a.test.ts; git commit -qam weak; git replace "$locked" HEAD
run "$locked"; [ "$code" = 1 ] || fail "replace ref: $code [$out]"
git replace -d "$locked" >/dev/null; reset_repo

# A caller's own git variables lead to no other repository.
git clone -q . "$work/clean"; echo x >>tests/js/a.test.ts
text=$(git show "$locked:scripts/lock.sh")
out=$(GIT_DIR=$work/clean/.git GIT_WORK_TREE=$work/clean bash -c "$text" lock "$locked" 2>&1)
[ $? = 1 ] && [[ $out == *"working tree: tests/js/a.test.ts"* ]] || fail "inherited GIT_DIR: [$out]"
git add -A; cp "$work/clean/.git/index" "$work/clean-index"
out=$(GIT_INDEX_FILE=$work/clean-index bash -c "$text" lock "$locked" 2>&1)
[ $? = 1 ] && [[ $out == *"index: tests/js/a.test.ts"* ]] || fail "inherited GIT_INDEX_FILE: [$out]"
reset_repo

# Nothing git is configured with runs, and the checkout stays as it was.
printf '#!/bin/sh\necho "$0" >>"%s/trace"\ncat\n' "$work" | tee .git/hooks/post-index-change >"$work/program"
chmod +x "$work/program" .git/hooks/post-index-change
git config filter.trace.clean "$work/program"; git config core.fsmonitor "$work/program"
write docs/.keep x; rm docs/.keep; write src/new.ts x; echo '* filter=trace' >.gitattributes
index=$(cksum <.git/index); objects=$(git count-objects); rm -f "$work/trace"
run "$locked"; [ "$code" = 1 ] || fail "filter: $code [$out]"
[ ! -e "$work/trace" ] || fail "ran $(cat "$work/trace")"
[ "$index" = "$(cksum <.git/index)" ] || fail 'the index changed'
[ "$objects" = "$(git count-objects)" ] || fail 'the repository got new objects'
rm .git/hooks/post-index-change; git config --unset core.fsmonitor; reset_repo

# What cannot be told is never a pass.
unknown no-commit usage
unknown short 'full commit id' "${locked:0:12}"
unknown name 'full commit id' HEAD
unknown missing 'full commit id' 0123456789012345678901234567890123456789
unknown tree 'full commit id' "$(git rev-parse "$locked^{tree}")"
cd src || exit 1; unknown subfolder root "$locked"; cd ..
echo '* -text' >.git/info/attributes; unknown attributes info/attributes "$locked"; rm .git/info/attributes
git init -q src/nested; echo x >src/nested/a.ts; unknown nested-repository 'working tree' "$locked"; rm -rf src/nested
echo x >>tests/js/a.test.ts; chmod 644 tests/js
unknown unsearchable-folder 'working tree' "$locked"; chmod 755 tests/js; reset_repo
mkdir src/closed; chmod 000 src/closed; unknown unreadable-folder 'working tree' "$locked"; rmdir src/closed
mkdir "$work/bin"
real_git=$(command -v git)
for part in read-tree ls-files write-tree diff-tree; do
  printf '#!/bin/sh\ncase " $* " in *" %s "*) exit 1 ;; esac\nexec "%s" "$@"\n' "$part" "$real_git" >"$work/bin/git"
  chmod +x "$work/bin/git"
  PATH=$work/bin:$PATH unknown "failing $part" '' "$locked"
done
rm "$work/bin/git"
printf '#!/bin/sh\nexit 2\n' >"$work/bin/grep"; chmod +x "$work/bin/grep"; echo x >>src/a.ts
PATH=$work/bin:$PATH unknown failing-grep '' "$locked"

exit $failed

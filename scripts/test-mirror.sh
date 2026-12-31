#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Tests scripts/mirror.sh with fake step commands on PATH.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
mkdir "$work/bin"
cat >"$work/bin/step-ok" <<'FAKE'
#!/bin/sh
echo "$1" >>"$MIRROR_TEST_RAN"
FAKE
cat >"$work/bin/step-bad" <<'FAKE'
#!/bin/sh
echo "$1" >>"$MIRROR_TEST_RAN"
i=1
while [ "$i" -le 60 ]; do echo "noise $i"; i=$((i + 1)); done
exit 3
FAKE
chmod +x "$work/bin/step-ok" "$work/bin/step-bad"
cat >"$work/steps" <<'LIST'
both|alpha|step-ok alpha
full|slow|step-ok slow
both|beta|step-ok beta
fast|quick|step-ok quick
both|gamma|step-ok gamma
LIST
sed 's/^both|beta|step-ok/both|beta|step-bad/' "$work/steps" >"$work/steps-bad"

export PATH="$work/bin:$PATH" MIRROR_TEST_RAN="$work/ran"
failed=0
check() {
  if ! "$@"; then failed=1; fi
}
expect() { # name, want, got
  [ "$2" = "$3" ] || { echo "FAIL $1: want [$2] got [$3]"; failed=1; }
}
run() { # steps file, args...; sets out, code, ran
  local steps=$1
  shift
  : >"$work/ran"
  out=$(MIRROR_BASE=HEAD MIRROR_STEPS=$steps scripts/mirror.sh "$@" 2>&1)
  code=$?
  ran=$(tr '\n' ' ' <"$work/ran")
}
shape() { sed -E 's/ [0-9]+s$/ Ns/' <<<"$out"; }

run "$work/steps"
expect all-pass-exit 0 "$code"
expect all-pass-lines $'PASS alpha Ns\nPASS slow Ns\nPASS beta Ns\nPASS gamma Ns' "$(shape)"

run "$work/steps" --fast
expect fast-exit 0 "$code"
expect fast-lines $'PASS alpha Ns\nPASS beta Ns\nPASS quick Ns\nPASS gamma Ns\nNOT CHECKED here, may still fail in CI: not in --fast: slow' "$(shape)"

run "$work/steps-bad"
expect fail-exit 1 "$code"
expect fail-first-line 'FAIL beta Ns' "$(shape | sed -n 3p)"
expect fail-tail-length 43 "$(shape | wc -l | tr -d ' ')"
expect fail-tail-last 'noise 60' "$(tail -n 1 <<<"$out")"
expect fail-tail-cut 'noise 21' "$(sed -n 4p <<<"$out")"
expect fail-later-not-run 'alpha slow beta ' "$ran"

run "$work/steps" --from beta
expect from-exit 0 "$code"
expect from-lines $'PASS beta Ns\nPASS gamma Ns' "$(shape)"
expect from-ran 'beta gamma ' "$ran"

run "$work/steps-bad" --from gamma
expect from-after-failure-exit 0 "$code"

run "$work/steps" --from nope
expect from-unknown-exit 2 "$code"
expect from-unknown-ran '' "$ran"
expect from-unknown-message 'unknown step: nope' "$out"
run "$work/steps" --fast --from slow
expect from-not-selected 'unknown step, or not needed for this change: slow' "$out"

run "$work/steps" --bogus
expect bad-flag-exit 2 "$code"

# The real list names the contract steps, in CI order.
expect default-order 'gate-tests source-sizes' "$(MIRROR_STEPS= bash -c 'source <(sed -n "/^default_steps()/,/^}/p" scripts/mirror.sh); default_steps' | cut -d'|' -f2 | head -2 | tr '\n' ' ' | sed 's/ $//')"

# --fast on a real change: the script in its own repository, every step command a fake that logs its call.
repo="$work/repo"
mkdir -p "$repo/scripts" "$repo/lib" "$repo/src" "$repo/docs" "$repo/tests/fixtures" "$repo/vendor/bin" "$repo/node_modules/.bin" "$repo/.claude/hooks"
default_list=$(BASE=origin/main PSALM_THREADS=1 MARKDOWNLINT_CLI2_VERSION=0 REUSE_VERSION=0 bash -c 'source <(sed -n "/^default_steps()/,/^}/p" scripts/mirror.sh); default_steps')
cat >"$work/fake" <<'FAKE'
#!/usr/bin/env bash
call="${0##*/} $*"
echo "$call" >>"$MIRROR_TEST_RAN"
[ -z "${FAKE_RED-}" ] || [[ $call != *"$FAKE_RED"* ]] || { cat "$FAKE_OUTPUT"; exit 1; }
FAKE
chmod +x "$work/fake"
grep -oE 'scripts/[a-z0-9-]+\.sh' <<<"$default_list" | sort -u | while read -r script; do cp "$work/fake" "$repo/$script"; done
for tool in npx npm uvx; do cp "$work/fake" "$work/bin/$tool"; done
cp "$work/fake" "$repo/scripts/php.sh"
cp scripts/mirror.sh scripts/verify-tiers.sh "$repo/scripts/"
cp .claude/hooks/stop-check.sh "$repo/.claude/hooks/"
touch "$repo/vendor/bin/phpunit" "$repo/lib/Old.php" "$repo/lib/Kept.php" "$repo/src/a.ts" "$repo/docs/a.md" "$repo/tests/fixtures/v.json"
for tool in eslint vue-tsc vitest; do touch "$repo/node_modules/.bin/$tool"; done
chmod +x "$repo/vendor/bin/phpunit" "$repo"/node_modules/.bin/*
printf '%s\n' /vendor/ /node_modules/ >"$repo/.gitignore"
in_repo() { git -C "$repo" -c user.name=t -c user.email=t@example.org -c commit.gpgsign=false "$@"; }
in_repo init -q -b main && in_repo add -A && in_repo commit -qm base && in_repo branch base
fast() { # args...; sets out, code, ran, names (steps that passed or failed), last
  : >"$work/ran"
  out=$(MIRROR_BASE=${base-base} "$repo/scripts/mirror.sh" --fast "$@" 2>&1)
  code=$?
  ran=$(cat "$work/ran")
  names=" $(sed -nE 's/^(PASS|FAIL) ([a-z0-9-]+) [0-9]+s$/\2/p' <<<"$out" | tr '\n' ' ')"
  last=$(tail -n 1 <<<"$out")
}
reset_repo() { in_repo reset -q --hard base && in_repo clean -qfd; }
has() { [[ $3 == *"$2"* ]] || { echo "FAIL $1: [$2] missing in [$3]"; failed=1; }; }
lacks() { [[ $3 != *"$2"* ]] || { echo "FAIL $1: unwanted [$2] in [$3]"; failed=1; }; }
# Every call of the last run on one line, without the machine's thread count and the pinned versions.
calls() { sed -E 's/ +$//; s/--threads=[0-9]+/--threads=N/; s/(@|==)[0-9.]+/\1V/' "$work/ran" | paste -sd';'; }
conventions='source-sizes.sh;thumbnails.sh;pins.sh;check-playwright-image.sh;docker-user.sh;image-mirrors.sh;e2e-shards.sh check;e2e-waits.sh;e2e-user-delete.sh;words.sh;specs.sh;unique-lines.sh;adr-numbers.sh;assertion-baseline.sh;nextcloud-versions.sh;release-version.sh;release-fixture.sh;whatsnew-check.sh --base BASE;release-fixture-pr.sh'
commit_steps='check-pr-message.sh;pre-push-check.sh'
vitest_changed='npx vitest run --changed base --passWithNoTests --allowOnly=false --exclude tests/js/conventions/eslint.test.ts'
php_steps=' php-ready php-cs-fixer psalm phpunit '

php_runs() { # name; the working tree holds the change
  fast
  expect "$1-exit" 0 "$code"
  has "$1-steps" "$php_steps" "$names"
  reset_repo
}
echo x >"$repo/lib/Kept.php"; php_runs php-edited
has php-edited-fixer 'php.sh vendor/bin/php-cs-fixer fix --dry-run --diff --config=.php-cs-fixer.dist.php --path-mode=intersection -- lib/Kept.php' "$ran"
echo x >"$repo/lib/New.php"; php_runs php-untracked
has php-untracked-fixer '-- lib/New.php' "$ran"
rm "$repo/lib/Old.php"; php_runs php-deleted
lacks php-deleted-fixer 'php-cs-fixer' "$ran"
in_repo mv lib/Old.php docs/old.txt; php_runs php-renamed-away
echo x >"$repo/tests/fixtures/v.json"; php_runs php-fixture
for input in tests/php/ATest.php psalm.xml phpunit.xml composer.json composer.lock package.json appinfo/info.xml templates/a.txt lib/a.json .php-cs-fixer.dist.php tests/fixtures/new.txt tests/psalm-stubs/a.phpstub src/logic/series.ts src/logic/folder-score.ts docs/dev/README.md docs/user/README.md docs/user/admin/README.md scripts/php.sh scripts/image-registry.sh scripts/mirror.sh; do
  mkdir -p "$(dirname "$repo/$input")"
  echo '# x' >>"$repo/$input"; php_runs "php-input-$input"
done
echo x >"$repo/lib/Ärger.php"; php_runs php-non-ascii
has php-non-ascii-fixer 'php-cs-fixer.dist.php' "$ran"
echo x >"$repo/.php-cs-fixer.dist.php"; php_runs php-fixer-config
expect php-fixer-config-all 'php.sh vendor/bin/php-cs-fixer fix --dry-run --diff' "$(grep php-cs-fixer <<<"$ran")"
has php-fixer-config-whole 'only changed files: eslint vitest;' "$last"

echo x >"$repo/docs/a.md"; fast
expect docs-only-exit 0 "$code"
lacks docs-only-ran 'php.sh' "$ran"
lacks docs-only-exports 'unused-exports' "$names"
has docs-only-named 'no matching change: audit php-cs-fixer psalm phpunit unused-exports' "$last"
reset_repo
for input in src/a.ts src/A.vue tests/js/a.test.ts scripts/a.mjs scripts/a.js vite.config.ts a.config.js a.config.mjs; do
  mkdir -p "$(dirname "$repo/$input")"
  echo x >"$repo/$input"; fast
  has "exports-input-$input" ' unused-exports ' "$names"
  reset_repo
done
echo x >"$repo/src/a.ts"; fast
has src-exports ' unused-exports ' "$names"
has src-named 'no matching change: audit php-cs-fixer psalm phpunit' "$last"
has partial-named 'only changed files: eslint vitest' "$last"
lacks src-php 'php.sh' "$ran"
expect src-last-line 'NOT CHECKED here, may still fail in CI: not in --fast: gate-tests markdownlint workflow-lint reuse composer-install npm-ci xmp-interop eslint-conventions build no-root-files vitest-coverage-floors php-other-versions php-coverage php-db e2e package-install mutation-safety-php mutation-safety-ts raw-samples/rebuild raw-samples/samples pull-request-message/screenshots; only changed files: eslint vitest; no matching change: audit php-cs-fixer psalm phpunit; no commit yet: pull-request-message pre-push-check' "$last"
for step in markdownlint reuse build no-root-files gate-tests e2e php-db vitest-coverage-floors php-other-versions; do has "last-line-$step" " $step" "$last"; done
has last-line-words 'NOT CHECKED here, may still fail in CI:' "$last"

# Without a commit ahead of the base there is no title to judge; the code steps still run.
lacks no-commit-ran 'check-pr-message.sh' "$ran"
lacks no-commit-pre-push-ran 'pre-push-check.sh' "$ran"
has no-commit-named 'no commit yet: pull-request-message pre-push-check' "$last"
has no-commit-goes-on ' vue-tsc ' "$names"
base=$(in_repo commit-tree -p base -m ahead 'base^{tree}') fast
has behind-base-named 'no commit yet: pull-request-message pre-push-check' "$last"
in_repo commit -qam 'feat: a'; FAKE_RED='check-pr-message.sh' FAKE_OUTPUT=/dev/null fast
expect commit-message-red 1 "$code"
has commit-message-fails 'FAIL pull-request-message' "$out"
lacks commit-not-named 'no commit yet' "$last"
fast
expect commit-calls "${conventions//BASE/base};$commit_steps;unused-exports.sh;npx eslint --cache --cache-location node_modules/.cache/eslint src/a.ts;npx vue-tsc;$vitest_changed" "$(calls)"
has commit-message-runs ' pull-request-message pre-push-check ' "$names"
reset_repo

# The full run keeps every step, in order, whatever changed and without a commit; no --fast word in its output.
: >"$work/ran"
out=$("$repo/scripts/mirror.sh" 2>&1)
expect full-real-exit 0 "$?"
expect full-real-steps 'gate-tests source-sizes thumbnails pins playwright-image docker-user image-mirrors e2e-shards e2e-waits e2e-user-delete words specs union-lists adr-numbers assertion-baseline nextcloud-versions release-version release-fixture whatsnew release-fixture-pr audit pull-request-message pre-push-check markdownlint workflow-lint reuse composer-install php-cs-fixer psalm phpunit npm-ci unused-exports eslint vue-tsc vitest xmp-interop eslint-conventions build no-root-files' "$(sed -nE 's/^PASS ([a-z0-9-]+) [0-9]+s$/\1/p' <<<"$out" | paste -sd' ')"
expect full-real-calls "gate-tests.sh;${conventions//BASE/origin/main};audit.sh;$commit_steps;npx --yes markdownlint-cli2@V;workflow-lint.sh;uvx --from reuse==V reuse lint;php.sh composer install --no-interaction --no-progress;php.sh vendor/bin/php-cs-fixer fix --dry-run --diff;php.sh vendor/bin/psalm --no-cache --threads=N --no-progress;php.sh vendor/bin/phpunit;npm ci;unused-exports.sh;npx eslint --cache --cache-location node_modules/.cache/eslint;npx vue-tsc;npx vitest run --coverage --exclude tests/js/conventions/eslint.test.ts;xmp-interop.sh;npx vitest run tests/js/conventions/eslint.test.ts;npx vite build;no-root-files.sh" "$(calls)"
lacks full-real-last 'NOT CHECKED' "$out"

# Every PHP command --fast runs.
echo x >"$repo/lib/Kept.php"; fast --from php-ready
expect php-calls 'php.sh php -v;php.sh vendor/bin/php-cs-fixer fix --dry-run --diff --config=.php-cs-fixer.dist.php --path-mode=intersection -- lib/Kept.php;php.sh vendor/bin/psalm --no-cache --threads=N --no-progress;php.sh vendor/bin/phpunit;npx vue-tsc;'"$vitest_changed" "$(calls)"
reset_repo

# audit asks the network, so --fast runs it only for a change of what it reads.
for input in composer.json composer.lock package.json package-lock.json; do
  echo '{}' >"$repo/$input"; fast
  has "audit-$input" ' audit ' "$names"
  reset_repo
done
for input in src/package.ts src/package.json composer.md; do
  echo '{}' >"$repo/$input"; fast
  lacks "no-audit-$input" ' audit ' "$names"
  reset_repo
done

# Vitest follows imports; the tests that read files or start programs run beside the affected ones.
mkdir -p "$repo/tests/js/conventions"
echo "readFileSync('a')" >"$repo/tests/js/reads.test.ts"
for call in 'readFile(' readdirSync globSync spawnSync execFileSync; do echo "$call" >"$repo/tests/js/${call%(}.test.ts"; done
echo "readFileSync('a')" | tee "$repo/tests/js/helper.ts" >"$repo/tests/js/conventions/eslint.test.ts"
echo "expect(1)" >"$repo/tests/js/plain.test.ts"
fast --from vitest
expect reading-tests "$vitest_changed;npx vitest run --allowOnly=false tests/js/execFileSync.test.ts tests/js/globSync.test.ts tests/js/readFile.test.ts tests/js/readdirSync.test.ts tests/js/reads.test.ts tests/js/spawnSync.test.ts" "$(calls)"
FAKE_RED='--changed' FAKE_OUTPUT=/dev/null fast --from vitest
expect affected-red-exit 1 "$code"
expect affected-red-stops "$vitest_changed" "$(calls)"
FAKE_RED='reads.test.ts' FAKE_OUTPUT=/dev/null fast --from vitest
expect reading-red-exit 1 "$code"
has reading-red-alone 'run alone: npx vitest run --allowOnly=false tests/js/execFileSync.test.ts' "$out"
reset_repo

# A fixture is read through helpers too, so its change runs every test.
echo x >"$repo/tests/fixtures/v.json"; fast --from vitest
expect fixture-all-tests 'npx vitest run --allowOnly=false --exclude tests/js/conventions/eslint.test.ts' "$(calls)"
reset_repo

# Without the installed tools npx would fetch other versions.
echo x >"$repo/src/a.ts"
for tool in eslint vue-tsc vitest; do
  mv "$repo/node_modules/.bin/$tool" "$work/tool"; fast
  expect "no-$tool-exit" 1 "$code"
  has "no-$tool-step" 'FAIL js-ready' "$out"
  has "no-$tool-hint" 'node_modules/ is missing or incomplete: run npm ci' "$out"
  lacks "no-$tool-npx" 'npx' "$ran"
  mv "$work/tool" "$repo/node_modules/.bin/$tool"
done
reset_repo

# Failure paths: no vendor/, no PHP, no base.
echo x >"$repo/lib/Kept.php"
mv "$repo/vendor" "$work/vendor"; fast
expect no-vendor-exit 1 "$code"
has no-vendor-hint 'vendor/ is missing: run scripts/php.sh composer install' "$out"
lacks no-vendor-alone 'run alone:' "$out"
lacks no-vendor-stops 'phpunit' "$ran"
mv "$work/vendor" "$repo/vendor"
echo 'failed to connect to the docker API' >"$work/output"
export FAKE_OUTPUT="$work/output"
FAKE_RED='php.sh php -v' fast
expect no-container-exit 1 "$code"
has no-container-reason 'failed to connect to the docker API' "$out"
has no-container-alone 'run alone: scripts/php.sh php -v' "$out"
has no-container-hint 'PHP cannot start: is Docker running?' "$out"
base=gone fast
expect no-base-exit 1 "$code"
has no-base-line 'FAIL changed-files 0s' "$out"
has no-base-hint 'git fetch origin' "$out"
expect no-base-ran '' "$ran"

# A red step: the place even above the tail, the command to run it alone, what was not reached.
{
  printf 'ERROR: X - \e]8;;file:///app/lib/Kept.php#L31\e\\lib/\e[1;31mKept.php:31:12\e[0m\e]8;;\e\\ - no\n'
  echo '/app/vendor/a/B.php:7'
  for i in $(seq 60); do echo "noise $i"; done
} >"$work/output"
FAKE_RED='vendor/bin/psalm' fast
expect red-exit 1 "$code"
expect red-places 'where: lib/Kept.php:31' "$(grep '^where: ' <<<"$out")"
has red-alone 'run alone: scripts/php.sh vendor/bin/psalm --no-cache' "$out"
expect red-last-lines 'run alone: / NOT CHECKED' "$(tail -n 2 <<<"$out" | sed -E 's/^(run alone: |NOT CHECKED).*/\1/' | paste -sd/ | sed 's#/#/ #')"
expect red-tail 'noise 21' "$(grep -m1 noise <<<"$out")"
lacks red-stops 'vendor/bin/phpunit' "$ran"
has red-not-reached 'after the failure: phpunit js-ready eslint vue-tsc vitest' "$last"
printf '%s\n' '   1) lib/Kept.php' '--- /app/lib/Kept.php' '+++ /app/lib/Kept.php' '@@ -29,7 +29,7 @@' ' a' ' b' '-c' '+d' >"$work/output"
FAKE_RED='vendor/bin/php-cs-fixer' fast
expect red-diff-place 'where: lib/Kept.php:31' "$(grep '^where: ' <<<"$out")"
expect red-diff-alone 'run alone: scripts/php.sh vendor/bin/php-cs-fixer fix --dry-run --diff --config=.php-cs-fixer.dist.php --path-mode=intersection -- lib/Kept.php' "$(grep '^run alone' <<<"$out")"
for i in $(seq 12); do echo "/app/lib/Kept.php:$i"; done >"$work/output"
FAKE_RED='vendor/bin/psalm' fast
expect red-places-cap 10 "$(grep -c '^where: ' <<<"$out")"
reset_repo
echo x >"$repo/src/a.ts"
printf '%s\n' "$repo/src/a.ts" '  12:3  error  no  rule' '  14:1  warning  no  rule' >"$work/output"
FAKE_RED='npx eslint' fast
expect red-eslint-place $'where: src/a.ts:12\nwhere: src/a.ts:14' "$(grep '^where: ' <<<"$out")"
has red-partial-named 'only changed files: eslint; ' "$last"
has red-eslint-alone 'run alone: npx eslint --cache' "$out"
for extension in ts vue js mjs cjs; do
  printf '%s\n' "$repo/src/b.$extension" '  12:3  error  no  rule' >"$work/output"
  FAKE_RED='npx eslint' fast
  expect "red-heading-$extension" "where: src/b.$extension:12" "$(grep '^where: ' <<<"$out")"
done
for extension in phpstub php ts vue js mjs cjs sh md; do
  echo "at src/b.$extension:5 no" >"$work/output"
  FAKE_RED='npx vue-tsc' fast
  expect "red-place-$extension" "where: src/b.$extension:5" "$(grep '^where: ' <<<"$out")"
done
printf '%s\n' 'src/app/main.ts(4,2): error TS1: no' 'at /app/src/app/b.ts:5' >"$work/output"
FAKE_RED='npx vue-tsc' fast
expect red-app-folder $'where: src/app/main.ts:4\nwhere: src/app/b.ts:5' "$(grep '^where: ' <<<"$out")"
printf '%s\n' ' ❯ tests/js/a.test.ts:7:3' ' ❯ node_modules/vitest/a.js:1:2' ' ❯ tests/js/a.test.ts:7:9' 'scripts/a.sh:3: no' 'docs/a.md:4 no' >"$work/output"
FAKE_RED='npx vitest' fast
expect red-vitest-places $'where: tests/js/a.test.ts:7\nwhere: scripts/a.sh:3\nwhere: docs/a.md:4' "$(grep '^where: ' <<<"$out")"
has red-vitest-alone 'run alone: npx vitest run --changed base --passWithNoTests' "$out"
mkdir "$work/tmp"; TMPDIR=$work/tmp fast --from vue-tsc
expect no-temp-files '' "$(ls "$work/tmp")"
has from-named 'before --from: ' "$last"
has from-named-eslint ' eslint' "${last#*before --from:}"

# The mark for the Stop hook: only a complete green run leaves one, for the code it read.
in_repo update-ref refs/remotes/origin/main base
marks=$repo/.git/honeycomb-checked
echo x >"$repo/src/a.ts"; code_id=$(cd "$repo" && .claude/hooks/stop-check.sh id)
marked() { # name, want, args...
  local name=$1 want=$2
  shift 2
  rm -rf "${marks:?}"
  "$repo/scripts/mirror.sh" "$@" >"$work/mark-output" 2>&1
  expect "$name" "$want" "$(ls "$marks" 2>/dev/null)"
}
marked mark-fast "$code_id" --fast
has mark-last-line 'NOT CHECKED here' "$(tail -n 1 "$work/mark-output")"
marked mark-full "$code_id"
marked mark-from '' --fast --from vue-tsc
MIRROR_STEPS=$work/steps marked mark-steps '' --fast
MIRROR_BASE=base marked mark-base '' --fast
FAKE_RED='npx vue-tsc' FAKE_OUTPUT=$work/output marked mark-red '' --fast
printf '#!/bin/sh\necho y >>src/a.ts\n' >"$repo/scripts/words.sh"
marked mark-edited-during-run '' --fast
has mark-edited-text 'the code changed during the run' "$(cat "$work/mark-output")"
# A file saved right after --fast listed the changed paths.
in_repo checkout -q -- scripts/words.sh
printf '#!/bin/sh\n"%s" "$@"; code=$?\ncase " $* " in *" ls-files -o "*) echo y >>src/a.ts ;; esac\nexit $code\n' "$(command -v git)" >"$work/bin/git"
chmod +x "$work/bin/git"
marked mark-edited-after-listing '' --fast
rm "${work:?}/bin/git"
reset_repo

# The last line follows the list, and the CI jobs mirror.sh never runs are all in it.
printf '%s\n' 'both|one|step-ok one' 'full|two|step-ok two' 'never|three|' >"$work/steps-named"
run "$work/steps-named" --fast
expect named-last-line 'NOT CHECKED here, may still fail in CI: not in --fast: two three' "$(tail -n 1 <<<"$out")"
run "$work/steps-named"
expect full-run-unchanged $'PASS one Ns\nPASS two Ns' "$(shape)"
judged='changes markdown workflows reuse conventions php typescript-static typescript-tests typescript xmp-interop gate full-set nightly-issue
  dependabot-auto-merge/auto-merge pull-request-message/title pull-request-message/description pull-request-message/spec-trailers pull-request-message/doc-duty'
job_ids() { sed -n '/^jobs:/,$p' | sed -nE 's/^  ([A-Za-z0-9_-]+):[[:space:]]*(#.*)?$/\1/p'; }
expect job-ids 'new_job Other-2' "$(printf '%s\n' 'on:' '  push:' 'jobs:' '  new_job:' '    name: x' '  Other-2: # why' | job_ids | paste -sd' ')"
# The jobs of every workflow a pull request starts: `<job>` in ci.yml, `<workflow>/<job>` elsewhere.
pull_request_jobs() {
  local file name
  grep -lE '^(on:.*|  )pull_request\b' "$1"/*.yml | while read -r file; do
    name=$(basename "$file" .yml)
    job_ids <"$file" | if [ "$name" = ci ]; then cat; else sed "s#^#$name/#"; fi
  done
}
mkdir "$work/workflows"
printf 'on: [push, pull_request]\njobs:\n  one:\n' >"$work/workflows/ci.yml"
printf 'on:\n  pull_request:\njobs:\n  two:\n' >"$work/workflows/other.yml"
printf 'on:\n  schedule:\njobs:\n  three:\n' >"$work/workflows/nightly.yml"
expect pull-request-jobs 'one other/two' "$(pull_request_jobs "$work/workflows" | paste -sd' ')"
ci_only=$(pull_request_jobs .github/workflows | grep -vxF "$(xargs -n1 <<<"$judged")" | sort)
inside_a_job='vitest-coverage-floors|php-other-versions'
expect ci-jobs-named "$ci_only" "$(sed -n 's/^never|\([^|]*\)|.*/\1/p' <<<"$default_list" | grep -vxE "$inside_a_job" | sort)"

exit $failed

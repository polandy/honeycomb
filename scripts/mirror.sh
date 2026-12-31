#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# The non-Docker CI steps in CI order, one line per step, the tail of the first failure (docs/dev/02-workflow.md §2.4).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

MARKDOWNLINT_CLI2_VERSION=0.24.0 # CI pins the markdownlint-cli2 action in ci.yml
REUSE_VERSION=6.3.0              # keep equal to the reuse pin in .github/workflows/ci.yml
PSALM_MAX_THREADS=8
PSALM_THREADS=$(($(nproc) < PSALM_MAX_THREADS ? $(nproc) : PSALM_MAX_THREADS))
TAIL_LINES=40
MAX_PLACES=10
BASE=${MIRROR_BASE:-origin/main}
# Paths that can turn a PHP check red; FolderTallyTest reads the two TypeScript files, InfoXmlTest package.json and the three READMEs.
PHP_INPUTS='\.(php|phpstub)$|^(lib|templates|appinfo|tests/fixtures)/|^src/logic/(series|folder-score)\.ts$|^package\.json$|^docs/(dev|user|user/admin)/README\.md$|^scripts/(php|image-registry|mirror)\.sh$'
# Configuration and lock files; when one changes, php-cs-fixer reads every file.
PHP_CONFIG='^(composer\.(json|lock)|psalm[^/]*|phpunit[^/]*|\.php-cs-fixer[^/]*)$'
# What scripts/audit.sh reads.
AUDIT_INPUTS='^(composer\.(json|lock)|package(-lock)?\.json)$'
# Tests that read files or start programs, so no import leads from a change to them.
READING_TESTS='readFileSync|readFile\(|readdirSync|globSync|spawnSync|execFileSync'
# What unused-exports reads: src/, and its importers.
EXPORT_INPUTS='^((src|tests|scripts)/.*|[^/]*\.config)\.(ts|vue|js|mjs)$'
source scripts/verify-tiers.sh

usage() {
  echo "usage: scripts/mirror.sh [--fast] [--from <step>]" >&2
  exit 2
}

# Changed files of the branch, committed or not, that still exist and match the glob $1.
changed_files() {
  LC_ALL=C grep -E "$1" <<<"$changed" | sort -u | while IFS= read -r f; do [ ! -f "$f" ] || echo "$f"; done
}

# Runs a command and records it, so that a failure can name it.
alone() {
  { printf '%q ' "$@"; echo; } >"$alone_file"
  "$@"
}

php_ready() {
  [ -x vendor/bin/phpunit ] || { : >"$alone_file"; echo "vendor/ is missing: run scripts/php.sh composer install"; return 1; }
  alone scripts/php.sh php -v || { echo "PHP cannot start: is Docker running?"; return 1; }
}

# Without the installed tools npx would fetch other versions.
js_ready() {
  local tool
  : >"$alone_file"
  for tool in eslint vue-tsc vitest; do
    [ -x "node_modules/.bin/$tool" ] || { echo "node_modules/ is missing or incomplete: run npm ci"; return 1; }
  done
}

# The config names the folders to check; intersection keeps to them.
php_cs_changed() {
  local files fixer=(scripts/php.sh vendor/bin/php-cs-fixer fix --dry-run --diff)
  if grep -qE "$PHP_CONFIG" <<<"$changed"; then alone "${fixer[@]}"; return; fi
  mapfile -t files < <(changed_files '\.php$')
  [ "${#files[@]}" -eq 0 ] || alone "${fixer[@]}" --config=.php-cs-fixer.dist.php --path-mode=intersection -- "${files[@]}"
}

eslint_changed() {
  local files
  mapfile -t files < <(changed_files '\.(ts|js|mjs|cjs|vue)$')
  [ "${#files[@]}" -eq 0 ] || alone npx eslint --cache --cache-location node_modules/.cache/eslint "${files[@]}"
}

# Runs the test files the branch touches, none changed is a pass, then the reading ones, or all after a fixture's change; a `.only` would hide other tests.
vitest_changed() {
  local slow=tests/js/conventions/eslint.test.ts readers
  if grep -q '^tests/fixtures/' <<<"$changed"; then alone npx vitest run --allowOnly=false --exclude "$slow"; return; fi
  alone npx vitest run --changed "$BASE" --passWithNoTests --allowOnly=false --exclude "$slow" || return 1
  mapfile -t readers < <(grep -rlE "$READING_TESTS" tests/js --include='*.test.ts' | grep -vxF "$slow" | LC_ALL=C sort)
  [ "${#readers[@]}" -eq 0 ] || alone npx vitest run --allowOnly=false "${readers[@]}"
}

# Tag|name|command: both = every run, full = without --fast, fast = only with --fast,
# fast-audit, fast-php, fast-exports, fast-commit = with --fast when `applies` says so, never = what CI checks and no run here does.
default_steps() {
  cat <<STEPS
full|gate-tests|scripts/gate-tests.sh
both|source-sizes|scripts/source-sizes.sh
both|thumbnails|scripts/thumbnails.sh
both|pins|scripts/pins.sh
both|playwright-image|scripts/check-playwright-image.sh
both|docker-user|scripts/docker-user.sh
both|image-mirrors|scripts/image-mirrors.sh
both|e2e-shards|scripts/e2e-shards.sh check
both|e2e-waits|scripts/e2e-waits.sh
both|e2e-user-delete|scripts/e2e-user-delete.sh
both|words|scripts/words.sh
both|specs|scripts/specs.sh
both|union-lists|scripts/unique-lines.sh
both|adr-numbers|scripts/adr-numbers.sh
both|assertion-baseline|scripts/assertion-baseline.sh
both|nextcloud-versions|scripts/nextcloud-versions.sh
both|release-version|scripts/release-version.sh
both|release-fixture|scripts/release-fixture.sh
both|whatsnew|scripts/whatsnew-check.sh --base $BASE
both|release-fixture-pr|scripts/release-fixture-pr.sh
full|audit|scripts/audit.sh
fast-audit|audit|scripts/audit.sh
full|pull-request-message|scripts/check-pr-message.sh
fast-commit|pull-request-message|scripts/check-pr-message.sh
full|pre-push-check|scripts/pre-push-check.sh
fast-commit|pre-push-check|scripts/pre-push-check.sh
full|markdownlint|npx --yes markdownlint-cli2@$MARKDOWNLINT_CLI2_VERSION
full|workflow-lint|scripts/workflow-lint.sh
full|reuse|uvx --from reuse==$REUSE_VERSION reuse lint
full|composer-install|scripts/php.sh composer install --no-interaction --no-progress
fast-php|php-ready|php_ready
full|php-cs-fixer|scripts/php.sh vendor/bin/php-cs-fixer fix --dry-run --diff
fast-php|php-cs-fixer|php_cs_changed
full|psalm|scripts/php.sh vendor/bin/psalm --no-cache --threads=$PSALM_THREADS --no-progress
fast-php|psalm|scripts/php.sh vendor/bin/psalm --no-cache --threads=$PSALM_THREADS --no-progress
full|phpunit|scripts/php.sh vendor/bin/phpunit
fast-php|phpunit|scripts/php.sh vendor/bin/phpunit
full|npm-ci|npm ci
fast|js-ready|js_ready
full|unused-exports|scripts/unused-exports.sh
fast-exports|unused-exports|scripts/unused-exports.sh
full|eslint|npx eslint --cache --cache-location node_modules/.cache/eslint
fast|eslint|eslint_changed
both|vue-tsc|npx vue-tsc
full|vitest|npx vitest run --coverage --exclude tests/js/conventions/eslint.test.ts
fast|vitest|vitest_changed
full|xmp-interop|scripts/xmp-interop.sh
full|eslint-conventions|npx vitest run tests/js/conventions/eslint.test.ts
full|build|npx vite build
full|no-root-files|scripts/no-root-files.sh
never|vitest-coverage-floors|
never|php-other-versions|
never|php-coverage|
never|php-db|
never|e2e|
never|package-install|
never|mutation-safety-php|
never|mutation-safety-ts|
never|raw-samples/rebuild|
never|raw-samples/samples|
never|pull-request-message/screenshots|
STEPS
}

# Whether the change asks for the steps of a conditional tag.
applies() {
  case $1 in
    fast-php) grep -qE "$PHP_INPUTS|$PHP_CONFIG" <<<"$changed" ;;
    fast-audit) grep -qE "$AUDIT_INPUTS" <<<"$changed" ;;
    fast-exports) grep -qE "$EXPORT_INPUTS" <<<"$changed" ;;
    fast-commit) [ "$(git rev-list --count "$BASE..HEAD")" -gt 0 ] ;;
  esac
}

# Why a step did not run, or only in part, in the order printed; `left_out` collects the names per reason.
REASONS=("not in --fast" "only changed files" "no matching change" "no commit yet" "before --from" "after the failure")
declare -A left_out=()
leave_out() { left_out[$1]+=" $2"; }

print_not_checked() {
  local reason line=
  $fast || return 0
  for reason in "${REASONS[@]}"; do
    [ -z "${left_out[$reason]-}" ] || line+="${line:+; }$reason:${left_out[$reason]}"
  done
  [ -z "$line" ] || echo "NOT CHECKED here, may still fail in CI: $line"
}

# Prints the file:line places of a failure log: path:line and path(line,col), a diff's first change, eslint's file heading with its lines.
places() {
  sed -E $'s/\x1b\\]8;;[^\x1b]*\x1b\\\\//g; s/\x1b\\[[0-9;]*m//g; s#(^|[^A-Za-z0-9_./-])/app/#\\1#g' "$1" | PREFIX="$PWD/" awk '
    function place(at) { if (at !~ /(^|\/)(vendor|node_modules)\// && !seen[at]++) print at }
    { while (i = index($0, ENVIRON["PREFIX"])) $0 = substr($0, 1, i - 1) substr($0, i + length(ENVIRON["PREFIX"])) }
    /^\+\+\+ / { file = $2; next }
    /^@@ -[0-9]/ { split($2, hunk, /[-,]/); at = hunk[2]; diff = 1; next }
    diff && /^[-+]/ { place(file ":" at); diff = 0 }
    diff { at++ }
    /^[^ ]+\.(ts|vue|js|mjs|cjs)$/ { file = $0 }
    /^ +[0-9]+:[0-9]+ +(error|warning) / { split($1, spot, ":"); place(file ":" spot[1]) }
    { while (match($0, /[A-Za-z0-9_.\/-]+\.(phpstub|php|ts|vue|js|mjs|cjs|sh|md)[:(][0-9]+/)) {
        at_text = substr($0, RSTART, RLENGTH); sub(/\(/, ":", at_text); place(at_text); $0 = substr($0, RSTART + RLENGTH) } }
  ' | head -n "$MAX_PLACES"
}

fast=false from=
while [ $# -gt 0 ]; do
  case $1 in
    --fast) fast=true ;;
    --from) [ $# -ge 2 ] || usage; from=$2; shift ;;
    *) usage ;;
  esac
  shift
done

# MIRROR_STEPS names a file of tag|name|command lines; tests put fake commands there.
if [ -n "${MIRROR_STEPS-}" ]; then steps=$(cat "$MIRROR_STEPS"); else steps=$(default_steps); fi

# Only a complete run may leave the mark that the Stop hook looks for; the id comes before the list of changes, so a later edit voids it.
code_id=
[ -n "$from${MIRROR_STEPS-}${MIRROR_BASE-}" ] || code_id=$(.claude/hooks/stop-check.sh id)

changed=
if $fast && ! changed=$(VERIFY_BASE=$BASE changed_paths); then
  echo "FAIL changed-files 0s"
  echo "Cannot list the changes against $BASE: run git fetch origin, or rename a file whose name git has to quote."
  exit 1
fi

declare -A full_command=() in_fast=()
while IFS='|' read -r tag name command; do
  case $tag in
    full) full_command[$name]=$command ;;
    fast | fast-*) in_fast[$name]=true ;;
  esac
done <<<"$steps"

selected=()
while IFS='|' read -r tag name command; do
  case $tag in
    both) ;;
    full)
      if $fast; then
        [ -n "${in_fast[$name]-}" ] || leave_out "not in --fast" "$name"
        continue
      fi
      ;;
    fast | fast-*)
      $fast || continue
      if [ "$tag" != fast ] && ! applies "$tag"; then
        case $tag in
          fast-commit) leave_out "no commit yet" "$name" ;;
          # A step only --fast has, such as php-ready, is no check CI could fail.
          *) [ -z "${full_command[$name]-}" ] || leave_out "no matching change" "$name" ;;
        esac
        continue
      fi
      ;;
    never) leave_out "not in --fast" "$name"; continue ;;
    *) continue ;;
  esac
  selected+=("$name|$command")
done <<<"$steps"

if [ -n "$from" ]; then
  known=false
  for entry in "${selected[@]}"; do [ "${entry%%|*}" = "$from" ] && known=true; done
  hint=
  ! $fast || hint=", or not needed for this change"
  $known || { echo "unknown step$hint: $from" >&2; exit 2; }
fi

log=$(mktemp)
alone_file=$(mktemp)
trap 'rm -f "${log:?}" "${alone_file:?}"' EXIT
started=$from
[ -n "$started" ] || started=${selected[0]%%|*}
running=false failed=false
for entry in "${selected[@]}"; do
  name=${entry%%|*} command=${entry#*|}
  [ "$name" = "$started" ] && running=true
  if ! $running; then leave_out "before --from" "$name"; continue; fi
  if $failed; then leave_out "after the failure" "$name"; continue; fi
  echo "$command" >"$alone_file"
  began=$(date +%s)
  (eval "$command") >"$log" 2>&1 </dev/null
  status=$?
  seconds=$(($(date +%s) - began))
  ran=$(sed 's/ *$//' "$alone_file")
  # A step that did not run the full run's command read less than it.
  [ "${full_command[$name]-$ran}" = "$ran" ] || leave_out "only changed files" "$name"
  if [ "$status" -eq 0 ]; then
    echo "PASS $name ${seconds}s"
  else
    echo "FAIL $name ${seconds}s"
    tail -n "$TAIL_LINES" "$log"
    failed=true
    ! $fast || { places "$log" | sed 's/^/where: /'; [ -z "$ran" ] || echo "run alone: $ran"; }
  fi
done
$failed || [ -z "$code_id" ] || .claude/hooks/stop-check.sh mark "$code_id"
print_not_checked
! $failed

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
BASE=${MIRROR_BASE:-origin/main}

usage() {
  echo "usage: scripts/mirror.sh [--fast] [--from <step>]" >&2
  exit 2
}

# Changed files of the branch, committed or not, that still exist and match the glob $1.
changed_files() {
  { git diff --name-only "$BASE"; git ls-files -o --exclude-standard; } | sort -u | grep -E "$1" | while IFS= read -r f; do [ -f "$f" ] && echo "$f"; done
}

eslint_changed() {
  local files
  mapfile -t files < <(changed_files '\.(ts|js|mjs|cjs|vue)$')
  [ "${#files[@]}" -eq 0 ] || npx eslint --cache --cache-location node_modules/.cache/eslint "${files[@]}"
}

# Runs the test files the branch touches; none changed is a pass.
vitest_changed() { npx vitest run --changed "$BASE" --passWithNoTests --exclude tests/js/conventions/eslint.test.ts; }

# Tag|name|command: both = every run, full = without --fast, fast = only with --fast.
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
both|audit|scripts/audit.sh
both|pull-request-message|scripts/check-pr-message.sh
both|pre-push-check|scripts/pre-push-check.sh
full|markdownlint|npx --yes markdownlint-cli2@$MARKDOWNLINT_CLI2_VERSION
full|workflow-lint|scripts/workflow-lint.sh
full|reuse|uvx --from reuse==$REUSE_VERSION reuse lint
full|composer-install|scripts/php.sh composer install --no-interaction --no-progress
full|php-cs-fixer|scripts/php.sh vendor/bin/php-cs-fixer fix --dry-run --diff
full|psalm|scripts/php.sh vendor/bin/psalm --no-cache --threads=$PSALM_THREADS --no-progress
full|phpunit|scripts/php.sh vendor/bin/phpunit
full|npm-ci|npm ci
full|unused-exports|scripts/unused-exports.sh
full|eslint|npx eslint --cache --cache-location node_modules/.cache/eslint
fast|eslint|eslint_changed
both|vue-tsc|npx vue-tsc
full|vitest|npx vitest run --coverage --exclude tests/js/conventions/eslint.test.ts
fast|vitest|vitest_changed
full|xmp-interop|scripts/xmp-interop.sh
full|eslint-conventions|npx vitest run tests/js/conventions/eslint.test.ts
full|build|npx vite build
full|no-root-files|scripts/no-root-files.sh
STEPS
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

selected=()
while IFS='|' read -r tag name command; do
  case $tag in
    both) ;;
    full) ! $fast || continue ;;
    fast) $fast || continue ;;
    *) continue ;;
  esac
  selected+=("$name|$command")
done <<<"$steps"

if [ -n "$from" ]; then
  known=false
  for entry in "${selected[@]}"; do [ "${entry%%|*}" = "$from" ] && known=true; done
  $known || { echo "unknown step: $from" >&2; exit 2; }
fi

log=$(mktemp)
trap 'rm -f "${log:?}"' EXIT
started=$from
[ -n "$started" ] || started=${selected[0]%%|*}
running=false
for entry in "${selected[@]}"; do
  name=${entry%%|*} command=${entry#*|}
  [ "$name" = "$started" ] && running=true
  $running || continue
  began=$(date +%s)
  (eval "$command") >"$log" 2>&1 </dev/null
  status=$?
  seconds=$(($(date +%s) - began))
  if [ "$status" -eq 0 ]; then
    echo "PASS $name ${seconds}s"
  else
    echo "FAIL $name ${seconds}s"
    tail -n "$TAIL_LINES" "$log"
    exit 1
  fi
done
exit 0

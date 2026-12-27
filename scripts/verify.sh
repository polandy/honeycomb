#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs every CI check locally: one timed line per step, the full output of a failing step only.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

MARKDOWNLINT_CLI2_VERSION=0.24.0 # CI pins the markdownlint-cli2 action in ci.yml
REUSE_VERSION=6.3.0              # keep equal to the reuse pin in .github/workflows/ci.yml
PSALM_MAX_THREADS=8
PSALM_THREADS=$(($(nproc) < PSALM_MAX_THREADS ? $(nproc) : PSALM_MAX_THREADS))

source scripts/e2e-names.sh
source scripts/verify-steps.sh
source scripts/verify-tiers.sh

# Tiered (default): only the tests the branch touches; --full or VERIFY_FULL=1 runs every stage CI runs.
mode=$(verify_mode "${1:-}")
# Keyed before the first step: an edit made during the run is not recorded as verified.
key=$(verify_key) || key=
verify_reuse "$mode" "$key" && exit 0

# The gate tests only prove scripts/**; CI's changed-paths job makes the same call.
if [ "$mode" = full ] || { { git diff --name-only "${VERIFY_BASE:-origin/main}"; git ls-files -o --exclude-standard; } | scripts/ci-changes.sh | grep -qx scripts=true; }; then
  step "gate tests" scripts/gate-tests.sh
else
  skip "gate tests"
fi
step source-sizes scripts/source-sizes.sh
step thumbnails scripts/thumbnails.sh
step pins scripts/pins.sh
step "playwright image" scripts/check-playwright-image.sh
step "docker user" scripts/docker-user.sh
step "image mirrors" scripts/image-mirrors.sh
step "e2e shards" scripts/e2e-shards.sh check
step "e2e waits" scripts/e2e-waits.sh
step "e2e user delete" scripts/e2e-user-delete.sh
step words scripts/words.sh
step specs scripts/specs.sh
step "union lists" scripts/unique-lines.sh
step "adr numbers" scripts/adr-numbers.sh
step "assertion baseline" scripts/assertion-baseline.sh
step "nextcloud versions" scripts/nextcloud-versions.sh
step "release version" scripts/release-version.sh
step "release fixture" scripts/release-fixture.sh
step "whats new" scripts/whatsnew-check.sh --base "${VERIFY_BASE:-origin/main}"
step "release fixture of the pull request" scripts/release-fixture-pr.sh
step audit scripts/audit.sh
# The branch's commits stand in for the PR title and description CI judges (docs/dev/02-workflow.md §2.5).
step "pull request message" scripts/check-pr-message.sh
step "pre-push check" scripts/pre-push-check.sh
step markdownlint npx --yes "markdownlint-cli2@$MARKDOWNLINT_CLI2_VERSION"
step "workflow lint" scripts/workflow-lint.sh
step reuse uvx --from "reuse==$REUSE_VERSION" reuse lint
step "composer install" scripts/php.sh composer install --no-interaction --no-progress
step php-cs-fixer scripts/php.sh vendor/bin/php-cs-fixer fix --dry-run --diff
step psalm scripts/php.sh vendor/bin/psalm --no-cache --threads=$PSALM_THREADS --no-progress
# With pcov loaded the unit run also writes the Clover report the coverage floors judge; CI always has it.
if scripts/php.sh php -m 2>/dev/null | grep -qx pcov; then
  step phpunit scripts/php.sh php -d pcov.directory=lib vendor/bin/phpunit --coverage-clover build/coverage/clover.xml
  step "php coverage" scripts/php-coverage.sh build/coverage/clover.xml
else
  step phpunit scripts/php.sh vendor/bin/phpunit
  skip "php coverage (no pcov)"
fi
step "npm ci" npm ci
step unused-exports scripts/unused-exports.sh
parallel_step eslint npx eslint --cache --cache-location node_modules/.cache/eslint
parallel_step vue-tsc npx vue-tsc
if [ "$mode" = full ]; then
  parallel_step vitest npx vitest run --coverage --exclude tests/js/conventions/eslint.test.ts
else
  skip "vitest coverage"
  parallel_step "vitest changed" npx vitest run --changed origin/main --passWithNoTests --exclude tests/js/conventions/eslint.test.ts
fi
parallel_step "xmp interop" scripts/xmp-interop.sh
parallel_wait
# Alone, because its first lint builds the type-aware program, which starves beside eslint and vue-tsc.
step "eslint conventions" npx vitest run tests/js/conventions/eslint.test.ts
step build npx vite build
# One e2e run per worktree; no container joins Docker's bridge, so worktrees run side by side (docs/dev/02-workflow.md §2.4).
e2e_slot_take || failed=1
e2e_reap_orphans || failed=1
e2e_remove_on_exit
if [ "$mode" = full ]; then
  parallel_step "phpunit db" scripts/php-db-tests.sh
  e2e_steps full
  parallel_step "package install" sh -c 'scripts/package.sh && scripts/package-install.sh build/artifacts/*.tar.gz'
else
  skip "package install"
  skip "phpunit db"
  skip "e2e oldest"
  skip "e2e of untouched specs"
  e2e_steps tiered --only-changed=origin/main --pass-with-no-tests
fi
parallel_wait
e2e_remove_own || failed=1
step "no root files" scripts/no-root-files.sh
e2e_slot_release

verify_total
verify_finish "$mode" "$failed" "$key"
exit $failed

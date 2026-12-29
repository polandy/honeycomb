#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/ci-changes.sh: changed paths in, one key=true|false line per job group out (safety: the scoped mutation floor).
set -uo pipefail
cd "$(dirname "$0")" || exit 1

failed=0
expect() {
  local name=$1 want=$2 got
  shift 2
  got=$(printf '%s\n' "$@" | ./ci-changes.sh | tr '\n' ' ')
  if [ "$got" != "$want " ]; then
    echo "FAIL $name: want '$want' got '$got'"
    failed=1
  fi
}

expect docs-only "markdown=true php=false ts=false app=false scripts=false safety=false" docs/dev/plan.md
expect mockup-only "markdown=false php=false ts=false app=false scripts=false safety=false" docs/dev/mockup/index.html
expect php-only "markdown=false php=true ts=false app=true scripts=false safety=false" lib/Controller/PageController.php
expect composer-lock "markdown=false php=true ts=false app=true scripts=false safety=false" composer.lock
expect ts-only "markdown=false php=false ts=true app=true scripts=false safety=false" src/logic/pairing.ts
expect npm-lock "markdown=false php=false ts=true app=true scripts=false safety=false" package-lock.json
expect npmrc "markdown=false php=false ts=true app=true scripts=false safety=false" .npmrc
expect e2e-spec "markdown=false php=false ts=true app=true scripts=false safety=false" tests/e2e/grid.spec.ts
expect playwright-config "markdown=false php=false ts=true app=true scripts=false safety=false" playwright.config.ts
# The quiet-grep gate reads every shell script, so each one runs the gate tests.
expect e2e-container-hook "markdown=false php=false ts=false app=true scripts=true safety=false" tests/e2e/nextcloud/post-installation/enable-honeycomb.sh
expect skill-helper "markdown=false php=false ts=false app=false scripts=true safety=false" .claude/skills/verify-honeycomb/helpers/doctor.sh
expect git-hook "markdown=true php=true ts=true app=true scripts=true safety=true" .githooks/pre-push
expect e2e-server "markdown=false php=false ts=false app=true scripts=true safety=false" scripts/e2e-server.sh
expect e2e-image "markdown=false php=false ts=false app=true scripts=true safety=false" scripts/e2e-image.sh
expect e2e-names "markdown=false php=false ts=false app=true scripts=true safety=false" scripts/e2e-names.sh
expect nextcloud-images "markdown=false php=true ts=false app=true scripts=true safety=false" scripts/nextcloud-images.sh
expect interop-dockerfile "markdown=false php=false ts=true app=false scripts=false safety=false" tests/interop/Dockerfile
expect interop-runner "markdown=false php=false ts=true app=false scripts=true safety=false" scripts/xmp-interop.sh
expect db-test "markdown=false php=true ts=false app=true scripts=false safety=false" tests/php-db/SeriesMapperTest.php
expect php-unit-test "markdown=false php=true ts=false app=true scripts=false safety=false" tests/php/Db/MapperTest.php
expect psalm-config "markdown=false php=true ts=false app=true scripts=false safety=false" psalm.xml
expect phpunit-config "markdown=false php=true ts=false app=true scripts=false safety=false" phpunit.xml
expect cs-fixer-config "markdown=false php=true ts=false app=true scripts=false safety=false" .php-cs-fixer.dist.php
expect php-tests-only "markdown=false php=true ts=false app=true scripts=false safety=false" tests/php/A.php tests/php-db/B.php
expect php-tests-with-config "markdown=false php=true ts=false app=true scripts=false safety=false" tests/php/A.php psalm.xml
expect php-tests-with-composer "markdown=false php=true ts=false app=true scripts=false safety=false" tests/php/A.php composer.json
expect php-with-test "markdown=false php=true ts=false app=true scripts=false safety=false" lib/Db/Mapper.php tests/php/Db/MapperTest.php
expect database-script "markdown=false php=true ts=false app=true scripts=true safety=false" scripts/database.sh
expect db-test-runner "markdown=false php=true ts=false app=true scripts=true safety=false" scripts/php-db-tests.sh
expect info-xml "markdown=false php=true ts=false app=true scripts=false safety=false" appinfo/info.xml
expect safety-php "markdown=false php=true ts=false app=true scripts=false safety=true" lib/Service/Trash/TrashBinGuard.php
expect safety-php-test "markdown=false php=true ts=false app=true scripts=false safety=true" tests/php/Service/Sidecar/SidecarWriterTest.php
expect safety-export-php "markdown=false php=true ts=false app=true scripts=false safety=true" lib/Service/Export/ExportService.php
expect safety-export-test "markdown=false php=true ts=false app=true scripts=false safety=true" tests/php/Service/Export/ExportServiceTest.php
expect safety-xmp "markdown=false php=false ts=true app=true scripts=false safety=true" src/logic/xmp/serialize.ts
expect safety-save-queue "markdown=false php=false ts=true app=true scripts=false safety=true" src/logic/save-queue.ts
expect safety-ts-test "markdown=false php=false ts=true app=true scripts=false safety=true" tests/js/logic/picture-bundle.test.ts
expect safety-vitest-config "markdown=false php=false ts=true app=true scripts=false safety=true" tests/js/vitest.safety.config.ts
expect other-service "markdown=false php=true ts=false app=true scripts=false safety=false" lib/Service/TrashBin/Other.php
expect other-logic "markdown=false php=false ts=true app=true scripts=false safety=false" src/logic/save-queue-view.ts
expect workflow "markdown=true php=true ts=true app=true scripts=true safety=true" .github/workflows/ci.yml
expect verify-script "markdown=true php=true ts=true app=true scripts=true safety=true" scripts/verify.sh
expect markdownlint-config "markdown=true php=false ts=false app=false scripts=false safety=false" .markdownlint-cli2.jsonc
expect unknown-file "markdown=true php=true ts=true app=true scripts=true safety=true" tools/new-thing.bin
expect gate-test "markdown=true php=true ts=true app=true scripts=true safety=true" scripts/test-pins.sh
expect mixed "markdown=true php=true ts=false app=true scripts=false safety=false" README.md lib/Db/Mapper.php
expect empty "markdown=true php=true ts=true app=true scripts=true safety=true"

# The release pull request: light on the first attempt of its pull_request run once FULL_AT_TURN allows it, everything otherwise.
release=release-please--branches--main--components--honeycomb
bot='polandy-release[bot]'
all_groups="markdown=true php=true ts=true app=true scripts=true safety=true"
light_groups="markdown=true php=false ts=false app=false scripts=false safety=false light=true"
ts_groups="markdown=false php=false ts=true app=true scripts=false safety=false"
# name, event, head branch, head repository, wanted line, changed paths; SWITCH and AUTHOR differ from the release run where set.
expect_event() {
  local name=$1 event=$2 branch=$3 head_repo=$4
  shift 4
  FULL_AT_TURN=${SWITCH-release} HEAD_AUTHOR=${AUTHOR-$bot} EVENT=$event HEAD_BRANCH=$branch HEAD_REPO=$head_repo GH_REPO=polandy/honeycomb expect "$name" "$@"
}
expect_event release-light pull_request "$release" polandy/honeycomb "$light_groups"
SWITCH=true expect_event release-light-at-turn pull_request "$release" polandy/honeycomb "$light_groups"
RUN_ATTEMPT=1 expect_event release-first-attempt pull_request "$release" polandy/honeycomb "$light_groups"
for value in "" false TRUE Release " release" 1; do
  SWITCH=$value expect_event "release-switch-'$value'" pull_request "$release" polandy/honeycomb "$all_groups"
done
RUN_ATTEMPT=2 expect_event release-rerun pull_request "$release" polandy/honeycomb "$all_groups"
RUN_ATTEMPT=10 expect_event release-tenth-attempt pull_request "$release" polandy/honeycomb "$all_groups"
expect_event release-dispatch workflow_dispatch "" "" "$all_groups"
expect_event release-dispatch-named workflow_dispatch "$release" polandy/honeycomb "$all_groups"
expect_event release-name-from-fork pull_request "$release" someone/honeycomb "$all_groups"
for author in someone polandy "" 'polandy-release' 'dependabot[bot]' 'xpolandy-release[bot]'; do
  AUTHOR=$author expect_event "release-by-'$author'" pull_request "$release" polandy/honeycomb "$all_groups"
done
for branch in release-please--branches--main "${release}-x" "x$release" release-please--x; do
  expect_event "release-like-$branch" pull_request "$branch" polandy/honeycomb "$all_groups"
done
expect_event normal-pr pull_request feat/x polandy/honeycomb "$ts_groups" src/logic/pairing.ts
expect_event dependency-pr pull_request dependabot/npm_and_yarn/vite-7 polandy/honeycomb "$ts_groups" package-lock.json

exit $failed

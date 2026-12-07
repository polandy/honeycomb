#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/ci-changes.sh: changed paths in, one key=true|false line per job group out.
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

expect docs-only "markdown=true php=false ts=false app=false scripts=false" docs/dev/plan.md
expect mockup-only "markdown=false php=false ts=false app=false scripts=false" docs/dev/mockup/index.html
expect php-only "markdown=false php=true ts=false app=true scripts=false" lib/Controller/PageController.php
expect composer-lock "markdown=false php=true ts=false app=true scripts=false" composer.lock
expect ts-only "markdown=false php=false ts=true app=true scripts=false" src/logic/pairing.ts
expect npm-lock "markdown=false php=false ts=true app=true scripts=false" package-lock.json
expect npmrc "markdown=false php=false ts=true app=true scripts=false" .npmrc
expect e2e-spec "markdown=false php=false ts=true app=true scripts=false" tests/e2e/grid.spec.ts
expect playwright-config "markdown=false php=false ts=true app=true scripts=false" playwright.config.ts
expect e2e-container-hook "markdown=false php=false ts=false app=true scripts=false" tests/e2e/nextcloud/post-installation/enable-honeycomb.sh
expect e2e-server "markdown=false php=false ts=false app=true scripts=true" scripts/e2e-server.sh
expect e2e-image "markdown=false php=false ts=false app=true scripts=true" scripts/e2e-image.sh
expect e2e-names "markdown=false php=false ts=false app=true scripts=true" scripts/e2e-names.sh
expect nextcloud-images "markdown=false php=true ts=false app=true scripts=true" scripts/nextcloud-images.sh
expect interop-dockerfile "markdown=false php=false ts=true app=false scripts=false" tests/interop/Dockerfile
expect interop-runner "markdown=false php=false ts=true app=false scripts=true" scripts/xmp-interop.sh
expect db-test "markdown=false php=true ts=false app=false scripts=false" tests/php-db/SeriesMapperTest.php
expect php-unit-test "markdown=false php=true ts=false app=false scripts=false" tests/php/Db/MapperTest.php
expect psalm-config "markdown=false php=true ts=false app=true scripts=false" psalm.xml
expect phpunit-config "markdown=false php=true ts=false app=true scripts=false" phpunit.xml
expect cs-fixer-config "markdown=false php=true ts=false app=true scripts=false" .php-cs-fixer.dist.php
expect php-tests-only "markdown=false php=true ts=false app=false scripts=false" tests/php/A.php tests/php-db/B.php
expect php-tests-with-config "markdown=false php=true ts=false app=true scripts=false" tests/php/A.php psalm.xml
expect php-tests-with-composer "markdown=false php=true ts=false app=true scripts=false" tests/php/A.php composer.json
expect php-with-test "markdown=false php=true ts=false app=true scripts=false" lib/Db/Mapper.php tests/php/Db/MapperTest.php
expect database-script "markdown=false php=true ts=false app=true scripts=true" scripts/database.sh
expect db-test-runner "markdown=false php=true ts=false app=false scripts=true" scripts/php-db-tests.sh
expect info-xml "markdown=false php=true ts=false app=true scripts=false" appinfo/info.xml
expect workflow "markdown=true php=true ts=true app=true scripts=true" .github/workflows/ci.yml
expect verify-script "markdown=true php=true ts=true app=true scripts=true" scripts/verify.sh
expect markdownlint-config "markdown=true php=false ts=false app=false scripts=false" .markdownlint-cli2.jsonc
expect unknown-file "markdown=true php=true ts=true app=true scripts=true" tools/new-thing.bin
expect gate-test "markdown=true php=true ts=true app=true scripts=true" scripts/test-pins.sh
expect mixed "markdown=true php=true ts=false app=true scripts=false" README.md lib/Db/Mapper.php
expect empty "markdown=true php=true ts=true app=true scripts=true"

exit $failed

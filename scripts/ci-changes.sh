#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Reads changed paths on stdin and prints which CI job groups run (scripts: the gate tests, safety: the scoped mutation floor);
# an unknown path or empty input runs all. With FULL_AT_TURN release or true the first pull_request attempt of the release pull request is light, a re-run is not (docs/dev/releasing.md).
set -uo pipefail

RELEASE_BRANCH=release-please--branches--main--components--honeycomb
RELEASE_AUTHOR='polandy-release[bot]'

# Only this repository's exact branch, opened by the release app, is the release pull request; a name alone can be borrowed.
if [[ ${FULL_AT_TURN:-} == release || ${FULL_AT_TURN:-} == true ]] && [ "${EVENT:-}" = pull_request ] \
  && [ "${HEAD_BRANCH:-}" = "$RELEASE_BRANCH" ] && [ "${HEAD_AUTHOR:-}" = "$RELEASE_AUTHOR" ] \
  && [ "${HEAD_REPO:-}" = "${GH_REPO:-}" ] && [ "${RUN_ATTEMPT:-1}" = 1 ]; then
  printf '%s\n' markdown=true php=false ts=false app=false scripts=false safety=false light=true
  exit 0
fi

markdown=false php=false ts=false app=false scripts=false safety=false
all() { markdown=true php=true ts=true app=true scripts=true safety=true; }

seen=false
while IFS= read -r path; do
  [ -n "$path" ] || continue
  seen=true
  case $path in scripts/* | *.sh | .githooks/* | .github/workflows/ci.yml | .github/actions/*) scripts=true ;; esac
  case $path in
    lib/Service/Sidecar/* | lib/Service/Trash/* | lib/Service/Move/* | lib/Service/Safety/* | lib/Service/Export/*) safety=true ;;
    tests/php/Service/Sidecar/* | tests/php/Service/Trash/* | tests/php/Service/Move/* | tests/php/Service/Safety/* | tests/php/Service/Export/*) safety=true ;;
    src/logic/xmp/* | src/logic/save-queue.ts | src/logic/picture-bundle.ts) safety=true ;;
    tests/js/logic/xmp/* | tests/js/logic/save-queue.test.ts | tests/js/logic/picture-bundle.test.ts | tests/js/vitest.safety.config.ts) safety=true ;;
  esac
  case $path in
    *.md | .markdownlint*) markdown=true ;;
    .github/workflows/ci.yml | .github/actions/* | scripts/verify.sh | scripts/ci-changes*) all ;;
    .github/workflows/* | .github/dependabot.yml | .claude/* | docs/* | LICENSES/* | REUSE.toml) ;;
    release-please-config.json | .release-please-manifest.json | .gitignore) ;;
    tests/php/* | tests/php-db/* | scripts/php-db-tests.sh | *.php | composer.* | psalm* | .php-cs-fixer* | phpunit* | appinfo/* | templates/* | lib/* | scripts/database.sh | scripts/nextcloud-images.sh) php=true app=true ;;
    tests/interop/* | scripts/xmp-interop.sh) ts=true ;;
    *.ts | *.vue | src/* | package*.json | .npmrc | tsconfig* | vite* | vitest* | eslint* | .eslintrc*)
      ts=true app=true ;;
    tests/e2e/* | scripts/e2e-server.sh | scripts/e2e-image.sh | scripts/e2e-names.sh | scripts/nextcloud-images.sh | scripts/database.sh | img/* | l10n/* | css/*) app=true ;;
    *) all ;;
  esac
done
$seen || all

echo "markdown=$markdown"
echo "php=$php"
echo "ts=$ts"
echo "app=$app"
echo "scripts=$scripts"
echo "safety=$safety"

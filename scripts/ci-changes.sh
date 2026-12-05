#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Reads changed paths on stdin and prints which CI job groups run (scripts: the gate tests); an unknown path or empty input runs all.
set -uo pipefail

markdown=false php=false ts=false app=false scripts=false
all() { markdown=true php=true ts=true app=true scripts=true; }

seen=false
while IFS= read -r path; do
  [ -n "$path" ] || continue
  seen=true
  case $path in scripts/* | .github/workflows/ci.yml | .github/actions/*) scripts=true ;; esac
  case $path in
    *.md | .markdownlint*) markdown=true ;;
    .github/workflows/ci.yml | .github/actions/* | scripts/verify.sh | scripts/ci-changes*) all ;;
    .github/workflows/* | .github/dependabot.yml | .claude/* | docs/* | LICENSES/* | REUSE.toml) ;;
    release-please-config.json | .release-please-manifest.json | .gitignore) ;;
    tests/php/* | tests/php-db/* | scripts/php-db-tests.sh | psalm* | .php-cs-fixer* | phpunit*) php=true ;;
    *.php | composer.* | appinfo/* | templates/* | lib/* | scripts/database.sh | scripts/nextcloud-images.sh) php=true app=true ;;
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

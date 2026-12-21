#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Prints the Playwright container image whose tag is the @playwright/test version in package-lock.json.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

version=$(node -e 'process.stdout.write(require(process.env.PLAYWRIGHT_LOCK || "./package-lock.json").packages["node_modules/@playwright/test"].version)' 2>/dev/null) || version=
if [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "playwright-image: cannot read the @playwright/test version from package-lock.json" >&2
  exit 1
fi
echo "mcr.microsoft.com/playwright:v$version-noble"

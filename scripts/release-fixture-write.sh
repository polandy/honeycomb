#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Writes the schema and rows fixtures of the version in .release-please-manifest.json; the release-please workflow runs it on the release pull request (docs/dev/releasing.md).
set -uo pipefail

FIXTURES=tests/fixtures/schema
version=$(sed -nE 's/^[[:space:]]*"\.":[[:space:]]*"([^"]+)".*/\1/p' .release-please-manifest.json 2>/dev/null | head -n 1)
if [ -z "$version" ]; then
  echo ".release-please-manifest.json: no version for \".\""
  exit 1
fi

schema=$FIXTURES/honeycomb-$version.json
rows=$FIXTURES/release-$version.php
# Rows files of no released schema: written before the release had its number.
released=$(find "$FIXTURES" -name 'honeycomb-*.json' ! -name "honeycomb-$version.json" | sed -E 's/.*honeycomb-(.*)\.json/\1/' | sort -V)
previous=$(tail -n 1 <<<"$released")
pending=$(find "$FIXTURES" -name 'release-*.php' ! -name "release-$version.php" | sed -E 's/.*release-(.*)\.php/\1/' | { cat; echo "$previous"; } | sort -Vu | awk -v last="$previous" 'seen {print} $0 == last {seen = 1}')
if [ -n "$pending" ]; then
  if [ -f "$rows" ] || [ "$(wc -l <<<"$pending")" -gt 1 ]; then
    echo "Release $version has more than one rows file: fold $(sed "s#.*#$FIXTURES/release-&.php#" <<<"$pending" | paste -sd ' ') into $rows by hand (docs/dev/releasing.md)."
    exit 1
  fi
  mv "$FIXTURES/release-$pending.php" "$rows" || exit 1
  echo "Renamed $FIXTURES/release-$pending.php to $rows."
fi

if [ -f "$schema" ] && [ -f "$rows" ]; then
  echo "Fixtures of release $version already exist."
  exit 0
fi

[ -f "$schema" ] || scripts/schema-fixture.sh "$version" || exit 1
if [ -f "$rows" ]; then
  echo "$schema"
  exit 0
fi
if [ -z "$previous" ] || ! cmp -s "$schema" "$FIXTURES/honeycomb-$previous.json"; then
  echo "Release $version changes the schema: write $rows by hand (migrations and one row per table, docs/dev/releasing.md)."
  exit 1
fi

cat >"$rows" <<PHP
<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

/** Release $version changed no schema: the rows of its predecessor. */
return require __DIR__ . '/release-$previous.php';
PHP
echo "$rows"

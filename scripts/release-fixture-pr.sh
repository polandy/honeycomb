#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails a pull request that adds or changes a migration unless an unreleased tests/fixtures/schema/release-<version>.php lists it (docs/dev/releasing.md).
set -uo pipefail

FIXTURES=tests/fixtures/schema
base=${BASE_REF:-origin/main}
manifest=$(sed -nE 's/^[[:space:]]*"\.":[[:space:]]*"([^"]+)".*/\1/p' .release-please-manifest.json 2>/dev/null | head -n 1)
if [ -z "$manifest" ]; then
  echo ".release-please-manifest.json: no version for \".\""
  exit 1
fi

ids=$(git diff --name-only --diff-filter=AM "$base"...HEAD -- lib/Migration 2>/dev/null | sed -nE 's#^lib/Migration/Version([0-9]+Date[0-9]+)\.php$#\1#p')
if [ -z "$ids" ]; then
  echo "No migration added or changed against $base; no release fixture needed."
  exit 0
fi

# Fixtures of releases after the last released version, oldest first.
pending=$(find "$FIXTURES" -name 'release-*.php' | sed -E 's/.*release-(.*)\.php/\1/' | { cat; echo "$manifest"; } | sort -Vu | awk -v released="$manifest" 'seen {print} $0 == released {seen = 1}')
if [ -z "$pending" ]; then
  IFS=. read -r major minor _ <<<"$manifest"
  echo "This pull request changes the schema (migration $(head -n 1 <<<"$ids")): write $FIXTURES/release-$major.$((minor + 1)).0.php by hand (migrations and one row per table, docs/dev/releasing.md)."
  exit 1
fi

listed=$(for version in $pending; do cat "$FIXTURES/release-$version.php"; done)
latest=$(tail -n 1 <<<"$pending")
failed=0
for id in $ids; do
  grep -qF -- "'$id'" <<<"$listed" && continue
  echo "Migration $id is not listed in a pending release fixture: add it and one row per new table or column to $FIXTURES/release-$latest.php (docs/dev/releasing.md)."
  failed=1
done
exit $failed

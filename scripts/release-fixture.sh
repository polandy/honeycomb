#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails unless the released version of .release-please-manifest.json has its schema and rows fixtures: the release pull request adds them (docs/dev/releasing.md).
set -uo pipefail

FIXTURES=tests/fixtures/schema
manifest=$(sed -nE 's/^[[:space:]]*"\.":[[:space:]]*"([^"]+)".*/\1/p' .release-please-manifest.json 2>/dev/null | head -n 1)
if [ -z "$manifest" ]; then
  echo ".release-please-manifest.json: no version for \".\""
  exit 1
fi

failed=0
for file in "honeycomb-$manifest.json" "release-$manifest.php"; do
  [ -f "$FIXTURES/$file" ] && continue
  echo "$FIXTURES/$file is missing: release $manifest needs it (scripts/schema-fixture.sh $manifest, docs/dev/releasing.md)"
  failed=1
done
exit $failed

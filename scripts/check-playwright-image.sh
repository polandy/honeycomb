#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails on a literal playwright:vX.Y.Z image tag that differs from the @playwright/test version in package-lock.json.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

want=$(scripts/playwright-image.sh) || exit 1
want_tag=${want##*:}
failed=0
while IFS=: read -r file line text; do
  while [[ $text =~ playwright:(v[0-9]+\.[0-9]+\.[0-9]+[A-Za-z0-9.-]*) ]]; do
    [ "${BASH_REMATCH[1]}-noble" = "$want_tag" ] || [ "${BASH_REMATCH[1]}" = "$want_tag" ] ||
      { echo "$file:$line: ${BASH_REMATCH[0]} is not the lock version $want_tag"; failed=1; }
    text=${text#*"${BASH_REMATCH[0]}"}
  done
done < <(git grep -nI 'playwright:v[0-9]' -- . ':!package-lock.json' ':!scripts/test-*' ':!CHANGELOG.md' 2>/dev/null)
exit $failed

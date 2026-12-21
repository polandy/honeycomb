#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/check-playwright-image.sh: a stale literal tag fails, the lock version passes.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

lock_image=$(scripts/playwright-image.sh) || exit 1
probe=docs/dev/zz-playwright-image-probe.md
failed=0
trap 'rm -f "$probe"' EXIT

expect() {
  local name=$1 content=$2 want=$3 status=0
  printf '%s\n' "$content" >"$probe"
  git add -N "$probe"
  scripts/check-playwright-image.sh >/dev/null 2>&1 || status=1
  git rm -q --cached -f "$probe" 2>/dev/null
  [ "$status" = "$want" ] || { echo "FAIL $name: want status $want, got $status"; failed=1; }
}

expect "lock version" "docker run $lock_image" 0
expect "stale version" "docker run mcr.microsoft.com/playwright:v1.65.2-noble" 1
expect "stale second on a line" "$lock_image and mcr.microsoft.com/playwright:v0.0.1-noble" 1
expect "no literal tag" "run the image whose tag is the lock version" 0

# An unreadable or version-less lock fails loudly instead of yielding an image.
for lock in /nonexistent/package-lock.json "$(mktemp)"; do
  out=$(PLAYWRIGHT_LOCK=$lock scripts/playwright-image.sh 2>&1) && { echo "FAIL unreadable lock $lock: exit 0"; failed=1; }
  [[ $out == *"cannot read the @playwright/test version"* ]] || { echo "FAIL unreadable lock $lock: message '$out'"; failed=1; }
done
exit $failed

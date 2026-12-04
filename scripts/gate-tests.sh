#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs every scripts/test-*.sh; the one list CI and verify.sh share, so a new test joins both by its name.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

failed=0
for test in scripts/test-*.sh; do
  "$test" || { echo "FAIL $test"; failed=1; }
done
exit $failed

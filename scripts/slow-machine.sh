#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails the e2e job before any test when the build took too long for a healthy machine. Usage: slow-machine.sh <whole seconds of the build>
set -uo pipefail

# Measured on 187 e2e jobs of 42 CI runs (2026-12-29): median 14 s, slowest good job 22 s, the one slow machine 49 s.
NORMAL_SECONDS=14
LIMIT_SECONDS=35

seconds=${1-}
# At most five digits, so the comparison below cannot overflow and pass.
if ! [[ $seconds =~ ^[0-9]{1,5}$ ]]; then
  echo "::error::The build time '$seconds' is not a whole number of seconds."
  exit 2
fi
if [ "$seconds" -gt "$LIMIT_SECONDS" ]; then
  echo "::error::Slow machine: the build took $seconds s (normal $NORMAL_SECONDS s, limit $LIMIT_SECONDS s). No test ran."
  exit 1
fi

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails on a known advisory of severity high or above in package-lock.json, and on any in composer.lock.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

COMPOSER=${AUDIT_COMPOSER:-scripts/php.sh composer}

failed=0
npm audit --audit-level=high || failed=1
# shellcheck disable=SC2086 # the seam is a command with arguments
$COMPOSER audit --locked --abandoned=report || failed=1
exit $failed

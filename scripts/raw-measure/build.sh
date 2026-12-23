#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Writes the measuring page, one HTML file with everything inlined, to build/raw-measure/ and prints its path; needs npm ci.
set -euo pipefail
exec node "$(dirname "$0")/build.ts"

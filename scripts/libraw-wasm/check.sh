#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs the sample check in the pinned Playwright container: the Vitest cases, then every sample, the worker and the measuring page in Chromium, WebKit and Firefox.
# Usage: scripts/libraw-wasm/check.sh <sample folder>; needs npm ci.
set -euo pipefail
cd "$(dirname "$0")/../.." || exit 1

samples=$(realpath "${1:?usage: scripts/libraw-wasm/check.sh <sample folder>}")
docker run --rm --network none --ipc host --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -e HONEYCOMB_RAW_SAMPLES=/samples -e HONEYCOMB_RAW_SAMPLES_REQUIRED=1 \
  -v "$samples:/samples:ro" -v "$PWD:$PWD" -w "$PWD" "$(scripts/playwright-image.sh)" \
  sh -ec 'npx --no-install vitest run tests/js/raw && node scripts/libraw-wasm/browser-check.ts && scripts/raw-measure/build.sh && node scripts/raw-measure/page-check.ts'

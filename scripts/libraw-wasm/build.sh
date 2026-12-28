#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Builds src/raw/decoder/libraw.wasm and its loader from the pinned LibRaw in the pinned Emscripten container.
# Usage: scripts/libraw-wasm/build.sh [--check]; --check compares a fresh build with the committed files and changes nothing.
set -euo pipefail
cd "$(dirname "$0")/../.." || exit 1

DECODER=src/raw/decoder
mode=${1:-write}
[[ $mode == write || $mode == --check ]] || { echo "usage: scripts/libraw-wasm/build.sh [--check]" >&2; exit 2; }

source scripts/libraw-wasm/source.sh
libraw=$(libraw_source)
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT

image=$(emsdk_image)
docker run --rm --network none --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$libraw:/libraw:ro" -v "$PWD/scripts/libraw-wasm:/wrapper:ro" -v "$work:/work" \
  "$image" bash /wrapper/compile.sh

if [ "$mode" = --check ]; then
  (cd "$work/out" && sha256sum --check "$OLDPWD/$DECODER/libraw.sha256")
  (cd "$DECODER" && sha256sum --check libraw.sha256)
else
  cp "$work/out/libraw.wasm" "$work/out/libraw.mjs" "$DECODER/"
  (cd "$DECODER" && sha256sum libraw.wasm libraw.mjs >libraw.sha256)
  ls -l "$DECODER"
fi

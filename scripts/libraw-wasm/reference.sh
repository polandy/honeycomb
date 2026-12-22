#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Checks the mosaic checksums in tests/fixtures/raw-samples/ against LibRaw's own unprocessed_raw, built natively from the pinned source.
# Usage: scripts/libraw-wasm/reference.sh <sample folder>
set -euo pipefail
cd "$(dirname "$0")/../.." || exit 1

samples=$(realpath "${1:?usage: scripts/libraw-wasm/reference.sh <sample folder>}")
source scripts/libraw-wasm/source.sh
libraw=$(libraw_source)
image=$(emsdk_image)
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT

docker run --rm --network none --user "$(id -u):$(id -g)" -v "$libraw:/libraw:ro" -v "$samples:/samples:ro" -v "$work:/work" "$image" bash -euc '
  cd /libraw
  find src -name "*.cpp" ! -name "*_ph.cpp" | xargs -P "$(nproc)" -I{} sh -c '\''g++ -O2 -w -I. -DLIBRAW_NOTHREADS -c "$1" -o "/work/$(echo "$1" | tr / _).o"'\'' _ {}
  g++ -O2 -w -I. -DLIBRAW_NOTHREADS samples/unprocessed_raw.cpp /work/*.o -o /work/unprocessed_raw
  ln -s /samples/*.RAF /work/
  printf "%s\n" /work/*.RAF | xargs -P 4 -n 1 /work/unprocessed_raw -q
'

failed=0
for fixture in tests/fixtures/raw-samples/*.json; do
  file=$(jq -r .file "$fixture")
  bytes=$(jq '.metadata.width * .metadata.height * 2' "$fixture")
  # The tool writes big-endian values after a text header; the fixture holds the checksum of little-endian ones.
  sha=$(tail -c "$bytes" "$work/$file.pgm" | dd conv=swab status=none | sha256sum | cut -d' ' -f1)
  if [ "$sha" = "$(jq -r .mosaicSha256 "$fixture")" ]; then
    echo "ok   $file $sha"
  else
    echo "FAIL $file: LibRaw's own tool gives $sha, $fixture says otherwise" >&2
    failed=1
  fi
done
exit "$failed"

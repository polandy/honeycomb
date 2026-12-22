#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fetches the public RAW samples (CC0 1.0, raw.pixls.us) by SHA-256 into a cache outside the checkout and prints its folder.
# HONEYCOMB_RAW_SAMPLES names another cache folder; the sample check (tests/js/raw/samples.ts) reads the same variable.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

ARCHIVE=https://raw.pixls.us/data/Fujifilm/X-T5
SAMPLES=(
  "8695176eec781eb0baa2d03cfcd4bf9b5884efb49b9455ab88406f14dda437fc DSCF0023.RAF"        # uncompressed
  "b2a067e7fda16338f15c2532caa12b238b2415dc1c75a96a6d24d3445cfd0ae3 DSCF0021.RAF"        # lossless compressed
  "cddd7ae0c43f9280876e5fdcbdf8878718972ebd3d034d8affc8cfc6752d33dc DSCF0022.RAF"        # lossy compressed
  "b77b0352a02c5a9272f5e4ee0bfb9ba270cf7482a727f5ffb91cf1d41a280e2c DSCF4964_70-300.RAF" # crop mode
)

cache=$(realpath -m "${HONEYCOMB_RAW_SAMPLES:-${XDG_CACHE_HOME:-$HOME/.cache}/honeycomb/raw-samples}")
case $cache/ in
  "$(realpath .)"/*) echo "$cache is inside the checkout; a sample file is never committed" >&2; exit 1 ;;
esac
mkdir -p "$cache"

matches() { [ -f "$cache/$2" ] && echo "$1  $cache/$2" | sha256sum --check --status; }

# Fetches one sample unless the cache holds it; a wrong download never gets the sample's name.
fetch() {
  local sha=$1 name=$2 part=$cache/$2.part
  matches "$sha" "$name" && return 0
  curl --fail --silent --show-error --location --retry 3 --output "$part" "$ARCHIVE/$name"
  echo "$sha  $part" | sha256sum --check --status || { echo "$ARCHIVE/$name does not have the SHA-256 $sha" >&2; return 1; }
  mv "$part" "$cache/$name"
}

pids=()
for sample in "${SAMPLES[@]}"; do
  read -r sha name <<<"$sample"
  fetch "$sha" "$name" &
  pids+=($!)
done
failed=0
for pid in "${pids[@]}"; do wait "$pid" || failed=1; done
[ "$failed" -eq 0 ] && echo "$cache"
exit "$failed"

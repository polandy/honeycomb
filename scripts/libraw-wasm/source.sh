#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sourced: the pinned compiler image and the pinned LibRaw source; the commit is the one its release tag names.
source scripts/image-registry.sh

EMSDK_IMAGE=emscripten/emsdk:7.0.5@sha256:b65cf3fb6a6737d45401458342164e1e5a1f20b5917bc4dc6c445bae6a0f10c1
LIBRAW_REPOSITORY=https://github.com/LibRaw/LibRaw
LIBRAW_TAG=0.22.3
LIBRAW_COMMIT=cf02d66eb5c19d4e46df7aee0582e47a4918509a

# Prints the folder with the pinned source, fetched once into the cache; git checks the content against the commit.
libraw_source() {
  local cache=${XDG_CACHE_HOME:-$HOME/.cache}/honeycomb/libraw
  local target=$cache/$LIBRAW_TAG-$LIBRAW_COMMIT part
  if [ ! -d "$target" ]; then
    mkdir -p "$cache"
    part=$(mktemp -d "$cache/part.XXXXXX")
    git -C "$part" init --quiet
    git -C "$part" fetch --quiet --depth 1 "$LIBRAW_REPOSITORY" "$LIBRAW_COMMIT" >&2
    git -C "$part" -c advice.detachedHead=false checkout --quiet FETCH_HEAD
    mv "$part" "$target"
  fi
  [ "$(git -C "$target" rev-parse HEAD)" = "$LIBRAW_COMMIT" ] && git -C "$target" diff --quiet HEAD || {
    echo "$target is not LibRaw $LIBRAW_TAG at $LIBRAW_COMMIT; move it away and run again" >&2
    return 1
  }
  echo "$target"
}

# Prints the compiler image to run; it is over 1 GB, more than the default pull limit allows for on a slow line.
emsdk_image() { IMAGE_PULL_SECONDS=${EMSDK_PULL_SECONDS:-900} image_resolve "$EMSDK_IMAGE"; }

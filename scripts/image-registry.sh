#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sourced: pulls a digest-pinned Docker Hub image from a mirror registry first, Docker Hub last (docs/dev/ci.md).
IMAGE_MIRRORS=${IMAGE_MIRRORS-mirror.gcr.io}
IMAGE_PULL_SECONDS=${IMAGE_PULL_SECONDS:-120}

# Prints the mirror's reference of a Docker Hub <image>@sha256:<digest>; fails for an image of another registry or without a digest.
image_mirror_ref() {
  local image=$1 mirror=$2 name
  [[ $image == *@sha256:* ]] || return 1
  # A first path part with a dot or colon is a registry host, not Docker Hub.
  [[ $image == */* && ( ${image%%/*} == *.* || ${image%%/*} == *:* ) ]] && return 1
  name=${image%%@*}
  name=${name%%:*}
  [[ $name == */* ]] || name=library/$name
  echo "$mirror/$name@${image##*@}"
}

# Prints the reference to run for the pinned <image>, pulled from a mirror first and Docker Hub as the fallback; progress goes to stderr.
image_resolve() {
  local image=$1 mirror ref
  if docker image inspect "$image" >/dev/null 2>&1; then
    echo "$image"
    return 0
  fi
  for mirror in $IMAGE_MIRRORS; do
    ref=$(image_mirror_ref "$image" "$mirror") || continue
    if timeout "$IMAGE_PULL_SECONDS" docker pull "$ref" >&2; then
      echo "$ref"
      return 0
    fi
    echo "$mirror did not serve $image; trying the next registry" >&2
  done
  timeout "$IMAGE_PULL_SECONDS" docker pull "$image" >&2 && echo "$image"
}

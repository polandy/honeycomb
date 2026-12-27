#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Usage: ci-turn.sh mode   prints costly=true|false for this run (docs/dev/ci.md, "The merge turn");
#        ci-turn.sh paths  prints the changed paths of a merge turn on fanin/full, or nothing, which runs every job group.
set -uo pipefail

FULL_REF=refs/heads/fanin/full
BASE_BRANCH=main
# The compare API lists at most this many files, so a list this long may be cut off.
MAX_FILES=300
# A release changes this file, and a release never skips a job group.
RELEASE_MANIFEST=.release-please-manifest.json
event=${EVENT:?} ref=${REF:?} repo=${GH_REPO:?}

costly=true turn=false
if [ "${FULL_AT_TURN:-}" = true ]; then
  if [ "$event" = push ] && [ "$ref" = "$FULL_REF" ]; then turn=true; fi
  # A fork and a release branch run everything they ask for.
  if [ "$event" = pull_request ] && [ "${HEAD_REPO:-}" = "$repo" ] && [[ ${HEAD_BRANCH:-} != release-please--* ]]; then costly=false; fi
fi

case "${1:-}" in
  mode) echo "costly=$costly" ;;
  paths)
    [ "$turn" = true ] || exit 0
    answer=$(gh api "repos/$repo/compare/$BASE_BRANCH...${COMMIT_SHA:?}") || exit 0
    jq -r --argjson max "$MAX_FILES" --arg manifest "$RELEASE_MANIFEST" '.files | arrays | select(length < $max)
      | [.[] | .filename, (.previous_filename // empty)] | select(index($manifest) == null) | .[]' <<<"$answer" || exit 0
    ;;
  *) echo "usage: ci-turn.sh mode | paths" >&2; exit 1 ;;
esac

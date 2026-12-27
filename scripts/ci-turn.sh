#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Usage: ci-turn.sh mode   prints quick=true|false and costly=true|false for this run (docs/dev/ci.md, "The merge turn");
#        ci-turn.sh paths  prints the changed paths of a costly-only run, or nothing, which runs every job group.
set -uo pipefail

FULL_REF=refs/heads/fanin/full
BASE_BRANCH=main
# The compare API lists at most this many files, so a list this long may be cut off.
MAX_FILES=300
event=${EVENT:?} ref=${REF:?} repo=${GH_REPO:?}

quick=true costly=true
if [ "${FULL_AT_TURN:-}" = true ]; then
  if [ "$event" = push ] && [ "$ref" = "$FULL_REF" ]; then quick=false; fi
  # A fork and the release pull request run everything they ask for.
  if [ "$event" = pull_request ] && [ "${HEAD_REPO:-}" = "$repo" ] && [[ ${HEAD_BRANCH:-} != release-please--* ]]; then costly=false; fi
fi

case "${1:-}" in
  mode) printf '%s\n' "quick=$quick" "costly=$costly" ;;
  paths)
    [ "$quick" = false ] || exit 0
    answer=$(gh api "repos/$repo/compare/$BASE_BRANCH...${COMMIT_SHA:?}") || exit 0
    jq -r --argjson max "$MAX_FILES" '.files | arrays | select(length < $max) | .[] | .filename, (.previous_filename // empty)' <<<"$answer" || exit 0
    ;;
  *) echo "usage: ci-turn.sh mode | paths" >&2; exit 1 ;;
esac

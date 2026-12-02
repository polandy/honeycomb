#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sourced by verify.sh: the tier (tiered or full) and the per-tree record of a green run.

# Prints "full" for --full or VERIFY_FULL=1, else "tiered".
verify_mode() {
  if [ "${1:-}" = --full ] || [ "${VERIFY_FULL:-}" = 1 ]; then
    echo full
  else
    echo tiered
  fi
}

# Where green runs are recorded; shared by the worktrees of one clone.
verify_record_dir() { echo "$(git rev-parse --git-common-dir)/honeycomb-verify"; }

# Prints a key for the working tree as it is now (tracked, untracked, uncommitted), the base --changed compares with and the branch's commit messages.
verify_key() {
  local index tree
  index=$(mktemp -u)
  tree=$(GIT_INDEX_FILE=$index git add -A >/dev/null 2>&1 && GIT_INDEX_FILE=$index git write-tree) || tree=
  rm -f "$index"
  [ -n "$tree" ] || return 1
  { echo "$tree"; git rev-parse "${VERIFY_BASE:-origin/main}" 2>/dev/null; git log --format=%B "${VERIFY_BASE:-origin/main}..HEAD" 2>/dev/null; } | sha1sum | cut -d' ' -f1
}

# Succeeds and says so when this tree already passed in this tier or in the full one.
verify_reuse() {
  local mode=$1 key dir tier
  [ "${VERIFY_FORCE:-}" = 1 ] && return 1
  key=$(verify_key) || return 1
  dir=$(verify_record_dir)
  for tier in full "$mode"; do
    if [ -e "$dir/$key.$tier" ]; then
      echo "reused: this tree already passed verify ($tier); VERIFY_FORCE=1 runs it again"
      return 0
    fi
  done
  return 1
}

# Records a green run of this tree in this tier.
verify_remember() {
  local key dir
  key=$(verify_key) || return 0
  dir=$(verify_record_dir)
  mkdir -p "$dir" && : >"$dir/$key.$1"
}

# Records a green run of this tree in this tier, and nothing after a red one ($1 tier, $2 failed).
verify_finish() {
  [ "$2" -eq 0 ] || return 0
  verify_remember "$1"
}

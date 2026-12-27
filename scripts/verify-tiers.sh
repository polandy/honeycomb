#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sourced by verify.sh: the tier (tiered or full), the files eslint reads in it and the per-tree record of a green run.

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

# Succeeds and says so when tree key $2 already passed in tier $1 or in the full one.
verify_reuse() {
  local mode=$1 key=$2 dir tier
  [ "${VERIFY_FORCE:-}" = 1 ] && return 1
  [ -n "$key" ] || return 1
  dir=$(verify_record_dir)
  for tier in full "$mode"; do
    if [ -e "$dir/$key.$tier" ]; then
      echo "reused: this tree already passed verify ($tier); VERIFY_FORCE=1 runs it again"
      return 0
    fi
  done
  return 1
}

# Records a green run in tier $1 under key $3, taken before the first step, unless the tree changed since; nothing after a red one ($2 failed) or without a key.
verify_finish() {
  local dir
  [ "$2" -eq 0 ] && [ -n "$3" ] || return 0
  [ "$(verify_key)" = "$3" ] || { echo "not recorded: the tree changed during the run"; return 0; }
  dir=$(verify_record_dir)
  mkdir -p "$dir" && : >"$dir/$3.$1"
}

# A change of one of these can turn an unchanged file red, so eslint reads the whole repository.
ESLINT_INPUTS='^(eslint[^/]*|package[^/]*\.json|appinfo/info\.xml|docs/dev/lint-rules\.md|scripts/eslint-rules/.*|(.*/)?tsconfig[^/]*)$'
# The file types and the ignored folder of eslint.config.mjs.
ESLINT_FILES='\.([cm]?[jt]s|[jt]sx|vue|jsonc?)$'
ESLINT_IGNORED='^docs/dev/mockup/'

# Prints the paths the branch changes against its base, committed or not, deleted and untracked ones included; fails, for the full check, without the base or for a name git quotes (", \, control characters).
changed_paths() {
  local paths
  paths=$(git -c core.quotePath=false diff --name-only --no-renames "${VERIFY_BASE:-origin/main}" -- \
    && git -c core.quotePath=false ls-files -o --exclude-standard) || return 1
  if LC_ALL=C grep -q '^"' <<<"$paths"; then return 1; fi
  printf '%s\n' "$paths"
}

# Runs the gate tests, which only prove scripts/**; CI's changed-paths job makes the same call.
gate_tests_step() {
  local changed
  if [ "$1" = full ] || ! changed=$(changed_paths) || [[ $(LC_ALL=C scripts/ci-changes.sh <<<"$changed") == *scripts=true* ]]; then
    step "gate tests" scripts/gate-tests.sh
  else
    skip "gate tests"
  fi
}

# Prints the paths on stdin that exist and that eslint reads; compares bytes, since a path need not be UTF-8.
eslint_files() {
  local path
  local -x LC_ALL=C
  sort -u | grep -E "$ESLINT_FILES" | grep -vE "$ESLINT_IGNORED" | while IFS= read -r path; do
    [ -f "$path" ] && printf '%s\n' "$path"
  done
}

# Starts eslint beside the other parallel steps: on the changed files in the tiered run, else on the whole repository.
eslint_step() {
  local changed files=() eslint=(npx eslint --cache --cache-location node_modules/.cache/eslint)
  if [ "$1" = full ] || ! changed=$(changed_paths) || LC_ALL=C grep -qE "$ESLINT_INPUTS" <<<"$changed"; then
    parallel_step "eslint (all files)" "${eslint[@]}"
    return
  fi
  LC_ALL=C mapfile -t files < <(eslint_files <<<"$changed")
  if [ "${#files[@]}" -eq 0 ]; then
    skip "eslint (no changed file to lint)"
  else
    parallel_step "eslint (changed files: ${#files[@]})" "${eslint[@]}" -- "${files[@]}"
  fi
}

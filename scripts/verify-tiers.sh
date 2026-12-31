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
  # With a split index git would delete the checkout's own shared index file.
  local own_index=(git -c core.splitIndex=false)
  index=$(mktemp -u)
  tree=$(GIT_INDEX_FILE=$index "${own_index[@]}" add -A >/dev/null 2>&1 && GIT_INDEX_FILE=$index "${own_index[@]}" write-tree) || tree=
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
ESLINT_INPUTS='^((.*/)?\.gitignore|eslint[^/]*|package[^/]*\.json|appinfo/info\.xml|docs/dev/lint-rules\.md|scripts/eslint-rules/.*|(.*/)?tsconfig[^/]*)$'
# The file types and the ignored folder of eslint.config.mjs.
ESLINT_FILES='\.([cm]?[jt]s|[jt]sx|vue|jsonc?)$'
ESLINT_IGNORED='^docs/dev/mockup/'
# The only files linted alone: type-aware rules in other files read the types of every other one.
ESLINT_TESTS='\.(spec|test)\.ts$'
# What gives a test file types that other files see without importing it.
GLOBAL_TYPES='(^|[^[:alnum:]_])declare[[:space:]]|<reference[[:space:]]'

# Prints the paths the branch changes against its base, committed or not, deleted and untracked ones included; fails, for the full check, without the base or for a name git quotes (", \, control characters).
changed_paths() {
  local paths
  paths=$(git -c core.quotePath=false diff --name-only --no-renames "${VERIFY_BASE:-origin/main}" -- \
    && git -c core.quotePath=false ls-files -o --exclude-standard) || return 1
  if LC_ALL=C grep -q '^"' <<<"$paths"; then return 1; fi
  printf '%s\n' "$paths"
}

# Runs the gate tests, which prove the scripts and shell scripts; CI's changed-paths job makes the same call.
gate_tests_step() {
  local changed
  if [ "$1" = full ] || ! changed=$(changed_paths) || [[ $(LC_ALL=C scripts/ci-changes.sh <<<"$changed") == *scripts=true* ]]; then
    step "gate tests" scripts/gate-tests.sh
  else
    skip "gate tests"
  fi
}

# Prints the paths on stdin that eslint reads, deleted ones included; compares bytes, since a path need not be UTF-8.
eslint_paths() { LC_ALL=C sort -u | LC_ALL=C grep -E "$ESLINT_FILES" | LC_ALL=C grep -vE "$ESLINT_IGNORED"; }

# Succeeds when the source on stdin is a module that adds no global types, so other files see it only by importing it.
own_types_only() {
  local source
  source=$(LC_ALL=C tr -d '\0')
  LC_ALL=C grep -qE '^(import|export)[[:space:]{*]' <<<"$source" && ! LC_ALL=C grep -qE "$GLOBAL_TYPES" <<<"$source"
}

# Succeeds unless every path on stdin is a test file that no other file can see, now or in the base; in doubt it succeeds.
types_reach_others() {
  local path name ending quote imports=()
  local -x LC_ALL=C
  while IFS= read -r path; do
    [[ $path =~ $ESLINT_TESTS ]] || return 0
    [ ! -e "$path" ] || own_types_only <"$path" || return 0
    if git cat-file -e "${VERIFY_BASE:-origin/main}:$path" 2>/dev/null; then
      git show "${VERIFY_BASE:-origin/main}:$path" | own_types_only || return 0
    fi
    name=${path##*/}
    for ending in '' .ts .js; do
      for quote in "'" '"' '`'; do imports+=(-e "/${name%.ts}$ending$quote"); done
    done
  done
  [ "${#imports[@]}" -gt 0 ] || return 1
  git grep --untracked -qF "${imports[@]}" -- '*.ts' '*.vue' '*.[cm]ts' '*.tsx' '*.js' '*.[cm]js' '*.jsx'
  [ $? -ne 1 ]
}

# Starts eslint beside the other parallel steps: in the tiered run on the changed test files alone when nothing else changed, else on the whole repository.
eslint_step() {
  local changed paths path files=() eslint=(npx eslint --cache --cache-location node_modules/.cache/eslint)
  if [ "$1" = full ] || ! changed=$(changed_paths) || LC_ALL=C grep -qE "$ESLINT_INPUTS" <<<"$changed"; then
    parallel_step "eslint (all files)" "${eslint[@]}"
    return
  fi
  paths=$(eslint_paths <<<"$changed")
  if [ -n "$paths" ] && types_reach_others <<<"$paths"; then
    parallel_step "eslint (all files)" "${eslint[@]}"
    return
  fi
  while IFS= read -r path; do
    [ ! -f "$path" ] || files+=("$path")
  done <<<"$paths"
  if [ "${#files[@]}" -eq 0 ]; then
    skip "eslint (no changed file to lint)"
  else
    parallel_step "eslint (changed test files: ${#files[@]})" "${eslint[@]}" -- "${files[@]}"
  fi
}

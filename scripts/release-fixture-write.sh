#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Writes the schema and rows fixtures of the version in .release-please-manifest.json and folds the pending rows files into them; the release-please workflow runs it on the release pull request (docs/dev/releasing.md).
set -uo pipefail

FIXTURES=tests/fixtures/schema
# Up to here three migrations were released in no rows file; every later one must be listed.
LAST_UNCHECKED_MIGRATION=220
version=$(sed -nE 's/^[[:space:]]*"\.":[[:space:]]*"([^"]+)".*/\1/p' .release-please-manifest.json 2>/dev/null | head -n 1)
if [ -z "$version" ]; then
  echo ".release-please-manifest.json: no version for \".\""
  exit 1
fi

schema=$FIXTURES/honeycomb-$version.json
rows=$FIXTURES/release-$version.php
branch=$(git symbolic-ref --quiet --short HEAD)
if [[ $branch != release-please--* ]]; then
  if [ -f "$schema" ] && [ -f "$rows" ]; then
    echo "Fixtures of release $version already exist."
    exit 0
  fi
  echo "Run this on the release pull request's branch (release-please--*), not on ${branch:-a detached HEAD}."
  exit 1
fi

# The changelog of the release branch names every release and this one; the newest other one is the last released version.
last=$(sed -nE 's/^#+ \[?([0-9]+\.[0-9]+\.[0-9]+).*/\1/p' CHANGELOG.md 2>/dev/null | grep -vxF -- "$version" | sort -V | tail -n 1)
if [ -z "$last" ] || [ "$(printf '%s\n' "$last" "$version" | sort -V | tail -n 1)" != "$version" ]; then
  echo "CHANGELOG.md: no release before $version, or a newer one is released already."
  exit 1
fi
if [ ! -f "$FIXTURES/release-$last.php" ]; then
  echo "$FIXTURES/release-$last.php is missing: release $version builds on it."
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT

# Prints the versions after the last release that have a fixture $1<version>$2, oldest first.
unreleased() {
  find "$FIXTURES" -name "$1*$2" | sed -E "s/.*$1(.*)$2/\1/" | { cat; echo "$last"; } | sort -Vu |
    awk -v released="$last" 'seen {print} $0 == released {seen = 1}'
}
# Prints the version whose rows file the rows file of version $1 requires.
base_of() { sed -nE "s#^.*require __DIR__ \. '/release-(.*)\.php';#\1#p" "$FIXTURES/release-$1.php" | head -n 1; }
# Prints the migrations the rows files $@ list, comment lines left out.
listed() { cat /dev/null "$@" | grep -vE '^[[:space:]]*//' | grep -oE "'[0-9]+Date[0-9]+'" | tr -d "'"; }

pending=$(unreleased release- .php)
others=$(grep -vxF -- "$version" <<<"$pending")
sources=()
for v in $pending; do sources+=("$FIXTURES/release-$v.php"); done

released=()
for file in "$FIXTURES"/release-*.php; do
  v=${file##*/release-}
  v=${v%.php}
  # A released version has its schema too; a rows file without one is a pending file that was left behind.
  grep -qxF -- "$v" <<<"$pending" || [ ! -f "$FIXTURES/honeycomb-$v.json" ] || released+=("$file")
done
known=$(listed "${released[@]}" "${sources[@]}")
unlisted=0
for file in lib/Migration/Version*Date*.php; do
  id=${file##*/Version}
  id=${id%.php}
  number=${id%%Date*}
  # Without any migration the glob stays unexpanded and is no number.
  [[ $number =~ ^[0-9]+$ ]] || continue
  ((10#$number > LAST_UNCHECKED_MIGRATION)) || continue
  grep -qxF -- "$id" <<<"$known" && continue
  echo "Migration $id is listed in no rows file: write $rows by hand (migrations and one row per table, docs/dev/releasing.md)."
  unlisted=1
done
[ "$unlisted" -eq 0 ] || exit 1

own_base=
[ ! -f "$rows" ] || own_base=$(base_of "$version")
if [ -z "$others" ] && [ -f "$rows" ] && { [ -z "$own_base" ] || [ "$own_base" = "$last" ]; }; then
  if [ -f "$schema" ]; then
    echo "Fixtures of release $version already exist."
    exit 0
  fi
  scripts/schema-fixture.sh "$version" || exit 1
  echo "$schema"
  exit 0
fi

# Orders the pending files by their first migration, a file after the pending one it builds on.
remaining=$(for v in $pending; do echo "$(listed "$FIXTURES/release-$v.php" | sort | head -n 1) $v"; done | sort -k1,1 -k2,2V | sed 's/.* //')
ordered=()
while [ -n "$remaining" ]; do
  next=
  for v in $remaining; do
    grep -qxF -- "$(base_of "$v")" <<<"$remaining" && continue
    next=$v
    break
  done
  if [ -z "$next" ]; then
    echo "The pending rows files $(sort -V <<<"$remaining" | paste -sd ' ') build on each other."
    exit 1
  fi
  ordered+=("$FIXTURES/release-$next.php")
  remaining=$(grep -vxF -- "$next" <<<"$remaining")
done

# Chains the arrays of the pending files as steps: each `return [` becomes the `$previous` of the next step, whichever file it was written on.
: >"$work/steps"
if [ "${#ordered[@]}" -gt 0 ]; then
  awk -v out="$work/steps" '
    function refuse(file, what) { print file ": " what; refused = 1; exit 1 }
    function finish(file,    table, id) {
      if (block in blocks) return
      if (count > 0 && !index(code, "...$previous[\047migrations\047]")) refuse(file, "does not start from $previous[\047migrations\047], so the fold would lose migrations.")
      if (count > 0 && !index(code, "...$previous[\047rows\047],")) refuse(file, "does not start from $previous[\047rows\047], so the fold would lose rows.")
      rest = code
      while (match(rest, /\047[0-9]+Date[0-9]+\047/)) {
        id = substr(rest, RSTART + 1, RLENGTH - 2)
        rest = substr(rest, RSTART + RLENGTH)
        if (id in ids) refuse(file, "lists migration " id ", which another pending rows file lists with other rows.")
        ids[id] = 1
      }
      rest = code
      while (match(rest, /\047honeycomb_[a-z0-9_]+\047 =>/)) {
        table = substr(rest, RSTART + 1, RLENGTH - 5)
        rest = substr(rest, RSTART + RLENGTH)
        if (table in tables && !index(code, "...$previous[\047rows\047][\047" table "\047]")) refuse(file, "replaces the row of " table " of another pending rows file: extend $previous[\047rows\047][\047" table "\047].")
        tables[table] = 1
      }
      blocks[block] = 1
      steps[++count] = block
    }
    FNR == 1 { if (open) refuse(last, "ends inside its array."); last = FILENAME }
    open {
      if ($0 == "];") { open = 0; finish(FILENAME); next }
      block = block $0 "\n"
      if ($0 !~ /^[ \t]*\/\//) code = code $0 "\n"
      next
    }
    /^(\$previous =|return) \[$/ { open = 1; block = ""; code = ""; next }
    /^$/ || /^<\?php$/ || /^\/\// || /^\/\*\*/ || /^ \*/ || /^declare\(strict_types=1\);$/ { next }
    /^(\$previous =|return) require __DIR__ \. \047\/release-[0-9.]+\.php\047;$/ { next }
    { refuse(FILENAME, "cannot fold the line: " $0) }
    END {
      if (refused) exit 1
      if (open) refuse(last, "ends inside its array.")
      for (i = 1; i <= count; i++) printf "%s%s [\n%s];\n", (i > 1 ? "\n" : ""), (i < count ? "$previous =" : "return"), steps[i] >out
    }
  ' "${ordered[@]}" || exit 1
fi

scripts/schema-fixture.sh "$version" || exit 1
header="<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);
"
if [ -s "$work/steps" ]; then
  numbers=$(listed "$work/steps" | sed 's/Date.*//' | paste -sd ',' | sed 's/,/, /g')
  cat - "$work/steps" >"$work/rows" <<PHP
$header
\$previous = require __DIR__ . '/release-$last.php';

/** Release $version ran the migrations $numbers, folded from the pending rows files: the rows of its predecessor with theirs. */
PHP
elif cmp -s "$schema" "$FIXTURES/honeycomb-$last.json"; then
  cat >"$work/rows" <<PHP
$header
/** Release $version changed no schema: the rows of its predecessor. */
return require __DIR__ . '/release-$last.php';
PHP
else
  echo "Release $version changes the schema: write $rows by hand (migrations and one row per table, docs/dev/releasing.md)."
  exit 1
fi

cp "$work/rows" "$rows" || exit 1
for v in $others; do rm "$FIXTURES/release-$v.php" || exit 1; done
# The schema of a version this release was to have before release-please raised it.
for v in $(unreleased honeycomb- .json | grep -vxF -- "$version"); do rm "$FIXTURES/honeycomb-$v.json" || exit 1; done
echo "$rows"

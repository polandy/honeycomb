#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Writes the schema and rows fixtures of the version in .release-please-manifest.json and folds the pending rows files into them; the release-please workflow runs it on the release pull request (docs/dev/releasing.md).
set -uo pipefail

FIXTURES=tests/fixtures/schema
# Released in no rows file, before every migration had to be listed.
RELEASED_UNLISTED="000206Date20261212120000 000208Date20261213120000 000209Date20261213150000"
# The classes of lib/Migration that are no migration.
HELPERS="ExistingTablesException ReinstallBeforeBaseline"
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

# What is released is what the remote's main and tags say; a local origin/main may be older than the last release.
remote=origin
[ -z "${GH_TOKEN:-}" ] || [ -z "${REPO:-}" ] || remote=https://x-access-token:$GH_TOKEN@github.com/$REPO.git
# A depth would turn a full clone shallow.
depth=()
[ "$(git rev-parse --is-shallow-repository)" != true ] || depth=(--depth=1)
if ! git fetch --quiet --no-tags "${depth[@]}" "$remote" main 2>/dev/null || ! tags=$(git ls-remote --tags "$remote" 2>/dev/null); then
  echo "Cannot read main and the tags of the remote: they say what is released."
  exit 1
fi
on_main=$(git ls-tree --name-only FETCH_HEAD "$FIXTURES/") || exit 1
if grep -qxF -- "$schema" <<<"$on_main" && grep -qxF -- "$rows" <<<"$on_main"; then
  echo "Release $version is on main already: its fixtures stay as they are."
  exit 0
fi
last=$(sed -nE 's#^.*/honeycomb-([0-9.]+)\.json$#\1#p' <<<"$on_main" | sort -V | tail -n 1)
if [ -z "$last" ] || [ "$version" = "$last" ] || [ "$(printf '%s\n' "$last" "$version" | sort -V | tail -n 1)" != "$version" ]; then
  echo "Release $version is not newer than ${last:-any release}, the last release on main."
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
# awk functions on the text of a rows file: without comments, and its migration ids.
# shellcheck disable=SC2016
AWK_LIB='
  function uncommented(text,    i, c, two, quote, out) {
    for (i = 1; i <= length(text); i++) {
      c = substr(text, i, 1)
      two = substr(text, i, 2)
      if (quote != "") {
        if (c == "\\") { out = out two; i++; continue }
        if (c == quote) quote = ""
      } else if (two == "//" || c == "#") {
        while (i < length(text) && substr(text, i + 1, 1) != "\n") i++
        continue
      } else if (two == "/*") {
        for (i += 2; i <= length(text) && substr(text, i, 2) != "*/"; i++);
        i++
        continue
      } else if (c == "\047" || c == "\"") quote = c
      out = out c
    }
    return out
  }
  # The ids of every migrations array of uncommented code, each with a space after it.
  function migrations(code,    out, i, c, depth, list) {
    while (match(code, /[\047"]migrations[\047"][ \t\n]*=>[ \t\n]*\[/)) {
      code = substr(code, RSTART + RLENGTH)
      depth = 1
      for (i = 1; i <= length(code) && depth > 0; i++) {
        c = substr(code, i, 1)
        if (c == "[") depth++
        if (c == "]") depth--
      }
      list = substr(code, 1, i - 1)
      code = substr(code, i)
      while (match(list, /[\047"][0-9][0-9A-Za-z_]*[\047"]/)) {
        out = out substr(list, RSTART + 1, RLENGTH - 2) " "
        list = substr(list, RSTART + RLENGTH)
      }
    }
    return out
  }
'
# Prints the lines of code of the rows files $@ as a sorted set: without comments, white space, prologue and the opening word of a step.
code_lines() {
  local file
  for file in "$@"; do awk "$AWK_LIB"' { text = text $0 "\n" } END { printf "%s", uncommented(text) }' "$file"; done | tr -d ' \t' |
    sed -E "/^(\\\$previous=|return)require__DIR__\.'\/release-[0-9.]+\.php';$/d; s/^return\[$/\$previous=[/" |
    grep -vxF -e '<?php' -e 'declare(strict_types=1);' -e '' | sort -u
}
# Prints the migrations the rows files $@ list.
listed() {
  local file
  for file in "$@"; do awk "$AWK_LIB"' { text = text $0 "\n" } END { print migrations(uncommented(text)) }' "$file"; done | tr -s ' ' '\n' | grep .
}

pending=$(unreleased release- .php)
others=$(grep -vxF -- "$version" <<<"$pending")
sources=()
for v in $pending; do sources+=("$FIXTURES/release-$v.php"); done

for v in $({ echo "$version"; echo "$pending"; unreleased honeycomb- .json; } | sort -Vu); do
  grep -qE "refs/tags/v${v//./\\.}(\^\{\})?$" <<<"$tags" || continue
  echo "Version $v is released (tag v$v), but its fixtures are not on main: add them there by hand, nothing is folded."
  exit 1
done

released=()
for file in "$FIXTURES"/release-*.php; do
  v=${file##*/release-}
  v=${v%.php}
  # A released version has its schema too; a rows file without one is a pending file that was left behind.
  grep -qxF -- "$v" <<<"$pending" || [ ! -f "$FIXTURES/honeycomb-$v.json" ] || released+=("$file")
done
known=$(tr ' ' '\n' <<<"$RELEASED_UNLISTED $HELPERS"; listed "${released[@]}" "${sources[@]}")
unlisted=0
while IFS= read -r file; do
  id=$(basename "${file%.*}")
  id=${id#Version}
  grep -qxF -- "$id" <<<"$known" && continue
  echo "$file is listed in no rows file: write $rows by hand (migrations and one row per table, docs/dev/releasing.md)."
  unlisted=1
done < <(find lib/Migration -iname '*.php' | sort)
[ "$unlisted" -eq 0 ] || exit 1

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
  # The tables the released files have a row of: a pending file extends that row, too.
  tables=$(cat "${released[@]}" | grep -oE "'honeycomb_[a-z0-9_]+'[[:space:]]*=>" | grep -oE 'honeycomb_[a-z0-9_]+' | sort -u | tr '\n' ' ')
  awk -v out="$work/steps" -v released="$tables" "$AWK_LIB"'
    function refuse(file, what) { print file ": " what; refused = 1; exit 1 }
    # Whether the array of `key` in the code without white space opens with the spread of its predecessor.
    function spreads(flat, key,    at) {
      at = "\047" key "\047=>[...$previous[\047" key "\047]"
      return index(flat, at ",") || index(flat, at "]")
    }
    function finish(file,    code, flat, list, n, i, table) {
      if (block in blocks) return
      code = uncommented(block)
      flat = code
      gsub(/[ \t\n]+/, "", flat)
      if (!spreads(flat, "migrations")) refuse(file, "does not start from $previous[\047migrations\047], so the fold would lose migrations.")
      if (!spreads(flat, "rows")) refuse(file, "does not start from $previous[\047rows\047], so the fold would lose rows.")
      n = split(migrations(code), list, " ")
      for (i = 1; i <= n; i++) {
        if (list[i] in ids) refuse(file, "lists migration " list[i] ", which another pending rows file lists with other rows.")
        ids[list[i]] = 1
      }
      while (match(flat, /[\047"]honeycomb_[a-z0-9_]+[\047"]=>/)) {
        table = substr(flat, RSTART + 1, RLENGTH - 4)
        flat = substr(flat, RSTART + RLENGTH)
        if (table in tables && index(flat, "[...$previous[\047rows\047][\047" table "\047]") != 1) refuse(file, "replaces the row of " table ": extend $previous[\047rows\047][\047" table "\047].")
        tables[table] = 1
      }
      blocks[block] = 1
      steps[++count] = block
    }
    BEGIN { n = split(released, names, " "); for (i = 1; i <= n; i++) tables[names[i]] = 1 }
    FNR == 1 { if (open || comment != "") refuse(last, "ends inside its array or a comment."); last = FILENAME }
    open {
      if ($0 == "];") { open = 0; finish(FILENAME); next }
      block = block $0 "\n"
      next
    }
    # A comment may span lines: the mark behind the text stays only when no comment is open.
    {
      comment = comment $0 "\n"
      rest = uncommented(comment "\001")
      if (rest !~ /\001$/) next
      comment = ""
      if (rest ~ /^[ \t\n]*\001$/) next
    }
    /^(\$previous =|return) \[$/ { open = 1; block = ""; next }
    /^<\?php$/ || /^declare\(strict_types=1\);$/ { next }
    /^(\$previous =|return) require __DIR__ \. \047\/release-[0-9.]+\.php\047;$/ { next }
    { refuse(FILENAME, "cannot fold the line: " $0) }
    END {
      if (refused) exit 1
      if (open || comment != "") refuse(last, "ends inside its array or a comment.")
      for (i = 1; i <= count; i++) printf "%s%s [\n%s];\n", (i > 1 ? "\n" : ""), (i < count ? "$previous =" : "return"), steps[i] >out
    }
  ' "${ordered[@]}" || exit 1
  if [ "$(listed "${ordered[@]}" | sort -u)" != "$(listed "$work/steps" | sort -u)" ] || [ "$(code_lines "${ordered[@]}")" != "$(code_lines "$work/steps")" ]; then
    echo "The fold of ${ordered[*]} would not hold every migration and row they list: nothing is written."
    exit 1
  fi
fi

own_base=
[ ! -f "$rows" ] || own_base=$(base_of "$version")
if [ -z "$others" ] && [ -f "$rows" ] && [ "$own_base" = "$last" ]; then
  if [ -f "$schema" ]; then
    echo "Fixtures of release $version already exist."
    exit 0
  fi
  scripts/schema-fixture.sh "$version" || exit 1
  echo "$schema"
  exit 0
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
# The schema of a version this release was to have before release-please raised it; main holds none of those.
for v in $(unreleased honeycomb- .json | grep -vxF -- "$version"); do
  grep -qxF -- "$FIXTURES/honeycomb-$v.json" <<<"$on_main" && continue
  rm "$FIXTURES/honeycomb-$v.json" || exit 1
done
echo "$rows"

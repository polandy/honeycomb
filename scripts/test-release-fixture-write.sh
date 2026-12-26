#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/release-fixture-write.sh: it writes the fixtures of the released version, with a fake schema-fixture.sh.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
script=$PWD/release-fixture-write.sh

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0
# Runs the script in a tree at manifest version $2 whose schema is $3 and whose previous release schema is $4; checks status, message and written files.
expect() {
  local name=$1 version=$2 schema=$3 previous=$4 want=$5 fragment=$6 php=$7 got=pass out dir
  dir=$work/tree
  rm -rf "${dir:?}" && mkdir -p "$dir/tests/fixtures/schema" "$dir/scripts"
  printf '{\n  ".": "%s"\n}\n' "$version" >"$dir/.release-please-manifest.json"
  printf '%s' "$previous" >"$dir/tests/fixtures/schema/honeycomb-0.6.0.json"
  printf '<?php\nreturn [];\n' >"$dir/tests/fixtures/schema/release-0.6.0.php"
  printf '#!/usr/bin/env bash\nprintf %%s %s >tests/fixtures/schema/honeycomb-$1.json\n' "'$schema'" >"$dir/scripts/schema-fixture.sh"
  chmod +x "$dir/scripts/schema-fixture.sh"
  out=$(cd "$dir" && "$script" 2>&1) || got=fail
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out"; then
    echo "FAIL $name: want $want '$fragment' got $got '$out'"
    failed=1
  fi
  if [ "$php" = yes ] && ! grep -qF "release-0.6.0.php" "$dir/tests/fixtures/schema/release-$version.php" 2>/dev/null; then
    echo "FAIL $name: release-$version.php does not return its predecessor's rows"
    failed=1
  fi
  if [ "$php" = no ] && [ -e "$dir/tests/fixtures/schema/release-$version.php" ]; then
    echo "FAIL $name: release-$version.php must not be written"
    failed=1
  fi
}

expect unchanged-schema 0.7.0 '{"a":1}' '{"a":1}' pass "release-0.7.0.php" yes
expect changed-schema 0.7.0 '{"a":2}' '{"a":1}' fail "write tests/fixtures/schema/release-0.7.0.php" no
expect manifest-missing "" '{"a":1}' '{"a":1}' fail "no version" no

dir=$work/tree
rm -rf "${dir:?}" && mkdir -p "$dir/tests/fixtures/schema" "$dir/scripts"
printf '{\n  ".": "0.6.0"\n}\n' >"$dir/.release-please-manifest.json"
: >"$dir/tests/fixtures/schema/honeycomb-0.6.0.json"
: >"$dir/tests/fixtures/schema/release-0.6.0.php"
if ! (cd "$dir" && "$script" 2>&1) | grep -qF "already"; then
  echo "FAIL both-present: want a no-op saying the fixtures already exist"
  failed=1
fi

# The rows file landed before the release (changed schema): the script writes the schema file and passes.
dir=$work/tree
rm -rf "${dir:?}" && mkdir -p "$dir/tests/fixtures/schema" "$dir/scripts"
printf '{\n  ".": "0.7.0"\n}\n' >"$dir/.release-please-manifest.json"
printf '{"a":1}' >"$dir/tests/fixtures/schema/honeycomb-0.6.0.json"
printf '<?php\nreturn [];\n' >"$dir/tests/fixtures/schema/release-0.6.0.php"
printf '<?php\nreturn [1];\n' >"$dir/tests/fixtures/schema/release-0.7.0.php"
printf '#!/usr/bin/env bash\nprintf %%s %s >tests/fixtures/schema/honeycomb-$1.json\n' "'{\"a\":2}'" >"$dir/scripts/schema-fixture.sh"
chmod +x "$dir/scripts/schema-fixture.sh"
if ! out=$(cd "$dir" && "$script" 2>&1); then
  echo "FAIL rows-prewritten: want pass, got '$out'"
  failed=1
elif [ ! -f "$dir/tests/fixtures/schema/honeycomb-0.7.0.json" ] || ! grep -qF "return [1];" "$dir/tests/fixtures/schema/release-0.7.0.php"; then
  echo "FAIL rows-prewritten: want the schema written and the rows file kept"
  failed=1
fi

# A tree at manifest version 0.6.1: released 0.6.0, schema changed, and a rows file per further argument.
pending_tree() {
  local version
  dir=$work/tree
  rm -rf "${dir:?}" && mkdir -p "$dir/tests/fixtures/schema" "$dir/scripts"
  printf '{\n  ".": "0.6.1"\n}\n' >"$dir/.release-please-manifest.json"
  printf '{"a":1}' >"$dir/tests/fixtures/schema/honeycomb-0.6.0.json"
  for version in 0.6.0 "$@"; do
    printf '<?php\nreturn ["%s"];\n' "$version" >"$dir/tests/fixtures/schema/release-$version.php"
  done
  printf '#!/usr/bin/env bash\nprintf %%s %s >tests/fixtures/schema/honeycomb-$1.json\n' "'{\"a\":2}'" >"$dir/scripts/schema-fixture.sh"
  chmod +x "$dir/scripts/schema-fixture.sh"
}

# release-please chose another number than the pending file guessed: the file takes the released one.
for guess in 0.7.1 0.10.0; do
  pending_tree "$guess"
  if ! out=$(cd "$dir" && "$script" 2>&1); then
    echo "FAIL pending-$guess: want pass, got '$out'"
    failed=1
  elif [ -e "$dir/tests/fixtures/schema/release-$guess.php" ] || ! grep -qF "return [\"$guess\"];" "$dir/tests/fixtures/schema/release-0.6.1.php" 2>/dev/null; then
    echo "FAIL pending-$guess: want release-$guess.php renamed to release-0.6.1.php"
    failed=1
  fi
done

# Rows that cannot be merged by a script: the run names every file to fold and renames none.
expect_fold() {
  local name=$1 file
  shift
  pending_tree "$@"
  if out=$(cd "$dir" && "$script" 2>&1); then
    echo "FAIL $name: want fail, got '$out'"
    failed=1
  fi
  for file in "$@"; do
    [ -f "$dir/tests/fixtures/schema/release-$file.php" ] || { echo "FAIL $name: release-$file.php must stay"; failed=1; }
    [ "$file" = 0.6.1 ] || grep -qF "release-$file.php" <<<"$out" || { echo "FAIL $name: '$out' does not name release-$file.php"; failed=1; }
  done
  grep -qF "into tests/fixtures/schema/release-0.6.1.php" <<<"$out" || { echo "FAIL $name: '$out' does not name the target"; failed=1; }
}

expect_fold two-pending 0.7.0 0.8.0
expect_fold pending-beside-released 0.6.1 0.7.0

exit $failed

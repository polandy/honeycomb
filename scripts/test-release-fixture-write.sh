#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Tests scripts/release-fixture-write.sh in a throwaway repository, with a fake schema-fixture.sh: the fixtures it writes, and the pending rows files it folds into them.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
script=$PWD/release-fixture-write.sh

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
tree=$work/tree
fixtures=$tree/tests/fixtures/schema
failed=0
unset GH_TOKEN REPO
M221=000221Date20261226120000
M222=000222Date20261226130000
M223=000223Date20261227120000
AHEAD="'honeycomb_ahead' => ['file_id' => 1],"
RUNS="'honeycomb_runs' => ['run_id' => 2],"

fail() {
  echo "FAIL $1"
  failed=1
}

manifest() { printf '{\n  ".": "%s"\n}\n' "$1" >"$tree/.release-please-manifest.json"; }
migration() { : >"$tree/lib/Migration/Version$1.php"; }

# The schema the fake schema-fixture.sh writes.
schema() {
  printf '#!/usr/bin/env bash\nprintf %%s %s >tests/fixtures/schema/honeycomb-$1.json\n' "'$1'" >"$tree/scripts/schema-fixture.sh"
  chmod +x "$tree/scripts/schema-fixture.sh"
}

# The release branch at manifest version $1, on a main with the release 0.21.0 of schema {"a":1}.
new_tree() {
  rm -rf "${tree:?}"
  mkdir -p "$fixtures" "$tree/scripts" "$tree/lib/Migration"
  git init -q -b release-please--branches--main "$tree"
  printf '{"a":1}' >"$fixtures/honeycomb-0.21.0.json"
  printf "<?php\nreturn ['migrations' => ['000200Date1', '000220Date1'], 'rows' => []];\n" >"$fixtures/release-0.21.0.php"
  schema '{"a":2}'
  manifest 0.21.0
  git -C "$tree" add -A
  git -C "$tree" -c user.email=t@t -c user.name=t commit -q -m "chore: main"
  git -C "$tree" branch main
  git -C "$tree" remote add origin "$tree"
  manifest "$1"
}

# One step of a rows file: $1 opens it (`return` or `$previous =`), $2 is the migration, the rest are its row lines.
step() {
  local open=$1 id=$2
  shift 2
  printf "%s [\n\t'migrations' => [...\$previous['migrations'], '%s'],\n\t'rows' => [\n\t\t...\$previous['rows'],\n" "$open" "$id"
  printf '\t\t%s\n' "$@"
  printf '\t],\n];\n'
}

# Writes the pending rows file of version $1 that builds on release $2.
pending() {
  local version=$1 base=$2
  shift 2
  {
    printf "<?php\n\n// A header line.\n\ndeclare(strict_types=1);\n\n\$previous = require __DIR__ . '/release-%s.php';\n\n/** Pending. */\n" "$base"
    step return "$@"
  } >"$fixtures/release-$version.php"
}

# The rows file the fold writes for version $1 from the migrations $2; stdin holds its steps.
folded() {
  cat <<PHP
<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

\$previous = require __DIR__ . '/release-0.21.0.php';

/** Release $1 ran the migrations $2, folded from the pending rows files: the rows of its predecessor with theirs. */
PHP
  cat
}

snapshot() { (cd "$tree" && find tests -type f -exec cksum {} + | sort -k3); }

# Runs the script: $2 is pass or fail, $3 a part of its message.
run() {
  local name=$1 want=$2 fragment=$3 got=pass out
  out=$(cd "$tree" && "$script" 2>&1) || got=fail
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out"; then
    fail "$name: want $want '$fragment' got $got '$out'"
  fi
}

# Runs the script, which must fail with the message $2 and leave every fixture as it was.
refuse() {
  local before
  before=$(snapshot)
  run "$1" fail "$2"
  [ "$(snapshot)" = "$before" ] || fail "$1: the fixtures changed"
}

# The rows file of version $2 is stdin, byte for byte, the fixtures are the released ones plus that version's, and a second run changes nothing.
expect_release() {
  local name=$1 version=$2 difference files before
  difference=$(diff - "$fixtures/release-$version.php" 2>&1) || fail "$name: release-$version.php: $difference"
  files=$(ls "$fixtures" | tr '\n' ' ')
  [ "$files" = "honeycomb-0.21.0.json honeycomb-$version.json release-0.21.0.php release-$version.php " ] || fail "$name: fixtures are $files"
  before=$(snapshot)
  run "$name-again" pass "already exist"
  [ "$(snapshot)" = "$before" ] || fail "$name: the second run changed the fixtures"
}

both_steps() {
  step "\$previous =" "$M221" "$RUNS"
  echo
  step return "$M222" "$AHEAD"
}

new_tree 0.22.0
schema '{"a":1}'
run unchanged-schema pass "release-0.22.0.php"
expect_release unchanged-schema 0.22.0 <<'PHP'
<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

/** Release 0.22.0 changed no schema: the rows of its predecessor. */
return require __DIR__ . '/release-0.21.0.php';
PHP

# release-please raised the version of a release without a schema change, whose fixtures are on the branch.
manifest 0.23.0
run unchanged-schema-raised pass "release-0.23.0.php"
sed 's/0\.22\.0/0.23.0/' "$fixtures/release-0.23.0.php" | expect_release unchanged-schema-raised 0.23.0
grep -qF "/release-0.21.0.php" "$fixtures/release-0.23.0.php" || fail "unchanged-schema-raised: want the rows of the last release"

new_tree 0.22.0
run changed-schema fail "Release 0.22.0 changes the schema: write tests/fixtures/schema/release-0.22.0.php by hand"
[ ! -e "$fixtures/release-0.22.0.php" ] || fail "changed-schema: release-0.22.0.php must not be written"

new_tree 0.22.0
manifest ""
refuse manifest-missing "no version"

# A version whose fixtures are on main is released: nothing is folded into it.
new_tree 0.21.0
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
before=$(snapshot)
run version-released pass "Release 0.21.0 is on main already"
[ "$(snapshot)" = "$before" ] || fail "version-released: the fixtures changed"

new_tree 0.20.0
refuse version-too-old "Release 0.20.0 is not newer than 0.21.0, the last release on main"

# The changelog does not decide what is released: without the heading of 0.21.0 its fixtures stay.
new_tree 0.21.1
printf '# Changelog\n\n## [0.21.1](x) (d)\n\n## [0.20.0](x) (d)\n' >"$tree/CHANGELOG.md"
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
run changelog-without-the-release pass "release-0.21.1.php"
{ step return "$M222" "$AHEAD"; } | folded 0.21.1 000222 | expect_release changelog-without-the-release 0.21.1

# The remote says what is on main, with the token when there is one.
new_tree 0.21.1
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
git -C "$tree" remote set-url origin "$work/nowhere"
refuse main-unreadable "Cannot read main"
export GH_TOKEN=t REPO=o/r GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="url.$tree.insteadOf" GIT_CONFIG_VALUE_0=https://x-access-token:t@github.com/o/r.git
run fetches-main-with-token pass "release-0.21.1.php"
unset GH_TOKEN REPO GIT_CONFIG_COUNT GIT_CONFIG_KEY_0 GIT_CONFIG_VALUE_0

# A local origin/main from before the last release, in a full clone: main is fetched, and the clone stays full.
new_tree 0.21.1
git -C "$tree" -c user.email=t@t -c user.name=t commit -q --allow-empty -m "chore: second"
git -C "$tree" branch -qf main
rm -rf "${work:?}/origin"
git clone -q --bare "$tree" "$work/origin"
git -C "$tree" remote set-url origin "file://$work/origin"
old=$(git -C "$tree" -c user.email=t@t -c user.name=t commit-tree -m "chore: old" "$(git -C "$tree" mktree </dev/null)")
git -C "$tree" update-ref refs/remotes/origin/main "$old"
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
run stale-main pass "release-0.21.1.php"
{ step return "$M222" "$AHEAD"; } | folded 0.21.1 000222 | expect_release stale-main 0.21.1
[ "$(git -C "$tree" rev-parse --is-shallow-repository)" = false ] || fail "stale-main: the clone became shallow"

# A tagged version is released, whatever main holds.
new_tree 0.21.1
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
git -C "$tree" update-ref refs/tags/v0.22.1 main
refuse pending-tagged "Version 0.22.1 is released (tag v0.22.1), but its fixtures are not on main"

new_tree 0.21.1
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
rm "$fixtures/release-0.21.0.php"
refuse last-rows-missing "tests/fixtures/schema/release-0.21.0.php is missing"

# The rows file of this version landed before the release: it is kept.
new_tree 0.22.0
migration "$M222"
pending 0.22.0 0.21.0 "$M222" "$AHEAD"
cp "$fixtures/release-0.22.0.php" "$work/own"
run rows-prewritten pass "honeycomb-0.22.0.json"
expect_release rows-prewritten 0.22.0 <"$work/own"

# Today: a patch release and one pending file that guessed another version.
new_tree 0.21.1
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
run one-pending pass "release-0.21.1.php"
{ step return "$M222" "$AHEAD"; } | folded 0.21.1 000222 | expect_release one-pending 0.21.1
[ "$(cat "$fixtures/honeycomb-0.21.1.json")" = '{"a":2}' ] || fail "one-pending: want the schema of this release"

# release-please raises that release to 0.22.0, on a branch that has the fold of 0.21.1 and a new pending file.
manifest 0.22.0
migration "$M221"
pending 0.22.0 0.21.0 "$M221" "$RUNS"
run raised pass "release-0.22.0.php"
both_steps | folded 0.22.0 "000221, 000222" | expect_release raised 0.22.0

# The same raise without any new pending file.
new_tree 0.22.0
migration "$M221"
migration "$M222"
{ both_steps; } | folded 0.21.1 "000221, 000222" >"$fixtures/release-0.21.1.php"
printf '{"a":2}' >"$fixtures/honeycomb-0.21.1.json"
run raised-fold pass "release-0.22.0.php"
both_steps | folded 0.22.0 "000221, 000222" | expect_release raised-fold 0.22.0

# The next release: its own rows file and a pending one, both written beside each other on 0.21.0.
new_tree 0.22.0
migration "$M221"
migration "$M222"
pending 0.22.0 0.21.0 "$M221" "$RUNS"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
printf '{"stale":1}' >"$fixtures/honeycomb-0.22.0.json"
run own-and-pending pass "release-0.22.0.php"
both_steps | folded 0.22.0 "000221, 000222" | expect_release own-and-pending 0.22.0
[ "$(cat "$fixtures/honeycomb-0.22.0.json")" = '{"a":2}' ] || fail "own-and-pending: want the schema with the folded migrations"

# The order is that of the migrations, not of the file versions, and 0.100.0 is after 0.22.1.
new_tree 0.21.1
migration "$M221"
migration "$M222"
pending 0.100.0 0.21.0 "$M221" "$RUNS"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
run migration-order pass "release-0.21.1.php"
both_steps | folded 0.21.1 "000221, 000222" | expect_release migration-order 0.21.1

# A pending file that builds on another one, and extends its row, comes after it whatever its migration number is.
extended="'honeycomb_ahead' => [...\$previous['rows']['honeycomb_ahead'], 'etag' => 'e'],"
new_tree 0.21.1
migration "$M221"
migration "$M223"
pending 0.23.0 0.21.0 "$M223" "$AHEAD"
pending 0.24.0 0.23.0 "$M221" "$extended"
run builds-on-pending pass "release-0.21.1.php"
{
  step "\$previous =" "$M223" "$AHEAD"
  echo
  step return "$M221" "$extended"
} | folded 0.21.1 "000223, 000221" | expect_release builds-on-pending 0.21.1

# A pending file whose base an earlier release folded away builds on the last release.
new_tree 0.21.1
migration "$M222"
pending 0.24.0 0.23.0 "$M222" "$AHEAD"
run base-folded-before pass "release-0.21.1.php"
{ step return "$M222" "$AHEAD"; } | folded 0.21.1 000222 | expect_release base-folded-before 0.21.1

# A run that stopped before it deleted the pending file left the same step twice: it is folded once.
new_tree 0.21.1
migration "$M222"
pending 0.21.1 0.21.0 "$M222" "$AHEAD"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
run same-step-twice pass "release-0.21.1.php"
{ step return "$M222" "$AHEAD"; } | folded 0.21.1 000222 | expect_release same-step-twice 0.21.1

new_tree 0.21.1
migration "$M222"
pending 0.21.1 0.21.0 "$M222" "$AHEAD"
pending 0.22.1 0.21.0 "$M222" "$RUNS"
refuse migration-in-two-files "release-0.22.1.php: lists migration $M222, which another pending rows file lists with other rows"

new_tree 0.21.1
migration "$M221"
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
refuse migration-unlisted "lib/Migration/Version$M221.php is listed in no rows file: write tests/fixtures/schema/release-0.21.1.php by hand"

# Without any pending file, and with an unchanged schema, the migration is still owed.
new_tree 0.21.1
schema '{"a":1}'
migration "$M221"
refuse migration-unlisted-alone "lib/Migration/Version$M221.php is listed in no rows file"

# A commented-out migration, and one in a file no release and no pending version has, count as unlisted.
new_tree 0.21.1
migration "$M221"
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD" "// '$M221'"
pending 0.20.5 0.21.0 "$M221" "$RUNS"
refuse migration-listed-nowhere-real "lib/Migration/Version$M221.php is listed in no rows file"

# Only an entry of the migrations array lists a migration, no comment and no row.
for mention in "/** '$M221' */" "'honeycomb_runs' => ['run_id' => 2], // '$M221'" "'honeycomb_runs' => ['name' => '$M221'],"; do
  new_tree 0.21.1
  migration "$M221"
  migration "$M222"
  pending 0.22.1 0.21.0 "$M222" "$AHEAD" "$mention"
  refuse "migration-only-mentioned $mention" "lib/Migration/Version$M221.php is listed in no rows file"
done
sed "s#'$M222'\]#'$M222' /* '$M221' */]#" "$fixtures/release-0.22.1.php" >"$work/short"
cp "$work/short" "$fixtures/release-0.22.1.php"
refuse migration-commented-in-the-array "lib/Migration/Version$M221.php is listed in no rows file"

# These three were released in no rows file; every other number is checked.
new_tree 0.21.1
for id in 000206Date20261212120000 000208Date20261213120000 000209Date20261213150000 "$M222"; do migration "$id"; done
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
run released-unlisted pass "release-0.21.1.php"
new_tree 0.21.1
migration 000207Date20261212140000
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
refuse old-number-unlisted "lib/Migration/Version000207Date20261212140000.php is listed in no rows file"

# A migration that lands after a later number was released is still owed.
new_tree 0.21.1
sed "s/'000220Date1'/'$M222'/" "$fixtures/release-0.21.0.php" >"$work/released"
cp "$work/released" "$fixtures/release-0.21.0.php"
migration "$M221"
migration "$M222"
refuse lower-number-unlisted "lib/Migration/Version$M221.php is listed in no rows file"

new_tree 0.22.0
migration "$M221"
migration "$M222"
pending 0.22.0 0.21.0 "$M221" "$RUNS"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
sed "s/\.\.\.\$previous\['migrations'\], //" "$fixtures/release-0.22.1.php" >"$work/short"
cp "$work/short" "$fixtures/release-0.22.1.php"
refuse fewer-migrations "release-0.22.1.php: does not start from \$previous['migrations'], so the fold would lose migrations"

pending 0.22.1 0.21.0 "$M222" "$AHEAD"
grep -vF "...\$previous['rows']," "$fixtures/release-0.22.1.php" >"$work/short"
cp "$work/short" "$fixtures/release-0.22.1.php"
refuse fewer-rows "release-0.22.1.php: does not start from \$previous['rows'], so the fold would lose rows"

pending 0.22.1 0.21.0 "$M222" "'honeycomb_runs' => ['other' => 3],"
refuse row-replaced "release-0.22.1.php: replaces the row of honeycomb_runs: extend"

# Any white space around the arrow, and an extension that stands elsewhere, is no way round.
pending 0.22.1 0.21.0 "$M222" "'honeycomb_runs'  =>  ['other' => 3],"
refuse row-replaced-two-spaces "release-0.22.1.php: replaces the row of honeycomb_runs"
pending 0.22.1 0.21.0 "$M222" "'honeycomb_runs' => ['other' => 3], // ...\$previous['rows']['honeycomb_runs']"
refuse row-extended-in-a-comment "release-0.22.1.php: replaces the row of honeycomb_runs"

pending 0.22.1 0.21.0 "$M222" "$AHEAD"
echo "extra();" >>"$fixtures/release-0.22.1.php"
refuse unknown-form "release-0.22.1.php: cannot fold the line: extra();"

pending 0.22.1 0.21.0 "$M222" "$AHEAD"
sed '$d' "$fixtures/release-0.22.1.php" >"$work/short"
cp "$work/short" "$fixtures/release-0.22.1.php"
refuse cut-off "release-0.22.1.php: ends inside its array"

# The first step is checked too, also when it is the only one or the file of this version.
for version in 0.22.1 0.21.1; do
  new_tree 0.21.1
  migration "$M222"
  pending "$version" 0.21.0 "$M222" "$AHEAD"
  sed "s/\.\.\.\$previous\['migrations'\], //" "$fixtures/release-$version.php" >"$work/short"
  cp "$work/short" "$fixtures/release-$version.php"
  refuse "first-step-fewer-migrations $version" "release-$version.php: does not start from \$previous['migrations'], so the fold would lose migrations"

  pending "$version" 0.21.0 "$M222" "$AHEAD"
  grep -vF "...\$previous['rows']," "$fixtures/release-$version.php" >"$work/short"
  cp "$work/short" "$fixtures/release-$version.php"
  refuse "first-step-fewer-rows $version" "release-$version.php: does not start from \$previous['rows'], so the fold would lose rows"
done

# The row of a released table is extended, not replaced.
new_tree 0.21.1
sed "s/'rows' => \[\]/'rows' => ['honeycomb_runs' => ['run_id' => 2]]/" "$fixtures/release-0.21.0.php" >"$work/released"
cp "$work/released" "$fixtures/release-0.21.0.php"
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "'honeycomb_runs' => ['other' => 3],"
refuse released-row-replaced "release-0.22.1.php: replaces the row of honeycomb_runs: extend"

# Code behind a comment on the same line is code: it is refused, not skipped with its migration.
inline="\$previous = ['migrations' => [...\$previous['migrations'], '$M221'], 'rows' => [...\$previous['rows'], 'honeycomb_runs' => ['run_id' => 2]]];"
for comment in "/** Note. */" $'/**\n * Note.\n */'; do
  for version in 0.21.1 0.22.1; do
    new_tree 0.21.1
    migration "$M221"
    migration "$M222"
    pending "$version" 0.21.0 "$M222" "$AHEAD"
    awk -v line="${comment//$'\n'/\\n} $inline" '/Pending/ {print line} {print}' "$fixtures/release-$version.php" >"$work/short"
    cp "$work/short" "$fixtures/release-$version.php"
    refuse "code-after-comment $version" "release-$version.php: cannot fold the line: "
  done
done

# Every PHP file of the folder but the two helper classes is a migration, whatever its name and depth.
for file in Version000223.php sub/Version000223Date20261227120000.php Other.php; do
  new_tree 0.21.1
  mkdir -p "$tree/lib/Migration/sub"
  : >"$tree/lib/Migration/ExistingTablesException.php"
  : >"$tree/lib/Migration/ReinstallBeforeBaseline.php"
  migration "$M222"
  pending 0.22.1 0.21.0 "$M222" "$AHEAD"
  : >"$tree/lib/Migration/$file"
  refuse "unlisted-file $file" "lib/Migration/$file is listed in no rows file"
done
rm "$tree/lib/Migration/$file"
run helper-classes pass "release-0.21.1.php"

new_tree 0.21.1
migration "$M221"
migration "$M222"
pending 0.22.0 0.22.1 "$M221" "$RUNS"
pending 0.22.1 0.22.0 "$M222" "$AHEAD"
refuse cycle "The pending rows files 0.22.0 0.22.1 build on each other"

new_tree 0.21.1
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
printf '#!/usr/bin/env bash\necho "no docker"\nexit 1\n' >"$tree/scripts/schema-fixture.sh"
refuse schema-fails "no docker"

# On main the pending files stay: they belong to a release that has no version yet.
new_tree 0.21.0
git -C "$tree" symbolic-ref HEAD refs/heads/main
migration "$M222"
pending 0.22.1 0.21.0 "$M222" "$AHEAD"
before=$(snapshot)
run on-main pass "already exist"
[ "$(snapshot)" = "$before" ] || fail "on-main: the fixtures changed"

manifest 0.21.1
refuse on-another-branch "Run this on the release pull request's branch (release-please--*), not on main"

exit $failed

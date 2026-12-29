#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/e2e-shards.sh: every spec runs on exactly one shard, listed or not; the check catches a duplicated and a stale one; generate balances by duration.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$2' got '$3'"
    failed=1
  fi
}
printf '        runner: [1/4, 2/4, 3/4, 4/4]\n' >"$work/ci.yml"
shards() { SHARD_COUNT=${SHARD_COUNT:-8} WORKFLOW="$work/ci.yml" E2E_DIR="$work/e2e" SHARDS_FILE="$work/shards.txt" scripts/e2e-shards.sh "$@" 2>&1; }

mkdir "$work/e2e"
for name in a b c d e f g h i; do touch "$work/e2e/$name.spec.ts"; done
touch "$work/e2e/helper.ts"
write() { printf '# header\n%s\n' "$1" >"$work/shards.txt"; }
all="1 9 $work/e2e/a.spec.ts
2 8 $work/e2e/b.spec.ts
3 7 $work/e2e/c.spec.ts
4 6 $work/e2e/d.spec.ts
5 5 $work/e2e/e.spec.ts
6 4 $work/e2e/f.spec.ts
7 3 $work/e2e/g.spec.ts
8 2 $work/e2e/h.spec.ts
1 1 $work/e2e/i.spec.ts"

write "$all"
check complete-list-passes "" "$(shards check)"
check files-of-shard-one "$work/e2e/a.spec.ts
$work/e2e/i.spec.ts" "$(shards files 1)"
check files-accepts-matrix-value "$work/e2e/b.spec.ts" "$(shards files 2/8)"

# An unlisted spec needs no line: its name alone places it, in every directory and locale, and the list stays as it is.
write "$(grep -v 'i.spec' <<<"$all")"
before=$(cat "$work/shards.txt")
check unlisted-spec-passes "" "$(shards check)"
check unlisted-spec-placed-by-name "$work/e2e/g.spec.ts
$work/e2e/i.spec.ts" "$(shards files 7)"
check unlisted-spec-same-shard-in-another-locale "$(shards files 7)" "$(LC_ALL=C.UTF-8 shards files 7)"
check unlisted-spec-changes-no-file "$before" "$(cat "$work/shards.txt")"

# Listed or not, the shards together run every spec of the directory exactly once.
mkdir "$work/many"
for i in $(seq 40); do touch "$work/many/spec-$i.spec.ts"; done
touch "$work/many/helper.ts"
for i in $(seq 1 3 40); do echo "$((i % 8 + 1)) 5 $work/many/spec-$i.spec.ts"; done >"$work/many.txt"
many() { SHARD_COUNT=8 WORKFLOW="$work/ci.yml" E2E_DIR="$work/many" SHARDS_FILE="$work/many.txt" scripts/e2e-shards.sh "$@" 2>&1; }
check union-is-the-directory "$(find "$work/many" -name '*.spec.ts' | sort)" "$(for n in $(seq 8); do many files "$n"; done | sort)"
check union-passes-check "" "$(many check)"
check listed-spec-keeps-its-shard 5 "$(for n in $(seq 8); do listed=$(many files "$n") && grep -qx "$work/many/spec-4.spec.ts" <<<"$listed" && echo "$n"; done)"

write "$all
2 1 $work/e2e/i.spec.ts"
check duplicated-spec "$work/e2e/i.spec.ts is listed more than once in $work/shards.txt" "$(shards check)"

write "$all
1 1 $work/e2e/i.spec.ts"
check duplicated-spec-on-one-shard "$work/e2e/i.spec.ts is listed more than once in $work/shards.txt" "$(shards check)"

write "$all
2 1 $work/e2e/gone.spec.ts"
check stale-entry "$work/e2e/gone.spec.ts is in $work/shards.txt but does not exist" "$(shards check)"

write "$(sed 's/^5 /9 /' <<<"$all")"
check shard-out-of-range "$work/e2e/e.spec.ts runs on no shard: $work/shards.txt lists shard '9', want 1 to 8" "$(shards check)"

# An empty shard is allowed; a listing that cannot be computed is an error, never an empty list.
write "$(sed 's/^5 /4 /' <<<"$all")"
check empty-shard-passes "" "$(shards check)"
check empty-shard-lists-nothing " status 0" "$(shards files 5) status $?"
for bad in 0 9 x 2/7 ""; do
  got=$(shards files "$bad")
  check "refuses-shard-'$bad'" "2 shard '$bad' is not 1 to 8, or <n>/8" "$? $got"
done
got=$(SHARDS_FILE="$work/none.txt" WORKFLOW="$work/ci.yml" E2E_DIR="$work/e2e" scripts/e2e-shards.sh files 1 2>&1)
check unreadable-list-is-an-error "1 cannot read $work/none.txt" "$? $got"
got=$(SHARDS_FILE="$work/shards.txt" WORKFLOW="$work/ci.yml" E2E_DIR="$work/none" scripts/e2e-shards.sh files 1 2>&1)
check missing-directory-is-an-error "1 no spec files under $work/none" "$? $got"
got=$(SHARDS_FILE="$work/shards.txt" WORKFLOW="$work/ci.yml" E2E_DIR="$work/none" scripts/e2e-shards.sh check 2>&1)
check check-fails-without-specs "1 no spec files under $work/none" "$? $got"

# The matrix has one entry per runner, and runner n of N runs shards 2n-1 and 2n.
write "$all"
printf '        runner: [1/5, 2/5]\n' >"$work/ci.yml"
check matrix-mismatch "$work/ci.yml lists runners '1/5, 2/5', want '1/4, 2/4, 3/4, 4/4'" "$(shards check)"
printf '        runner: [1/4, 2/4, 3/4, 4/4]\n' >"$work/ci.yml"
check odd-shard-count "7 shards do not fill runners of 2" "$(SHARD_COUNT=7 shards check | grep 'do not fill')"
check shards-of-first-runner "1
2" "$(shards runner 1/4)"
check shards-of-last-runner "7
8" "$(shards runner 4/4)"
for bad in 0/4 5/4 1/8 3 x/4 ""; do
  got=$(shards runner "$bad")
  check "refuses-runner-'$bad'" "2 runner '$bad' is not 1/4 to 4/4" "$? $got"
done
check runners-cover-every-shard "$(seq 8)" "$(for n in 1 2 3 4; do shards runner "$n/4"; done)"

# The shard count comes from SHARD_COUNT: two shards need a one-entry matrix.
printf '        runner: [1/1]\n' >"$work/ci.yml"
write "1 9 $work/e2e/a.spec.ts
2 8 $work/e2e/b.spec.ts"
check shard-count-from-env "" "$(SHARD_COUNT=2 shards check)"
printf '        runner: [1/4, 2/4, 3/4, 4/4]\n' >"$work/ci.yml"

# Rebalance: the same files and seconds over eight level shards, each file once.
write "1 50 $work/e2e/a.spec.ts
1 50 $work/e2e/b.spec.ts
1 40 $work/e2e/c.spec.ts
1 40 $work/e2e/d.spec.ts
1 30 $work/e2e/e.spec.ts
1 30 $work/e2e/f.spec.ts
1 20 $work/e2e/g.spec.ts
1 20 $work/e2e/h.spec.ts
1 10 $work/e2e/i.spec.ts"
shards rebalance
check rebalanced-passes-check "" "$(shards check)"
check rebalanced-shards-used 8 "$(grep -v '^#' "$work/shards.txt" | awk '{ print $1 }' | sort -u | wc -l)"
check rebalanced-seconds-kept 290 "$(grep -v '^#' "$work/shards.txt" | awk '{ s += $2 } END { print s }')"
check rebalanced-heaviest-alone-or-paired 1 "$(grep -v '^#' "$work/shards.txt" | awk '{ l[$1] += $2 } END { for (n in l) if (l[n] > m) m = l[n]; print (m <= 60) }')"

# Playwright list lines: seconds, milliseconds and minutes; two logs average per file.
cat >"$work/one.log" <<LOG
2026-12-04T04:34:46Z   ✓    2 [desktop] › tests/e2e/a.spec.ts:5:1 › one (30s)
2026-12-04T04:34:46Z   ✓    3 [desktop] › tests/e2e/a.spec.ts:9:1 › two (1.5m)
2026-12-04T04:34:46Z   ✓    4 [webkit-ipad] › tests/e2e/b.spec.ts:5:1 › one (500ms)
2026-12-04T04:34:46Z   ✓    5 [login] › tests/e2e/login.setup.ts:5:1 › login (9.0s)
LOG
cat >"$work/two.log" <<LOG
2026-12-04T05:34:46Z   ✓    2 [desktop] › tests/e2e/a.spec.ts:5:1 › one (10s)
LOG
check timings-average "tests/e2e/a.spec.ts 65.0
tests/e2e/b.spec.ts 0.5" "$(scripts/e2e-shards.sh timings "$work/one.log" "$work/two.log" 2>&1 | sort || true)"

# Two shards write to one log, each line prefixed with its shard; the timings read the same.
sed -E 's/^([^ ]+) /\1 [shard 3\/16] /' "$work/one.log" >"$work/prefixed.log"
sed -E 's/^([^ ]+) /\1 [shard 4\/16] /; s/a\.spec/c.spec/' "$work/two.log" >>"$work/prefixed.log"
check timings-prefixed "tests/e2e/a.spec.ts 120.0
tests/e2e/b.spec.ts 0.5
tests/e2e/c.spec.ts 10.0" "$(scripts/e2e-shards.sh timings "$work/prefixed.log" 2>&1 | sort)"

# Generate: every spec once, the unmeasured ones get the mean, and the shards stay level.
: >"$work/log"
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16; do
  name=$(printf '%s' abcdefghijklmnop | cut -c "$i")
  secs=$((i * 10))
  echo "✓ $i [desktop] › $work/e2e/$name.spec.ts:1:1 › t ($secs""s)" >>"$work/log"
done
touch "$work/e2e/q.spec.ts"
for n in j k l m n o p; do touch "$work/e2e/$n.spec.ts"; done
out=$(shards generate "$work/log")
check generated-list-passes-check "" "$(shards check)"
check generated-spec-count 17 "$(grep -vc '^#' "$work/shards.txt")"
check unmeasured-spec-listed 1 "$(grep -c 'q.spec.ts' "$work/shards.txt")"
check generated-spread 1 "$(sed -E 's/^shard [0-9]+: ([0-9]+)s$/\1/' <<<"$out" | awk 'NR == 1 { lo = hi = $1 } { if ($1 < lo) lo = $1; if ($1 > hi) hi = $1 } END { print (NR == 8 && hi - lo <= 20) }')"

exit "$failed"

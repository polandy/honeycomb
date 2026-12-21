#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/e2e-shards.sh: the check catches a missing, a duplicated and a stale spec; generate balances by duration.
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
printf '    shard: [1/8, 2/8, 3/8, 4/8, 5/8, 6/8, 7/8, 8/8]\n' >"$work/ci.yml"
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

write "$(grep -v 'i.spec' <<<"$all")"
check missing-spec "$work/e2e/i.spec.ts is in no shard; run scripts/e2e-shards.sh assign $work/e2e/i.spec.ts" "$(shards check)"

write "$all
2 1 $work/e2e/i.spec.ts"
check duplicated-spec "$work/e2e/i.spec.ts is in more than one shard" "$(shards check)"

write "$all
2 1 $work/e2e/gone.spec.ts"
check stale-entry "$work/e2e/gone.spec.ts is in $work/shards.txt but does not exist" "$(shards check)"

write "$(sed 's/^5 /4 /' <<<"$all")"
check empty-shard "shard 5 has no spec file" "$(shards check)"

write "$all"
printf '    shard: [1/5, 2/5]\n' >"$work/ci.yml"
check matrix-mismatch "$work/ci.yml lists shards '1/5, 2/5', want '1/8, 2/8, 3/8, 4/8, 5/8, 6/8, 7/8, 8/8'" "$(shards check)"
printf '    shard: [1/8, 2/8, 3/8, 4/8, 5/8, 6/8, 7/8, 8/8]\n' >"$work/ci.yml"

# The shard count comes from SHARD_COUNT: two shards need a two-entry matrix.
write "1 9 $work/e2e/a.spec.ts
2 8 $work/e2e/b.spec.ts
1 7 $work/e2e/c.spec.ts
2 6 $work/e2e/d.spec.ts
1 5 $work/e2e/e.spec.ts
2 4 $work/e2e/f.spec.ts
1 3 $work/e2e/g.spec.ts
2 2 $work/e2e/h.spec.ts
1 1 $work/e2e/i.spec.ts"
printf '    shard: [1/2, 2/2]\n' >"$work/ci.yml"
check shard-count-from-env "" "$(SHARD_COUNT=2 shards check)"
printf '    shard: [1/8, 2/8, 3/8, 4/8, 5/8, 6/8, 7/8, 8/8]\n' >"$work/ci.yml"

# Assign: the lightest shard wins, default seconds are the median, ties take the lowest number, a listed spec stays.
write "$(grep -v 'i.spec' <<<"$all")"
shards assign "$work/e2e/i.spec.ts"
check assign-lightest-shard-default-median "8 5.5 $work/e2e/i.spec.ts" "$(grep 'i.spec' "$work/shards.txt")"
check assign-keeps-check-green "" "$(shards check)"
before=$(cat "$work/shards.txt")
shards assign "$work/e2e/i.spec.ts" 99
check assign-listed-spec-left-alone "$before" "$(cat "$work/shards.txt")"
write "1 5 $work/e2e/a.spec.ts
2 5 $work/e2e/b.spec.ts
3 1 $work/e2e/c.spec.ts
4 5 $work/e2e/d.spec.ts
5 1 $work/e2e/e.spec.ts
6 5 $work/e2e/f.spec.ts
7 5 $work/e2e/g.spec.ts
8 5 $work/e2e/h.spec.ts"
shards assign "$work/e2e/i.spec.ts" 7
check assign-tie-takes-lowest-shard "3 7.0 $work/e2e/i.spec.ts" "$(grep 'i.spec' "$work/shards.txt")"
write "$(grep -v 'i.spec' <<<"$all" | head -4)"
shards assign "$work/e2e/i.spec.ts" 2
check assign-empty-shard-is-lightest "5 2.0 $work/e2e/i.spec.ts" "$(grep 'i.spec' "$work/shards.txt")"
check assign-needs-spec "usage: e2e-shards.sh assign <spec> [seconds]" "$(shards assign)"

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

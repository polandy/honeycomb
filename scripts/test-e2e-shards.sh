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
shards() { E2E_DIR="$work/e2e" SHARDS_FILE="$work/shards.txt" scripts/e2e-shards.sh "$@" 2>&1; }

mkdir "$work/e2e"
for name in a b c d e f; do touch "$work/e2e/$name.spec.ts"; done
touch "$work/e2e/helper.ts"
write() { printf '# header\n%s\n' "$1" >"$work/shards.txt"; }
all="1 9 $work/e2e/a.spec.ts
2 8 $work/e2e/b.spec.ts
3 7 $work/e2e/c.spec.ts
4 6 $work/e2e/d.spec.ts
5 5 $work/e2e/e.spec.ts
1 1 $work/e2e/f.spec.ts"

write "$all"
check complete-list-passes "" "$(shards check)"
check files-of-shard-one "$work/e2e/a.spec.ts
$work/e2e/f.spec.ts" "$(shards files 1)"
check files-accepts-matrix-value "$work/e2e/b.spec.ts" "$(shards files 2/5)"

write "$(grep -v 'f.spec' <<<"$all")"
check missing-spec "$work/e2e/f.spec.ts is in no shard; run scripts/e2e-shards.sh generate" "$(shards check)"

write "$all
2 1 $work/e2e/f.spec.ts"
check duplicated-spec "$work/e2e/f.spec.ts is in more than one shard" "$(shards check)"

write "$all
2 1 $work/e2e/gone.spec.ts"
check stale-entry "$work/e2e/gone.spec.ts is in $work/shards.txt but does not exist" "$(shards check)"

write "$(sed 's/^5 /4 /' <<<"$all")"
check empty-shard "shard 5 has no spec file" "$(shards check)"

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
for i in 1 2 3 4 5 6; do
  name=$(printf '%s' abcdef | cut -c "$i")
  secs=$((i * 10))
  echo "✓ $i [desktop] › $work/e2e/$name.spec.ts:1:1 › t ($secs""s)" >>"$work/log"
done
rm "$work/e2e/f.spec.ts"
touch "$work/e2e/g.spec.ts"
out=$(shards generate "$work/log")
check generated-list-passes-check "" "$(shards check)"
check generated-spec-count 6 "$(grep -vc '^#' "$work/shards.txt")"
check unmeasured-spec-listed 1 "$(grep -c 'g.spec.ts' "$work/shards.txt")"
check generated-spread 1 "$(sed -E 's/^shard [0-9]+: ([0-9]+)s$/\1/' <<<"$out" | awk 'NR == 1 { lo = hi = $1 } { if ($1 < lo) lo = $1; if ($1 > hi) hi = $1 } END { print (NR == 5 && hi - lo <= 20) }')"

exit "$failed"

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# The TypeScript jobs of ci.yml run every check, and no failed, cancelled or skipped one leaves the CI gate green.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

WORKFLOW=.github/workflows/ci.yml
TS_IF="    if: needs.changes.outputs.quick == 'true' && needs.changes.outputs.ts == 'true'"
MAX_MINUTES=10

failed=0
fail() { echo "FAIL $1"; failed=1; }
# The lines of job $1, without its key.
job() { awk -v key="  $1:" '$0 == key { on = 1; next } on && /^  [^ #]/ { exit } on' "$WORKFLOW"; }
# has <job> <whole line>
has() { grep -qxF -- "$2" <<<"$(job "$1")" || fail "$1 lacks the line '$2'"; }

has typescript-static "$TS_IF"
has typescript-static "    needs: changes"
for command in scripts/unused-exports.sh 'npx eslint' 'npx vue-tsc'; do has typescript-static "      - run: $command"; done

has typescript-tests "$TS_IF"
has typescript-tests "    needs: changes"
# shellcheck disable=SC2016
{
  has typescript-tests '          SHARD: ${{ matrix.shard }}'
  has typescript-tests '          SHARDS: ${{ strategy.job-total }}'
  has typescript-tests '        run: npx vitest run --config tests/js/vitest.shard.config.ts --coverage --shard="$SHARD/$SHARDS" --outputFile="build/vitest-blobs/blob-$SHARD-$SHARDS.json"'
}
has typescript-tests '          if-no-files-found: error'
shards=$(job typescript-tests | sed -nE 's/^ +shard: \[(.*)\]$/\1/p')
[ "$shards" = "$(seq -s ', ' 1 "$(wc -w <<<"$shards")")" ] && [ -n "$shards" ] || fail "typescript-tests: the shards are '$shards', want 1, 2, ... n"

# always(): a skipped or cancelled upstream job must turn this one red, not skip it.
has typescript "    if: always() && needs.changes.outputs.quick == 'true' && needs.changes.outputs.ts == 'true'"
has typescript "    needs: [changes, typescript-static, typescript-tests]"
# shellcheck disable=SC2016
has typescript '          RESULTS: ${{ needs.typescript-static.result }} ${{ needs.typescript-tests.result }}'
has typescript "        run: scripts/vitest-merge.sh build/vitest-blobs"

for name in typescript-static typescript-tests typescript; do
  minutes=$(job "$name" | sed -nE 's/^    timeout-minutes: ([0-9]+)$/\1/p')
  [ -n "$minutes" ] && [ "$minutes" -le "$MAX_MINUTES" ] || fail "$name: limit '$minutes', want at most $MAX_MINUTES minutes"
  ! job "$name" | grep -q 'continue-on-error' || fail "$name has continue-on-error"
done

# Every job but the two summaries (scripts/test-ci-full-set.sh checks the other one) and the job that reads the gate is needed by the gate.
jobs=$(sed '1,/^jobs:$/d' "$WORKFLOW" | sed -nE 's/^  ([a-z0-9-]+):$/\1/p' | grep -vxE 'gate|full-set|nightly-issue' | sort)
needed=$(job gate | sed -nE 's/^    needs: \[(.*)\]$/\1/p' | tr -d ' ' | tr ',' '\n' | sort)
[ -n "$jobs" ] && [ "$jobs" = "$needed" ] || fail "gate needs differ from the jobs: $(diff <(echo "$jobs") <(echo "$needed"))"

exit $failed

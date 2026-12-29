#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# The TypeScript jobs of ci.yml run every check, and no failed, cancelled or skipped one leaves the CI gate green.
# In every job that downloads its setup and then runs tests, the test step has a limit of its own below the job limit.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

WORKFLOW=.github/workflows/ci.yml
TS_IF="    if: needs.changes.outputs.ts == 'true'"
MAX_MINUTES=10

failed=0
fail() { echo "FAIL $1"; failed=1; }
# The lines of job $1, without its key.
job() { awk -v key="  $1:" '$0 == key { on = 1; next } on && /^  [^ #]/ { exit } on' "$WORKFLOW"; }
# has <job> <whole line>
has() {
  local text
  text=$(job "$1") && grep -qxF -- "$2" <<<"$text" || fail "$1 lacks the line '$2'"
}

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
has typescript "    if: always() && needs.changes.outputs.ts == 'true'"
has typescript "    needs: [changes, typescript-static, typescript-tests]"
# shellcheck disable=SC2016
has typescript '          RESULTS: ${{ needs.typescript-static.result }} ${{ needs.typescript-tests.result }}'
has typescript "        run: scripts/vitest-merge.sh build/vitest-blobs"

for name in typescript-static typescript-tests typescript; do
  minutes=$(job "$name" | sed -nE 's/^    timeout-minutes: ([0-9]+)$/\1/p')
  [ -n "$minutes" ] && [ "$minutes" -le "$MAX_MINUTES" ] || fail "$name: limit '$minutes', want at most $MAX_MINUTES minutes"
  text=$(job "$name") && ! grep -q 'continue-on-error' <<<"$text" || fail "$name has continue-on-error or cannot be read"
done

# job|test step command|most minutes for the step: the job limit from before the step had its own
TEST_STEPS=(
  'php|run: vendor/bin/phpunit|10'
  'php-coverage|vendor/bin/phpunit --coverage-clover|10'
  'php-db|scripts/php-db-tests.sh|10'
  'typescript-tests|run: npx vitest run|10'
  'xmp-interop|run: scripts/xmp-interop.sh|10'
  'e2e|run: scripts/e2e-runner.sh|20'
  'package-install|run: scripts/package-install.sh|15'
  'mutation-safety-php|run: scripts/mutation.sh safety-php|30'
  'mutation-safety-ts|run: scripts/mutation.sh safety-ts|30'
)
# The slack a job leaves for its setup, and the most any job may take, in minutes.
MIN_SETUP=5 MAX_JOB=35
job_limit() { job "$1" | sed -nE 's/^    timeout-minutes: ([0-9]+)$/\1/p'; }
# The lines of every step of job $1 that contains $2.
test_step() {
  job "$1" | awk -v command="$2" 'function flush() { if (index(step, command)) printf "%s", step; step = "" }
    /^      - / { flush(); on = 1 } on { step = step $0 "\n" } END { flush() }'
}
# limits_hold <job> <command> <most minutes>
limits_hold() {
  local step limit whole
  step=$(test_step "$1" "$2")
  limit=$(sed -nE 's/^        timeout-minutes: ([0-9]+)$/\1/p' <<<"$step")
  whole=$(job_limit "$1")
  [ "$(grep -c '^      - ' <<<"$step")" = 1 ] && [[ $limit =~ ^[0-9]+$ && $whole =~ ^[0-9]+$ ]] &&
    [ "$limit" -gt 0 ] && [ "$limit" -le "$3" ] && [ "$((limit + MIN_SETUP))" -le "$whole" ]
}
copy=$(mktemp)
trap 'rm -f "${copy:?}"' EXIT
for entry in "${TEST_STEPS[@]}"; do
  IFS='|' read -r name command most <<<"$entry"
  limits_hold "$name" "$command" "$most" || fail "$name: want a limit of at most $most minutes on the step '$command' and a job limit at least $MIN_SETUP minutes above it"
  # The check itself turns red when the step or the job loses its limit.
  for indent in '        ' '    '; do
    awk -v key="  $name:" -v line="^${indent}timeout-minutes:" '/^  [^ #]/ { on = $0 == key } !(on && $0 ~ line)' "$WORKFLOW" >"$copy"
    ! (WORKFLOW=$copy; limits_hold "$name" "$command" "$most") || fail "$name: a limit taken away at indent ${#indent} goes unseen"
  done
done
# Reads every key, so a job written in another way fails instead of being passed over.
for name in $(sed '1,/^jobs:$/d' "$WORKFLOW" | sed -nE 's/^  ([^ #:]+) *:.*/\1/p'); do
  limit=$(job_limit "$name")
  [ -n "$limit" ] && [ "$limit" -gt 0 ] && [ "$limit" -le "$MAX_JOB" ] || fail "$name: job limit '$limit', want 1 to $MAX_JOB minutes"
done
! grep -q 'continue-on-error' "$WORKFLOW" || fail "ci.yml has continue-on-error"

# Every job but the two summaries (scripts/test-ci-full-set.sh checks the other one) and the job that reads the gate is needed by the gate.
jobs=$(sed '1,/^jobs:$/d' "$WORKFLOW" | sed -nE 's/^  ([a-z0-9-]+):$/\1/p' | grep -vxE 'gate|full-set|nightly-issue' | sort)
needed=$(job gate | sed -nE 's/^    needs: \[(.*)\]$/\1/p' | tr -d ' ' | tr ',' '\n' | sort)
[ -n "$jobs" ] && [ "$jobs" = "$needed" ] || fail "gate needs differ from the jobs: $(diff <(echo "$jobs") <(echo "$needed"))"

exit $failed

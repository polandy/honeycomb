#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/ci-gate.sh: job results and the e2e matrix in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

failed=0
# The optional 7th and 8th arguments are the light mark and a fragment the output must contain; REUSE=true marks a reused tree.
expect() {
  local name=$1 want=$2 results=$3 event=$4 app=$5 e2e=$6 light=${7:-} fragment=${8:-} got=pass out
  out=$(RESULTS=$results EVENT=$event APP=$app E2E=$e2e REUSE=${REUSE:-} LIGHT=$light RUN_ID=4242 ./ci-gate.sh) || got=fail
  if [ "$got" != "$want" ] || ! grep -qF -- "$fragment" <<<"$out"; then
    echo "FAIL $name: want $want '$fragment' got $got '$out'"
    failed=1
  fi
}

expect pr-green pass "success success" pull_request true success
expect pr-docs-only pass "success skipped" pull_request false skipped
expect pr-failure fail "success failure" pull_request true failure
expect pr-cancelled fail "success cancelled" pull_request true cancelled
expect pr-e2e-skipped fail "success skipped" pull_request true skipped
expect push-green pass "success success" push true success
expect push-e2e-skipped fail "success skipped" push true skipped
REUSE=true expect push-reused-e2e-skipped pass "success skipped" push true skipped
REUSE=true expect push-reused-no-app-paths pass "success skipped" push false skipped
expect push-not-reused-without-app-paths fail "success skipped" push false skipped
expect schedule-without-app-paths fail "success skipped" schedule false skipped
expect dispatch-without-app-paths fail "success skipped" workflow_dispatch false skipped
REUSE=true expect schedule-reuse-mark fail "success skipped" schedule true skipped
REUSE=true expect pr-reuse-mark fail "success skipped" pull_request true skipped
expect schedule-green pass "success success" schedule true success
expect schedule-e2e-skipped fail "success skipped" schedule true skipped
expect dispatch-green pass "success success" workflow_dispatch true success
expect dispatch-e2e-skipped fail "success skipped" workflow_dispatch true skipped
expect release-light fail "success success skipped" pull_request false skipped true "gh run rerun 4242"
expect release-light-failed-job fail "success failure skipped" pull_request false skipped true "a job failed"
expect release-dispatch-green pass "success success" workflow_dispatch true success

# changes, typescript-static, typescript-tests, typescript: a red or skipped check turns the last one red (scripts/vitest-merge.sh).
expect ts-green pass "success success success success" pull_request false skipped
expect ts-untouched pass "success skipped skipped skipped" pull_request false skipped
expect ts-static-failed fail "success failure success failure" pull_request false skipped
expect ts-shard-failed fail "success success failure failure" pull_request false skipped
expect ts-shard-cancelled fail "success success cancelled failure" pull_request false skipped
expect ts-shards-skipped-by-mistake fail "success success skipped failure" pull_request false skipped
expect ts-merge-failed fail "success success success failure" pull_request false skipped
expect ts-merge-cancelled fail "success success success cancelled" pull_request false skipped

exit $failed

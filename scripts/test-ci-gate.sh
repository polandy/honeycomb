#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/ci-gate.sh: job results and the e2e matrix in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

failed=0
expect() {
  local name=$1 want=$2 results=$3 event=$4 app=$5 e2e=$6 got=pass
  RESULTS=$results EVENT=$event APP=$app E2E=$e2e ./ci-gate.sh >/dev/null || got=fail
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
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
expect schedule-green pass "success success" schedule true success
expect schedule-e2e-skipped fail "success skipped" schedule true skipped
expect dispatch-green pass "success success" workflow_dispatch true success
expect dispatch-e2e-skipped fail "success skipped" workflow_dispatch true skipped

exit $failed

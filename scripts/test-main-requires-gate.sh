#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/main-requires-gate.sh: recorded API answers decide whether Dependabot auto-merge may run.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
source scripts/main-requires-gate.sh

failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$2' got '$3'"
    failed=1
  fi
}

# The recorded answers; an RC other than 0 makes that call fail like a broken API.
RULES='' RULES_RC=0 PROTECTION='' PROTECTION_RC=0
gh_api() {
  case "$1" in
    */rules/branches/*) printf '%s' "$RULES"; return "$RULES_RC" ;;
    */protection/required_status_checks) printf '%s' "$PROTECTION"; return "$PROTECTION_RC" ;;
  esac
  return 1
}

run() { main 2>&1; echo "rc=$?"; }

check gate-name-from-workflow 'CI gate' "$GATE_CHECK"

RULES='[{"type":"pull_request","parameters":{}},{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"php"},{"context":"CI gate"}]}}]'
check rule-present 'rc=0' "$(run)"

RULES='[{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"php"}]}}]'
check rule-without-gate 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

RULES='[]'
check no-rules 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

RULES='' RULES_RC=1
check api-error 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

RULES_RC=0 RULES=''
check empty-answer 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

RULES='{not json'
check malformed-json 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

RULES='{"message":"Not Found"}'
check object-instead-of-list 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

# A classic branch protection that the rules endpoint does not list is accepted through its own endpoint.
RULES='[]' PROTECTION='{"contexts":["CI gate"],"checks":[{"context":"CI gate","app_id":15368}]}'
check classic-protection-with-gate 'rc=0' "$(run)"

PROTECTION='{"contexts":["php"],"checks":[{"context":"php","app_id":null}]}'
check classic-protection-without-gate 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

PROTECTION='{"contexts":["CI gate"]}' PROTECTION_RC=1
check classic-protection-api-error 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

# With the switch on the gate proves only the quick jobs, so main must require the full set too.
check full-set-name-from-workflow 'full set' "$FULL_CHECK"
FULL_AT_TURN=true
RULES='[{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"CI gate"}]}}]' PROTECTION='' PROTECTION_RC=0
check switch-on-without-full-set 'main requires no "full set" check, auto-merge stays off
rc=1' "$(run)"

RULES='[{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"full set"}]}}]'
check switch-on-without-gate 'main requires no "CI gate" check, auto-merge stays off
rc=1' "$(run)"

RULES='[{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"CI gate"},{"context":"full set"}]}}]'
check switch-on-with-both 'rc=0' "$(run)"

# The auto-merge workflow hands the variable to the script; without it a pull request with only the quick jobs would do.
gate_step=$(awk '/^      - / { on = 0 } $0 == "      - id: gate" { on = 1 } on' .github/workflows/dependabot-auto-merge.yml)
# shellcheck disable=SC2016
grep -qxF '          FULL_AT_TURN: ${{ vars.FULL_AT_TURN }}' <<<"$gate_step" || { echo "FAIL auto-merge-passes-the-switch: the gate step does not pass vars.FULL_AT_TURN"; failed=1; }
grep -qF 'if scripts/main-requires-gate.sh; then' <<<"$gate_step" || { echo "FAIL auto-merge-asks-the-script: the gate step does not run main-requires-gate.sh"; failed=1; }

exit $failed

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Exits 0 only while main requires the gate check, so Dependabot auto-merge never merges before CI ran (ADR 0066);
# with FULL_AT_TURN=true the gate judges only the quick jobs, so main must require the full set too.
set -uo pipefail

WORKFLOW="$(dirname "${BASH_SOURCE[0]}")/../.github/workflows/ci.yml"
# The one source of a check's name: the `name:` of its job in ci.yml, of a conditional name the last value.
check_name() {
  awk -v key="  $1:" '$0 == key { on = 1; next } on && /^    name:/ { sub(/^    name: */, ""); print; exit }' "$WORKFLOW" |
    sed -E "s/^.* \|\| '([^']+)' }}/\1/"
}
GATE_CHECK=$(check_name gate)
FULL_CHECK=$(check_name full-set)

gh_api() { gh api "$1"; }

# Whether check $1 is among the active rules of main, from rulesets; an evaluate-mode ruleset is not among them.
rules_require() {
  gh_api 'repos/{owner}/{repo}/rules/branches/main' |
    jq -e --arg gate "$1" 'any(.[]; .type == "required_status_checks" and any(.parameters.required_status_checks[]?; .context == $gate))' >/dev/null 2>&1
}

# A classic branch protection; the token may lack the right to read it, which counts as not required.
protection_requires() {
  gh_api 'repos/{owner}/{repo}/branches/main/protection/required_status_checks' |
    jq -e --arg gate "$1" 'any(.checks[]?; .context == $gate) or any(.contexts[]?; . == $gate)' >/dev/null 2>&1
}

main() {
  local check checks=("$GATE_CHECK")
  [ "${FULL_AT_TURN:-}" != true ] || checks+=("$FULL_CHECK")
  for check in "${checks[@]}"; do
    [ -n "$check" ] || { echo "no gate job name found in $WORKFLOW"; return 1; }
    rules_require "$check" || protection_requires "$check" || { echo "main requires no \"$check\" check, auto-merge stays off"; return 1; }
  done
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main; fi

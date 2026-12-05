#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Exits 0 only while main requires the gate check, so Dependabot auto-merge never merges before CI ran (ADR 0066).
set -uo pipefail

WORKFLOW="$(dirname "${BASH_SOURCE[0]}")/../.github/workflows/ci.yml"
# The one source of the name: the `name:` of the gate job in ci.yml.
GATE_CHECK=$(awk '/^  gate:/ { in_gate = 1; next } in_gate && /^    name:/ { sub(/^    name: */, ""); print; exit }' "$WORKFLOW")

gh_api() { gh api "$1"; }

# The active rules of main, from rulesets; an evaluate-mode ruleset is not among them.
rules_require_gate() {
  gh_api 'repos/{owner}/{repo}/rules/branches/main' |
    jq -e --arg gate "$GATE_CHECK" 'any(.[]; .type == "required_status_checks" and any(.parameters.required_status_checks[]?; .context == $gate))' >/dev/null 2>&1
}

# A classic branch protection; the token may lack the right to read it, which counts as not required.
protection_requires_gate() {
  gh_api 'repos/{owner}/{repo}/branches/main/protection/required_status_checks' |
    jq -e --arg gate "$GATE_CHECK" 'any(.checks[]?; .context == $gate) or any(.contexts[]?; . == $gate)' >/dev/null 2>&1
}

main() {
  [ -n "$GATE_CHECK" ] || { echo "no gate job name found in $WORKFLOW"; return 1; }
  rules_require_gate && return 0
  protection_requires_gate && return 0
  echo "main requires no \"$GATE_CHECK\" check, auto-merge stays off"
  return 1
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main; fi

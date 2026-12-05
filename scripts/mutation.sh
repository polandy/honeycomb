#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Mutation-testing report (ADR 0078): `php` runs Infection on lib/, `ts` runs StrykerJS on src/logic/. Reports, never gates.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

INFECTION_VERSION=0.35.15
STRYKER_VERSION=10.1.1
COMPOSER=${MUTATION_COMPOSER:-composer}
OUT=reports/mutation

# Appends the end of a tool's output to the job summary, when there is one.
summarise() {
  [ -n "${GITHUB_STEP_SUMMARY-}" ] || return 0
  { echo "### $1"; echo '```'; tail -n 60 "$2"; echo '```'; } >>"$GITHUB_STEP_SUMMARY"
}

mkdir -p "$OUT"
case ${1-} in
  php)
    "$COMPOSER" global require --no-interaction --no-progress "infection/infection:$INFECTION_VERSION" || exit 1
    "$COMPOSER" global exec infection -- --threads=max --no-progress --configuration="$PWD/infection.json5" \
      | tee "$OUT/infection.txt"
    status=${PIPESTATUS[0]}
    summarise "Infection (PHP, lib/)" "$OUT/infection.txt"
    ;;
  ts)
    npm install --no-save --no-package-lock "@stryker-mutator/core@$STRYKER_VERSION" "@stryker-mutator/vitest-runner@$STRYKER_VERSION" || exit 1
    npx stryker run | tee "$OUT/stryker.txt"
    status=${PIPESTATUS[0]}
    summarise "StrykerJS (TypeScript, src/logic/)" "$OUT/stryker.txt"
    ;;
  *)
    echo "usage: $0 php|ts" >&2
    exit 2
    ;;
esac
exit "$status"

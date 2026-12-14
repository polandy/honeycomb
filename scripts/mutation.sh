#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Mutation testing (ADR 0078): `php` runs Infection on lib/, `ts` runs StrykerJS on src/logic/, both report only.
# `safety` runs both on the file-safety code alone and fails below their floors (ADR 0088);
# `safety-php` and `safety-ts` run one each, as the two parallel CI jobs.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

INFECTION_VERSION=0.35.15
STRYKER_VERSION=10.1.1
COMPOSER=${MUTATION_COMPOSER:-composer}
OUT=reports/mutation
MUTATION_STRYKER_ARGS=()

# Appends the end of a tool's output to the job summary, when there is one.
summarise() {
  [ -n "${GITHUB_STEP_SUMMARY-}" ] || return 0
  { echo "### $1"; echo '```'; tail -n 60 "$2"; echo '```'; } >>"$GITHUB_STEP_SUMMARY"
}

# infection <config> <title>: installs Infection and runs it with that configuration.
infection() {
  "$COMPOSER" global config --no-plugins allow-plugins.infection/extension-installer true || return 1
  "$COMPOSER" global require --no-interaction --no-progress "infection/infection:$INFECTION_VERSION" || return 1
  # Without pcov.directory, pcov may guess a directory outside the checkout and see no line covered.
  # composer exec stops a command after 300 s; the file-safety run takes longer, the job's timeout bounds it.
  COMPOSER_PROCESS_TIMEOUT=0 "$COMPOSER" global exec infection -- --threads=max --no-progress --initial-tests-php-options='-d pcov.directory=lib' \
    --configuration="$PWD/$1" | tee "$OUT/${1%%.*}.txt"
  local status=${PIPESTATUS[0]}
  summarise "$2" "$OUT/${1%%.*}.txt"
  return "$status"
}

# shard_files <i/n>: the i-th of n disjoint slices of src/logic/ (largest files dealt round-robin), comma-separated.
shard_files() {
  [[ $1 =~ ^([0-9]+)/([0-9]+)$ ]] && [ "${BASH_REMATCH[1]}" -ge 1 ] && [ "${BASH_REMATCH[1]}" -le "${BASH_REMATCH[2]}" ] || return 2
  local i=${BASH_REMATCH[1]} n=${BASH_REMATCH[2]}
  find src/logic -name '*.ts' ! -name '*.d.ts' -printf '%s %p\n' | LC_ALL=C sort -k1,1nr -k2 |
    awk -v i="$i" -v n="$n" '{ if ((NR - 1) % n == i - 1) { printf "%s%s", sep, $2; sep = "," } }'
}

# stryker <title> [config]: installs StrykerJS and runs it, with the default configuration when none is given.
stryker() {
  npm install --no-save --no-package-lock "@stryker-mutator/core@$STRYKER_VERSION" "@stryker-mutator/vitest-runner@$STRYKER_VERSION" || return 1
  local log=$OUT/${2:-stryker}
  npx stryker run ${2:+"$2"} "${MUTATION_STRYKER_ARGS[@]}" | tee "${log%%.*}.txt"
  local status=${PIPESTATUS[0]}
  summarise "$1" "${log%%.*}.txt"
  return "$status"
}

mkdir -p "$OUT"
case ${1-} in
  php) infection infection.json5 "Infection (PHP, lib/)" ;;
  ts)
    # MUTATION_SHARD=<i>/<n> runs one slice of src/logic/ (ADR 0078); unset runs it all.
    if [ -n "${MUTATION_SHARD-}" ]; then
      files=$(shard_files "$MUTATION_SHARD") || { echo "bad MUTATION_SHARD '$MUTATION_SHARD', want i/n with 1 <= i <= n" >&2; exit 2; }
      MUTATION_STRYKER_ARGS=(--mutate "$files")
    fi
    stryker "StrykerJS (TypeScript, src/logic/${MUTATION_SHARD:+, shard $MUTATION_SHARD})" ;;
  safety-php) infection infection-safety.json5 "Infection (PHP, file safety)" ;;
  safety-ts) stryker "StrykerJS (TypeScript, file safety)" stryker-safety.config.json ;;
  safety)
    infection infection-safety.json5 "Infection (PHP, file safety)"
    php=$?
    stryker "StrykerJS (TypeScript, file safety)" stryker-safety.config.json
    ts=$?
    [ "$php" = 0 ] && [ "$ts" = 0 ]
    ;;
  *)
    echo "usage: $0 php|ts|safety|safety-php|safety-ts" >&2
    exit 2
    ;;
esac

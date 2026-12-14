#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/mutation.sh: which tool each target installs and runs, and the exit code it reports.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
for tool in npm npx composer; do
  # FAKE_EXIT_<tool> fails one tool, FAKE_EXIT all of them.
  printf '#!/bin/sh\necho "%s $*" >>"$FAKE_LOG"\nexit "${FAKE_EXIT_%s:-${FAKE_EXIT:-0}}"\n' "$tool" "$tool" >"$work/$tool"
  chmod +x "$work/$tool"
done
# The fake composer also logs a process timeout set for it, as `timeout=<value> <command>`.
printf '#!/bin/sh\n[ -z "${COMPOSER_PROCESS_TIMEOUT+x}" ] || echo "timeout=$COMPOSER_PROCESS_TIMEOUT $*" >>"$FAKE_LOG"\n. "%s"\n' "$work/composer.run" >"$work/composer.wrap"
mv "$work/composer" "$work/composer.run"
mv "$work/composer.wrap" "$work/composer"
chmod +x "$work/composer"

failed=0
check() {
  local name=$1 want=$2 got
  shift 2
  : >"$work/log"
  PATH="$work:$PATH" FAKE_LOG="$work/log" MUTATION_COMPOSER="$work/composer" "$@" >/dev/null 2>&1
  got="$?"
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want exit $want got $got"
    failed=1
  fi
}
logged() {
  local name=$1 pattern=$2
  grep -qE "$pattern" "$work/log" || { echo "FAIL $name: log lacks '$pattern': $(cat "$work/log")"; failed=1; }
}

check ts-passes 0 ./mutation.sh ts
logged ts-install '^npm install --no-save --no-package-lock @stryker-mutator/core@[0-9.]+ @stryker-mutator/vitest-runner@[0-9.]+$'
logged ts-run '^npx stryker run'

check php-passes 0 ./mutation.sh php
logged php-install '^composer global require .*infection/infection:[0-9.]+$'
logged php-allow-plugin '^composer global config --no-plugins allow-plugins.infection/extension-installer true$'
logged php-run '^composer global exec infection -- .*--configuration=.*/infection\.json5$'

check safety-passes 0 ./mutation.sh safety
logged safety-php-allow-plugin '^composer global config --no-plugins allow-plugins.infection/extension-installer true$'
logged safety-php-install '^composer global require .*infection/infection:[0-9.]+$'
logged safety-php-run '^composer global exec infection -- .*--configuration=.*/infection-safety\.json5$'
logged safety-php-no-time-limit '^timeout=0 global exec infection -- '
logged safety-ts-install '^npm install --no-save --no-package-lock @stryker-mutator/core@[0-9.]+ @stryker-mutator/vitest-runner@[0-9.]+$'
logged safety-ts-run '^npx stryker run stryker-safety\.config\.json$'
FAKE_EXIT_composer=1 check safety-php-below-floor 1 ./mutation.sh safety
logged safety-ts-runs-after-php-failure '^npx stryker run stryker-safety\.config\.json$'
FAKE_EXIT_npx=1 check safety-ts-below-floor 1 ./mutation.sh safety

check safety-php-only-passes 0 ./mutation.sh safety-php
logged safety-php-only-run '^composer global exec infection -- .*--configuration=.*/infection-safety\.json5$'
! grep -q stryker "$work/log" || { echo "FAIL safety-php-only: ran Stryker"; failed=1; }
FAKE_EXIT_composer=1 check safety-php-only-below-floor 1 ./mutation.sh safety-php
check safety-ts-only-passes 0 ./mutation.sh safety-ts
logged safety-ts-only-run '^npx stryker run stryker-safety\.config\.json$'
! grep -q infection "$work/log" || { echo "FAIL safety-ts-only: ran Infection"; failed=1; }
FAKE_EXIT_npx=1 check safety-ts-only-below-floor 1 ./mutation.sh safety-ts

check no-target 2 ./mutation.sh
check unknown-target 2 ./mutation.sh java
FAKE_EXIT=1 check tool-failure 1 ./mutation.sh ts
FAKE_EXIT=1 check php-tool-failure 1 ./mutation.sh php
exit $failed

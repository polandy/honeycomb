#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# CI gate verdict from RESULTS (every needed job's result), APP (e2e wanted) and E2E (its result); EVENT is only named in the message.
set -uo pipefail

case " ${RESULTS:?} " in *" failure "* | *" cancelled "*) echo "a job failed or was cancelled"; exit 1 ;; esac

if [ "${APP:?}" = true ] && [ "${E2E:?}" != success ]; then
  echo "e2e is required for ${EVENT:?} but its result is ${E2E}"
  exit 1
fi

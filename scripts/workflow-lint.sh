#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Lints the workflows with actionlint (syntax) and zizmor (security); zizmor also audits dependabot.yml.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

ACTIONLINT_PY_VERSION=1.7.12.25 # actionlint 1.7.12
ZIZMOR_VERSION=1.33.1

failed=0
uvx --from "actionlint-py==$ACTIONLINT_PY_VERSION" actionlint || failed=1
uvx --from "zizmor==$ZIZMOR_VERSION" zizmor --offline --format plain .github || failed=1
exit $failed

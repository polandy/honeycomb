#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails on a Docker Hub image that CI pulls with no mirror path (docs/dev/ci.md). Usage: scripts/image-mirrors.sh [root]
set -uo pipefail
cd "${1:-$(dirname "$0")/..}" || exit 1

failed=0
report() {
  echo "$1"
  failed=1
}

# An image constant must be pulled through image_resolve by a script that names it (or by its own file).
while IFS=: read -r file line text; do
  name=${text%%=*}
  # shellcheck disable=SC2046
  grep -lE "\b$name\b" $(find scripts -maxdepth 1 -name '*.sh' ! -name 'test-*') 2>/dev/null |
    xargs -r grep -l 'image_resolve' >/dev/null 2>&1 ||
    report "$file:$line: $name has no mirror path; pull it through image_resolve (scripts/image-registry.sh)"
done < <(grep -nE '^[A-Z_]*IMAGE=' scripts/*.sh 2>/dev/null | grep -v '^scripts/test-' | sed -E 's/^([^:]+):([0-9]+):/\1:\2:/')

# A literal image in a workflow or an Action step cannot go through the helper.
while IFS= read -r line; do
  report "workflow image without a mirror path: $line"
done < <(grep -rnE '^\s*(container:|image:|-?\s*uses:\s*docker://)' .github 2>/dev/null)

# A Dockerfile base must be an ARG the caller resolves.
while IFS= read -r line; do
  report "Dockerfile base is not a build ARG: $line"
done < <(grep -rnE '^FROM ' --include='Dockerfile*' . 2>/dev/null | grep -vE 'FROM \$\{?[A-Z_]+\}?\b' | grep -v node_modules)

exit $failed

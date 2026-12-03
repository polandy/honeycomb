#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/release-version.sh: info.xml, package.json and the release-please manifest in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

failed=0
expect() {
  local name=$1 want=$2 info=$3 manifest=$4 package=$5 got
  find "$work" -mindepth 1 -delete && mkdir -p "$work/appinfo"
  if [ -n "$info" ]; then
    printf '<info>\n\t<id>honeycomb</id>\n\t<version>%s</version>\n</info>\n' "$info" >"$work/appinfo/info.xml"
  fi
  if [ -n "$manifest" ]; then
    printf '{\n  ".": "%s"\n}\n' "$manifest" >"$work/.release-please-manifest.json"
  fi
  if [ -n "$package" ]; then
    printf '{\n  "name": "honeycomb",\n  "version": "%s"\n}\n' "$package" >"$work/package.json"
  fi
  if (cd "$work" && "$OLDPWD/release-version.sh") >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}

expect all-equal pass 0.2.0 0.2.0 0.2.0
expect multi-digit-equal pass 0.10.12 0.10.12 0.10.12
expect info-hand-bumped fail 0.2.1 0.2.0 0.2.0
expect info-multi-digit-differs fail 0.2.10 0.2.1 0.2.1
expect package-differs fail 0.2.0 0.2.0 0.1.0
expect manifest-ahead fail 0.2.0 0.3.0 0.2.0
expect no-info-version fail '' 0.2.0 0.2.0
expect no-manifest fail 0.2.0 '' 0.2.0
expect no-package-version fail 0.2.0 0.2.0 ''

exit $failed

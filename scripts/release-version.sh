#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails unless appinfo/info.xml and package.json carry the version of .release-please-manifest.json: only a release pull request moves them.
set -uo pipefail

info=$(sed -n 's#.*<version>\(.*\)</version>.*#\1#p' appinfo/info.xml 2>/dev/null | head -n 1)
package=$(sed -nE 's/^[[:space:]]*"version":[[:space:]]*"([^"]+)".*/\1/p' package.json 2>/dev/null | head -n 1)
manifest=$(sed -nE 's/^[[:space:]]*"\.":[[:space:]]*"([^"]+)".*/\1/p' .release-please-manifest.json 2>/dev/null | head -n 1)

failed=0
report() {
  echo "$1"
  failed=1
}

[ -n "$manifest" ] || report ".release-please-manifest.json: no version for \".\""
[ -n "$info" ] || report "appinfo/info.xml: no <version>"
[ -n "$package" ] || report "package.json: no version"
[ -z "$manifest" ] || [ -z "$info" ] || [ "$info" = "$manifest" ] ||
  report "appinfo/info.xml is $info, the release manifest $manifest: never bump it by hand, the release pull request does"
[ -z "$manifest" ] || [ -z "$package" ] || [ "$package" = "$manifest" ] ||
  report "package.json is $package, the release manifest $manifest: never bump it by hand, the release pull request does"

exit $failed

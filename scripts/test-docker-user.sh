#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/docker-user.sh: one script in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0
expect() {
  local name=$1 want=$2 content=$3 got
  printf '%s\n' "$content" >"$work/case.sh"
  if scripts/docker-user.sh "$work/case.sh" >"$work/out" 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}

expect with-user pass 'docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/app" img'
expect with-short-user pass 'docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/app img'
expect without-user fail 'docker run --rm -v "$PWD:/app" img'
expect realpath-mount fail 'docker run --rm -v "$(realpath "$1"):/app" img'
expect no-checkout-mount pass 'docker run --rm -v "$work/out:/out" img'
expect continued-without-user fail 'docker run --rm \
  -v "$PWD:/app" \
  img'
expect continued-with-user pass 'docker run --rm \
  -v "$PWD:/app" \
  --user "$(id -u):$(id -g)" img'
expect exempt pass '# docker-user-exempt: the mount is read-only
docker run --rm -v "$PWD:/app:ro" img'
expect exempt-needs-reason fail '# docker-user-exempt:
docker run --rm -v "$PWD:/app:ro" img'
expect exempt-covers-next-only fail '# docker-user-exempt: read-only
docker run --rm -v "$PWD:/app:ro" img
docker run --rm -v "$PWD:/app" img'
expect comment-ignored pass '# docker run -v "$PWD:/app" is what we avoid'
expect no-trailing-newline pass 'echo hi'
printf 'docker run -v "$PWD:/a" img' >"$work/bare.sh"
scripts/docker-user.sh "$work/bare.sh" >/dev/null 2>&1 && {
  echo "FAIL last-line-without-newline: want fail got pass"
  failed=1
}
# The repository itself passes, so the exemptions stay honest.
scripts/docker-user.sh >"$work/repo" 2>&1 || {
  echo "FAIL repo: $(cat "$work/repo")"
  failed=1
}
exit $failed

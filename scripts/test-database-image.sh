#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/database-image.sh against a fake docker that logs its calls.
set -uo pipefail
export IMAGE_MIRRORS=
cd "$(dirname "$0")" || exit 1
source ./database-images.sh

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
cat >"$work/bin/docker" <<'FAKE'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_DOCKER_LOG"
case "$1" in
  image) exit 1 ;;
  save) echo image >"$3" ;;
esac
FAKE
chmod +x "$work/bin/docker"
export PATH="$work/bin:$PATH" FAKE_DOCKER_LOG="$work/log"
TAG=$(database_cache_tag "$MARIADB_IMAGE")
A=$work/mariadb.tar

failed=0
# Runs database-image.sh and compares its status and docker calls.
expect() {
  local name=$1 engine=$2 want_status=$3 want_calls=$4 status=0 got
  : >"$work/log"
  ./database-image.sh "$engine" "$A" >/dev/null 2>&1 || status=$?
  got=$(paste -sd ';' "$work/log")
  if [ "$status" != "$want_status" ] || [ "$got" != "$want_calls" ]; then
    echo "FAIL $name: want $want_status '$want_calls'"
    echo "            got $status '$got'"
    failed=1
  fi
}

expect sqlite-needs-no-image sqlite 0 ""
expect missing-archive-pulls-and-saves mariadb 0 "image inspect $TAG;image inspect $MARIADB_IMAGE;pull $MARIADB_IMAGE;tag $MARIADB_IMAGE $TAG;save --output $A.part $TAG"
expect archive-loads-without-pull mariadb 0 "load --input $A"
expect unknown-engine-fails oracle 1 ""

exit $failed

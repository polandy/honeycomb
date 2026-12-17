#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/image-mirrors.sh and the mirror reference of scripts/image-registry.sh.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
source scripts/image-registry.sh

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0
D=sha256:$(printf 'a%.0s' {1..64})

# Builds a tree from the files named in "path=content" arguments, runs the guard on it, compares pass or fail.
expect() {
  local name=$1 want=$2 got root entry
  shift 2
  root=$(mktemp -d -p "$work")
  mkdir -p "$root/scripts" "$root/.github/workflows"
  for entry in "$@"; do
    mkdir -p "$root/$(dirname "${entry%%=*}")"
    printf '%s\n' "${entry#*=}" >"$root/${entry%%=*}"
  done
  if scripts/image-mirrors.sh "$root" >"$work/out" 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    cat "$work/out"
    failed=1
  fi
}

expect resolved-in-own-file pass "scripts/a.sh=FOO_IMAGE=node:1@$D
image_resolve \"\$FOO_IMAGE\""
expect resolved-by-other-file pass "scripts/defs.sh=FOO_IMAGE=node:1@$D" 'scripts/use.sh=image_resolve "$FOO_IMAGE"'
expect no-mirror-path fail "scripts/a.sh=FOO_IMAGE=node:1@$D
docker run \"\$FOO_IMAGE\""
expect only-a-test-resolves fail "scripts/a.sh=FOO_IMAGE=node:1@$D" 'scripts/test-a.sh=image_resolve "$FOO_IMAGE"'
expect workflow-container fail 'scripts/a.sh=true' '.github/workflows/ci.yml=    container: node:24'
expect workflow-docker-action fail 'scripts/a.sh=true' '.github/workflows/ci.yml=      - uses: docker://alpine:3'
expect workflow-plain-uses pass 'scripts/a.sh=true' '.github/workflows/ci.yml=      - uses: actions/checkout@abc'
expect dockerfile-literal-base fail 'scripts/a.sh=true' 'tests/Dockerfile=FROM node:24'
expect dockerfile-arg-base pass 'scripts/a.sh=true' 'tests/Dockerfile=FROM ${BASE}'

want_ref() {
  local name=$1 want=$2 got
  got=$(image_mirror_ref "$3" "$4") || got=none
  [ "$got" = "$want" ] || { echo "FAIL $name: want '$want' got '$got'"; failed=1; }
}
want_ref official "mirror.gcr.io/library/nextcloud@$D" "nextcloud:35-apache@$D" mirror.gcr.io
want_ref user-image "mirror.gcr.io/fsfe/reuse@$D" "fsfe/reuse:6@$D" mirror.gcr.io
want_ref other-registry none "ghcr.io/o/i:1@$D" mirror.gcr.io
want_ref host-with-port none "localhost:5000/i:1@$D" mirror.gcr.io
want_ref no-digest none "nextcloud:35-apache" mirror.gcr.io

# image_resolve against a fake docker: FAKE_PULL_FAILS names the pull references that fail, FAKE_LOCAL a local image.
mkdir "$work/bin"
cat >"$work/bin/docker" <<'FAKE'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_LOG"
case "$1" in
  pull) [[ " ${FAKE_PULL_FAILS:-} " != *" $2 "* ]] ;;
  image) [ "$3" = "${FAKE_LOCAL:-}" ] ;;
esac
FAKE
chmod +x "$work/bin/docker"
export PATH="$work/bin:$PATH" FAKE_LOG="$work/log"
HUB=nextcloud:35-apache@$D
MIRROR=mirror.gcr.io/library/nextcloud@$D
want_resolve() {
  local name=$1 want_out=$2 want_calls=$3 got_out got_calls
  : >"$work/log"
  got_out=$(IMAGE_MIRRORS="${MIRRORS-mirror.gcr.io}" image_resolve "$HUB" 2>/dev/null) || got_out=failed
  got_calls=$(paste -sd ';' "$work/log")
  if [ "$got_out" != "$want_out" ] || [ "$got_calls" != "$want_calls" ]; then
    echo "FAIL $name: want '$want_out' '$want_calls'"
    echo "            got '$got_out' '$got_calls'"
    failed=1
  fi
}
FAKE_LOCAL= FAKE_PULL_FAILS= want_resolve mirror-first "$MIRROR" "image inspect $HUB;pull $MIRROR"
FAKE_LOCAL= FAKE_PULL_FAILS=$MIRROR want_resolve hub-fallback "$HUB" "image inspect $HUB;pull $MIRROR;pull $HUB"
FAKE_LOCAL= FAKE_PULL_FAILS="$MIRROR $HUB" want_resolve both-fail failed "image inspect $HUB;pull $MIRROR;pull $HUB"
FAKE_LOCAL=$HUB want_resolve local-image-pulls-nothing "$HUB" "image inspect $HUB"
FAKE_LOCAL= MIRRORS= want_resolve no-mirror-uses-hub "$HUB" "image inspect $HUB;pull $HUB"

exit $failed

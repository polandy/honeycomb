#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/package-smoke.sh, the steps scripts/package-install.sh runs, against a fake curl, occ and unpack-app.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
mkdir -p "$work/bin"
touch "$work/new.tar.gz"

# Stands in for Nextcloud with honeycomb: WebDAV, the app page and the four API routes the smoke calls.
cat >"$work/bin/curl" <<'EOF'
#!/usr/bin/env bash
echo "curl $*" >>"$FAKE_LOG"
out=/dev/stdout method=GET data= write=
while [ $# -gt 1 ]; do
  case $1 in
    -o) out=$2; shift 2 ;;
    -X) method=$2; shift 2 ;;
    -w) write=$2; shift 2 ;;
    --data-binary) data=$2; shift 2 ;;
    -u|-H) shift 2 ;;
    *) shift ;;
  esac
done
url=$1 path=${1#"$HONEYCOMB_SMOKE_URL"}
# A download names no -w: the previous release archive.
if [ -z "$write" ]; then
  [ -n "${FAKE_OFFLINE-}" ] && exit 6
  [ -n "${FAKE_NO_RELEASE-}" ] && exit 22
  [[ -n ${FAKE_UNPUBLISHED-} && $url == */v$FAKE_UNPUBLISHED/* ]] && exit 22
  echo "archive of $url" >"$out"
  exit 0
fi
body() { [ "${data:0:1}" = @ ] && cat "${data:1}" || printf '%s' "$data"; }
status=200
case "$method $path" in
  "PUT /remote.php/dav/files/admin/"*)
    mkdir -p "$(dirname "$FAKE_STATE/dav/${path#/remote.php/dav/files/admin/}")"
    body >"$FAKE_STATE/dav/${path#/remote.php/dav/files/admin/}"; status=201 ;;
  "PROPFIND /remote.php/dav/files/admin/"*)
    echo '<d:multistatus><oc:fileid>42</oc:fileid></d:multistatus>' >"$out"; status=207 ;;
  "GET /remote.php/dav/files/admin/"*)
    file=$FAKE_STATE/dav/${path#/remote.php/dav/files/admin/}
    if [ -f "$file" ]; then cat "$file" >"$out"; else status=404; fi ;;
  "MKCOL "*) status=201 ;;
  "PUT /index.php/apps/honeycomb/api/v1/flags") body >"$FAKE_STATE/flags" ;;
  "POST /index.php/apps/honeycomb/api/v1/flags/lookup")
    if [ -f "$FAKE_STATE/flags" ] && [ -z "${FAKE_LOSE_DECISION-}" ]; then
      echo '{"flags":[{"fileId":42,"flag":"picked","keepRaw":false,"updatedAt":1}]}' >"$out"
    else
      echo '{"flags":[]}' >"$out"
    fi ;;
  "GET /index.php/apps/honeycomb/")
    # A persistent local cache keeps the app state from before occ app:enable for 3 s.
    [ -n "${FAKE_LOCAL_CACHE-}" ] && { printf '404'; exit 0; }
    printf '<script nonce="n" defer src="/apps/honeycomb/js/honeycomb-main.mjs?v=1"></script>\n<link rel="stylesheet" href="/core/css/server.css?v=2">\n' >"$out" ;;
  "GET /apps/honeycomb/js/honeycomb-main.mjs?v=1") status=${FAKE_ASSET_STATUS:-200}; echo js >"$out" ;;
  "GET /core/css/server.css?v=2") echo css >"$out" ;;
  "GET /index.php/apps/honeycomb/api/v1/entries?path=/package-smoke")
    [ -n "${FAKE_NO_ENTRY-}" ] && echo '{"entries":[]}' >"$out" || echo '{"entries":[{"path":"\/package-smoke\/photo.jpg"}]}' >"$out" ;;
  "PUT /index.php/apps/honeycomb/api/v1/sidecars")
    status=${FAKE_SIDECAR_STATUS:-200}
    if [ "$status" = 200 ]; then
      body >"$FAKE_STATE/sidecars.json"
      target=$(sed -n 's/.*"path":"\([^"]*\)".*/\1/p' "$FAKE_STATE/sidecars.json")
      content=$(sed -n 's/.*"content":"\([^"]*\)".*/\1/p' "$FAKE_STATE/sidecars.json")
      base64 -d <<<"$content" >"$FAKE_STATE/dav$target"
      [ -n "${FAKE_DROP_RATING-}" ] && sed -i 's/xmp:Rating="[0-9]"//' "$FAKE_STATE/dav$target"
      echo '{"results":[]}' >"$out"
    fi ;;
  *) status=404 ;;
esac
printf '%s' "$status"
EOF
cat >"$work/bin/occ" <<'EOF'
#!/usr/bin/env bash
echo "occ $*" >>"$FAKE_LOG"
case $* in
  upgrade) exit "${FAKE_UPGRADE_EXIT:-0}" ;;
  app:list) [ -n "${FAKE_NOT_ENABLED-}" ] || echo '  - honeycomb: 0.6.0' ;;
  "list honeycomb --raw") echo 'honeycomb:repair   Repairs' ;;
  "config:system:get memcache.local") echo "${FAKE_LOCAL_CACHE:-\\OC\\Memcache\\ArrayCache}" ;;
  "config:app:get honeycomb enabled") echo yes ;;
  "config:app:get honeycomb installed_version") echo 0.6.0 ;;
esac
EOF
printf '#!/bin/sh\necho "unpack-app $*" >>"$FAKE_LOG"\n' >"$work/bin/unpack-app"
chmod +x "$work/bin/"*

failed=0
# check <name> <want exit> [pattern the output must hold]...; the environment before it picks the fault.
check() {
  local name=$1 want=$2 got pattern
  shift 2
  rm -rf "${work:?}/state" && mkdir -p "$work/state/dav"
  : >"$work/log"
  PATH="$work/bin:$PATH" FAKE_LOG="$work/log" FAKE_STATE="$work/state" HONEYCOMB_SMOKE_URL=http://nextcloud.test \
    scripts/package-smoke.sh "$work/new.tar.gz" >"$work/out" 2>&1
  got=$?
  [ "$got" = "$want" ] || { echo "FAIL $name: want exit $want got $got: $(cat "$work/out")"; failed=1; }
  for pattern in "$@"; do
    grep -qE "$pattern" "$work/out" || { echo "FAIL $name: output lacks '$pattern': $(cat "$work/out")"; failed=1; }
  done
}
# last <name> <pattern>: the run's last step line matches.
last() {
  local line
  line=$(grep -E '^(ok|skip|FAIL) ' "$work/out" | tail -n 1) && grep -qE "$2" <<<"$line" || { echo "FAIL $1: last line is not '$2': $(cat "$work/out")"; failed=1; }
}
logged() {
  grep -qE "$2" "$work/log" || { echo "FAIL $1: log lacks '$2': $(cat "$work/log")"; failed=1; }
}

# The versions the repository names: the manifest's and the one its CHANGELOG.md entry compares against.
version=$(sed -n 's/^ *"\.": *"\([^"]*\)".*/\1/p' .release-please-manifest.json)
base=$(sed -n "s#^\#\# \[$version\](.*/compare/v\([^.]*\.[^.]*\.[^.]*\)\.\.\.v$version).*#\1#p" CHANGELOG.md)
[ -n "$version" ] && [ -n "$base" ] || { echo "FAIL versions: manifest '$version', CHANGELOG.md base '$base'"; failed=1; }

check all-steps 0 '^ok +web cache: per request$' "^ok +previous release: ${version//./\\.}\$" '^ok +install previous$' '^ok +create decision$' '^ok +install new$' \
  '^ok +upgrade$' '^ok +enable$' '^ok +app page: 2 assets$' '^ok +upload photo$' '^ok +entries$' '^ok +save sidecar$' \
  '^ok +read sidecar$' '^ok +decision kept$'
logged previous-from-manifest "^curl .*releases/download/v$version/honeycomb-$version\\.tar\\.gz\$"
[ "$(grep -E '^(unpack-app|occ upgrade)' "$work/log" | sed 's/ .*//' | tr '\n' ' ')" = "unpack-app unpack-app occ " ] \
  || { echo "FAIL upgrade-order: want previous, new, upgrade: $(cat "$work/log")"; failed=1; }
grep -q '^unpack-app .*new\.tar\.gz$' <(grep '^unpack-app' "$work/log" | tail -n 1) \
  || { echo "FAIL new-archive-last: $(cat "$work/log")"; failed=1; }
cmp -s "$work/state/dav/package-smoke/photo.jpg.xmp" tests/fixtures/package-smoke/rating.xmp \
  || { echo "FAIL sidecar-is-fixture: the saved sidecar is not tests/fixtures/package-smoke/rating.xmp"; failed=1; }
grep -q '"flag":"picked"' "$work/state/flags" || { echo "FAIL decision-is-picked: $(cat "$work/state/flags")"; failed=1; }

# The release pull request: the manifest names the version it releases, so the previous one is CHANGELOG.md's base.
FAKE_UNPUBLISHED=$version check release-pull-request 0 "^ok +previous release: ${base//./\\.}\$" '^ok +decision kept$'
logged previous-from-changelog "^curl .*releases/download/v$base/honeycomb-$base\\.tar\\.gz\$"
FAKE_NO_RELEASE=1 check no-previous-release 0 '^skip +previous release' '^skip +decision kept' '^ok +read sidecar$'
! grep -qE 'install previous|create decision' "$work/out" || { echo "FAIL no-previous-release: ran a step 2 part: $(cat "$work/out")"; failed=1; }
FAKE_OFFLINE=1 check offline 0 '^skip +previous release' '^skip +decision kept'

FAKE_LOCAL_CACHE='\OC\Memcache\APCu' FAKE_NO_RELEASE=1 check local-cache 1 '^honeycomb: enabled yes, installed_version 0\.6\.0$'
last local-cache '^FAIL +web cache: memcache\.local is \\OC\\Memcache\\APCu'
! grep -q 'app page' "$work/out" || { echo "FAIL local-cache: reached the app page: $(cat "$work/out")"; failed=1; }
FAKE_UPGRADE_EXIT=1 check upgrade-fails 1; last upgrade-fails '^FAIL +upgrade'
FAKE_NOT_ENABLED=1 check not-enabled 1; last not-enabled '^FAIL +enable: '
FAKE_ASSET_STATUS=404 check asset-missing 1; last asset-missing '^FAIL +app page: .*honeycomb-main\.mjs.* 404'
FAKE_NO_ENTRY=1 check entry-missing 1; last entry-missing '^FAIL +entries: '
FAKE_SIDECAR_STATUS=404 check route-missing 1; last route-missing '^FAIL +save sidecar: .*404'
FAKE_DROP_RATING=1 check rating-lost 1; last rating-lost '^FAIL +read sidecar: '
FAKE_LOSE_DECISION=1 check decision-lost 1; last decision-lost '^FAIL +decision kept: '
exit $failed

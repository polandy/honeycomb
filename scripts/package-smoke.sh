#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Smoke test of the packaged app (docs/dev/releasing.md): upgrades over the previous release, then the page, WebDAV and the API answer.
# Usage: scripts/package-smoke.sh <tarball>; needs occ, curl and `unpack-app <tarball>` on PATH and HONEYCOMB_SMOKE_URL, the base URL of a server without a persistent local cache.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

RELEASES=${HONEYCOMB_RELEASES_URL:-https://github.com/polandy/honeycomb/releases/download}
AUTH=admin:admin
DAV=/remote.php/dav/files/admin
APP=/index.php/apps/honeycomb
FOLDER=/package-smoke
PHOTO=tests/fixtures/images/landscape-600x400.jpg
SIDECAR=tests/fixtures/package-smoke/rating.xmp
RATING='xmp:Rating="4"'
DECISION=picked
PER_REQUEST_CACHE='\OC\Memcache\ArrayCache'

tarball=${1-}
[ -f "$tarball" ] || {
  echo "usage: $0 <tarball>" >&2
  exit 2
}
base=${HONEYCOMB_SMOKE_URL:?set HONEYCOMB_SMOKE_URL to the server\'s base URL}
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT

# step <name> <command>...: prints one line, "ok <name>", or ends the run with "FAIL <name>: <reason>".
step() {
  local name=$1 detail status
  shift
  detail=$("$@" 2>&1)
  status=$?
  detail=$(tr -s '\n\t ' ' ' <<<"$detail")
  detail=${detail% }
  if [ "$status" = 0 ]; then
    printf 'ok   %s%s\n' "$name" "${detail:+: $detail}"
  else
    printf 'FAIL %s: %s\n' "$name" "${detail:-failed}"
    app_state
    exit 1
  fi
}

# app_state: prints whether Nextcloud has honeycomb enabled and which version it installed.
app_state() {
  printf 'honeycomb: enabled %s, installed_version %s\n' \
    "$(occ config:app:get honeycomb enabled 2>/dev/null || echo unset)" \
    "$(occ config:app:get honeycomb installed_version 2>/dev/null || echo unset)"
}

# quiet <command>...: runs it and shows its last lines only when it fails.
quiet() {
  "$@" >"$work/command.log" 2>&1 || {
    tail -n 5 "$work/command.log"
    return 1
  }
}

# request <method> <path> [body file] [content type]: the body lands in $work/response; fails unless the status is 2xx.
request() {
  local method=$1 path=$2 status
  local args=(-sS -u "$AUTH" -H 'OCS-APIRequest: true' -o "$work/response" -w '%{http_code}' -X "$method")
  [ -n "${3-}" ] && args+=(--data-binary "@$3" -H "Content-Type: ${4:-application/octet-stream}")
  [[ $path == /* ]] && path=$base$path
  status=$(curl "${args[@]}" "$path") || {
    echo "$method $path did not answer"
    return 1
  }
  [[ $status == 2?? ]] || {
    echo "$method $path answered $status"
    return 1
  }
}

# upload <name>: puts the photo fixture into the smoke folder.
upload() {
  local status
  # 405 means the folder is there already.
  status=$(curl -sS -u "$AUTH" -o /dev/null -w '%{http_code}' -X MKCOL "$base$DAV$FOLDER")
  [[ $status == 201 || $status == 405 ]] || {
    echo "MKCOL $FOLDER answered $status"
    return 1
  }
  request PUT "$DAV$FOLDER/$1" "$PHOTO" image/jpeg
}

# The web server keeps a persistent local cache's app state for 3 s, so a request right after occ app:enable would miss the app.
web_cache() {
  local cache
  cache=$(occ config:system:get memcache.local) || cache=
  case $cache in
    '') echo none ;;
    "$PER_REQUEST_CACHE") echo per request ;;
    *)
      echo "memcache.local is $cache: the web server would answer with the app state from before occ; set it to $PER_REQUEST_CACHE"
      return 1
      ;;
  esac
}

install_previous() {
  quiet unpack-app "$work/previous.tar.gz" && quiet occ app:enable honeycomb
}

create_decision() {
  upload decision.jpg || return 1
  printf '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' >"$work/propfind.xml"
  request PROPFIND "$DAV$FOLDER/decision.jpg" "$work/propfind.xml" application/xml || return 1
  sed -n 's/.*<oc:fileid>\([0-9]*\)<\/oc:fileid>.*/\1/p' "$work/response" >"$work/decision-id"
  [ -s "$work/decision-id" ] || {
    echo "PROPFIND names no file id: $(cat "$work/response")"
    return 1
  }
  printf '{"flags":[{"fileId":%s,"flag":"%s","keepRaw":false}]}' "$(cat "$work/decision-id")" "$DECISION" >"$work/flags.json"
  request PUT "$APP/api/v1/flags" "$work/flags.json" application/json
}

enable() {
  quiet occ app:enable honeycomb || return 1
  local out
  # Captured first: grep -q closing the pipe early would fail occ under pipefail.
  out=$(occ app:list) || return 1
  grep -q '^  - honeycomb:' <<<"$out" || {
    echo "honeycomb is not in the enabled apps"
    return 1
  }
  # Listing the commands info.xml registers loads their classes from the package.
  out=$(occ list honeycomb --raw) || return 1
  grep -q '^honeycomb:' <<<"$out" || {
    echo "the package registers no honeycomb occ command"
    return 1
  }
}

# Every script and stylesheet the app page references answers 200.
app_page() {
  local asset count=0
  request GET "$APP/" || return 1
  grep -oE '<script[^>]* src="[^"]*"|<link[^>]* rel="stylesheet"[^>]*>' "$work/response" \
    | grep -oE '(src|href)="[^"]*"' | sed 's/^[a-z]*="//; s/"$//; s/&amp;/\&/g' >"$work/assets"
  while read -r asset; do
    request GET "$asset" || return 1
    count=$((count + 1))
  done <"$work/assets"
  [ "$count" -gt 0 ] || {
    echo "the page references no script or stylesheet"
    return 1
  }
  echo "$count assets"
}

entries() {
  request GET "$APP/api/v1/entries?path=$FOLDER" || return 1
  grep -q '/photo\.jpg"' "$work/response" || {
    echo "photo.jpg is not listed: $(head -c 300 "$work/response")"
    return 1
  }
}

save_sidecar() {
  printf '{"sidecars":[{"path":"%s","content":"%s"}]}' "$FOLDER/photo.jpg.xmp" "$(base64 -w0 "$SIDECAR")" >"$work/sidecars.json"
  request PUT "$APP/api/v1/sidecars" "$work/sidecars.json" application/json
}

read_sidecar() {
  request GET "$DAV$FOLDER/photo.jpg.xmp" || return 1
  grep -qF "$RATING" "$work/response" || {
    echo "the sidecar lacks $RATING: $(head -c 300 "$work/response")"
    return 1
  }
}

decision_kept() {
  local id
  id=$(cat "$work/decision-id")
  printf '{"fileIds":[%s]}' "$id" >"$work/lookup.json"
  request POST "$APP/api/v1/flags/lookup" "$work/lookup.json" application/json || return 1
  grep -qE "\"fileId\": *$id, *\"flag\": *\"$DECISION\"" "$work/response" || {
    echo "file $id is no longer $DECISION: $(cat "$work/response")"
    return 1
  }
}

version=$(sed -n 's/^ *"\.": *"\([^"]*\)".*/\1/p' .release-please-manifest.json)
# On the release pull request the manifest names the unpublished version; its CHANGELOG.md entry compares against the previous one.
predecessor=$(sed -n "s#^\#\# \[$version\](.*/compare/v\([^.]*\.[^.]*\.[^.]*\)\.\.\.v$version).*#\1#p" CHANGELOG.md)
step "web cache" web_cache
previous=
for candidate in $version $predecessor; do
  curl -fsSL -o "$work/previous.tar.gz" "$RELEASES/v$candidate/honeycomb-$candidate.tar.gz" 2>/dev/null || continue
  echo "ok   previous release: $candidate"
  previous=1
  break
done
[ -n "$previous" ] || echo "skip previous release: neither v$version nor ${predecessor:-its predecessor} is downloadable (offline or not published)"
if [ -n "$previous" ]; then
  step "install previous" install_previous
  step "create decision" create_decision
fi
step "install new" quiet unpack-app "$tarball"
step upgrade quiet occ upgrade
step enable enable
step "app page" app_page
step "upload photo" upload photo.jpg
step entries entries
step "save sidecar" save_sidecar
step "read sidecar" read_sidecar
if [ -n "$previous" ]; then
  step "decision kept" decision_kept
else
  echo "skip decision kept: no previous release to keep it from"
fi

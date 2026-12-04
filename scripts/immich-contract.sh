#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Starts a throwaway Immich (tests/contract/immich), uploads one photo and checks the calls honeycomb makes against it: trash, restore, archive, favourite, statistics.
# It never takes a URL or a key: a production Immich cannot be reached from here (ADR 0067).
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

COMPOSE=(docker compose -f tests/contract/immich/compose.yaml)
PHOTO=tests/fixtures/images/landscape-600x400.jpg
ADMIN_EMAIL=contract@example.org
ADMIN_PASSWORD=contract-password

cleanup() { "${COMPOSE[@]}" down --volumes --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

"${COMPOSE[@]}" up --detach --wait
ADDRESS=$("${COMPOSE[@]}" port immich 2283)
API="http://${ADDRESS:?}/api"

call() { # method path [json body] -> body on stdout, fails on a non-2xx
  local method=$1 path=$2 body=${3:-}
  local args=(--silent --show-error --fail-with-body --request "$method" --header "Accept: application/json")
  [ -n "${TOKEN:-}" ] && args+=(--header "Authorization: Bearer $TOKEN")
  [ -n "${KEY:-}" ] && args+=(--header "x-api-key: $KEY")
  [ -n "$body" ] && args+=(--header "Content-Type: application/json" --data "$body")
  curl "${args[@]}" "$API$path"
}

TOKEN=
KEY=
call POST /auth/admin-sign-up "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\",\"name\":\"Contract\"}" >/dev/null
TOKEN=$(call POST /auth/login "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" | jq -er .accessToken)
SECRET=$(call POST /api-keys '{"name":"contract","permissions":["all"]}' | jq -er .secret)
TOKEN=
KEY=$SECRET

NOW=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
ID=$(curl --silent --show-error --fail-with-body --header "x-api-key: $KEY" \
  --form "assetData=@$PHOTO" --form deviceAssetId=contract-1 --form deviceId=contract \
  --form "fileCreatedAt=$NOW" --form "fileModifiedAt=$NOW" "$API/assets" | jq -er .id)

UPLOADS='{"libraryId":{"eq":null},"visibility":{"eq":"timeline"},"trashedAt":{"eq":null},"type":{"in":["IMAGE","VIDEO"]}}'
failures=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected $2, got $3"; failures=$((failures + 1)); fi
}
listed() { call POST /search/metadata "{\"filter\":$UPLOADS,\"size\":100}" | jq -r --arg id "$ID" '[.assets.items[] | select(.id == $id)] | length'; }
counted() { call POST /search/statistics "{\"filter\":$UPLOADS}" | jq -r .total; }
held() { call POST /search/metadata "{\"filter\":{\"or\":[{\"id\":{\"eq\":\"$ID\"}}]},\"size\":1,\"withExif\":true,\"withStacked\":true}" | jq -r ".assets.items[0] | $1"; }

check "listed after the upload" 1 "$(listed)"
check "counted after the upload" 1 "$(counted)"

call PUT "/assets/$ID" '{"isFavorite":true}' >/dev/null
check "favourite is read back" true "$(held .isFavorite)"
call PUT "/assets/$ID" '{"isFavorite":false}' >/dev/null

call PUT "/assets/$ID" '{"visibility":"archive"}' >/dev/null
check "archived leaves the listing" 0 "$(listed)"
check "archived leaves the statistics" 0 "$(counted)"
check "archived is read back" archive "$(held .visibility)"
call PUT "/assets/$ID" '{"visibility":"timeline"}' >/dev/null

call DELETE /assets "{\"ids\":[\"$ID\"],\"force\":false}" >/dev/null
check "trashed leaves the listing" 0 "$(listed)"
check "trashed leaves the statistics" 0 "$(counted)"
check "trashed is read back" true "$(held .isTrashed)"
call POST /trash/restore/assets "{\"ids\":[\"$ID\"]}" >/dev/null
check "restored is listed again" 1 "$(listed)"
check "restored is counted again" 1 "$(counted)"
check "restored is not trashed" false "$(held .isTrashed)"
check "an asset in no album" 0 "$(call GET "/albums?assetId=$ID" | jq length)"

[ "$failures" -eq 0 ]

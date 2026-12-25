#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/thumbnails.sh: fixture components in, the named line or a pass out.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

fixtures=$(mktemp -d)
trap 'rm -rf "$fixtures"' EXIT
component() {
  local name=$1
  shift
  printf '%s\n' '<template>' "$@" '</template>' >"$fixtures/$name"
}

component PreviewInImg.vue '	<img' '		alt=""' '		:src="smallSource(member, imageUrl)">'
component PreviewUrlProp.vue '	<img alt="" :src="props.previewUrl(file)">'
component Background.vue '	<span :style="{ backgroundImage: `url(${tierSource(member, 256, imageUrl)})` }" />'
component UsesEditedThumb.vue '	<EditedThumb :plain="smallSource(member, imageUrl)" />' '	<img alt="" src="logo.svg">'
component Immich.vue '	<img alt="" :src="props.thumbnailUrl(assetId)">'
component LargePicture.vue '	<EditedPicture v-if="edit" :edit="edit" />' '	<img v-else alt="" :src="loupeSources(member, imageUrl).preview">'

failed=0
expect() {
  local name=$1 want=$2 got
  got=$(scripts/thumbnails.sh "$fixtures/$name" 2>&1)
  local status=$?
  if [ "$want" = pass ]; then
    [ $status -eq 0 ] && [ -z "$got" ] && return
  else
    [ $status -ne 0 ] && [[ $got == "$fixtures/$name:$want:"* ]] && return
  fi
  echo "FAIL $name: want $want got status $status: $got"
  failed=1
}

# spec: EDIT-007.2
expect PreviewInImg.vue 2
expect PreviewUrlProp.vue 2
expect Background.vue 2
expect UsesEditedThumb.vue pass
expect Immich.vue pass
expect LargePicture.vue pass
exit $failed

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Loads the pinned database image of HONEYCOMB_DB from an archive, creating it once, so CI never waits on a registry.
# Usage: scripts/database-image.sh <engine> <archive>; sqlite has no image.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/database-images.sh
source scripts/database.sh

engine=$1
archive=$2
case "$engine" in
  sqlite) exit 0 ;;
  mariadb) image=$MARIADB_IMAGE ;;
  postgres) image=$POSTGRES_IMAGE ;;
  *) echo "unknown database '$engine'; use sqlite, mariadb or postgres" >&2; exit 1 ;;
esac

if [ -f "$archive" ]; then
  docker load --input "$archive" >&2
  exit $?
fi
mkdir -p "$(dirname "$archive")"
database_ensure_image "$image" || exit $?
tag=$(database_cache_tag "$image")
docker save --output "$archive.part" "$tag" && mv "$archive.part" "$archive"

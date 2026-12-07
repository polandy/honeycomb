#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# The database images php-db tests run on, pinned by digest; CI caches them keyed by this file.
MARIADB_IMAGE=mariadb:11.4@sha256:a8992b5e5404d11e03c54a31d0c1bdea3fd116d283aa6d1a627551f29045309b
POSTGRES_IMAGE=postgres:17@sha256:b60e90042aa6b8dbecd58e224b3e36114dbf8ad754465264c2476ad58a86e45c

# Prints the local tag a pinned image is cached as, named by its digest.
database_cache_tag() { echo "honeycomb-database:${1##*sha256:}"; }

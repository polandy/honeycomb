#!/bin/sh
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs after enable-honeycomb.sh: starts the upstream stubs inside the container and names the e2e connections file.
# Env: HONEYCOMB_E2E_STUB_PORT, the stub Immich's loopback port (scripts/e2e-names.sh); the connections file is written with it.
set -eu
APP=${HONEYCOMB_E2E_APP:-/var/www/html/custom_apps/honeycomb}
PORT=${HONEYCOMB_E2E_STUB_PORT:?}
CONNECTIONS=${HONEYCOMB_E2E_CONNECTIONS_FILE:-/tmp/honeycomb-e2e-connections.json}
# The stub outlives this hook; quiet, it logs only the calls it cannot answer.
PHP_CLI_SERVER_WORKERS=4 setsid php -q -S "127.0.0.1:$PORT" "$APP/tests/e2e/upstream/immich.php" &
sed "s/\${HONEYCOMB_E2E_STUB_PORT}/$PORT/g" "$APP/tests/fixtures/immich/e2e/connections.json" >"$CONNECTIONS"
php /var/www/html/occ config:app:set honeycomb connections_file --value="$CONNECTIONS"

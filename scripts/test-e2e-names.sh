#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/e2e-names.sh and e2e-server.sh: runs share no name, own containers are labelled, no container joins the bridge.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
source scripts/e2e-names.sh

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$2' got '$3'"
    failed=1
  fi
}

check e2e-default-port 8180 "$(env -u HONEYCOMB_E2E_PORT bash -c "source scripts/e2e-names.sh; e2e_port")"
check e2e-port-from-env 8380 "$(HONEYCOMB_E2E_PORT=8380 e2e_port)"
check e2e-oldest-default-port 9180 "$(env -u HONEYCOMB_E2E_PORT -u HONEYCOMB_E2E_OLDEST_PORT bash -c "source scripts/e2e-names.sh; e2e_oldest_port")"
check e2e-oldest-port-follows-e2e-port 9380 "$(HONEYCOMB_E2E_PORT=8380 e2e_oldest_port)"
check e2e-oldest-port-from-env 8381 "$(HONEYCOMB_E2E_PORT=8380 HONEYCOMB_E2E_OLDEST_PORT=8381 e2e_oldest_port)"
check e2e-stub-port 18180 "$(e2e_stub_port 8180)"
check e2e-stub-port-oldest 19180 "$(e2e_stub_port 9180)"
check e2e-names-differ no "$([ "$(e2e_container 8180)" = "$(e2e_container 8380)" ] && echo yes || echo no)"

# Stubs stand in for the network and Docker; docker only records its arguments.
mkdir "$work/bin" "$work/cache"
cat >"$work/bin/docker" <<'STUB'
#!/bin/sh
echo "$*" >>"$DOCKER_LOG"
[ -n "${DOCKER_NO_IMAGE:-}" ] && { [ "$1" = pull ] || [ "$1 $2" = "image inspect" ]; } && exit 1
[ "$1" = inspect ] && echo "${DOCKER_OWNER:-}"
exit 0
STUB
cat >"$work/bin/curl" <<'STUB'
#!/bin/sh
while [ $# -gt 0 ]; do [ "$1" = -o ] && : >"$2"; shift; done
STUB
# The stub reads its input: one that exits first breaks the pipe, and pipefail stops the script.
printf '#!/bin/sh\ncat >/dev/null\n' >"$work/bin/sha256sum"
printf '#!/bin/sh\nmkdir -p "$4"\n' >"$work/bin/tar"
# flock records which lock guards the Team folders cache, so parallel runs never share a half download.
printf '#!/bin/sh\necho "$*" >>"$DOCKER_LOG"\n' >"$work/bin/flock"
chmod +x "$work/bin/"*

for port in 8180 8380; do
  PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker-$port.log" XDG_CACHE_HOME="$work/cache" \
    HONEYCOMB_E2E_OWNER="7@test-host" scripts/e2e-server.sh "$port" admin secret
  removed=$(grep '^rm ' "$work/docker-$port.log")
  check "removes-own-container-$port" "rm --force --volumes honeycomb-e2e-$port" "$removed"
  check "locks-cache-$port" 1 "$(grep -c '^9$' "$work/docker-$port.log")"
  check "starts-own-container-$port" 1 "$(grep -c -- "--name honeycomb-e2e-$port --network host -e HONEYCOMB_E2E_PORT=$port -e HONEYCOMB_E2E_STUB_PORT=$((port + 10000)) " "$work/docker-$port.log")"
  check "publishes-no-port-$port" 0 "$(grep -c -- " -p " "$work/docker-$port.log")"
  check "mounts-apache-port-$port" 1 "$(grep -c -- "-v $PWD/tests/e2e/nextcloud/apache/ports.conf:/etc/apache2/ports.conf:ro -v $PWD/tests/e2e/nextcloud/apache/000-default.conf:/etc/apache2/sites-available/000-default.conf:ro" "$work/docker-$port.log")"
  check "labels-owner-$port" 1 "$(grep -c -- "--label honeycomb.e2e.owner=7@test-host" "$work/docker-$port.log")"
  check "stops-with-playwright-$port" 0 "$(grep -c -- "--sig-proxy=false" "$work/docker-$port.log")"
done

# Under verify.sh the container outlives Playwright: verify.sh removes its own containers, with their volumes, at the end.
PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker-keep.log" XDG_CACHE_HOME="$work/cache" HONEYCOMB_E2E_KEEP=1 \
  scripts/e2e-server.sh 8580 admin secret
check outlives-playwright 1 "$(grep -c -- "--sig-proxy=false .*--name honeycomb-e2e-8580" "$work/docker-keep.log")"

# Playwright's server keeps its data in memory, so no test waits for the machine's disk; one started by hand, as for the measure scripts, keeps it on disk.
data_in_memory='--tmpfs /var/www/html/data:uid=33,gid=33,mode=0770'
check data-on-disk-by-hand 0 "$(grep -c -- '--tmpfs' "$work/docker-8180.log")"
PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker-memory.log" XDG_CACHE_HOME="$work/cache" HONEYCOMB_E2E_DATA_IN_MEMORY=1 \
  scripts/e2e-server.sh 8680 admin secret
check data-in-memory 1 "$(grep -c -- "^run .*$data_in_memory " "$work/docker-memory.log")"
check playwright-asks-for-memory 1 "$(grep -cE "^\s+env: \{ HONEYCOMB_E2E_DATA_IN_MEMORY: '1' \}," playwright.config.ts)"

# Without a verify.sh run as owner, the script's own process owns the container, which exec keeps.
PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker-own.log" XDG_CACHE_HOME="$work/cache" \
  env -u HONEYCOMB_E2E_OWNER bash -c 'echo "pid $$" >>"$DOCKER_LOG"; exec scripts/e2e-server.sh 8480 admin secret'
own_pid=$(sed -n 's/^pid //p' "$work/docker-own.log")
check labels-own-process 1 "$(grep -c -- "--label honeycomb.e2e.owner=$own_pid@$(uname -n)" "$work/docker-own.log")"

# A container whose owner still runs on this host keeps its port: the server refuses instead of removing it.
noimage_got=$(PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker-noimage.log" XDG_CACHE_HOME="$work/cache" DOCKER_NO_IMAGE=1 \
  HONEYCOMB_E2E_OWNER="7@test-host" scripts/e2e-server.sh 8180 admin secret 2>&1)
check no-image-fails no "$([ $? -eq 0 ] && echo yes || echo no)"
# No pipe: grep -q stops at its match, and under pipefail the writer's broken pipe would turn the match into a "no".
check no-image-names-registries yes "$(grep -q 'did not serve' <<<"$noimage_got" && echo yes || echo no)"
check no-image-starts-nothing 0 "$(grep -c '^run ' "$work/docker-noimage.log")"
dead=$(bash -c 'echo $$')
while ps -p "$dead" >/dev/null 2>&1; do dead=$(bash -c 'echo $$'); done
host=$(uname -n)
refused_got=$(PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker-refused.log" XDG_CACHE_HOME="$work/cache" \
  DOCKER_OWNER="$$@$host" HONEYCOMB_E2E_OWNER="7@test-host" scripts/e2e-server.sh 8180 admin secret 2>&1)
check refuses-live-owner no "$([ $? -eq 0 ] && echo yes || echo no)"
check names-live-owner "honeycomb-e2e-8180 belongs to the running process $$@$host; choose another HONEYCOMB_E2E_PORT" "$refused_got"
check leaves-live-owner-container 0 "$(grep -c '^rm \|^run ' "$work/docker-refused.log")"
for owner in "$dead@$host" "$$@elsewhere" "$$@$host"; do
  PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker-owner.log" XDG_CACHE_HOME="$work/cache" DOCKER_OWNER="$owner" \
    HONEYCOMB_E2E_OWNER="$$@$host" scripts/e2e-server.sh 8180 admin secret
  check "replaces-container-of-$owner" "rm --force --volumes honeycomb-e2e-8180" "$(grep '^rm ' "$work/docker-owner.log")"
  rm "$work/docker-owner.log"
done

# The stub port is the run's port plus 10000, so a port it cannot follow is refused before anything starts.
for port in 55536 abc 80; do
  invalid_got=$(PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker-invalid.log" XDG_CACHE_HOME="$work/cache" \
    scripts/e2e-server.sh "$port" admin secret 2>&1)
  check "refuses-port-$port" no "$([ $? -eq 0 ] && echo yes || echo no)"
  check "names-valid-ports-$port" "port $port is not a number from 1024 to 55535 (its stub port must fit in 65535)" "$invalid_got"
  check "starts-nothing-for-port-$port" no "$([ -e "$work/docker-invalid.log" ] && echo yes || echo no)"
done

# Every script that starts a Nextcloud container labels it with its owner.
for script in e2e-server php-db-tests database; do
  check "labels-every-run-$script" "$(grep -c 'docker run' "scripts/$script.sh")" \
    "$(grep -c -- '--label "$(e2e_owner_label)"' "scripts/$script.sh")"
done

# A container joining or leaving the bridge changes the host's addresses, which aborts Chromium's queued requests.
for script in php xmp-interop database e2e-server; do
  check "off-the-bridge-$script" "$(grep -c 'docker run' "scripts/$script.sh")" \
    "$(grep -cE -- 'docker run .*--network (host|none) ' "scripts/$script.sh")"
done

# On the host network Apache binds this run's loopback port only, never port 80 or another interface.
check apache-listens-on-loopback-port 'Listen 127.0.0.1:${HONEYCOMB_E2E_PORT}' "$(grep '^Listen' tests/e2e/nextcloud/apache/ports.conf)"
check apache-vhost-on-port '<VirtualHost *:${HONEYCOMB_E2E_PORT}>' "$(grep '^<VirtualHost' tests/e2e/nextcloud/apache/000-default.conf)"

# On the host network the Immich stub listens on the run's own port, and the connections file names that port.
printf '#!/bin/sh\necho "$(basename "$0") $*" >>"$DOCKER_LOG"\n' >"$work/bin/php"
cp "$work/bin/php" "$work/bin/setsid"
chmod +x "$work/bin/php" "$work/bin/setsid"
hook=tests/e2e/nextcloud/post-installation/upstream-stubs.sh
# The hook starts the stub in the background; the pipe ends only when the stub has written its line too.
PATH="$work/bin:$PATH" DOCKER_LOG="$work/hook.log" HONEYCOMB_E2E_APP="$PWD" HONEYCOMB_E2E_STUB_PORT=18181 \
  HONEYCOMB_E2E_CONNECTIONS_FILE="$work/connections.json" sh "$hook" | cat
check stub-listens-on-run-port 1 "$(grep -c -- "^setsid php -q -S 127.0.0.1:18181 $PWD/tests/e2e/upstream/immich.php$" "$work/hook.log")"
check connections-file-names-stub-port 2 "$(grep -c '"url": "http://127.0.0.1:18181"' "$work/connections.json")"
check connections-file-fully-substituted 0 "$(grep -c '\${' "$work/connections.json")"
check occ-names-generated-file 1 "$(grep -c -- "^php /var/www/html/occ config:app:set honeycomb connections_file --value=$work/connections.json$" "$work/hook.log")"
check hook-needs-stub-port no "$(PATH="$work/bin:$PATH" DOCKER_LOG="$work/hook-noport.log" HONEYCOMB_E2E_APP="$PWD" \
  HONEYCOMB_E2E_CONNECTIONS_FILE="$work/connections-noport.json" sh "$hook" 2>/dev/null && echo yes || echo no)"

exit $failed

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sourced: the ports and the resource names of one e2e run; the port keeps parallel runs apart.
E2E_DEFAULT_PORT=8180

e2e_port() { echo "${HONEYCOMB_E2E_PORT:-$E2E_DEFAULT_PORT}"; }
# verify.sh runs the oldest-Nextcloud e2e alongside; the offset keeps it clear of other worktrees' 8xxx ports.
E2E_OLDEST_PORT_OFFSET=1000
e2e_oldest_port() { echo "${HONEYCOMB_E2E_OLDEST_PORT:-$(($(e2e_port) + E2E_OLDEST_PORT_OFFSET))}"; }
# The Immich stub runs on the host network too; its port follows the run's port, clear of real services and other runs.
E2E_STUB_PORT_OFFSET=10000
e2e_stub_port() { echo $(($1 + E2E_STUB_PORT_OFFSET)); }
E2E_MIN_PORT=1024
E2E_MAX_PORT=$((65535 - E2E_STUB_PORT_OFFSET))
# Succeeds for a port the stub port can follow; prints why not otherwise.
e2e_port_valid() {
  [[ $1 =~ ^[0-9]+$ ]] && [ "$1" -ge "$E2E_MIN_PORT" ] && [ "$1" -le "$E2E_MAX_PORT" ] && return 0
  echo "port $1 is not a number from $E2E_MIN_PORT to $E2E_MAX_PORT (its stub port must fit in 65535)" >&2
  return 1
}
e2e_container() { echo "honeycomb-e2e-$1"; }
# The label names the process that owns a container, so verify.sh can remove it once that process is gone.
E2E_OWNER_LABEL=honeycomb.e2e.owner
e2e_owner() { echo "${HONEYCOMB_E2E_OWNER:-$$@$(uname -n)}"; }
e2e_owner_label() { echo "$E2E_OWNER_LABEL=$(e2e_owner)"; }
# Prints the owner of container $1, or nothing when there is no such container or label.
e2e_container_owner() { docker inspect --format "{{index .Config.Labels \"$E2E_OWNER_LABEL\"}}" "$1" 2>/dev/null || true; }
# Succeeds when owner $1 is another process that still runs on this host, whose container must stay.
e2e_owner_alive() {
  [ -n "$1" ] && [ "$1" != "$(e2e_owner)" ] && [ "${1#*@}" = "$(uname -n)" ] && ps -p "${1%%@*}" >/dev/null 2>&1
}

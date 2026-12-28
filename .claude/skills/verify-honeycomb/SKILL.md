---
name: verify-honeycomb
description: Verify honeycomb, the Nextcloud photo-culling app, end to end on a PR head: fresh Nextcloud in Docker with the built app, Playwright in the pinned container as a first-time user. Reports pass, fail or skill_broken.
---

# Verify honeycomb

Surface: the web UI of the Nextcloud app (Vue frontend, PHP backend), the surface these journeys
drive. Run everything from the checkout root of the head under test. Needs Docker, Node and npm. The
helpers read `EVIDENCE_DIR` (a new empty directory the run owns) from the environment and exit 1
with a message when it is unset; fanin sets it. Call each helper on its own, as `bash <path>`, with
no variable prefix, pipe or chained command. Read logs and evidence with the Read and Grep tools.
Manual run outside fanin only: create a directory and start the session with `EVIDENCE_DIR` set to it.
Features are in `features/`; pick those whose `paths` match the diff, all of them when a changed
code file matches none.

## Launch

```bash
bash .claude/skills/verify-honeycomb/helpers/start.sh
```

```bash
bash .claude/skills/verify-honeycomb/helpers/wait-ready.sh
```

`start.sh` runs `npm ci` (when `node_modules` is absent) and `npm run build`, records `HEAD`, picks
a port from 20000-45000 whose stub port (+10000) is free, and starts `scripts/e2e-server.sh <port>
admin <password>` in its own process group: a fresh `nextcloud:35` container (pinned in
`scripts/nextcloud-images.sh`) on the host network with the checkout mounted read-only as
`custom_apps/honeycomb`, SQLite inside the container and an empty data directory, so every run
starts as a first-time user (nothing is chosen, no library root). The container is `--rm`: it leaves
no data. The PID is the first line of `$EVIDENCE_DIR/pids.txt`, the port is in `port.txt`, the admin
login is in `admin-user.txt` and `admin-password.txt`. Another run on another port may run beside
it; never drive an instance you did not start (the container name `honeycomb-e2e-<port>` belongs to
its run).

`wait-ready.sh` blocks (600 s at most) on the log line `resuming normal operations` in `server.log`,
then writes the container ID to `cid.txt`. It exits 1 with the log path when the instance is not
ready in time: the verdict is then `skill_broken`, never `pass`.

## Doctor

```bash
bash .claude/skills/verify-honeycomb/helpers/doctor.sh
```

Read-only. It checks that the recorded PID is the `docker run` client, `HEAD` and the tracked files
outside `.claude/` still are the built ones (a journey edited during a run needs no rebuild), the
container runs under that PID as owner (the owner label is how `e2e-server.sh` guards a port) and
mounts this checkout, `status.php` on the port reports
`installed:true`, and `honeycomb` is enabled at the version of `appinfo/info.xml`. Port ownership
follows from the host network and the owner label. A first-time user's first real action (log in and
open the app) is the first step of every journey. Any failure: `skill_broken`, with `server.log`.

## Drive

```bash
bash .claude/skills/verify-honeycomb/helpers/drive.sh cull-grid
```

`drive.sh <journey>` runs `helpers/journeys/<journey>.mjs` in
the Playwright container whose tag is the `@playwright/test` version in
`package-lock.json` (`scripts/playwright-image.sh` prints it) on the host network,
with `node_modules` and the image fixtures mounted
read-only. Each journey creates its own user through the OCS provisioning API as the admin (`helpers/journeys/lib.mjs`),
logs in as that user through the login form, uses the public WebDAV API like any client to put
photos into the user's files, and then clicks through the app by ARIA role and name. It exits 1
and writes `failure.png` when a step fails: that is `fail` when the app misbehaved at an assertion,
`skill_broken` when the journey could not reach the screen (a changed label that the diff does not
explain still is a `fail` of the diff).

Journeys: `cull-grid` (a new `verify-<id>` user, so a first-time user on any instance; features
`library-setup`, `cull-grid`, `browse`, `delete-rejected`) and `immich-albums` (the fixed user
`alice` of the e2e connections file; feature `immich-albums`). Both run one after the other on one
instance, in either order.

## Evidence

Written below `$EVIDENCE_DIR/<journey>/`: numbered screenshots of the resulting state (each feature
file names its own) and `result.json`
(verdict, the steps taken with what was typed or clicked, browser console errors). Side effects:
`$EVIDENCE_DIR/server.log` holds Nextcloud's error log and Apache's request lines; after the drive
search it with the Grep tool, case-insensitive, for `exception`, `fatal` and `error`, and
report each hit other than `log_type set to string errorlog` and `Fontconfig error`. Also kept:
`build.log`, `status.json`,
`head.txt`, `pids.txt`, `cid.txt`, `port.txt`. Write the verdict and manifest as the run prompt
names them.

## Cleanup

```bash
bash .claude/skills/verify-honeycomb/helpers/stop.sh
```

Stops the container by the ID in `cid.txt` and signals the process groups in `pids.txt`, nothing
else (never `pkill`, never by name or port). The data lived in the container and goes with it. Run
it whatever the verdict, also after a failed Doctor. Evidence stays: check that `$EVIDENCE_DIR` and
its files are still there afterwards.

## Helpers

| Script | Does | Call |
|---|---|---|
| `helpers/start.sh` | build, free port, start the instance, record PID and port | `bash .claude/skills/verify-honeycomb/helpers/start.sh` |
| `helpers/wait-ready.sh` | block on the ready log line, record the container ID | `bash .claude/skills/verify-honeycomb/helpers/wait-ready.sh` |
| `helpers/doctor.sh` | read-only readiness check | `bash .claude/skills/verify-honeycomb/helpers/doctor.sh` |
| `helpers/drive.sh` | run a journey in the pinned Playwright container | `bash .claude/skills/verify-honeycomb/helpers/drive.sh <journey>` |
| `helpers/stop.sh` | stop by recorded PID and container ID | `bash .claude/skills/verify-honeycomb/helpers/stop.sh` |

`helpers/journeys/lib.mjs` holds the shared steps (new user, login, WebDAV, `result.json`);
`cull-grid.mjs` and `immich-albums.mjs` are the journeys.

Not covered: series and similarity, duplicates (`src/components/DuplicatesView.vue`), search,
move, selection folders (`src/selection-folders/`, `lib/SelectionFolders/`, its own page next to
*Folders*), Immich writes, statistics, settings and orphaned sidecars have no feature file yet; the
repo's own Playwright suite (`tests/e2e/`, `scripts/verify.sh`) covers them. The `occ` commands
(`<commands>` in `appinfo/info.xml`) are a second surface that no journey drives.

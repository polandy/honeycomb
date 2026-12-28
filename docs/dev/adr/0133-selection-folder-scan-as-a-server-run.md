<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0133 – The selection-folder scan is a server run

- Status: accepted
- Date: 2026-12-26
- Extends: [0099](0099-orphaned-sidecar-trash-as-a-server-job.md) and
  [0108](0108-delete-rejected-as-a-server-run.md) (lock, lease, two workers, cron job),
  [0104](0104-selection-folders-as-a-removable-module.md) (one more table of the module)
- Extended by:
  [0134](0134-selection-folder-tags-written-by-a-server-run.md)
  (tagging as the second kind of run)

## Context

The owner wants to start a scan of the selection folders, close the window and find it finished
later. The scan was already done in chunks on the server and kept its place there, but the page asked
for each chunk, so the scan stopped with the page and only went on after *Resume*. The orphaned
sidecars (ADR 0099) and *Delete rejected* (ADR 0108) already run past a closed page. Tagging the
originals is to follow later.

## Decision

- **A stored run beside the scan.** The scan's place stays where it is, in the module's tables. A new
  row says who works on it and what the user asked for: its state (`running`, `paused`, `stopped`,
  `done`, `failed`), a Pause or Stop that waits for the chunk in flight, the chunks broken in a row,
  and the worker's lease.
- **A table, not a JSON file.** The row lives in `honeycomb_selfolders_runs`, unique by user and
  `kind`. ADR 0099 and 0108 keep a JSON file because the file is the whole job, its list of files
  included; here it is a few columns, the rest is in the module's tables, and the table goes with the
  user and with the module. With `oc_` its name has 28 characters and its index 38, one and eight more
  than the Oracle limits of ADR 0055; it follows the names of the module's other tables, and Nextcloud
  35 allows 63.
- **`ServerRuns` knows no scan.** It starts, claims, saves, pauses, resumes, stops and dismisses a run
  of any kind and calls a closure for one chunk. `ScanRuns` joins it to the scan. Tagging adds a
  second kind and its own closure.
- **Shared parts instead of copies.** The lease becomes `WorkerLease`, and the loop of the cron jobs
  over the users becomes `UserRunRound` over the interface `UserRuns`, with the teardown of the file
  system before each user (0108) and each step in that user's name (`ActingUser`); the
  orphaned-sidecar job and the delete-rejected run use both.
  Their stored form does not change.
- **A lock key always fits.** Without a memcache Nextcloud keeps a lock's key in a column of 64
  characters, so the key hashes the user id with `UserLockKey`, as the other locks of a user do.
- **The page is one worker of two.** Any open honeycomb page asks for chunk after chunk; the
  background job `ScanSelectionFolders` goes on at every cron run.

What changes against the runs of ADR 0099 and 0108:

| | ADR 0099, 0108 | This run |
|---|---|---|
| Stored as | One JSON file per user in the app data | One table row per user and kind |
| Pause | None | *Pause* and *Resume*, held after the chunk in flight |
| A chunk that throws three times | Its files answer `failed`, the run goes on (0108) | The run ends `failed` with *Resume*: a chunk of the scan has no answer per file to skip it by |
| A worker that dies | Its chunk is sent again without a limit | Counts as a broken chunk, so a photo that kills PHP cannot hold the run for ever |
| Time per user in a cron run | Equal shares in 0108, first come in 0099 | Equal shares in all three |

What changes against ADR 0104: the module has one more table, background job and service alias,
all named in the *Removal* table of SELFOLDERS-001.

## Consequences

- With every page closed the scan goes on at the next cron run: within five minutes with system cron,
  only while somebody uses Nextcloud with *AJAX* cron.
- Every open of honeycomb sends one more small request, `GET …/scans/run`.
- A worker whose lease ran out while it still works can read the photos of one chunk a second time;
  it writes the same facts and neither changes the run nor opens a finished scan again.
- A scan left unfinished by an earlier version has no run; it does not start on its own, the page
  offers *Resume*.
- Considered and rejected: one shared table for all server runs (shared code would hold rows of a
  module that is to be removed), and moving the two older runs into the table (a data migration
  without a gain for the user).

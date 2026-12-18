<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0122 – Duplicates: a server-side cleanup run log for *Restore* after a reload

- Status: accepted
- Date: 2026-12-19
- Extends: [0101](0101-duplicates-cleanup-keeper-recheck-and-client-job.md) (the client cleanup job),
  [0091](0091-restore-after-delete-rejected.md) (the picture restore),
  [0118](0118-delete-a-folder-through-one-trash-endpoint.md) (the folder trash)
- Spec: [DUPLICATES-006](../specs/duplicates/DUPLICATES-006-cleanup.md)

## Context

The cleanup job (ADR 0101) keeps what it moved only in the browser, so *Restore all* is gone with a
reload, and a run of more than 500 files cannot be restored in one request. The overhaul concept
(`docs/dev/plans/duplicates-folders-concept.md`, *Safety*) asks for *Restore* after a reload, a
*Recent cleanups* list and *Remove empty folder…* after a run.

Options:

- **A log in the browser** (local storage): lost on another device, and the server cannot check it.
- **Two tables, runs and files:** a clean run row, but twice the schema, lifecycle and fixtures.
- **One table of trashed files, keyed by a run key the server makes.**

## Decision

- **The table** `honeycomb_cleanup_log`: user, run key (`string(16)`, random), the copy's lead file
  id, the file id, its folder id and path, its size, recorded at, and its state (`0` trashed, `1`
  restored, `2` gone). Indexes `(user_id, run_id)` and `(user_id, recorded_at)`.
- **Written by the trash endpoint** after `POST /duplicates/trash` moved a file, from its result,
  so the log holds only what the trash bin really got. The first request of a run carries no key;
  the server makes one when it logs the first file and answers it; the client sends it with every
  later group. A log write that fails after the move leaves the file restorable from Nextcloud's own
  trash bin.
- **Bounded:** entries older than 30 days, Nextcloud's default trash retention, are dropped when the
  user next cleans up; *Recent cleanups* lists the newest 10 runs of that window.
- **Restore by run:** `POST /duplicates/cleanups/{run}/restore` restores the run's `trashed` copies
  through the restore of ADR 0091 in chunks of 500 files and marks each copy `restored`, `gone`
  (`notInTrash`) or leaves it `trashed`. The in-run *Restore all* uses the same route.
- **Empty folders:** `GET …/{run}/empty` and `POST …/{run}/folders/{id}/trash` only for the run's
  folders; the route checks emptiness itself (`409 notEmpty`) and then calls the folder trash of
  ADR 0118 with its checks.
- The user's rows go with the user (`UserRowStore`) and with the app's data.

## Consequences

- *Restore* works after a reload, on another device and days later, and for runs of any size.
- A copy the trash bin expired is reported as no longer there, never as a failure to retry.
- One more table, its migration and its schema fixture.

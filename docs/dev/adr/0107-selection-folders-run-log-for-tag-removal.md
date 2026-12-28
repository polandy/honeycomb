<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0107 – Selection folders: a run log, written before the tag, for tag removal and re-check

- Status: accepted
- Date: 2026-12-14
- Extends: [0104](0104-selection-folders-as-a-removable-module.md) (the module's tables),
  [0032](0032-sidecar-is-the-source-of-truth.md) (tags live in sidecars)
- Amended by:
  [0134](0134-selection-folder-tags-written-by-a-server-run.md)
  (the server writes the log and the sidecars)

## Context

Step 1 of the selection-folders tool (SELFOLDERS-004) adds `Selektion/<trip>` (and `Derivative` on
edited exports) to thousands of sidecars. The approved mockup promises *Remove these tags*: exactly
these tags off again, tags that were there before stay. Step 2 (SELFOLDERS-005) may only trash a copy
whose original carries its tag. Tags are written by the client through the existing tag writer and
the sidecar endpoint (XMP-002), which keep no history. Undo of single decisions (KEYS-001) lives
in the browser session and does not reach a bulk run days later.

Options:

- **Read the sidecars back** to decide what to remove: cannot tell a tag the run added from one the
  user had, so *Remove these tags* would take away the user's own.
- **A log in the browser:** lost with the tab, and the server's trash re-check cannot read it.
- **A log on the server,** written by the client around each write.

## Decision

- **The table** `honeycomb_selfolders_log`: user, run id, folder, photo file id, the tags the run
  adds to that picture (only those it did not hold), the action (`tagged`, `trashed`), recorded at,
  removed at.
- **Written before the write.** For each chunk the client first posts the log entries, then writes the
  sidecars. A write that fails leaves an entry whose tag is not in the file; removing it later is a
  no-op, and the trash re-check, which also reads the tag from the sidecar now, refuses its copy. The
  opposite order could leave a written tag without an entry, which no *Remove these tags* would find.
- ***Remove these tags*** reads the run's entries not removed, removes exactly those tags from exactly
  those pictures through the same tag writer (change `{removed}`), and marks each entry removed after
  its write. A tag the user removed meanwhile is skipped by the writer.
- **The trash re-check** requires a `tagged` entry not removed for the original and the folder's tag,
  and the tag in the original's sidecar at the moment of the check. A trashed copy is logged as
  `trashed`, so the result card counts it without a scan.
- The log goes with the module (ADR 0104): the removal drops it; the tags in the files stay.

## Consequences

- *Remove these tags* works after a reload, on another device and days later, and never touches a tag
  the user set.
- A crash between the log and the write leaves a harmless entry; the cost is one request per chunk.

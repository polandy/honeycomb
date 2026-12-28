<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0134 – Selection-folder tags are written by a server run with a small tag writer in PHP

- Status: accepted
- Date: 2026-12-28
- Extends: [0133](0133-selection-folder-scan-as-a-server-run.md) (a second kind of server run),
  [0104](0104-selection-folders-as-a-removable-module.md) (one more table of the module)
- Amends: [0107](0107-selection-folders-run-log-for-tag-removal.md) and
  [0130](0130-selection-folders-log-across-runs.md) (the server writes the log and the sidecars),
  [0006](0006-thin-php-backend-logic-in-typescript.md) and
  [0016](0016-xmp-parsed-with-xmldom.md) (one exception: PHP changes the tags of a sidecar)

## Context

Step 1 of the selection folders tags thousands of photos. The page wrote the tags, because only the
TypeScript code can change XMP (ADR 0006), so the tagging ended with the page. The owner wants to
press step 1, close the window and find the tags written. With the page closed only PHP runs.

## Decision

- **A server run of the kind `tag`.** Step 1 and *Remove these tags* are the user's one tag run,
  moved on by any open page or by the background job `TagSelectionFolders`, with the lease, *Pause*,
  *Resume* and *Stop* of ADR 0133. A chunk is ten photos.
- **Its photos in a table.** The start fixes which photo gets which tags and writes one row per
  photo to `honeycomb_selfolders_queue`; each row says whether the photo waits, is done or failed
  and why. A run broken off goes on with the next waiting row. The next start replaces the rows.
- **A tag writer in PHP, only for the tag run** (`lib/SelectionFolders/Xmp/`). It adds and removes
  tags in the fields the TypeScript writer keeps in step (XMP-004), and creates a missing sidecar.
  It has no other caller and goes with the module.
- **The TypeScript writer stays the reference.** A Vitest test writes what it makes of every sidecar
  in `tests/fixtures/xmp/**` and of cases of its own to `tests/fixtures/tag-writer/written.json`; a
  PHPUnit test holds the PHP writer to that file byte for byte. A change of one writer without the
  other turns one of the two red.
- **It patches, it does not write anew.** As ADR 0089 says, only the properties that differ change
  in the text of the file. What it is about to save is read back first and must hold what was meant.
- **What it cannot read safely it does not touch.** A sidecar that is not UTF-8, is not well formed,
  has a document type (so no entity is ever resolved), is no XMP, states one property twice with two
  values, or is too large, is reported as *its sidecar cannot be changed safely*. The photo keeps
  all its sidecars as they were.
- **The log before the write, the etag at the write.** As in ADR 0107 the entry comes first. The
  save goes through `SidecarWriter`, which checks the etag under its lock. A sidecar that changed
  between the read and the write is read again and written once more; one that changed again is
  reported.
- **A scan and a tag run keep each other back.** The scan replaces the facts the tag run reads, and
  a new trip would leave two tags. A start, a *Resume* or a changed trip or kind is refused with
  `409`.
- **Steps 2 and 3.** Step 2 should follow in a task of its own: its checks already run on the
  server, only the page asks for each request, and it is as long as step 1. Step 3 stays in the
  page: its *Undo* and its choice of folders live there, and it moves far fewer photos.

## Consequences

- Two programs change XMP. The golden file keeps them equal, so a change of the tag fields costs a
  change in both languages until the module is removed.
- With every page closed the tagging goes on at the next cron run, as in ADR 0133.
- Every open of honeycomb sends one more small request, `GET …/tag-runs/run`.
- A worker that dies between the log and the write leaves a logged photo without its tag; the next
  worker finds the row waiting and writes it without a second entry.
- The places endpoint and the endpoints that wrote the log for the page are gone.
- Considered and rejected: running the TypeScript writer on the server (needs Node on every
  Nextcloud), a service worker (ends soon after the page and has no session), and a general XMP
  library in PHP (a dependency for one temporary tool, with other bytes than ours).

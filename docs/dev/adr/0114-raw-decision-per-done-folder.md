<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0114 – The RAW decision is stored per done folder

- Status: accepted
- Date: 2026-12-17
- Extends: [0049](0049-folders-to-cull-done-status-and-library-progress.md) (the done row),
  [0060](0060-folder-hierarchy-scope-and-derived-done.md) (the batch mark)

## Context

The owner approved the RAW clean-up concept on 2026-12-16 (mockup `docs/dev/mockup/raw-cleanup/`,
variant A). Folders were marked done without anyone deciding whether the RAWs of the photos that
stay should go too. The *Library* gets a catch-up list, *RAWs to decide*: the done folders that
still hold a RAW *Remove RAWs* would take (DELETE-003). The list needs a count per folder and a way
to say "keep every RAW here" that takes the folder off the list.

## Decision

- **Removable RAW.** A picture of exactly one RAW and a rendered file, neither rejected nor marked
  *Keep RAW* on any member. Rejected photos go whole through *Delete rejected*; a RAW-only picture
  is never taken, its RAW is the photo.
- **The count is read, not stored.** A list row answers `rawRemovable` and `rawRemovableBytes`,
  computed for done, rateable rows of the requested page from the folder's files
  (`IRootFolder`) and its decision rows; every other row answers 0. A page is at most 200 rows,
  and only the done ones are read. No summary column, so no scan has to keep it fresh after a
  flag changes.
- **Keep all RAWs lives on the done row.** `honeycomb_folder_done` gains a nullable BIGINT
  `raws_kept_at` (migration 000213). `PUT …/done` and `PUT /library/done` take `rawsKept`;
  `PUT …/done/raws-kept` sets it on a folder already done and answers `400 conflict` otherwise.
  A new mark without `rawsKept` and *Reopen* clear it, so a folder marked done again is asked
  again. A folder with `rawsKeptAt` is not under *RAWs to decide* and not in the listing of
  ADR 0115.
- **Not a bulk *Keep RAW*.** Setting *Keep RAW* on every picture would write thousands of rows
  and sidecars and mix a statement about the folder with a marker on single photos; a later photo
  would come without it.

## Consequences

- The chip count needs no new scan and stays right after any flag change; the cost is one
  file and decision read per done row of a listed page.
- The count includes folders shared by the user: the row has no share information. The flow of
  ADR 0115 leaves them out unless *Include folders shared by you* is on, and says so in its table.
- An older server answers no `rawRemovable`; the client treats the fields as absent and shows no
  chip.

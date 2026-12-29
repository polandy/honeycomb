<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0131 – Selection folders: a background job reads ahead what a scan needs

- Status: accepted
- Date: 2026-12-26
- Extends: [0104](0104-selection-folders-as-a-removable-module.md) (one more table and a job),
  [0113](0113-selection-folders-search-outward-by-level.md) (the order of the reads)

## Context

A scan of one selection folder of 227 photos took 6.5 minutes in a library of about 50,000 photos,
nearly all of it reading files (owner, 2026-12-26). One copy without an original makes the scan read
the whole library. The values read depend on the file's version only, so they can be read before
anyone scans. Every chunk of a scan also loaded every file row of the user.

## Decision

- **A timed background job** reads for each user with candidates the copies, the library outward from
  them, and the pixel hashes of the matched pairs. It uses the scan's listing, reader and matcher, so
  the values and the pairs are the scan's own. It does not depend on who drives the scan.
- **Its values lie in an own table,** `honeycomb_selfolders_ahead`, and a scan takes over those of the
  same etag. Written into the scan's `files` table, they would change the facts and etags of the last
  scan under step 2: a copy edited since would look as if the scan had seen it.
- **A failed read is noted, never handed on.** The job does not try the file again until its etag
  changes, so it cannot loop; the scan tries it itself, so a passing failure costs no match.
  When only the content hash fails, the ids and the EXIF key read stay beside the note, in the scan's
  table too, and still match.
- **Bounded and giving way.** 120 s per cron run for all users, no parallel run, one lock per user,
  and a look at the user's own runs before the first file and after every 20. The scan is
  driven by a page or by its own background job
  ([0133](0133-selection-folder-scan-as-a-server-run.md)): its start holds a lock while it lists the
  library, and after each chunk it notes when it last worked (`worked_at`). 60 s later it counts as
  waiting, paused or for the next cron run, and the reading ahead goes on.
  Both locks hash the user id, as core keeps a lock's key in 64 characters.
- **How far it is** is a small user value, written after each batch, so the page asks no table.
- **It never holds the library** (2026-12-29). With 300,000 photos the rows of the whole library took
  more than the usual 512 MB and ended the cron run. The job lists blocks of whole folders, outward
  from the selection folders, three times: to count, to read, to match. For the match it keeps only
  the pictures that share a value with a copy, as `CopyMatcher` can find no other. The most rows and
  files it may hold are constants of `ReadAhead`; above them the run ends, logged once.
- **A chunk loads the rows of its pass** by queries on the path below the folders of its level.

## Alternatives

- **Fill the scan's own table:** no new table, but the last scan's facts change under the trash step.
- **Start a hidden scan of all candidates:** it would replace the user's last scan and its choices.
- **Read on upload:** the reads would slow each upload, and an existing library would stay unread.

## Consequences

- With everything read ahead, a scan reads no file.
- The values are stored twice for a file that was both read ahead and scanned.
- The first reading of a large library takes many cron runs; the page says how far it is.
- The hourly hashing of the library (`HashLibraryFiles`) leaves no mark that it runs, so the reading
  ahead cannot give way to it; both are bounded per cron run.
- The tool's removal drops the job, the table and the user value too (SELFOLDERS-001 *Removal*).

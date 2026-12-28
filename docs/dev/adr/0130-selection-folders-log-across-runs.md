<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0130 – Selection folders: the page reads the log of all runs, and photos by file id

- Status: accepted
- Date: 2026-12-26
- Extends: [0107](0107-selection-folders-run-log-for-tag-removal.md) (the run log),
  [0029](0029-move-and-trash-requests-in-chunks.md) (chunks)
- Amended by:
  [0134](0134-selection-folder-tags-written-by-a-server-run.md)
  (the server finds the photos and writes the log)

## Context

The page read only the latest tag run. Step 1 logs only the tags it adds, so after a second press
the photos tagged before were missing: step 2 offered too few copies or none, although the server's
re-check accepts an entry of any run. Nothing recorded that step 1 had handled a photo without
writing, so the page could not tell "ended" from "stopped" after a reload. Step 1 also looked for a
photo at the path the scan stored and only among the extensions the pairing knows, so a TIFF, a
moved or a renamed photo failed at every retry. A chunk of 100 photos kept the count still for over
20 seconds.

Options for the log: copy the open entries into each new run (doubles the log, and *Remove these
tags* would have to mark both), or read across runs.

## Decision

- `GET …/tag-runs/latest` answers the latest run with the open entries of **every** run for the
  folders of the last scan. `log` and `removed` answer only the entries they touched; the page
  merges them. `removed` marks the open `tagged` entries of the files for the folders sent, in every
  run.
- A log entry may have the action `skipped`: step 1 handled the photo and wrote nothing. The action
  column takes it, so no migration is needed. Only `tagged` counts as a tag, for the server's
  re-check as before.
- *Duplicates* releases a folder with a `trashed` entry of **any** run, as step 2 logs it under the
  run that tagged the original, which need not be the latest. It does so only once no matched copy
  in the folder waits. That comes from the state of the copies in the last scan, not from the log:
  step 1 logs nothing for an original it handled before or when it stops first, so the log cannot
  tell that a new copy waits. A folder the last scan left out stays locked.
- `POST …/places` answers where photos lie now by file id. It reads only the user's own files, at
  most 500 at once, and leaves out a file that is gone.
- The runs of the steps send at most 10 photos per request, so the count rises at least that often.

## Consequences

- A second press of step 1 changes nothing for step 2 and step 3, and *Remove these tags* finds
  every tag of the ticked folders.
- More, smaller requests: about 0.3 per photo in step 1 instead of 0.03, well inside the write rate
  limit.
- The server's checks before a move to the trash bin are unchanged. They do not find the sidecar of
  an original the pairing does not know, so the page does not offer its copy (SELFOLDERS-005.14).

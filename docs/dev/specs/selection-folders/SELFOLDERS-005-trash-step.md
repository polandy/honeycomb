# SELFOLDERS-005 – Step 2: move the verified copies to the trash bin

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (screens 6 and 7, *Result and
  the way back*, *Errors and edge cases*, the decisions on re-encoded copies and the safety
  re-check); ADR 0104, 0105, 0106, 0130
- Depends on: SELFOLDERS-002, SELFOLDERS-004, DELETE-001, DUPLICATES-001, APP-003, APP-005

## Purpose

Only copies proven unedited leave, only after their original carries the tag, only after the user
confirms, and only to the Nextcloud trash bin. The server checks each original again right before
its copy moves, because the scan may be hours old.

## Behaviour

- **Unlocking.** *2 · Trash 969 copies* is disabled with "Step 2 unlocks when the tags are written."
  until step 1 has ended for the ticked folders and no scan or run is busy. It ended for a folder
  when every photo it has for it was tagged or skipped in any run, or failed in the last one; photos
  a *Stop* or an error kept back were not reached (SELFOLDERS-005.15), and a ticked folder without a
  photo to tag holds nothing up. While locked it counts the *Identical* and *Re-encoded* copies of
  the ticked folders, not excluded.
- **What counts.** Once unlocked it counts those copies whose original has a `tagged` entry that is
  not removed, for that folder, in any run: what the server's re-check accepts. So a second press of
  step 1 changes nothing. A failed original keeps back only its own copy. An original whose tag was
  there before step 1 has no `tagged` entry, so its copy is not sent and stays. An original whose
  extension the pairing does not know (TIFF, PNG) is tagged, but the re-check does not find its
  sidecar, so its copy is not offered and stays. What stays for these reasons is named in the
  confirm and on the result card: "… 2 copies without a checked tag on their original".
- **Confirm.** A bottom sheet on a phone, a `ConfirmDialog` elsewhere: title "Move 969 copies to
  trash?", the counts *identical copies 701* and *re-encoded copies 268*, "Stay in place: 216 edited
  exports, 240 copies of DNG-only originals, 585 selection-only photos.", "Each original is checked
  again just before its copy moves; a changed or missing original keeps its copy. The trash bin can
  restore every copy to its folder." *Cancel* has focus; the red *Move 969 copies to trash* is not
  preselected.
- **The run.** The client job *Moving copies to trash* (`useJobs()`, kind `selection-folders-trash`,
  F2 in the job strip with *Stop*, *Hide*): "Moving 0 of 969 photos to trash…" from the first frame,
  chunks of 5, then 10 copies (ADR 0130). Photos in flight are dimmed in the detail. *Stop*
  ends after the chunk in flight.
- **The server re-check.** `POST /apps/honeycomb/api/v1/selection-folders/trash` takes `{"pairs":
  [{"copy": [{"fileId": 4, "etag": "…"}, …], "original": {"fileId": 1, "etag": "…"}}, …]}`, the
  copy's photo files and sidecars, lead first, at most 500 copy files. Per pair, right before its
  copy moves, the server requires:
  1. the pair is in the user's latest scan, in a ticked folder, the files sent are exactly the copy
     picture's photo files and sidecars as the scan listed them, and it is not excluded;
  2. every copy file is at the etag sent, which is the etag the scan read;
  3. the pair is still *Identical* or *Re-encoded* by the rules of the scan, and the original sent
     is the one the scan names (else `notInScan`, which also covers *Not a copy* and an ambiguous
     match);
  4. the original exists and is no file of a ticked selection folder, a run-log entry of any run
     tagged it for this folder and is not removed, and its picture's sidecars hold every tag of that
     entry now (`digiKam:TagsList` or `lr:hierarchicalSubject`);
  5. the original is at the etag sent, and its content hash, computed **now** from its bytes, equals
     the copy's (an *Identical* pair; with a RAW in the copy, every copy photo equals an original
     photo), or its pixel hash, computed now, equals the copy's (a *Re-encoded* pair, ADR 0106).

  A pair that fails answers per file `originalChanged` (5), `originalMissing` (4, gone or moved into
  a ticked folder), `notTagged` (4, entry or tag missing), `copyChanged` (2, also a copy gone) or
  `notInScan` (1, 3) and is not touched; the hashes are computed only for a pair that passed 1 to 4.
  The server takes one pair after the other: it checks a pair and moves its copy before it checks
  the next, so no check is older than its own copy's move. A pair that passes goes through the
  existing trash service (DELETE-001, never `permanent`), so sidecars, locks and the trash-bin guard
  (ADR 0030) stay one code path; their results are DELETE-001's. The answer is `{"pairs":
  [[{"fileId", "result"}, …], …], "freed": <bytes>}`, each copy file in the order sent and the bytes
  of the files trashed. Each copy whose photo files were all trashed is added as `trashed` to the
  run that tagged its original and leaves the scan.
- **Refusals.** A malformed body (no pairs, a pair without copy or original, an original among the
  copy files of any pair, a copy file sent twice, more than 500 copy files) answers `400`;
  `protect_originals` answers `403 protected`; both touch nothing. Two copies of one original send
  that original twice, which is allowed. In the page, `protect_originals` shows "Moving and removing
  is switched off by your admin" in place of the step 2 button (SELFOLDERS-001.7).
- **Ends** (feedback concept rule 11): done: toast "Moved 969 photos to trash · 4.1 GB freed" with
  *Open trash bin* (`/apps/files/trashbin`), no *Undo* (rule 8); partial: an error toast that stays,
  "Moved 966 photos to trash · kept 3 copies: their original changed since the scan" with *Details*
  (each kept copy and why) and *Scan again*; stopped: "Stopped: moved 400 of 969 photos to trash";
  no answer: "No answer in time: it may have run on the server" with *Reload folder*; failed: "Could
  not move the copies to trash. Nothing was moved. Try again." With mixed reasons the partial line
  ends "kept 3 copies: see Details". A request that fails after some copies moved ends partial, the
  copies not sent listed as "it was not sent". The footer shows the same line (SELFOLDERS-004 *The
  footer shows every run*), with *Details*, which lists the kept copies and offers *Scan again*, or
  *Reload folder*.
- **Afterwards** the preview counts the trashed copies as gone; the folder states follow
  SELFOLDERS-006. A copy restored from the trash bin reappears in its selection folder and is a copy
  again on the next scan.

## Acceptance criteria

### SELFOLDERS-005.1 – Step 2 is locked until the tags are written

- **Given** a scan without a finished step 1
- **Then** *2 · Trash 969 copies* is disabled with "Step 2 unlocks when the tags are written.";
  after step 1 ends it is enabled, its count lowered by the copies whose original failed in step 1

### SELFOLDERS-005.2 – Only identical and re-encoded copies count

- **Given** a ticked folder with one copy of each class and one excluded identical copy
- **Then** the step 2 count is 2 (the identical and the re-encoded copy), and the confirm lists what
  stays

### SELFOLDERS-005.3 – The confirm

- **Given** step 2 unlocked
- **When** the user presses *2 · Trash 969 copies*
- **Then** "Move 969 copies to trash?" opens with the counts per class, what stays, the re-check
  sentence, *Cancel* in focus and the red confirm; *Cancel* moves nothing

### SELFOLDERS-005.4 – A verified copy goes to the trash bin with its sidecars

- **Given** an identical copy `016-IMG_3107.jpg` with a sidecar, its original tagged and unchanged
- **When** step 2 runs
- **Then** the copy and its sidecar are in the user's trash bin, the original and its sidecar are
  untouched, and Nextcloud's restore puts the copy back into its selection folder; in a request of
  several pairs each copy moves right after its own check, before the next pair is checked

### SELFOLDERS-005.5 – An original changed after the scan keeps its copy

- **Given** an identical pair whose original was rewritten after the scan with other bytes
- **When** step 2 runs
- **Then** the copy answers `originalChanged`, stays in place, and the end lists it under "kept …
  their original changed since the scan"; an original that goes while an earlier pair of the request
  is checked keeps its copy too (`originalMissing`)

### SELFOLDERS-005.6 – The hash is computed again even at the same etag

- **Given** an identical pair whose original's stored content hash is of its current etag
- **When** the server re-checks it
- **Then** the original's bytes are read and hashed again for this check

### SELFOLDERS-005.7 – A re-encoded copy needs equal pixels now

- **Given** a re-encoded pair whose original was edited (other pixels) after the scan
- **Then** the copy answers `originalChanged` and stays
- **Given** a re-encoded pair whose original has no pixel hash now, for lack of memory
  (SELFOLDERS-002.46) or because it no longer decodes
- **Then** nothing proves its pixels are the same, so the copy answers `originalChanged` too and stays

### SELFOLDERS-005.8 – An untagged or missing original keeps its copy

- **Given** an identical pair whose original's tag was removed by hand, or whose original was
  deleted, after step 1
- **Then** the copy answers `notTagged` or `originalMissing` and stays

### SELFOLDERS-005.9 – A copy changed or not in the scan stays

- **Given** a pair whose copy has another etag, or a pair excluded, marked *Not a copy*, or of
  another class in the latest scan
- **Then** it answers `copyChanged` or `notInScan` and stays

### SELFOLDERS-005.10 – Malformed requests and protected originals touch nothing

- **Given** a body with no pairs, a pair without original, the original among the copies, a file
  twice or more than 500 files; or `protect_originals` on
- **Then** the answer is `400` or `403 protected`, and no file moves

### SELFOLDERS-005.11 – The run and its ends

- **Given** a confirmed step 2 of 969 copies
- **Then** the first frame shows "Moving 0 of 969 photos to trash…", a bar, *Stop* and *Hide*; done
  ends with "Moved 969 photos to trash · <size> freed" and *Open trash bin* and no *Undo*; partial
  with *Details* and *Scan again*; *Stop* with "Stopped: moved … of 969 photos to trash"; a failed
  first request with "Could not move the copies to trash. Nothing was moved. Try again."; no answer
  in time offers only *Reload folder*

### SELFOLDERS-005.12 – Never permanent

- **Given** a copy the trash bin would not keep (ADR 0030)
- **Then** it is reported as *could not be moved* and stays; the module sends no request that
  deletes permanently

### SELFOLDERS-005.13 – A copy counts by the open tag of any run

- **Given** a folder tagged in one run, and step 1 pressed again, which finds every tag in place
- **Then** step 2 still offers every copy; a copy whose original's tags were taken off, or whose
  original failed, is not offered, and the others are

### SELFOLDERS-005.14 – A copy whose original the server cannot check is not offered

- **Given** an identical copy of a TIFF original that step 1 tagged
- **Then** step 2 does not count it, and the confirm and the result card list it as staying without
  a checked tag on its original

### SELFOLDERS-005.15 – An error does not end step 1

- **Given** a step 1 that did not start, or that stopped or broke off before its last photo
- **Then** the photos it did not handle, also one it logged but did not write, count as not reached,
  not as failed: their folder has no
  state and no result card, and step 2 stays locked until a retry or another press handles them;
  photos an earlier press handled stay handled

## Out of scope

- A *Restore* button: the way back is Nextcloud's trash bin (feedback concept rule 8).
- Trashing *Edited*, *DNG only* or *No original* copies.

## History

| Date | Change |
|---|---|
| 2026-12-14 | Written from the approved mockup and the owner decisions of 2026-12-14 |
| 2026-12-14 | Built in phase P3: the re-check order, the answer shape, an original shared by two pairs, the count while locked, the end with mixed reasons, the `sidecars` of the latest scan |
| 2026-12-26 | Each pair is checked and moved before the next one is checked (.4, .5; data-safety review, finding 17) |
| 2026-12-26 | What counts and unlocks comes from the open entries of all runs; copies held back are named; chunks of at most 10 (SELFOLDERS-005.13 to 005.15, ADR 0130) |
| 2026-12-26 | Each pair is checked and moved before the next one is checked (.4, .5; data-safety review, finding 17) |
| 2026-12-28 | Step 1 runs on the server (ADR 0134): what counts as not reached is said for that run (SELFOLDERS-005.15) |

# SELFOLDERS-005 – Step 2: move the verified copies to the trash bin

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (screens 6 and 7, *Result and the
  way back*, *Errors and edge cases*, the decisions on re-encoded copies and the safety re-check);
  ADR 0104, 0105, 0106
- Depends on: SELFOLDERS-002, SELFOLDERS-004, DELETE-001, DUPLICATES-001, APP-003, APP-005

## Purpose

Only copies proven unedited leave, only after their original carries the tag, only after the user
confirms, and only to the Nextcloud trash bin. The server checks each original again right before its
copy moves, because the scan may be hours old.

## Behaviour

- **Unlocking.** *2 · Trash 969 copies* is disabled with "Step 2 unlocks when the tags are written."
  until step 1 has ended (done or partial) for the ticked folders. Its count is the *Identical* and
  *Re-encoded* copies of the ticked folders, not excluded, whose original is in the run log of a run
  not removed. A partial step 1 lowers the count by the copies whose original failed.
- **Confirm.** A bottom sheet on a phone, a `ConfirmDialog` elsewhere: title "Move 969 copies to
  trash?", the counts *identical copies 701* and *re-encoded copies 268*, "Stay in place: 216 edited
  exports, 240 copies of DNG-only originals, 585 selection-only photos.", "Each original is checked
  again just before its copy moves; a changed or missing original keeps its copy. The trash bin can
  restore every copy to its folder." *Cancel* has focus; the red *Move 969 copies to trash* is not
  preselected.
- **The run.** The client job *Moving copies to trash* (`useJobs()`, kind `selection-folders-trash`,
  F2 in the job strip with *Stop*, *Hide*): "Moving 0 of 969 photos to trash…" from the first frame,
  chunks as ADR 0029 (5, doubling to 50 copies). Photos in flight are dimmed in the detail. *Stop*
  ends after the chunk in flight.
- **The server re-check.** `POST /apps/honeycomb/api/v1/selection-folders/trash` takes `{"pairs":
  [{"copy": [{"fileId": 4, "etag": "…"}, …], "original": {"fileId": 1, "etag": "…"}}, …]}`, the copy's
  photo files and sidecars, lead first, at most 500 files. Per pair, right before its copy moves, the
  server requires:
  1. the pair is in the user's latest scan, not excluded and not marked *Not a copy*;
  2. every copy file is at the etag sent;
  3. the original exists, is no file of a ticked selection folder, and its run-log entry for this
     folder's tag is not removed, and its sidecar holds the tag now;
  4. the original's content hash, computed **now** from its bytes, equals the copy's (an *Identical*
     pair), or the original's pixel hash, computed now, equals the copy's (a *Re-encoded* pair,
     ADR 0106).

  A pair that fails answers per file `originalChanged` (4), `originalMissing` (3, gone), `notTagged`
  (3, tag missing), `copyChanged` (2) or `notInScan` (1) and is not touched. The pairs that pass go
  through the existing trash service in one call (DELETE-001, never `permanent`), so sidecars, locks
  and the trash-bin guard (ADR 0030) stay one code path; their results are DELETE-001's. Each copy
  moved is added to the run log as trashed.
- **Refusals.** A malformed body (no pairs, a pair without copy or original, the original among the
  copies, a file sent twice, more than 500 files) answers `400`; `protect_originals` answers `403
  protected`; both touch nothing.
- **Ends** (feedback concept rule 11): done: toast "Moved 969 photos to trash · 4.1 GB freed" with
  *Open trash bin* (`/apps/files/trashbin`), no *Undo* (rule 8); partial: an error toast that stays,
  "Moved 966 photos to trash · kept 3 copies: their original changed since the scan" with *Details*
  (each kept copy and why) and *Scan again*; stopped: "Stopped: moved 400 of 969 photos to trash";
  no answer: "No answer in time: it may have run on the server" with *Reload folder*; failed: "Could
  not move the copies to trash. Nothing was moved. Try again."
- **Afterwards** the preview counts the trashed copies as gone; the folder states follow
  SELFOLDERS-006. A copy restored from the trash bin reappears in its selection folder and is a copy
  again on the next scan.

## Acceptance criteria

### SELFOLDERS-005.1 – Step 2 is locked until the tags are written

- **Given** a scan without a finished step 1
- **Then** *2 · Trash 969 copies* is disabled with "Step 2 unlocks when the tags are written."; after
  step 1 ends it is enabled, its count lowered by the copies whose original failed in step 1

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
  untouched, and Nextcloud's restore puts the copy back into its selection folder

### SELFOLDERS-005.5 – An original changed after the scan keeps its copy

- **Given** an identical pair whose original was rewritten after the scan with other bytes
- **When** step 2 runs
- **Then** the copy answers `originalChanged`, stays in place, and the end lists it under "kept …
  their original changed since the scan"

### SELFOLDERS-005.6 – The hash is computed again even at the same etag

- **Given** an identical pair whose original's stored content hash is of its current etag
- **When** the server re-checks it
- **Then** the original's bytes are read and hashed again for this check

### SELFOLDERS-005.7 – A re-encoded copy needs equal pixels now

- **Given** a re-encoded pair whose original was edited (other pixels) after the scan
- **Then** the copy answers `originalChanged` and stays

### SELFOLDERS-005.8 – An untagged or missing original keeps its copy

- **Given** an identical pair whose original's tag was removed by hand, or whose original was deleted,
  after step 1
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
  with *Details* and *Scan again*; *Stop* with "Stopped: moved … of 969 photos to trash"

### SELFOLDERS-005.12 – Never permanent

- **Given** a copy the trash bin would not keep (ADR 0030)
- **Then** it is reported as *could not be moved* and stays; the module sends no request that deletes
  permanently

## Out of scope

- A *Restore* button: the way back is Nextcloud's trash bin (feedback concept rule 8).
- Trashing *Edited*, *DNG only* or *No original* copies.

## History

| Date | Change |
|---|---|
| 2026-12-14 | Written from the approved mockup and the owner decisions of 2026-12-14 |

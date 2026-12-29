# SELFOLDERS-004 – Step 1: tag the originals, and *Remove these tags*

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (screen 5, *Result and the way
  back*, the decisions on DNG-only copies and edited exports); ADR 0107, 0130;
  owner task of 2026-12-28 (the tags are written on the server), ADR 0134
- Depends on: SELFOLDERS-002, SELFOLDERS-003, XMP-002, XMP-004, XMP-008, APP-003, APP-005

## Purpose

The tag is the lasting record of a selection: it must be on the original before any copy may leave.
Step 1 writes it on the server, also with the page closed, keeps a log of exactly what it added, and
offers that log's way back.

## Behaviour

- **What gets which tag,** per ticked folder, leaving out excluded pairs:

  | Class | Files tagged | Tags added |
  |---|---|---|
  | *Identical*, *Re-encoded* | The original picture | `Selektion/<trip>` |
  | *Edited* | The original picture and the copy | `Selektion/<trip>`; the copy also `Derivative` |
  | *DNG only* | The original picture (its RAW's sidecar) | `Selektion/<trip>` |
  | *No original* (and *Not a copy*) | The copy itself | `Selektion/<trip>` |

  An original that several copies share is tagged once per trip. In a slideshow folder
  (SELFOLDERS-003 *The folder's kind*) `Diashow/<trip>` takes the place of `Selektion/<trip>`
  in every row; the rest is the same.
- **How.** The server's tag writer (ADR 0134) puts the same tag into `digiKam:TagsList`,
  `lr:hierarchicalSubject` and `dc:subject` of the picture's sidecars, a missing sidecar is created
  beside the member (`IMG_1.jpg.xmp` for a JPEG, the RAW's sidecar for a RAW), the JPEG's from all
  its embedded XMP (XMP-003.65), saved at the etag
  read (XMP-002). It writes what the tag writer of the client (XMP-004) writes for the same input
  and leaves everything else in the file as it is. No embedded metadata is written and no file
  moves.
- **A sidecar that cannot be read safely** is not touched, and neither are the photo's other
  sidecars: one that is not UTF-8, not well formed, no XMP, has a document type, states a property
  twice with two values, or is too large. No external entity is ever read.
- **Finding a photo.** Step 1 and *Remove these tags* find a photo by its file id where it lies now.
  So a photo moved or renamed since the scan is found, whatever its extension: a file the pairing
  does not know (TIFF, PNG) is a picture of its own with the sidecar `<name>.xmp`, never shared with
  a JPEG or RAW of the same base name. The grid's extension lists stay as they are.
- **The footer** of the page (and of the detail on a phone) sticks to the bottom: the stepper *1
  Scan · 2 Tag originals · 3 Trash copies*, a status of fixed height, and the buttons *1 · Tag 2,010
  photos* and *2 · Trash 969 copies*. The counts are the distinct photos step 1 tags and the copies
  step 2 would trash, over the ticked folders.
- **The footer shows every run** (scan, tagging, tag removal, trash, move) where the user pressed
  it: a moving indicator, the count ("Tagging 120 of 432 photos…"), a bar and *Stop*. The count
  rises at least every 10 photos, also while photos are only checked, and includes the ones that
  failed. At the end the status says what happened and, in a second line, the next step ("Step 2
  unlocks when the tags are written.", "Next: step 2 moves 969 copies to trash", "Next: move 585
  photos into trip folders, at the end of the page", "No copies left to trash"). Under
  `protect_originals` that line stays empty where it would name step 2 or 3 or say that no copy is
  left, as the admin's switch stands below it. *Details* opens the list of photos left behind with
  why and the remedy. A run that had no answer in time offers
  *Reload folder* or *Scan again* in place of *Details*. It stays in place while the last scan is
  read again, and keeps its size in every state: long text is cut inside its lines, and the toast
  sits at the top of the page, clear of it. It shows the run going on, else the last one the user
  started; a scan another step starts does not replace that step's end. The scan's *Pause* and
  *Resume* and its counts per rule stand in the row of *Scan again*.
- **Confirm.** *1 · Tag 2,010 photos* opens a bottom sheet on a phone, a `ConfirmDialog` elsewhere:
  title "Tag 2,010 photos?", "Adds Selektion/<trip> to the XMP of" ("Adds Diashow/<trip> to the XMP
  of" when every ticked folder is a slideshow folder, "Adds Selektion/<trip> and Diashow/<trip> to
  the XMP of" when both kinds are ticked), the four lines of the table with their counts, "No file
  moves in this step. *Remove these tags* on the result takes them off again.", "The tags are
  written on the server. You can close this window.", *Cancel* and the primary *Tag 2,010 photos*
  (not red: no file leaves).
- **The run** is a server run per user (ADR 0133, 0134), shown as the job *Tagging photos*
  (`useJobs()`, F3 with *Pause*, *Resume* and *Stop*) in the job list of every open honeycomb page
  on every device: "Tagging 0 of 2,010 photos…" from the first frame. The start fixes which photo
  gets which tags. Any open page asks for one chunk of 10 photos after the other; with every page
  closed the background job `TagSelectionFolders` goes on at each cron run, and one worker at a time
  writes. A run broken off goes on with the first photo not handled. Before a photo is written, the
  run records it in the run log (ADR 0107): run id, folder, file id, and only the tags the picture
  did not have yet, as `tagged`. A picture that holds the tag already is counted done; it, a gone, a
  read-only, an unsafe one and one in a folder that cannot be listed are recorded once as `skipped`
  (ADR 0130), so the page knows after a reload that step 1 handled them. `skipped` never counts as a
  tag.
- **A paused run** reads "Paused" in the footer with *Resume* in the place of *Stop*, which the job
  list still offers. A run that broke three times in a row reads "Tagging failed at 120 of 432
  photos." with *Resume*; without an answer three times in a row "The server does not answer. The
  tag run may still go on there.".
- **The page opened during or after a run** shows it: one that is on goes on there, an ended one
  shows its end with *Details*, without a toast, until *Dismiss* or the next start, on every device.
- **A scan and a tag run keep each other back,** paused ones too. The server refuses with `409`, and
  an error toast says why: "The tag run has not ended yet. Scan once it has." or "The scan has not
  ended yet. Tag the photos or remove the tags once it has."; the footer then shows the run that is
  on. A changed trip or kind is taken back with "The tag run has not ended yet. Change the tag once
  it has.", and the footer shows the run that keeps it back. Changing one after a run forgets that
  run, so no retry writes the old tag; a tick does not.
- **Ends** (feedback concept rule 11): done: toast "Tagged 2,010 photos" and the line "Tagged 2,010
  photos" in the footer; partial: an error toast that stays, "Tagged 1,990 photos · 20 failed", in
  the footer with *Details* (each file and why: *changed since it was read*, *read only*, *could not
  be saved*, *its folder cannot be read*, *its sidecar cannot be changed safely*, *no longer in your
  files; scan again*). The list offers *Try failed files again* while a photo that can still succeed
  is on it, and *Scan again* for a photo that is gone, which no retry sends. A sidecar that changed
  between the read and the write is read and written once more before it counts as *changed since it
  was read*. A retry that does not reach the server leaves the end as it is and says "Could not try
  the failed files again. Try again." Stopped: "Stopped: tagged 400 of 2,010 photos", also after a
  retry, as the photos behind the stop were not reached; failed: "Could not tag the photos. Nothing
  was tagged. Try again." A copy whose original did not get its tag is left out of step 2.
- **Remove these tags**, beside *Scan again* and on the result card, takes off exactly the tags the
  log recorded as `tagged` in any run for the ticked folders, from exactly those files, through the
  same tag writer; tags that were there before stay, a tag another, unticked folder still holds
  stays, and a tag the user removed meanwhile is skipped. A photo that is gone has no tag left: its
  entry is marked removed, and it is reported only while the scan names it. It is the same server
  run, shown as the job *Removing tags*, ends like the run ("Removed the tags from 2,010 photos"),
  marks the log entries removed, and locks step 2 again for the copies whose original lost its tag.
  It does not bring back a copy already trashed; the trash bin does.
- **The tag is fixed** once a folder's tags are written: *Edit tag* is disabled with the reason
  "Remove these tags first to change the tag".
- **`protect_originals`** does not stop step 1 (sidecar writes stay allowed, ADR 0079). A picture
  that is not rateable (XMP-008) fails with *read only*.
- **Endpoints** (the module's own, below `/apps/honeycomb/api/v1/selection-folders`): `POST
  /tag-runs` starts step 1 with `{"folders": [<id>, …], "targets": [{"folderId", "fileId", "tags"},
  …]}`, 1 to 50,000 targets with 1 to 4 tags each; `POST /tag-runs/removal` starts *Remove these
  tags* with `{"folders": […]}`. While a run is on, both answer that run and start nothing. `POST
  /tag-runs/{id}/run` works on it for one chunk, `/pause`, `/resume`, `/stop` steer it, `/retry`
  tries the failed photos of an ended run again but none that is gone. Each answers the run:
  `{"runId", "state", "mode": "tag"|"remove", "folders", "total", "done", "failedCount", "failed":
  [{"fileId", "path", "reason"}], "unreached": [{"folderId", "fileId"}]}`; `unreached` are the
  photos an ended run logged but did not write. `GET /tag-runs/run` answers `{"run": …}`, null
  without one; `DELETE /tag-runs/run` forgets an ended one. `GET /tag-runs/latest` answers the
  user's latest run with the open entries of every run for the folders of the last scan, or `{"run":
  null}`, so the result line and *Remove these tags* survive a reload and a second press. The run's
  header is a log row of the action `run` (folder ids as its tags); the photos are rows of
  `honeycomb_selfolders_queue`. A run that is not the user's answers `404`, a folder that is none of
  the user's last scan, a file that is no photo of it or a malformed body `400`, a start or *Resume*
  during a scan `409 scan-on`, a start while another one still fixes its photos `409
  tag-run-starting`.

## Acceptance criteria

### SELFOLDERS-004.1 – Which file gets which tag

- **Given** a folder `selektion-trip-a-2010` with one copy of each class
- **When** step 1 runs
- **Then** the identical and re-encoded copies' originals, the edited copy and its original, the
  DNG-only original and the no-original copy carry `Selektion/trip-a-2010`, the edited copy also
  `Derivative`, and no identical or re-encoded copy is tagged

### SELFOLDERS-004.2 – The tag is in digiKam's, Lightroom's and Dublin Core's fields

- **Given** an original JPEG without a sidecar
- **When** step 1 tags it
- **Then** `IMG_1.jpg.xmp` is created with `Selektion/trip-a-2010` in `digiKam:TagsList`,
  `Selektion|trip-a-2010` in `lr:hierarchicalSubject` and `trip-a-2010` in `dc:subject`, and the
  JPEG's bytes are unchanged

### SELFOLDERS-004.3 – A DNG-only original is tagged in its sidecar

- **Given** a *DNG only* copy whose original is `IMG_2.dng`
- **Then** step 1 writes the tag into the DNG's sidecar, and the copy stays untagged and in place

### SELFOLDERS-004.4 – The confirm

- **Given** the preview
- **When** the user presses *1 · Tag 2,010 photos*
- **Then** a sheet or dialog titled "Tag 2,010 photos?" lists the four groups with counts and says
  that no file moves; *Cancel* writes nothing

### SELFOLDERS-004.5 – The run and its ends

- **Given** a confirmed step 1 over 2,010 photos
- **Then** the first frame shows "Tagging 0 of 2,010 photos…" with a bar and *Stop*; a full run ends
  with "Tagged 2,010 photos"; with 20 failed writes it ends partial with *Details* naming each file
  and *Try failed files again*; *Stop* ends it after the 10 photos in flight with "Stopped: tagged
  …"

### SELFOLDERS-004.6 – The log records only added tags, before the write

- **Given** an original that already holds `Selektion/trip-a-2010` and another that does not
- **When** step 1 runs
- **Then** only the second is logged as `tagged`, and its log entry exists before its sidecar
  changes; the first is logged as `skipped`

### SELFOLDERS-004.7 – Remove these tags

- **Given** step 1 finished in one or several runs, and an original that held the tag `Italy` before
- **When** the user presses *Remove these tags*
- **Then** every logged `Selektion/<trip>`, `Diashow/<trip>` and `Derivative` is removed from the
  logged files, `Italy` stays, files not in the log are untouched, and step 2 is locked again for
  those copies

### SELFOLDERS-004.8 – The tag is fixed once written

- **Given** a folder whose tags are written
- **Then** *Edit tag* is disabled with "Remove these tags first to change the tag"; after *Remove
  these tags* it is enabled again

### SELFOLDERS-004.9 – A failed write keeps the copy

- **Given** an original whose sidecar changes at every write, that is read only, or that is gone
- **When** step 1 runs
- **Then** that file is listed as failed with its reason, and only its copy is left out of step 2; a
  gone photo offers *Scan again* and no retry

### SELFOLDERS-004.10 – Step 1 under protected originals

- **Given** `protect_originals` on
- **Then** step 1 writes the tags as without it, and the footer names no next step that is switched
  off and does not say that no copy is left

### SELFOLDERS-004.11 – The tag endpoints refuse other users and malformed bodies

- **Given** a tag run of another user, or a start without folders or targets, with a folder that is
  not of the last scan, a file id that is no photo of the scan, or an empty tag list
- **Then** the answer is `404` or `400` and nothing is stored
- **Given** a start that still fixes its photos
- **Then** a second one answers `409 tag-run-starting` until the first one's lease ran out

### SELFOLDERS-004.12 – A slideshow folder is tagged `Diashow/<trip>`

- **Given** the ticked slideshow folder `Diashow Rom 2015` and the ticked selection folder
  `Auswahl 2011`
- **When** the user opens the confirm of step 1 and runs it
- **Then** the confirm says "Adds Selektion/<trip> and Diashow/<trip> to the XMP of", the slideshow
  folder's files get `Diashow/Rom 2015` (an edited copy also `Derivative`) and the other folder's
  `Selektion/2011`; *Remove these tags* takes both off again

### SELFOLDERS-004.13 – A photo is found by its file id

- **Given** a TIFF, a PNG, a photo moved to another folder, a renamed and a deleted one since the
  scan
- **When** step 1 or *Remove these tags* runs
- **Then** the first four are written in their own sidecars where they lie now, and the deleted one
  is reported by its name as no longer in the user's files

### SELFOLDERS-004.14 – A run is visible in the footer

- **Given** the page scrolled to its bottom at 1440x900, 744x1133 or 412x915
- **When** the user starts step 1
- **Then** the indicator, the count and *Stop* are inside the viewport, the count rises at least
  every 10 photos, the end names the result and the next step with *Details* for failed photos, and
  the footer's box does not change; a scan, a tag removal, step 2 and step 3 show the same way
- **Given** a run that was already on when the page opened
- **Then** its end stays in the footer like that of a run started there
- **Given** a paused tag run at 1194x834, 390x844 or 360x800
- **Then** *Resume* stands in the footer inside the viewport, and the page does not scroll sideways

### SELFOLDERS-004.15 – Both tag writers write the same

- **Given** every sidecar in `tests/fixtures/xmp/**` and the pictures of
  `tests/fixtures/tag-writer/`
- **When** each writer adds a nested tag with special characters, adds it again, removes it, and
  removes it where it is not there
- **Then** both write the same bytes or refuse the same sidecars, and adding or removing a second
  time writes nothing; of two photos whose names differ only in case, each has the sidecar spelled
  like it

### SELFOLDERS-004.16 – A sidecar that cannot be read safely stays as it is

- **Given** a sidecar with broken XML, an external entity, another encoding or other content than
  XMP
- **When** step 1 runs
- **Then** the file keeps its bytes, nothing outside it is read, the photo fails with *its sidecar
  cannot be changed safely*, and the other photos are tagged

### SELFOLDERS-004.17 – The run goes on with the page closed

- **Given** a started step 1 or *Remove these tags* and no page open
- **When** the background job runs
- **Then** it writes the tags, and the page opened afterwards shows the end and step 2 is open
- **Given** a page and the background job at once, or a worker that broke off between the log and
  the write
- **Then** each photo is written once and logged once, and the run goes on where it was
- **Given** a run that is on, on any device
- **Then** its job row offers *Pause* or *Resume* and *Stop*; an ask that does not get through says
  so

### SELFOLDERS-004.18 – A scan and a tag run do not overlap

- **Given** a tag run that is on or paused
- **Then** no scan starts or resumes and no trip or kind changes, and the page says why in one
  sentence and shows the tag run; a tick still changes
- **Given** a scan that is on or paused
- **Then** no tag run starts, resumes or retries, and the page says why and shows the scan

## Out of scope

- Writing the tag into the JPEG's embedded XMP: honeycomb writes sidecars only (ADR 0032).
- Removing tags that another run or the user added.

## History

| Date | Change |
|---|---|
| 2026-12-14 | Written from the approved mockup and the owner decisions of 2026-12-14 |
| 2026-12-14 | Built in phase P2: the latest-run endpoint, the run header as a log row, the retry and unknown-file rules |
| 2026-12-18 | Slideshow folders (owner decision 2026-12-18): their files take `Diashow/<trip>`, the confirm names the prefixes ticked, *Remove these tags* covers them (SELFOLDERS-004.12) |
| 2026-12-26 | No dead end (owner task 2026-12-26): photos found by file id whatever their extension, `skipped` rows, removal over all runs, the runs in a footer of fixed height, a count every 10 photos (SELFOLDERS-004.13, 004.14) |
| 2026-12-28 | Owner task: step 1 and *Remove these tags* are a server run with a tag writer in PHP (ADR 0134; SELFOLDERS-004.9 and 004.11 rewritten, 004.14 extended, 004.15 to 004.18 added); the log and places endpoints for the page are gone |

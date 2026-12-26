# SELFOLDERS-004 – Step 1: tag the originals, and *Remove these tags*

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (screen 5, *Result and the way
  back*, the decisions on DNG-only copies and edited exports); ADR 0107, 0130
- Depends on: SELFOLDERS-002, SELFOLDERS-003, XMP-002, XMP-004, XMP-008, APP-003, APP-005

## Purpose

The tag is the lasting record of a selection: it must be on the original before any copy may leave.
Step 1 writes it through honeycomb's existing tag path, keeps a log of exactly what it added, and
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
- **How.** Through the existing tag writer of the client (`writeTags` with a change `{added}`,
  XMP-004): the same tag goes into `digiKam:TagsList`, `lr:hierarchicalSubject` and `dc:subject` of
  the picture's sidecars, a missing sidecar is created beside the member (`IMG_1.jpg.xmp` for a
  JPEG, the RAW's sidecar for a RAW), saved at the etag read (XMP-002). No embedded metadata is
  written and no file moves.
- **Finding a photo.** Step 1 and *Remove these tags* ask the server where the photo's file id lies
  now (`POST …/places`), list that folder and take the picture that holds the file. So a photo moved
  or renamed since the scan is found, whatever its extension: a file the pairing does not know
  (TIFF, PNG) is a picture of its own with the sidecar `<name>.xmp`, never shared with a JPEG or RAW
  of the same base name. The grid's extension lists stay as they are. One lookup lists each folder
  once and lasts 100 photos.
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
  moves in this step. *Remove these tags* on the result takes them off again.", *Cancel* and the
  primary *Tag 2,010 photos* (not red: no file leaves).
- **The run.** The client job *Tagging photos* (`useJobs()`, F2 with *Stop*, shown in the job
  strip): "Tagging 0 of 2,010 photos…" from the first frame, in groups of 10. Before each group is
  written, the run records it in the run log (ADR 0107): run id, folder, file id, and only the tags
  the picture did not have yet, as `tagged`. A picture that holds the tag already is counted done;
  it, a gone, a read-only and one in a folder that cannot be listed are recorded once as `skipped`
  (ADR 0130), so the page knows after a reload that step 1 handled them. `skipped` never counts as a
  tag.
- **Ends** (feedback concept rule 11): done: toast "Tagged 2,010 photos" and the line "Tagged 2,010
  photos" in the footer; partial: an error toast that stays, "Tagged 1,990 photos · 20 failed", in
  the footer with *Details* (each file and why: *changed since it was read*, *read only*, *could not
  be saved*, *its folder cannot be read*, *no longer in your files; scan again*). The list offers
  *Try failed files again* while a photo that can still succeed is on it, and *Scan again* for a
  photo that is gone, which no retry sends. Stopped: "Stopped: tagged 400 of 2,010 photos", also
  after a retry, as the photos behind the stop were not reached; failed: "Could not tag the photos.
  Nothing was tagged. Try again." A copy whose original did not get its tag is left out of step 2.
- **Remove these tags**, beside *Scan again* and on the result card, takes off exactly the tags the
  log recorded as `tagged` in any run for the ticked folders, from exactly those files, through the
  same tag writer with a change `{removed}`; tags that were there before stay, a tag another,
  unticked folder still holds stays, and a tag the user removed meanwhile is skipped. A photo that
  is gone has no tag left: its entry is marked removed, and it is reported only while the scan names
  it. It runs at once as the job *Removing tags* (F2, *Stop*), ends like the run ("Removed the tags
  from 2,010 photos"), marks the log entries removed, and locks step 2 again for the copies whose
  original lost its tag. It does not bring back a copy already trashed; the trash bin does.
- **The tag is fixed** once a folder's tags are written: *Edit tag* is disabled with the reason
  "Remove these tags first to change the tag".
- **`protect_originals`** does not stop step 1 (sidecar writes stay allowed, ADR 0079). A picture
  that is not rateable (XMP-008) fails with *read only*.
- **Endpoints** (the module's own): `POST /apps/honeycomb/api/v1/selection-folders/tag-runs` starts
  a run (`{"folders": [<id>, …]}`) and answers its id; `POST …/tag-runs/{id}/log` records up to 500
  entries before they are written (`action` `tagged`, the default, or `skipped`) and answers the
  entries it recorded; `POST …/tag-runs/{id}/removed` takes `{"fileIds": […], "folders": […]}`,
  marks the open `tagged` entries of those files for those folders removed in every run and answers
  them; `GET …/tag-runs/{id}` answers the run's entries; `GET …/tag-runs/latest` answers the user's
  latest run with the open entries of every run for the folders of the last scan, or `{"run":
  null}`, so the result line and *Remove these tags* survive a reload and a second press. `POST
  …/places` takes 1 to 500 `fileIds` and answers `{"places": [{"fileId", "path"}]}` without the
  photos that are gone. The run's header is a log row of the action `run` (folder ids as its tags),
  so no new table or column is needed. A folder that is no folder of the user's last scan answers
  `400`. Another user's run answers `404`; a malformed body `400`.
- **Gaps closed in P2.** The log entries of a retry (*Try failed files again*) are recorded again in
  the same run.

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

- **Given** an original whose sidecar changed since it was read, that is read only, or that is gone
- **When** step 1 runs
- **Then** that file is listed as failed with its reason, and only its copy is left out of step 2; a
  gone photo offers *Scan again* and no retry

### SELFOLDERS-004.10 – Step 1 under protected originals

- **Given** `protect_originals` on
- **Then** step 1 writes the tags as without it, and the footer names no next step that is switched
  off and does not say that no copy is left

### SELFOLDERS-004.11 – The log endpoints refuse other users and malformed bodies

- **Given** a tag run of another user, or a log body with more than 500 entries, a file id that is
  no photo of the user, or an empty tag list
- **Then** the answer is `404` or `400` and nothing is recorded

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

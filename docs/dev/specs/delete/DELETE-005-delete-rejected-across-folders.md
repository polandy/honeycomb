# DELETE-005 – Delete rejected photos across folders

- Status: accepted
- Area: delete
- Origin: Owner approval 2026-12-08 of the design study *Delete rejected photos globally*, variant A
  (mockup `docs/dev/mockup/delete-rejected/`), ADR 0091, ADR 0090
- Depends on: DELETE-001, DELETE-002, FOLDERS-007, APP-005

## Purpose

A user who culled many folders frees the space of every rejected photo from the *Library* screen in
one run: for one folder, the shown level or the whole library, after a reject review where single
pictures are rescued, and with a way back through the Nextcloud trash bin.

## Behaviour

The progress card of the *Library* screen names the rejected photos of the shown level and offers
*Delete rejected…*; every folder row's ⋯ menu offers *Delete N rejected…* for that folder. Both
open the same flow: **scope** (*Only <folder>*, *<level> and subfolders*, *Whole library*, plus the
*Include folders shared by you* and *Only folders marked done* switches, both off) → **reject
review** (every rejected picture grouped by folder; a tap rescues one, which saves it unflagged,
database only) → **summary** (photos, files, *freed later*, pairs, singles, XMP sidecars, the
folder list, *Not touched*, trash retention and a backup note; *Cancel* has the focus; the whole
library or more than 1,000 photos needs the word *delete* typed) → **progress** (chunks of the
trash endpoint with `expect: rejected`, *Stop* ends after the running chunk) → **result** (*Close*,
*Restore N*, the skipped and failed files). The rejects come from `GET /api/v1/library/rejects`
(ADR 0090); a run is undone by `POST /api/v1/trash/restore` (ADR 0091). With `protect_originals`
on, a lock line replaces the entries and both endpoints answer 403 `protected`. Rejects that exist
only in an XMP sidecar are not part of it, and the scope step says so. Immich is not part of it.

## Acceptance criteria

### DELETE-005.1 – The progress card names the rejects and offers the delete

- **Given** the *Library* screen shows a level whose 4 folders hold 812 rejected photos
- **When** the card renders
- **Then** it shows `812 rejected photos · about 31.4 GB in 4 folders` and a *Delete rejected…*
  button, the size estimated per folder from its bytes per photo (the summary shows the exact
  size); with no rejected photo in the level it shows `No rejected photos here.` and no button

### DELETE-005.2 – A folder row's menu deletes the folder's rejects

- **Given** a folder row with 96 rejected photos, one with none and a read-only one
- **When** the user opens each row's ⋯ menu
- **Then** the first offers *Delete 96 rejected…*, which opens the flow with *Only <folder>*
  chosen; the menu of the row without rejects and of the read-only row has no such entry

### DELETE-005.3 – Protected originals show a lock line instead

- **Given** the admin turned on `protect_originals`
- **When** the *Library* screen renders and a row's ⋯ menu opens
- **Then** the card shows `Your admin protects the originals: honeycomb does not delete or move
  photos here. Flags still save.` instead of the button, and no menu offers the delete

### DELETE-005.4 – The rejects listing returns the rejected pictures of the scope

- **Given** a root with rejected, picked and undecided pictures in a folder and its subfolder, a
  rejected pair with an XMP sidecar, and a picture whose JPEG is rejected but whose RAW is not
- **When** `GET /api/v1/library/rejects` runs for the folder with and without `subfolders=1`
- **Then** it returns only the folders of the scope that hold a rejected picture, each picture with
  its members and its sidecars as `{fileId, name, size, etag}`; the picked, undecided and half
  rejected pictures are not in it

### DELETE-005.5 – The listing classifies shared, read-only and done folders

- **Given** a folder the user shares with someone, a folder below a shared one, a folder holding a
  shared file, a read-only folder and a folder marked done, each with a rejected picture
- **When** the listing runs for the whole root
- **Then** each folder is in it with `shared`, `writable` and `done` saying so, and the others say
  `false`, `true` and `false`

### DELETE-005.6 – The listing checks its root and caps its size

- **Given** a root on another user's storage, an unknown path, a `folder` outside the root, and a
  root with more rejected pictures than the cap
- **When** the listing runs
- **Then** the first three answer 400 `bad-path`, and the last returns pictures up to the cap and
  `truncated: true`

### DELETE-005.7 – The scope step counts and filters

- **Given** a level with rejects in a shared folder, a read-only folder and a folder not marked done
- **When** the user opens *Delete rejected…*
- **Then** the scope step offers the level and *Whole library* with their counts, *Include folders
  shared by you* is off and warns that the people it is shared with lose the photos too, *Only
  folders marked done* is off and shows how many stay with it on, the read-only folder is named as
  skipped, and a note says that rejects saved only in XMP sidecars are not included

### DELETE-005.8 – The reject review rescues single pictures

- **Given** the reject review of 3 folders
- **When** the user taps a picture, then taps it again, then taps another
- **Then** the first tap saves the picture's members as unflagged and shows it *Rescued*, the
  second saves them rejected again, and *Continue: delete N* counts without the rescued one

### DELETE-005.9 – The summary says what moves and what stays

- **Given** 3 folders with 10 rejected pictures: 6 pairs, 4 singles and 5 XMP sidecars, of 120 MB,
  and a shared folder left out
- **When** the user continues from the review
- **Then** the summary shows `10` photos, `21` files and `120 MB` *freed later*, `6 pairs (JPEG +
  RAW) · 4 singles · 5 XMP sidecars`, the folder list, `Not touched:` with the shared folder, and
  the trash retention and backup note; *Cancel* has the focus

### DELETE-005.10 – Enter never deletes, a large delete is typed

- **Given** the summary of the whole library, or of more than 1,000 photos
- **When** the user presses Enter, then types `delete` into the confirmation field
- **Then** Enter moves nothing, *Move N files to trash* stays disabled until the field says
  `delete`, and a smaller delete of one folder needs no typing

### DELETE-005.11 – The run moves whole pictures in chunks with `expect: rejected`

- **Given** a confirmed delete of 2 folders
- **When** the run starts
- **Then** every trash request carries `expect: rejected` and whole pictures, within the chunk
  limits of ADR 0029, and the progress shows `Moving to the trash bin` and `N of M photos`

### DELETE-005.12 – Stop ends after the running chunk

- **Given** a running delete with chunks left
- **When** the user presses *Stop*
- **Then** no further chunk is sent, what moved stays in the trash bin, and the result says
  `Stopped.` with the count of rejected photos not moved

### DELETE-005.13 – Rescued or changed meanwhile is skipped and counted

- **Given** a picture rescued on another device after the listing, and a file changed since
- **When** the run reaches them
- **Then** they stay in place and the result says how many photos stayed

### DELETE-005.14 – No trash bin or too large asks before deleting for good

- **Given** a file the trash bin would not keep
- **When** the run reports it
- **Then** the permanent warning of DELETE-002 names it, with *Cancel* focused, and only a confirm
  deletes it for good

### DELETE-005.15 – The result ends the run and offers Restore

- **Given** a run that moved 10 photos
- **When** it ends
- **Then** the dialog says `Rejected photos deleted` (or `Deleted with problems` with the failed
  files named), offers *Restore 10* and *Close*, and the toast says `Moved 10 photos · 120 MB to the
  Nextcloud trash bin` with *Restore*

### DELETE-005.16 – Restore brings the pictures back with their decision

- **Given** pictures this user moved to the trash bin, their original folders still there and free
- **When** `POST /api/v1/trash/restore` runs with them
- **Then** every file is back at its original path, answers `restored`, and the members are
  rejected again

### DELETE-005.17 – Restore refuses what it cannot bring back whole

- **Given** a picture with one file no longer in the trash bin, one whose original path is taken,
  one whose folder is gone, one whose folder the user may not write, and another user's file id
- **When** the restore runs
- **Then** they answer `notInTrash`, `conflict`, `folderGone`, `notPermitted` and `notInTrash`, the
  other files of each such picture answer `skipped` and stay in the trash bin

### DELETE-005.18 – Restore checks the request and the switches

- **Given** a request over 500 files, a repeated file id, `files_trashbin` turned off, and
  `protect_originals` on
- **When** the restore runs
- **Then** it answers 400 `too-many`, 400 `duplicate`, 409 `trash-bin-disabled` and 403 `protected`

### DELETE-005.19 – Restore in the result dialog

- **Given** the result of a run that moved 10 photos
- **When** the user presses *Restore 10*
- **Then** the files come back, the toast says `Restored 10 photos from the trash bin; they are
  rejected again`, and photos that could not come back are named with the reason

### DELETE-005.20 – Every review tile shows its photo

- **Given** the reject review of rejects in 2 folders, on a phone
- **When** the review opens
- **Then** every tile loads the grid's small preview tier of its own picture

### DELETE-005.21 – The listing reads only the folders with a rejected file

- **Given** a library of 1,000 folders where 10 hold a rejected picture, opened on a phone
  (390x844) or a desktop
- **When** *Delete rejected…* lists the whole library
- **Then** the server finds the folders holding a rejected file in one query and reads the files of
  those folders only, so the listing scales with the folders with rejects, not with the library
  (100,000 files: 0.84 s before, 0.11 s after, SQLite), and the review shows the rejects of every
  folder

### DELETE-005.22 – A listing that runs out of time says so and offers Try again

- **Given** the rejects listing does not answer within 30 s
- **When** the dialog waits for it
- **Then** it shows `Could not list the rejected photos.` with *Try again*, which lists again

## History

- 2026-12-08: written for the owner's approval of the design study, variant A.
- 2026-12-08: the result says *Close*, not *Done*: the glossary keeps *Done* for leaving a mode.
- 2026-12-08: DELETE-005.20: the review tiles ask for a preview tier the image endpoint serves.
- 2026-12-08: the listing reads only folders with a rejected file (DELETE-005.21), and its timeout
  is a criterion (DELETE-005.22); found in the 0.8.0 release acceptance on a phone.

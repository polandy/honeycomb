# SELFOLDERS-006 – Step 3: move the selection-only photos, the result and the folder states

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (screen 7, *Result and the way
  back*, the decisions on selection-only photos and empty folders); ADR 0104
- Depends on: SELFOLDERS-003, SELFOLDERS-004, SELFOLDERS-005, MOVE-002, LISTING-003, DELETE-001

## Purpose

Photos that exist only in a selection folder are never trashed. Once they carry their tag the user
may move them next to the trip's other photos; this step is optional and never on by default. A
selection folder that ends up empty stays until the user removes it.

## Behaviour

- **The result card** after step 2 (screen 7): "Resolved 23 folders", "Tagged 2,010 photos · moved
  969 copies to trash · 1,041 stayed", a note "585 photos exist only in selection folders. They are
  tagged and safe where they are. Move them next to the trip's other photos?" with *Move into trip
  folders…*, and the links *Remove these tags*, *Show what stayed* (the list filtered to the classes
  that stayed) and *Scan again*. It stands between the list and the footer. For folders that had
  nothing to trash it adds "No copies to trash in this folder." ("No copies to trash in 3 folders.")
  with what stays and why ("Stay in place: 216 edited exports, …").
- **Selection-only photos** are the *No original* copies (marked *Not a copy* included) of the
  ticked folders, not excluded, whose tag step 1 wrote or found. *Move into trip folders…* is
  offered only once their folder is done with step 2, and is never preselected.
- **The trip folder** of a selection folder is the deepest folder that holds all of its matched
  originals; with no matched original there is none, and the sheet asks for one through the folder
  picker (LISTING-003).
- **Confirm.** A bottom sheet on a phone, a dialog elsewhere: "Move 585 photos into their trip
  folders?", one line per selection folder with its count and target ("96 into Trips/2009 Asia"),
  and *Choose another folder…* per line; *Cancel* and the primary *Move 585 photos*.
- **The run** calls the move endpoint as it is (`POST /api/v1/move`, MOVE-002) in chunks, each photo
  with its sidecars, as the client job *Moving photos* (F2, *Stop*). A name already taken in the
  target is not replaced: that photo stays and is reported *name taken*. Ends: done: toast "Moved
  585 photos into their trip folders" with *Undo*, which moves them back the same way (design
  concept §5.6); partial: an error toast that stays with *Details* and *Try again*; stopped:
  "Stopped: moved 200 of 585 photos".
- **Folder states,** on each folder row:
  - "Not scanned" before a scan covered it;
  - none, while it has copies waiting for a step;
  - **Resolved:** after step 2 ended for it: "Resolved 2026-12-14 · 3 left in folder" (the photo
    files still in it); it can be scanned again;
  - **Nothing to trash:** step 1 ended for it (SELFOLDERS-005 *Unlocking*) and leaves step 2 no
    copy, as all its photos are edited, DNG only, without an original, excluded or held back: "No
    copies to trash in this folder · 3 left in folder". It is done with step 2 like a resolved one;
  - **Empty:** a folder done with step 2 with no file or folder left in it, hidden ones included,
    shows *Remove empty folder…*. Never automatic.
- **Remove empty folder…** opens a confirm "Move the empty folder selektion-trip-a-2010 to trash?"
  with *Cancel* in focus and the red *Move folder to trash*. `POST
  /apps/honeycomb/api/v1/selection-folders/folders/{id}/trash` checks right before that the folder
  is the user's, was scanned, holds nothing (hidden files included), and that the trash bin keeps it
  (ADR 0030); then moves it to the trash bin. What a Team folder's advanced permissions deny the user
  counts too: the check also asks the file cache, so nothing goes that the user cannot see. A folder
  that is not empty answers `409 notEmpty`;
  `protect_originals` answers `403 protected`; both touch nothing. Done: toast "Moved the folder to
  trash" with *Open trash bin*.

- **How the page knows the states.** From the log's open entries of all runs (ADR 0130). *Resolved*
  is a folder with a `trashed` entry recorded after its last entry of step 1, or with an earlier one
  and no copy left for step 2; its date is the latest such entry, and the photos left are those the
  scan still lists in it. New copies tagged after step 2 make it wait again. Duplicates releases a
  folder by a `trashed` entry of any run (DUPLICATES-006), not by *Nothing to trash*, and only while
  no matched copy in it waits, whatever the log says (SELFOLDERS-001.14): a *Resolved* folder with
  an edited copy left stays locked there until the copy is excluded. `GET
  /apps/honeycomb/api/v1/selection-folders/folders/empty` answers `{folderIds}`: the scanned folders
  the scan lists no copy in and whose folder holds nothing, hidden files included. The page reads it
  with the scan and after each scan.
- **The trip folder** is taken from the paths of the originals any tag run tagged for the
  folder (`originals` of `scans/latest`, SELFOLDERS-002), which outlive the trashed copies, and from
  the originals of the copies the scan still lists. The user's choice wins over both.
- **The folder endpoint** answers `404 folder-not-found` for a folder that is not a scanned
  selection folder of the user or is gone, `409 trash-bin-disabled` when the trash bin would not
  keep it, and `409` with the failure (`notPermitted`, `locked`, `failed`) when the move failed;
  the folder stays. A moved folder leaves the scan's folder list; the log stays. The re-check
  reads the folder right before and never trusts the page.
- **Before a move** the page scans the folders again, because step 1 wrote the sidecars after the
  scan read them, and sends the etags of that scan; the move endpoint answers `changed` for a
  stale one.
- **A scan stopped before a move** ends the step: nothing moves, and the footer shows the stopped
  scan.
- **After a move or Undo** the page scans the folders again, because the server does not know a
  photo moved, so the scan would list it in the selection folder and offer it again.
- **A partial move** lists each photo that stayed under *Details* in the footer with its reason
  (*name taken*, *could not be moved*, *it was not sent*); *Try again* sends those photos again.

## Acceptance criteria

### SELFOLDERS-006.1 – The result card

- **Given** a finished step 2 over 23 folders
- **Then** the card reads "Resolved 23 folders", the tagged, trashed and stayed counts, the note on
  the selection-only photos with *Move into trip folders…*, and the links *Remove these tags*, *Show
  what stayed* and *Scan again*

### SELFOLDERS-006.2 – The move is offered only after step 2 and never by default

- **Given** a folder with selection-only photos before step 2 ended for it
- **Then** no move is offered for it; after step 2 it is offered, and nothing moves until the user
  confirms

### SELFOLDERS-006.3 – The trip folder

- **Given** a selection folder whose originals lie in `Trips/2009 Asia/01-city-a` and `Trips/2009
  Asia/06-city-f`, and another without any matched original
- **Then** the first's target is `Trips/2009 Asia`; the second's line asks to choose a folder and
  its move waits for that choice

### SELFOLDERS-006.4 – The move and its Undo

- **Given** a confirmed move of 96 photos with sidecars into `Trips/2009 Asia`
- **Then** the photos and their sidecars are in the target, the toast reads "Moved 96 photos into
  their trip folders" with *Undo*, and *Undo* puts them back into the selection folder

### SELFOLDERS-006.5 – A taken name is not replaced

- **Given** a selection-only photo whose name exists in the target
- **Then** it stays in its selection folder, the run ends partial with *Details* naming it *name
  taken*, and no file in the target changes

### SELFOLDERS-006.6 – Resolved

- **Given** a folder after step 2 with 3 photo files left
- **Then** its row reads "Resolved <date> · 3 left in folder" and *Scan again* covers it again

### SELFOLDERS-006.7 – Remove empty folder only when really empty

- **Given** a resolved folder with no file left, another whose only file is `.nomedia`, and one that
  holds only a subfolder advanced permissions deny the user
- **Then** the first offers *Remove empty folder…*, the others do not

### SELFOLDERS-006.8 – Removing an empty folder

- **Given** an empty resolved folder
- **When** the user confirms *Move folder to trash*
- **Then** the folder is in the trash bin and the toast offers *Open trash bin*; a file added to it
  after the page loaded makes the endpoint answer `409 notEmpty` and the folder stays,
  as does one that holds only what the user may not see; a file cache that cannot be read answers
  `404` and moves nothing

### SELFOLDERS-006.9 – Protected originals

- **Given** `protect_originals` on
- **Then** neither the move nor *Remove empty folder…* is offered, and the folder endpoint answers
  `403 protected`

### SELFOLDERS-006.10 – A folder with nothing to trash reaches step 3

- **Given** a folder whose photos are all edited, DNG only or without an original
- **When** step 1 ended for it
- **Then** its row reads "No copies to trash in this folder · … left in folder", and the result card
  says what stays and why and offers *Move into trip folders…*; a folder with a copy still waiting
  for step 2 does not

### SELFOLDERS-006.11 – A stopped scan moves nothing

- **Given** a confirmed move whose scan is still running
- **When** the user presses *Stop*
- **Then** no photo moves, and the footer reads "Scan stopped"

## Out of scope

- Moving *Edited* or *DNG only* copies.
- Removing an empty folder without a confirm, or removing a folder that is not empty.

## History

| Date | Change |
|---|---|
| 2026-12-14 | Written from the approved mockup and the owner decisions of 2026-12-14 |
| 2026-12-14 | Built in phase P4: the states derived from the log, the folders endpoint, the trip folder from the tagged originals, the scan after a move |
| 2026-12-26 | What advanced permissions deny the user counts when a folder is checked for being empty (.7, .8) |
| 2026-12-26 | A folder with nothing to trash is done with step 2 (SELFOLDERS-006.10); the states, the trip folder and the release on *Duplicates* come from all runs; a scan stopped before a move moves nothing (SELFOLDERS-006.11) |

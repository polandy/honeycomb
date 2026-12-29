# DECISIONS-002 – Resume position

- Status: implemented
- Area: decisions
- Origin: `docs/dev/plan.md` M2.4, Culling workflow item 6, Multiple folders item 8; ADR 0012
- Depends on: DECISIONS-001

## Purpose

The last position per folder set and user is kept on the server, so a cull stopped on one device
continues on another, and *Recent* can list the last folder sets with their progress.

## Behaviour

- `PUT /apps/honeycomb/api/v1/positions` stores `folderSet` (`paths`, `subfolders`), `fileId`,
  `decided` and `total`; the answer repeats it with `updatedAt` (Unix seconds).
  `GET /apps/honeycomb/api/v1/positions` lists the user's positions, newest first.
- A folder set is its sorted paths and the subfolders switch: the same paths in another order are
  the same set, without subfolders another one. The root folder is the path `""`. With
  subfolders, a ticked folder inside another ticked folder adds nothing, so it does not count
  (ADR 0034): `/Trip` and `/Trip/Day 2` with subfolders is the same set as `/Trip` with
  subfolders. The stored `paths` keep every tick, so switching subfolders off loses none.
  Positions stored under the older key, which counted every tick, take the new key when the
  list is read; when two of them become one set, the newer position stays.
- With subfolders, a folder set may name `excluded` folders it leaves out (LISTING-003.21,
  ADR 0035). The key names them after the paths only when they leave something out: one with no
  ticked folder above it, one inside another excluded folder, one ticked itself and any without
  subfolders do not count. A tick inside an excluded folder counts again. A position stored
  without `excluded` keeps its key and shape; *Recent* lists a set without its excluded folders.
- Only the 20 most recent positions per user are kept; each user's positions are their own.
  Deleting a user removes their positions. A position whose picture is deleted for good stays,
  so *Recent* still lists its folder set.
- `400` for a malformed position, `401` without a user.
- While culling, the client saves the picture the loupe shows, named by its rendered member (a
  RAW alone by itself), with the progress of the cull; it saves again when the progress changes.
  Nothing is saved before the loupe has shown a picture of the open cull. One save is sent at a
  time; of the saves that waited, only the latest is sent.
- Opening a folder set whose position names a picture still in it shows the toast *Continue where
  you left off* with *Resume*, and the More menu shows *Resume at <name>*. Either opens the loupe
  at that picture, at the first undecided picture of the view when filters hide it, or at the
  first picture of the view. Once the loupe has shown a picture, the toast is no longer offered.
  The toast closes when the user opens a photo, decides or scrolls the grid; a scroll the grid
  makes itself, such as keeping the focused tile in view, leaves it.
- A failed read or save is logged; the cull goes on without the offer.
- **One decided count per folder set: the toolbar's.** Every surface that names a folder set's
  progress (*Recent* in the navigation, the folder picker, *Continue* on *Folders*) shows the count
  of the grid toolbar of its cull (GRID-002): a photo is decided when it is picked or rejected, in a
  done series, or an unflagged photo of a done folder but its *n new* (FOLDERS-006.19), over the
  pictures as the user's pairing pairs them. The open folder set shows its toolbar's live count,
  also while that count is not final. A folder set that is not open shows its stored `decided` and
  `total`, which the client saved from that toolbar. The folder rows of *Folders* are no source:
  the server tallies them with the default pairing and per folder, so they can name another count
  than the toolbar (0.18.0 acceptance: 101 of 864 against 0 of 864).
- **No decided number before it is final** (DECISIONS-002.26). While the open cull's sidecars or
  the first read of the folder rows are out, every place that names the open folder set's count
  (the toolbar, *Recent*, the picker, *Continue*) shows an empty placeholder as wide as the count
  can become, and the progress bar is hidden but keeps its room; the loupe's mode label names no
  count and its end card holds the same placeholder. When the folder rows could not be read, the
  places show the photos alone ("867 photos"), as which folders are done is unknown. A stored count
  of another folder set is always shown. A cache row that states the picture's decision makes it
  final, also a row of an older reader whose sidecar is read again for its edit (XMP-006.15).
- The open cull saves its count once it is final: its sidecars and the first read of the folder
  rows are in, so a stored count never misses the done folders. It saves when the loupe has shown a
  picture (DECISIONS-002.10), and, for a folder set with a stored position, whenever its final count
  differs from the stored one, so a decision or undo in the grid reaches *Recent* without the loupe;
  that save keeps the stored picture. It does so also when the stored picture is no longer in the
  folder set, such as a photo deleted since, and when the set opened from *Recent* therefore
  could not open the loupe there: the stored count is kept in step even though nothing is offered
  (0.19.0 acceptance: a position stored before the upgrade kept 101 of 864 and 4 of 8 on every
  surface, since its picture was gone and only a found picture kept the count in step). A count
  that changes shows at once in every list that names it, without the list opening again.
- While the count cannot be known, the folder rows not readable, the cull saves no count of its
  own (DECISIONS-002.27): a loupe save carries the count stored last with the picture shown, and
  a folder set without a stored position is not saved until the count is final.
- The positions and the folder rows are read again, the cull's decisions written first, when the
  picker opens and when the page shows again after another tab or device was used, so a count
  decided elsewhere reaches *Recent*.
- *Recent* in the app navigation and the folder picker lists the stored positions, newest first,
  each folder set by its name ("Trip", "Trip + subfolders", "3 folders") with
  "x of y photos decided"; the open folder set is marked and shows the progress of its cull. A
  position the cull saves moves
  its folder set to the top without reading the list again. Tapping a folder set lists it and
  opens the loupe at its position, without the toast; tapping the open one resumes it in place.
  A folder set that cannot be listed, or whose listing does not answer within 30 s, is reported
  by a message with *Try again* and the cull stays as it is.
- **Browse (ADR 0092).** Looking at a folder in *Browse* stores no resume position and adds
  nothing to *Recent*; it has its own Browse position (BROWSE-004). A position stored by an earlier
  cull stays as it is while looking; a decision in *Browse* saves its new count with the stored
  picture (DECISIONS-002.24). Switching that folder to *Cull* stores its resume position from then
  on: at the picture the loupe shows, else, for a folder set without a stored position, with the
  first decision in the grid, also one that leaves the decided count as it is (a rating), at the
  focused photo. With a stored position a grid decision keeps its picture, as in any cull
  (DECISIONS-002.10).
  A large subtree opened by section (BROWSE-005) keeps its stored count until the loupe shows a
  photo in *Cull*, as its photos are still being listed.

## Acceptance criteria

### DECISIONS-002.1 – Save and list

- **Given** a user
- **When** they save a position
- **Then** the answer repeats it with the time of saving, and the list holds it

### DECISIONS-002.2 – One position per folder set

- **Given** a saved position
- **When** the same paths are saved in another order
- **Then** the position is replaced; the same paths without subfolders are another folder set

### DECISIONS-002.3 – The 20 most recent, newest first

- **Given** more than 20 saved folder sets
- **When** the user lists positions
- **Then** the 20 most recent come back, newest first, the latest of the same second first

### DECISIONS-002.4 – Each user apart

- **Given** a position saved by one user
- **When** another user lists positions
- **Then** they see none of it

### DECISIONS-002.5 – A malformed position

- **Given** no paths, a path that is not text or holds `..` or NUL, too many paths, a missing
  switch, a file id below 1 or `decided` outside 0 to `total`
- **When** it is saved
- **Then** the answer is `400` and nothing is stored

### DECISIONS-002.6 – Without a user

- **Given** no logged-in user
- **When** a position is read or saved
- **Then** the answer is `401`

### DECISIONS-002.7 – The client saves and offers the position

- **Given** a cull on one device
- **When** the user moves through it and later opens the same folder set on another device
- **Then** the position was saved and the toolbar offers *Resume* to continue there

### DECISIONS-002.8 – Recent

- **Given** saved positions
- **When** the user opens the navigation
- **Then** *Recent* lists the last folder sets with their progress and opens one at its position; the
  open set shows its toolbar's count, and no position is saved while the sidecars or the folder
  rows are still being read (DECISIONS-002.24)

### DECISIONS-002.9 – A picture hidden by the filters

- **Given** a stored position whose picture the filters hide
- **When** the user resumes
- **Then** the loupe opens at the first undecided picture of the view, or at its first picture

### DECISIONS-002.10 – Nothing to offer

- **Given** no position for the folder set, or one whose picture is no longer in it
- **When** the folder set opens
- **Then** nothing is offered, and nothing is saved until the loupe shows a picture; a folder set
  with a stored position saves its changed count with the stored picture, also when that picture
  is no longer in it (DECISIONS-002.24)

### DECISIONS-002.11 – A failed read or save

- **Given** a server that cannot read or save positions
- **When** the folder set opens or the loupe pages
- **Then** the failure is logged and the cull goes on without the offer

### DECISIONS-002.12 – The navigation gets out of the way

- **Given** a narrow screen, where the navigation covers the photos
- **When** the user taps a recent folder set, *Folder* or *Settings*
- **Then** the navigation closes; on a wide screen it stays open

### DECISIONS-002.13 – A deleted user

- **Given** a user with stored positions
- **When** the user is deleted
- **Then** their positions are gone, and a new user of the same name lists none

### DECISIONS-002.14 – The offer gets out of the way

- **Given** the toolbar button *Resume* (*Continue where you left off*)
- **When** the user opens a photo, decides or scrolls the grid, or presses the button
- **Then** the button goes; *Resume* in the More menu stays
- **And** the offer is never a toast, so it cannot cover a dialog or a control

### DECISIONS-002.15 – A ticked folder inside another

- **Given** a saved position of a folder set with subfolders
- **When** the same set is saved with a folder below one of its folders ticked as well, or the
  list holds positions stored under the older key that become one set
- **Then** it is one folder set with one position, the newest, under *Recent*; without
  subfolders the extra folder makes another set, and the saved paths keep every tick

### DECISIONS-002.16 – Excluded folders

- **Given** a saved position of a folder set with subfolders and an excluded folder, and one
  stored before folder sets had exclusions
- **When** the list is read, the same set is saved with its exclusions in another order or with
  exclusions that leave nothing out, or a *Recent* set with exclusions is opened
- **Then** both positions keep their key; the same set is one position; malformed `excluded` is
  a `400`; opening lists each ticked folder without the excluded folders below it

### DECISIONS-002.17 – A browser reload keeps the folder and the picture

- **Given** an open cull, with or without the loupe open
- **When** the user reloads the browser page
- **Then** the same folder set is listed again and opened, and with the loupe open it opens at the
  same picture; the address carries the folder set and the loupe's picture, and a closed cull
  leaves it empty; an address that names no valid folder set, or a folder set that cannot be
  listed, opens the app as usual
- The address carries a format version (`v`, now 1); an address without a version or with another
  one is ignored like a malformed one, never an error, so a later format change cannot break an
  old link

### DECISIONS-002.18 – Reload folder

- **Given** a move or delete that failed or skipped pictures because the folder changed since it
  was listed
- **When** the user presses *Reload folder* on the message
- **Then** the open folder set is listed again and opened, the loupe at the same picture when one
  was open and the picture is still there; a failed listing keeps the open cull

### DECISIONS-002.19 – A folder set that cannot be listed

- **Given** a folder set opened from *Recent*, by a browser reload or by *Reload folder*
- **When** its listing fails, or does not answer within 30 s and is aborted (ADR 0029)
- **Then** the open cull stays, a message that stays until closed says *Could not open {name}.*,
  after a timeout *Could not open {name}: the server did not answer within 30 s.*, and its
  *Try again* lists the folder set again and opens it

### DECISIONS-002.20 – An address pasted into the open page opens its cull

- **Given** the app page open, with the folders list, the picker or another folder set's cull
- **When** the address changes to one that names a valid folder set, e.g. a pasted link or the
  back button
- **Then** that folder set is listed and opened as on a reload (DECISIONS-002.17), at the named
  picture when one is named; with a save pending it asks first as XMP-008.23 does, and *Cancel*
  puts the open cull's address back; an address that names the open folder set, or a malformed
  one, opens nothing (for the view it names, DECISIONS-002.28)

### DECISIONS-002.21 – Browsing stores no resume position

- **Given** *Browse* on `Photos/2026/B`, never culled
- **When** the user steps through 20 photos
- **Then** no position is stored for `B` and *Recent* does not list it
- **And given** a folder an earlier cull left a position of, looking at it in *Browse* keeps that
  position; a decision there saves the new count with the stored picture

### DECISIONS-002.22 – Switching to Cull stores the resume position

- **Given** *Browse* on `Photos/2026/B`, never culled
- **When** the user switches to *Cull* and decides a photo
- **Then** the position of the folder set `B` is stored, at the photo the loupe shows or else the
  grid's focused one, and *Recent* lists it

### DECISIONS-002.23 – Deciding in the search results stores no resume position

- **Given** `Photos/2026/B` open with 3 of 10 photos decided, and the results of a search
- **When** the user rejects a result from another folder
- **Then** the open cull's progress stays at 3 of 10 and no position is stored for the results
  (SEARCH-005)

### DECISIONS-002.24 – One decided count across Recent, the picker, Continue and the toolbar

- **Given** a folder set `Trip` with a stored position saying 0 of 3 decided, and folder rows of
  the server that tally 2 of its photos decided that its toolbar does not count
- **When** *Recent*, the folder picker and *Continue* show it while another folder set is open
- **Then** each says 0 of 3, the stored count, not the rows' 2
- **And when** `Trip` is open and photos are decided in the grid and undone again, the toolbar,
  *Recent* and *Continue* say the same count at every step, and the final count is saved with the
  stored picture
- **And** a stored count the open toolbar does not share, such as 0 of 2 for a folder marked done
  since, is saved as the toolbar's once the count is final
- **And** for `2025 + subfolders` with a position stored before the upgrade saying 3 of 4 at a photo
  deleted since, a decision in the grid and going back to *Folders* leave *Recent*, *Continue* and
  the picker saying the toolbar's 1 of 4

### DECISIONS-002.25 – The counts are read again when they may have changed elsewhere

- **Given** the app open, with *Recent* listing folder sets
- **When** the page shows again after another tab, or the folder picker opens
- **Then** the positions and the folder rows are read again, the cull's decisions written first

### DECISIONS-002.26 – No decided number before it is final

- **Given** a folder set opened from *Recent* with its stored position, and folder rows that have
  not answered
- **Then** neither the toolbar nor *Recent* says a decided number, both hold a placeholder, and the
  page's root has no `data-settled` (APP-001.27)
- **And when** the rows answer, both say the final count and `data-settled` is there
- **And when** the rows cannot be read, both say the photos alone ("3 photos") and `data-settled`
  is there
- **And given** a picked photo whose cache row is of reader 3, both say the final count and
  `data-settled` is there while its sidecar is still read again for the edit

### DECISIONS-002.27 – No count replaces a stored one while it cannot be known

- **Given** `Trip` with a stored position saying 1 of 3 decided, open with folder rows that cannot
  be read
- **When** the loupe shows another picture
- **Then** that picture is saved with 1 of 3, also when the stored positions answer only after the
  loupe showed it
- **And** a decision in the grid saves nothing; once the rows are read, the final count is saved
- **And** a count the cull saved while final is the one kept afterwards
- **And** without a stored position, or when the positions cannot be read either, nothing is saved

### DECISIONS-002.28 – An address that switches the view of the open folder

- **Given** the grid or the loupe of `Photos/2026/B`, nothing covering it
- **When** the address changes to one of that folder set in the other view: from *Browse* to a
  `#cull=` address or a Browse address in the *Cull* view, or from *Cull* to a Browse address
  without it
- **Then** the page switches the view as `V` does, without listing the folder again, and in *Cull*
  paging in the loupe stores the position
- **And given** search results that cover the folder, **then** they make way for it first, at the
  photo the address names (BROWSE-006.5)

## Out of scope

The progress of the open cull (GRID-002).

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M2.4 (#42) |
| 2026-11-10 | The client saves and offers the position (DECISIONS-002.7, .9–.11) |
| 2026-11-10 | *Recent* in the navigation and the folder picker (DECISIONS-002.8) |
| 2026-11-10 | The navigation closes after a tap on a narrow screen (DECISIONS-002.12) |
| 2026-11-10 | Positions of a deleted user are removed (DECISIONS-002.13) |
| 2026-11-13 | The toast closes when the user opens a photo, decides or scrolls (DECISIONS-002.14) |
| 2026-11-16 | A ticked folder inside another with subfolders is the same set (DECISIONS-002.15, ADR 0034) |
| 2026-11-17 | Excluded folders in the folder set and its key (DECISIONS-002.16, ADR 0035) |
| 2026-11-20 | A browser reload keeps folder and picture; *Reload folder* on the stale-state messages (DECISIONS-002.17, .18) |
| 2026-11-21 | The address of a reload carries a format version; an unknown one is ignored (DECISIONS-002.17, #187 H7) |
| 2026-11-21 | A listing that fails or does not answer within 30 s offers *Try again* (DECISIONS-002.19, E23/U7) |
| 2026-12-03 | The offer is a toolbar button instead of a toast (DECISIONS-002.7, .14, review U1) |
| 2026-12-08 | An address pasted into the open page opens its cull (DECISIONS-002.20, #259) |
| 2026-12-29 | An address naming the open folder set switches to the view it names (DECISIONS-002.28) |
| 2026-12-08 | *Browse* stores no resume position (DECISIONS-002.21–.22, ADR 0092) |
| 2026-12-09 | Deciding in the search results stores no resume position (DECISIONS-002.23, SEARCH-005) |
| 2026-12-18 | One decided count per folder set: the folder rows' tally on every surface, no save before the rows are read, both read again when the page shows (DECISIONS-002.24, .25, #548) |
| 2026-12-19 | The toolbar's count on every surface: the folder rows' tally is no source; a grid decision saves the count of a stored position (DECISIONS-002.8, .10, .24, #579) |
| 2026-12-20 | A stored position whose picture is gone keeps its count in step too (DECISIONS-002.10, .24) |
| 2026-12-25 | No decided number before it is final (DECISIONS-002.26) |
| 2026-12-26 | A save while the count cannot be known keeps the stored count (DECISIONS-002.27) |
| 2026-12-26 | A cache row of an older reader that states the decision makes the count final (DECISIONS-002.26) |
| 2026-12-29 | Built: *Browse* stores no resume position, the switch to *Cull* does (DECISIONS-002.21, .22) |

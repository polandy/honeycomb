# BROWSE-004 – Browse position

- Status: implemented
- Area: browse
- Origin: ADR 0092; owner approval 2026-12-08
- Depends on: BROWSE-001, DECISIONS-002, LOUPE-003, APP-001

## Purpose

*Browse* in the navigation takes the person back to where they last looked, on any device,
without filling *Recent* with every folder they glanced at.

## Behaviour

- **One per user.** The Browse position is the folder last selected in *Browse* (library root and
  path), whether *Include subfolders* was on, and the photo last focused there. There is one per
  user, stored on the server in the view state (LOUPE-003, key `browse_position`: `path`,
  `subfolders`, `fileId`), not per device. The folder's path names its library root.
- **Written.** It is written while the *Browse* view shows a folder set of one folder without
  excluded subfolders: when a folder opens, 2 s after the focused photo last
  changed, and at once when the page hides. A write that fails is retried with the next one and
  never shown; it is not a decision and never asks before leaving.
- **Reopened.** The navigation entry *Browse*, pressed where no folder set is open (in a folder it
  switches the view in place, BROWSE-002), opens the Browse position's folder in the *Browse*
  view with its photo focused and in view. When the photo is gone it focuses the folder's first
  photo; when the folder is gone it opens the first folder of the tree and the toast reads "The
  last folder is no longer there". Without a Browse position it opens the first folder of the
  tree; without a library root it shows the library setup (FOLDERS-007).
- **While a scan runs.** A folder is gone only once no scan can still add it. A scan that *Folders*
  shows is waited for as a whole. During the quiet one of a re-read (the page shows again, the
  folder picker, a delete) a folder the tree already holds opens as usual, and one it does not hold
  yet opens as soon as the scan adds it. Only when the scan has ended without it does the fallback
  above apply. A folder chosen during either wait, also one from *Folders* or *Recent*
  that is still opening, stays, and the wait opens nothing. Resuming the folder set that is
  already open, from *Folders* or *Recent*, does not end the wait. Leaving for *Folders* or
  another page
  without choosing a folder does not end the wait.
- **Leading slash.** The path of a Browse position always starts with one `/` and has no empty
  segment: `Photos//2025` and `Photos/2025` both read `/Photos/2025`. The rule holds where a path
  enters: the paths of a `#cull=` address, the server when it stores `browse_position`, and the
  reading of a stored value, so a position stored without it still opens its folder.
- **Apart from culls.** The Browse position is not a resume position (DECISIONS-002): it is not
  listed in *Recent*, not offered by *Continue*, and does not change any folder set's stored
  position. Switching to *Cull* on a folder stores that folder set's resume position from then on
  as any cull does.

## Acceptance criteria

### BROWSE-004.1 – Browse reopens the last folder and photo

- **Given** the user looked at `IMG_0310` in `Photos/2026/B` in *Browse* and left the app
- **When** the user later presses *Browse* in the navigation from *Folders*, on another device
- **Then** *Browse* opens `Photos/2026/B` with `IMG_0310` focused and in view

### BROWSE-004.2 – The position is not in Recent

- **Given** the user browsed `Photos/2026/B` and never culled it
- **When** the navigation renders
- **Then** *Recent* does not list `B`, and *Folders* offers no *Continue* for it

### BROWSE-004.3 – A gone photo falls back to the folder's first

- **Given** a Browse position on `IMG_0310`, which was deleted since
- **When** the user presses *Browse*
- **Then** the folder opens with its first photo focused

### BROWSE-004.4 – A gone folder falls back to the tree's first

- **Given** a Browse position on `Photos/2026/B`, which was deleted since
- **When** the user presses *Browse*
- **Then** the first folder of the tree opens and the toast reads "The last folder is no longer
  there"

### BROWSE-004.5 – No position opens the first folder

- **Given** a user who never opened *Browse*, with one library root
- **When** the user presses *Browse*
- **Then** the first folder of the tree opens in *Browse*

### BROWSE-004.6 – The focus is written after 2 s of rest

- **Given** *Browse* on `B` with `IMG_0300` focused
- **When** the user steps to `IMG_0305` and then rests for 2 s
- **Then** one view state write carries `browse_position` with `IMG_0305`, and none is sent for
  the photos stepped over

### BROWSE-004.7 – A failed write stays silent

- **Given** the view state endpoint answers 500
- **When** the Browse position is written
- **Then** no toast or dialog shows, the failure is logged, and the next write sends the then
  current position

### BROWSE-004.8 – A step writes no photo of the folder it left

- **Given** the loupe shows a photo of folder `A`
- **When** the user steps to folder `B`
- **Then** no `browse_position` write for `B` carries a file id of `A`; it carries none until a
  photo of `B` is focused

### BROWSE-004.9 – A path without a leading slash opens its folder

- **Given** a `#cull=` address names `Photos/2025`, or the view state is put with the Browse
  position `Photos/2025`, both without a leading slash
- **When** the page reloads and the user presses *Browse*
- **Then** *Browse* opens `/Photos/2025`, and the server stores the path as `/Photos/2025`

### BROWSE-004.10 – A folder a running scan has not reached is not gone

- **Given** a Browse position on `Photos/2026/B`, and a scan that has not reached `B`
- **When** the user presses *Browse*
- **Then** no other folder opens and no toast shows while the scan can still add `B`; `B` opens
  once it is there, and a scan that ends without it falls back as in BROWSE-004.4

## Out of scope

- The resume position of a folder set: DECISIONS-002.
- The address of the open folder and photo: BROWSE-006.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | The stored shape, and written only in the *Browse* view. |
| 2026-12-09 | The path is normalised to one leading slash (BROWSE-004.9). |
| 2026-12-21 | Implemented; real-render e2e on phone and desktop for the reopened folder and photo and both fallbacks. |
| 2026-12-22 | In an open folder the entry *Browse* switches the view in place instead (BROWSE-002, honeycomb-603). |
| 2026-12-28 | A folder a running scan, also a quiet one, has not reached is not reported gone (.10, honeycomb-829). |

# MOVE-005 – Folder move and the job code

- Status: accepted
- Area: move
- Origin: owner request of 2026-11-28 (folder-level move, Rapid Photo Downloader's *Job Code*),
  ADR 0063
- Depends on: MOVE-001, MOVE-002, MOVE-003, MOVE-004, SETTINGS-001

## Purpose

Moves every picture of the open folder set at once, renamed by the name template, and lets the
template name the shoot with a *job code*: a short text the user types when the move starts, as
Rapid Photo Downloader's *Job Code* does.

## Behaviour

**Opening.** *Move all…* in the *Files* group of the toolbar's More menu, below *Move picks…*,
opens the move dialog (MOVE-004) for every picture of the open folder set, whatever the filter
shows; the item shows its count and is disabled at 0. Pictures are taken in view order, those
outside the view after them in listing order. *Move folder…* in a row's ⋯ menu on the *Folders*
screen opens the grid of that folder without its subfolders, from its start and with *Back to
folders*, and then the same dialog as *Move all*; it is disabled for a read-only folder.

**Job code.** The name template knows the token `{job}`, with `:lower` and `:upper` like the other
text tokens. The move dialog's *Destination* step always shows the *Job code* field
(MOVE-004.24), prefilled with the last job code used, the recent job codes as chips below it (a tap
puts one into the field), and a hint with the sanitised form the names will carry. The value is
sanitised like every token value (MOVE-001.11) and may hold at most 40 characters; the new names
render it live. When the patterns have no `{job}`, the hint says the code is not part of the names
and offers *Add {job} to the name*, which puts `_{job}` before the file pattern's final `.{ext}`.
When a pattern uses `{job}` and the sanitised value is empty, the field says "Enter a job code" once
it loses focus or *Next* or *Move* is pressed, and those send nothing (MOVE-004.30). The settings'
template preview renders `{job}` as `Job`. A move that moved a file with `{job}` in its template
stores its job code as typed first in the recent job codes (5 kept, the settings list
`moveJobCodes`).

**Sidecars, collisions, trash bin and undo** are those of every move: each sidecar moves with its
picture under its own form (MOVE-001.16, MOVE-001.17), conflicts offer *Add suffix* · *Skip* ·
*Replace* (MOVE-003), a replaced file goes to the Nextcloud trash bin or, after the permanent
replace warning, is deleted for good (ADR 0048), and *Undo* in the toast moves every moved file
back, over all requests of the move. Files that are not part of a picture stay in the source
folder, and the source folder stays, even when the move empties it.

**Big folders.** The move summary lists the first 200 pictures and *Show 200 more* below them,
which lists the next 200 (*Show N more* when fewer are left); counts, conflicts and *All
conflicts:* cover every picture, listed or not. The move goes out in the requests of ADR 0029,
the dialog counts the photos done of all (*12 of 340 photos*), and the toast's *Undo* sends every
moved file of every request back, in requests of its own.

## Acceptance criteria

### MOVE-005.1 – Move all opens the dialog for the whole folder set

- **Given** a cull of a folder set, with or without a filter
- **When** the user chooses *Move all* in the More menu
- **Then** the move dialog opens for every picture of the folder set, its title counting them

### MOVE-005.2 – Move all is disabled for an empty folder set

- **Given** a folder set without pictures
- **When** the More menu opens
- **Then** *Move all* shows 0 and is disabled

### MOVE-005.3 – The job code token is parsed

- **Given** a template with `{job}`, `{job:lower}` or `{job:upper}`
- **When** it is parsed
- **Then** it is accepted; `{job:N}` or another modifier is refused as a modifier problem at the
  token's `{`

### MOVE-005.4 – The job code renders sanitised and cased

- **Given** a template with `{job}` and a job code such as `Hochzeit Müller`
- **When** a picture renders
- **Then** every file of the picture shows `Hochzeit-Mueller`, case-changed by its modifier; the
  settings' template preview shows `Job`

### MOVE-005.5 – The job code field is always there

- **Given** patterns with or without `{job}`
- **When** the move dialog opens
- **Then** *Destination* shows the *Job code* field, prefilled with the last job code, with the
  recent job codes as chips and a hint with its sanitised form; without `{job}` the hint says the
  code is not in the names and *Add {job} to the name* puts `_{job}` before the file pattern's
  final `.{ext}`

### MOVE-005.6 – An empty job code blocks the move

- **Given** a pattern with `{job}` and a job code that is empty after sanitising
- **When** the dialog opens, then the user leaves the field or presses *Next*
- **Then** at first the dialog says nothing about it; after the field loses focus or *Next* is
  pressed the field says "Enter a job code", and *Next* stays on *Destination* and names it
  (MOVE-004.30); without `{job}` in the patterns an empty job code blocks nothing

### MOVE-005.7 – A job code is at most 40 characters

- **Given** the *Job code* field
- **When** the user types more than 40 characters
- **Then** the field keeps the first 40

### MOVE-005.8 – The used job code is remembered

- **Given** a confirmed move whose template uses `{job}`
- **When** the next move dialog opens
- **Then** its field holds that job code, and the recent job codes list it first, 5 kept

### MOVE-005.9 – The source folder and other files stay

- **Given** a folder with pictures and a file that belongs to no picture
- **When** *Move all* moves every picture
- **Then** the other file and the source folder stay

### MOVE-005.10 – A big folder's summary shows pages of 200

- **Given** a move of more than 200 pictures
- **When** the move summary shows
- **Then** it lists the first 200 pictures and *Show 200 more*, which lists the next 200 (*Show N
  more* for the fewer left), while its counts and *All conflicts:* cover every picture

### MOVE-005.11 – One undo for the whole move

- **Given** a move sent in several requests
- **When** the user chooses *Undo* in its toast
- **Then** every moved file of every request moves back

### MOVE-005.12 – Move folder on the Folders screen

- **Given** a rateable folder's row on the *Folders* screen
- **When** the user chooses *Move folder…* in its ⋯ menu
- **Then** the grid of `{paths: [path], subfolders: false}` opens at its start with *Back to
  folders*, and the move dialog opens on every picture of the folder, as *Move all* does; for a
  read-only folder *Move folder…* is disabled

### MOVE-005.13 – New folder above the inline tree

- **Given** *Destination* with a folder chosen as the target
- **When** the user taps *New folder*, types a name and presses `Enter` or taps *Create*
- **Then** the folder is created below the chosen folder, listed in the tree and chosen as the
  *Target* at once, so the breadcrumb and *New names* follow it; the name field closes

### MOVE-005.14 – New folder below the root, `Escape` cancels

- **Given** *Destination* with no folder chosen
- **When** the user taps *New folder*, then presses `Escape` in the name field, then taps it again
  and creates a folder
- **Then** the first time creates nothing, closes the field and leaves the dialog open; the second
  field says it creates *in the root* and the folder is created at the top level

### MOVE-005.15 – A bad name is told, not sent

- **Given** the name field
- **When** the name is empty, holds one of `/ \ : * ? " < > |` or a control character, is `.` or
  `..`, starts with `.`, starts or ends with whitespace (a no-break space included), or is longer
  than 255 characters
- **Then** a message under the field names the problem, *Create* is disabled and no request is sent

### MOVE-005.16 – A name taken, a missing parent, a read-only parent

- **Given** a name the server refuses
- **When** the folder already exists below the parent, the parent has vanished, or the user may not
  write to the parent
- **Then** the field stays open with the typed name and says *A folder with this name already
  exists here*, *The folder is gone; reload the list* or *You may not create folders here*, and
  nothing is chosen

### MOVE-005.17 – The create-folder endpoint

- **Given** `POST /api/v1/folders` with `{"parent": "/Photos", "name": "Wedding"}`
- **When** the user may write to `/Photos`
- **Then** it answers `201` with `{"folder": {"name": "Wedding", "path": "/Photos/Wedding"}}`; a
  vanished or foreign parent answers `404` `folder-not-found`, an unreadable one `403`
  `folder-not-readable`, a read-only one `403` `folder-not-writable`, an existing sibling `409`
  `folder-exists`, an invalid name `400` `request` with the reason `bad-value`

### MOVE-005.18 – New folder on a phone

- **Given** the move dialog as a bottom sheet at 390 px
- **When** the user taps *New folder*
- **Then** the button, the name field and *Create* and *Cancel* are at least 44 px high and the
  field is in view

## Out of scope

Moving a folder with its subfolders, a move into another storage
(MOVE-002.11), and moving files that are not part of a picture.

## History

| Date | Change |
|---|---|
| 2026-11-28 | Written with ADR 0063; built step by step (`TODO.md`). |
| 2026-11-28 | Step 2: .3–.8 built; the recent job codes as buttons below the field, stored in `moveJobCodes`. |
| 2026-11-28 | Step 3: .1, .2 and .9 built; *Move all…* stands below *Move picks…* in the More menu's *Files* group. |
| 2026-11-29 | Step 4: .10 and .11 built; the last page's button names the fewer left (*Show 51 more*). |
| 2026-11-29 | Step 5: .12 built; *Move folder…* in the row's ⋯ menu, without subfolders, from the grid's start. |
| 2026-11-30 | .5, .6 the job code step is always shown, with *Add {job} to the name*; required only with `{job}` (ADR 0064). |
| 2026-12-01 | .13–.18 *New folder* in the target folder picker (ADR 0065, #34). |
| 2026-12-04 | Review 2026-12-02 U6: .6 the error shows on blur or *Move*, not before any input |
| 2026-12-07 | .5, .6 the job code field stands in *Destination*; .13, .14, .18 *New folder* above the inline tree, no picker dialog (honeycomb-226) |

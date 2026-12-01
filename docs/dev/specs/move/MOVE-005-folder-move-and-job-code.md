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
text tokens. The move dialog always shows the *Job code* step (MOVE-004.24), prefilled with the
last job code used, the recent job codes as chips below it (a tap puts one into the field), and a
hint with the sanitised form the names will carry. The value is sanitised like every token value
(MOVE-001.11) and may hold at most 40 characters; the new names render it live. When the
template has no `{job}`, the hint says the code is not part of the names and offers *Add {job} to
the name*, which puts `_{job}` before the template's final `.{ext}`. When the template uses
`{job}` and the sanitised value is empty, the field says "Enter a job code", `{job}` shows red in
the template's example, and the confirm button is disabled. The settings' template preview
renders `{job}` as `Job`. A move that moved a file with `{job}` in its template stores its job code
as typed first in the recent job codes (5 kept, the settings list `moveJobCodes`).

**Sidecars, collisions, trash bin and undo** are those of every move: each sidecar moves with its
picture under its own form (MOVE-001.16, MOVE-001.17), conflicts offer *Add suffix* · *Skip* ·
*Replace* (MOVE-003), a replaced file goes to the Nextcloud trash bin or, after the permanent
replace warning, is deleted for good (ADR 0048), and *Undo* in the toast moves every moved file
back, over all requests of the move. Files that are not part of a picture stay in the source
folder, and the source folder stays, even when the move empties it.

**Big folders.** The move summary lists the first 200 pictures and *Show 200 more* below them,
which lists the next 200 (*Show N more* when fewer are left); counts, conflicts and *All
conflicts:* cover every picture, listed or not. The move goes out in the requests of ADR 0029,
the dialog counts the photos sent, and the toast's *Undo* sends every moved file of every request
back, in requests of its own.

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

- **Given** a template with or without `{job}`
- **When** the move dialog opens
- **Then** the *Job code* field is shown, prefilled with the last job code, with the recent job
  codes as chips and a hint with its sanitised form; without `{job}` the hint says the code is not
  in the names and *Add {job} to the name* puts `_{job}` before the final `.{ext}`

### MOVE-005.6 – An empty job code blocks the move

- **Given** a template with `{job}` and a job code that is empty after sanitising
- **When** the dialog shows it
- **Then** the confirm button is disabled, the field says "Enter a job code" and `{job}` shows red
  in the template's example; without `{job}` in the template an empty job code blocks nothing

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

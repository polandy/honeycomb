# MOVE-004 – Move dialog and move summary

- Status: implemented
- Area: move
- Origin: `docs/dev/plan.md` Moving pictures, M7.3, mockup move dialog (`dlgMove`)
- Depends on: MOVE-001, MOVE-002, MOVE-003, SETTINGS-001, KEYS-001

## Purpose

Lets the user move one picture, the selection or a filter result into another folder: choose the
target folder, the job code and the name template, check every picture's new name and each
conflict in the move summary, move, and undo the move from its toast.

## Behaviour

**Opening.** The move dialog opens on

| From | Pictures |
|---|---|
| *Move…* in the selection's action bar | the selected pictures |
| `M` in the grid | the selected pictures, else the focused tile's |
| the *Move this photo* icon in the loupe's title row, `M` in the loupe | the loupe's photo |
| *Move picks* in the toolbar's More menu | every picked picture of the cull |
| *Move filtered* in the More menu, shown instead while a filter is on | the pictures of the view |

Pictures are taken in view order. The More menu item shows its count and is disabled at 0. The
cull keys do nothing while the dialog is open.

**Layout.** The dialog title counts the photos. Four numbered steps follow in reading order: *1 To*,
*2 Job code*, *3 Name template*, *4 New names* (the move summary). From 1000 px wide the first three
stand in a left column of about 330 px and *New names* in a right column with its own scroll; below
that they stack. On a phone (up to 520 px) the dialog is a full-height bottom sheet whose chip rows
scroll sideways and whose buttons and chips are at least 44 px high.

**To.** Chips offer the favourite targets first, then the recent targets that are not favourites,
at most 9, numbered `1`–`9`; a chip or its key chooses that folder. *Browse…* opens the folder
picker for one folder. Once a target is chosen, the step names it and offers *☆ Add to favourites*
or *★ Favourite*, which adds or removes it from the favourite targets.

**Folder picker.** It lists folders with a radio mark per row; the chosen row is tinted and tagged
*Target*, photo counts stand muted at the right, and a folder of the open folder set keeps its
reason and cannot be chosen. A sticky footer shows the chosen folder's breadcrumb and "First photo
lands in *{path}*", the first picture's full new path. Its buttons are *Back*, *Cancel* and
"Choose *{folder}*"; a *New folder* button above the tree creates a folder (MOVE-005.13).

**Job code.** MOVE-005.

**Name template.** The step starts with the user's name template (SETTINGS-001.21) and offers the
presets as chips plus *Custom*, with a one-line example of the first photo's new name below.
*Custom* opens an editor: a monospace field, token chips that go in at the caret (never after the
final `.{ext}`), the caret line under a problem's column with the problem in words
(SETTINGS-001.18), and a preview of the first three photos with every file's new path. A switch
*Remember as my template for the next move*, on by default, makes a move that moved a file save
its template as the setting. An invalid template disables the confirm button.

**New names.** With a target, the client probes the target folders (MOVE-002) and plans the move
(MOVE-003); a job code or template change that changes the target folders probes again, and the
confirm button waits for that answer. The pictures are grouped by target subfolder in path order;
each group has a sticky header with its path, photo count and file count. A row per photo shows
its thumbnail, its base name with its files and size, an arrow, the new base name in monospace
with the job code's parts highlighted and a collision suffix in bold warning colour, its notes, and
a chevron that opens each file's old and new path. Filter chips *All*, *Conflicts* and *Not
moved* count their photos and narrow the list. Lists show 200 photos per page (MOVE-005.10). A
picture whose target is outside the shared folder or storage it is on is not moved and stands in
a red *Not moved* group at the end: "*{name}* is not moved: the target is outside its shared
folder or storage" (MOVE-002.11). A picture in conflict has a warning bar, "a file with this name
is already in *{folder}*", and an *Add suffix* · *Skip* · *Replace* choice, *Add suffix* first;
with more than one conflict, *All conflicts:* above the list sets every one. A skipped photo is
struck through. Notes per picture: the suffix added, "replaces the existing file", "skipped", and
"numbered by its place in the move" when its name has no digits for `{number}` (MOVE-001.10). A
note says the move keeps shares, tags, comments and decisions on the same storage and that *Undo*
moves the files back; with a *Replace*, that replaced files stay in the Nextcloud trash bin. The
confirm button says "Move *N* files", follows the skip choices, and is disabled at 0 files and
while a probe runs; without a target, with an invalid template or with a job code the template
needs and lacks it stays enabled and pressing it names the step (.30); `Enter` confirms.

**Moving.** Confirming sends the plan's request. The files that moved leave the listing, the
selection and the loupe; the target becomes the first recent target (5 kept). The toast says
"Moved *{name}* to *{folder}*" or "Moved *N* photos to *{folder}*", with *Undo*; decisions follow
the files, also to a new file id (MOVE-002.10). When a file failed, the move report lists each
failed file with its reason, and the toast counts moved and failed files.

**Replace for good** (ADR 0048). When the server answers a file `noTrashBin` or `tooLarge`, the
file its *Replace* names would be deleted for good, and its photo has not moved. Before the report
and the toast, the *permanent replace warning* opens: "*N* files will be replaced permanently",
"The Nextcloud trash bin cannot keep these files. Replaced, they cannot be restored, and Undo does
not bring them back.", and the list of those existing files, each with its path in the target
folder and its reason ("No trash bin on this storage", "Larger than the trash bin allows").
*Cancel* has the focus; the destructive *Replace permanently* ("Replacing permanently…" while it
runs) sends those photos again with their replaces marked permanent (MOVE-003.8), and the toast,
the report and *Undo* then cover both requests. *Cancel* leaves those photos where they are, and
the move report lists their files: "Not moved: the file it would replace has no trash bin on its
storage" or "Not moved: the file it would replace is larger than the trash bin allows".

**Undo.** *Undo* in the toast sends the undo request (MOVE-003). The files that came back return to
the listing at their old paths, with their decisions, unless another folder set was opened since;
then they only move back. A file back under a new file id has its decision read again. `Ctrl+Z`
does not undo a move; the undo history holds only decisions.

**Failures.** A probe or move request that fails changes nothing and says so in a toast; a move the
trash bin refuses (`409`, a *Replace* with the trash bin off) says the trash bin is off.

## Acceptance criteria

### MOVE-004.1 – Opening from the selection, the grid and the loupe

- **Given** a selection, a focused tile without a selection, and the loupe on a photo
- **When** the user taps *Move…* in the action bar or presses `M`, in the grid and in the loupe
- **Then** the move dialog opens on the selected pictures in view order, on the focused tile's
  picture, and on the loupe's photo; the cull keys do nothing while it is open

### MOVE-004.2 – Move picks and Move filtered

- **Given** a cull with picked pictures, without and with an active filter
- **When** the user opens the More menu
- **Then** it offers *Move picks* with the number of picked pictures, or *Move filtered* with the
  number of pictures in the view, disabled at 0, and each opens the dialog on those pictures

### MOVE-004.3 – Favourite and recent targets as chips and keys

- **Given** stored favourite and recent targets, some in both lists, more than 9 together
- **When** the dialog opens and the user presses `2`
- **Then** the chips show the favourites with ★ first, then the recent targets that are not
  favourites, at most 9, numbered from 1, and the second chip's folder is the target

### MOVE-004.4 – Browse for a target

- **Given** the move dialog
- **When** the user chooses *Browse…*, opens folders and chooses one
- **Then** the picker shows a radio mark per row and no *inside* count, tints the chosen row with
  *Target*, its footer shows the breadcrumb and "First photo lands in *{path}*", its button says
  "Choose *{folder}*", and the dialog then shows that folder as the target; the open folder set's
  folders cannot be chosen

### MOVE-004.5 – Add and remove a favourite target

- **Given** a chosen target that is not a favourite
- **When** the user taps *☆ Add to favourites* and then *★ Favourite*
- **Then** the target is added to the stored favourite targets and then removed again

### MOVE-004.6 – The move summary

- **Given** a chosen target and pictures with a RAW member, a rendered member and sidecars
- **When** the target folders have been probed
- **Then** *New names* groups the photos by target subfolder, each header with its path, photo
  count and file count, each row with the old base name, its files and size and the new base name
  with the job code's parts marked, and its chevron opens every file's old and new path

### MOVE-004.7 – Conflict choices

- **Given** two pictures in conflict
- **When** the user picks *Skip* on one, then *Replace* under *All conflicts:*
- **Then** each has a warning bar and its own choice, the first is struck through as skipped and its
  files leave the confirm button's count, then both say they replace the existing file and the
  note says replaced files stay in the trash bin

### MOVE-004.8 – Confirm button

- **Given** the dialog without a target, and with a target whose every picture is skipped
- **When** it is shown
- **Then** the confirm button is disabled; with files to move it says "Move *N* files" and `Enter`
  moves them

### MOVE-004.9 – The move and its toast

- **Given** a move the server answers with every file moved
- **When** the user confirms
- **Then** the request carries the plan, the pictures leave the grid, the selection and the loupe,
  the target is the first recent target, and the toast names the picture or counts the photos and
  names the folder, with *Undo*

### MOVE-004.10 – Recent targets keep the last 5

- **Given** 5 recent targets
- **When** a move to a sixth folder, and then to the third recent target, succeeds
- **Then** the sixth folder is first and the oldest is gone, then the third moves to the front
  without repeating

### MOVE-004.11 – Undo from the toast

- **Given** a move that succeeded
- **When** the user taps *Undo* in its toast
- **Then** the undo request sends the moved files back, they reappear in the grid with their
  decisions, and a toast says so; `Ctrl+Z` after a move undoes the latest decision of a photo
  still in the grid and skips those of the moved ones

### MOVE-004.12 – Failed files are reported

- **Given** a move the server answers with some files failed
- **When** the user confirms
- **Then** the moved files leave the grid, the move report lists each failed file with its reason,
  and the toast counts moved and failed files

### MOVE-004.13 – A failed request changes nothing

- **Given** a probe or a move request that fails, or a move refused with `409`
- **When** the user chooses a target or confirms
- **Then** the grid is unchanged, the dialog closes and a toast says the move failed, or that the
  trash bin is off

### MOVE-004.14 – Across storages

- **Given** a move the server answers with a new file id for a file
- **When** the move ends, and when it is undone
- **Then** the toast says nothing about decisions, and the files that come back show their
  decisions, read under their new file ids

### MOVE-004.15 – A picture that cannot be named (removed)

- **Given** a picture the name template cannot render
- **When** the summary is shown
- **Then** the picture is listed with the reason and is not part of the count or the request

### MOVE-004.16 – A picture that would leave its storage

- **Given** pictures in a shared folder and a target outside it, and a picture whose target is on
  its own storage
- **When** the target folders and the pictures' folders have been probed
- **Then** *New names* lists each leaving picture in the red *Not moved* group at the end with the
  reason, it is not part of the count or the request, and the other picture moves

### MOVE-004.17 – Requests in chunks

- **Given** a move, or its undo, of more pictures than one request carries
- **When** the user confirms, or taps *Undo*
- **Then** the first request carries at most 5 whole pictures and each next one twice as many, up
  to 50 pictures and 500 files, a picture never spans two requests, the next is sent when the
  last is answered, and the move summary shows how many of the photos were sent until the last
  answer arrives

### MOVE-004.18 – A later request fails

- **Given** a move, or its undo, whose first requests were answered
- **When** a later request fails
- **Then** what moved leaves the grid (or comes back), the pictures not sent stay whole where they
  were, the error is logged, the move report lists their files as failed, the toast counts moved
  and failed files, and a move still offers *Undo* for what moved

### MOVE-004.19 – honeycomb's own sidecar writes move along

- **Given** chosen pictures whose existing sidecar honeycomb saved and whose missing sidecar it
  created since the folder was listed, the last write still waiting or its decision save still
  on the way
- **When** the user opens *Move…*, chooses a target and confirms
- **Then** the summary counts the sidecars honeycomb saved or created by then, the waiting write
  lands first, each saved sidecar is sent with the ETag of its last save, a sidecar created
  meanwhile goes with its picture, its path is checked against the probed target folder like
  the others, and every picture moves

### MOVE-004.20 – A request that does not answer

- **Given** a move, or its undo
- **When** the probe of the target folders does not answer within 30 s, or a move request within
  90 s (ADR 0029)
- **Then** the request is aborted and fails like any failed request (MOVE-004.18 for a later
  one); when nothing was answered, the dialog closes and a message that stays until closed says
  *The server did not answer within {seconds} s; reload the folder to see what moved.* with
  *Reload folder*, since the server may have moved the photos anyway

### MOVE-004.21 – A replace the trash bin would not keep asks first

- **Given** a move with *Replace* whose existing file the server answers `tooLarge`, and another
  photo that moves
- **When** the user confirms the move
- **Then** the permanent replace warning lists the existing file with its path in the target
  folder and its reason, *Cancel* has the focus, the other photo has left the grid, and no toast
  is shown yet

### MOVE-004.22 – Confirming replaces for good

- **Given** the permanent replace warning
- **When** the user taps *Replace permanently*
- **Then** the photo is sent again, its replace marked permanent and its other files without the
  mark, it leaves the grid, and the toast counts both photos with *Undo*

### MOVE-004.23 – Cancelling keeps the photo

- **Given** the permanent replace warning
- **When** the user taps *Cancel*
- **Then** nothing more is sent, the photo stays in the grid, the move report lists its files with
  the reason, and the toast counts the files moved and failed

### MOVE-004.24 – Four steps, two columns, a sheet on the phone

- **Given** the move dialog at 1280, 1000 and 390 px wide
- **When** it opens
- **Then** it shows the steps *To*, *Job code*, *Name template* and *New names* numbered 1–4 in that
  order; at 1280 and 1000 px *New names* stands right of the other three and scrolls on its own; at
  390 px it is a full-height bottom sheet with the steps stacked and chips at least 44 px high

### MOVE-004.25 – A name template per move

- **Given** the dialog with the user's template
- **When** the user taps another preset, then confirms with *Remember as my template for the next
  move* on, and another time with it off
- **Then** the preset chip is chosen, the example shows the first photo's new name and *New names*
  follow the preset; the first move saves the template as the setting, the second leaves the
  setting as it was

### MOVE-004.26 – The template editor

- **Given** *Custom* in the *Name template* step
- **When** the user taps a token chip with the caret inside the name and with it after `.{ext}`,
  and types an invalid template
- **Then** the token goes in at the caret, or before `.{ext}` when the caret is after it; the preview
  shows the first three photos with every file's new path; the invalid template shows the caret
  line and the problem, and pressing the confirm button says *Fix the name template first.* (.30)

### MOVE-004.27 – Filter chips

- **Given** a move with conflicts, a skipped photo and a photo that would leave its storage
- **When** the user taps *Conflicts*, then *Not moved*, then *All*
- **Then** each chip counts its photos; *Conflicts* lists the photos in conflict, *Not moved* the
  skipped and leaving ones, *All* every photo, each in its groups

### MOVE-004.28 – Job or template changes probe again

- **Given** a chosen target and a template with `{job}` in a folder
- **When** the user changes the job code
- **Then** the new target folders are probed, the confirm button waits for the answer, and the
  conflicts follow the new folders

### MOVE-004.29 – A partial failure tells failed from not sent; a running move guards the window

- **Given** a move whose first requests were answered
- **When** a later request fails or does not answer
- **Then** the report lists the files of that request as failed (*No answer in time: it may have
  moved on the server* after a timeout) and those of the later requests as *Not sent: an earlier
  request failed*, the toast counts them apart, and closing or reloading the window while the move
  runs asks first (DELETE-002.34)

### MOVE-004.30 – Move names the step that is missing

- **Given** the move dialog without a target folder, with an invalid template, or with a job code
  the template needs and lacks
- **When** the user presses *Move* (before that the dialog says nothing about it)
- **Then** nothing is sent and a line says *Choose a folder first.*, *Fix the name template first.*
  or *Enter a job code first.*, the first missing step in the dialog's order; the job code field
  also shows its error (MOVE-005.6). The button is disabled only at 0 files and while a probe runs
  (owner decision, review 2026-12-02 U6)

### MOVE-004.31 – Protected originals offer no move

- **Given** an admin turned the switch `protect_originals` on before the page loaded (ADR 0079)
- **When** the grid's *More* menu, the selection bar, the loupe, a folder's menu in *Folders* and
  the shortcut sheet are drawn, or the user presses M
- **Then** there is no *Move picks…*, *Move filtered…*, *Move all…*, *Move…*, loupe move button or
  *Move folder…*; M does nothing, shows no toast and is left out of the shortcut sheet

### MOVE-004.32 – A protected answer names the switch

- **Given** a page loaded before the admin turned `protect_originals` on
- **When** a move request answers `403` `{"error": "protected"}`
- **Then** nothing moves and the error toast says *Deleting and moving is turned off by the
  administrator.* with *Reload folder*, never the status code

### MOVE-004.33 – Permanent deletion turned off offers no permanent replace

- **Given** the page data says `permanentDelete` is `false` (DELETE-002.39)
- **When** a replace finds files the trash bin would not keep
- **Then** the dialog lists them and says *Permanent deletion is turned off by the administrator.*;
  there is no *Replace permanently* button, only *Close*

## Out of scope

The name template setting, its presets and the favourite targets list in the settings:
SETTINGS-001. The endpoints: MOVE-002. The plan, conflicts, report and undo request: MOVE-003.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written for M7.3. |
| 2026-11-10 | Decisions follow the files across storages; the toast no longer warns (MOVE-004.14). |
| 2026-11-15 | Requests in chunks with progress (MOVE-004.17, MOVE-004.18, ADR 0029). |
| 2026-11-15 | A picture that would leave its storage is listed, not moved (MOVE-004.16). |
| 2026-11-16 | Requests start at 5 pictures and double up to 50, so the count moves early (MOVE-004.17, ADR 0029). |
| 2026-11-17 | A move sends the sidecars as honeycomb last saved or created them (MOVE-004.19, #232). |
| 2026-11-21 | A probe or move request that does not answer in time fails with a message (MOVE-004.20, E23/U7). |
| 2026-11-21 | The move report says when the trash bin would not keep a file to replace (MOVE-004.12). |
| 2026-11-21 | Such a replace asks in the permanent replace warning first (MOVE-004.21–23, ADR 0048). |
| 2026-11-21 | Measured: a full 500-file chunk takes 15–17 s, under half of its 90 s timeout; the timeouts stay (MOVE-004.20, ADR 0029). |
| 2026-11-30 | One dialog in four steps with a name template per move and *New names* grouped by folder; the folder picker shows its target and where the first photo lands (MOVE-004.24–28, .15 removed: `{number}` falls back to the sequence, ADR 0064). |
| 2026-12-04 | Review 2026-12-02 F3: *Not sent* and *No answer in time* tell the files of a stopped request apart, a leave guard runs during the move (.29) |
| 2026-12-04 | Review 2026-12-02 U6: *Move* stays enabled and names the missing step (.30) |
| 2026-12-05 | Protected originals hide the move and map a `protected` answer (.31, .32, ADR 0079, arch review H02b) |

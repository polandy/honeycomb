# MOVE-004 – Move dialog and move summary

- Status: implemented
- Area: move
- Origin: `docs/dev/plan.md` Moving pictures, M7.3, mockup move dialog (`dlgMove`)
- Depends on: MOVE-001, MOVE-002, MOVE-003, SETTINGS-001, KEYS-001

## Purpose

Lets the user move one picture, the selection or a filter result into another folder in three
guided steps: choose the target folder, the subfolders and the job code; check the file names,
every picture's new name and each conflict in the move summary; confirm, move, and undo the move
from its toast.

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

**Layout.** The dialog title counts the photos. Three steps follow, one on screen at a time, named
in a step bar: *1 Destination*, *2 New names*, *3 Confirm*. The footer holds *Cancel*, *Back* from
step 2 on, and the primary button: *Next: new names*, *Next: confirm*, then "Move *N* files". A
done step's number in the step bar goes back to it; a later one goes forward like *Next*. On a
phone (up to 520 px) the dialog is a full-height bottom sheet whose chip rows scroll sideways and
whose buttons, chips and tree rows are at least 44 px high.

**Destination.** Step 1 chooses the *library folder*, the target folder the patterns start in.
Above an inline folder tree stand *New folder* (MOVE-005.13) and the chips: the favourite targets
first, then the recent targets that are not favourites, at most 9, numbered `1`–`9`; a chip or its
key chooses that folder. The tree has a radio mark per row; the chosen row is tinted and tagged
*Target*, photo counts stand muted at the right, and a folder of the open folder set keeps its
reason and cannot be chosen. Below the tree, *☆ Add to favourites* or *★ Favourite* adds the target
to the favourite targets or removes it. The dialog opens with the last recent target chosen,
unless there is none or it is a folder of the open folder set.

Beside the tree, *Subfolders for each photo* offers the folder presets as radios, each with its
example for the first photo: *Year / Day and job*, *Year / Month / Job*, *Job only* and *Directly
in this folder*. The job code follows (MOVE-005). *Advanced: edit the folder pattern* opens the
folder pattern field with its token chips and the problem line; a pattern that is no preset says
*Custom pattern in use*. Under the step, *The photos will land in* shows the breadcrumb: the
target's segments, then each subfolder of the first photo tagged *exists* or *new*, then its new
file name with the job code's part marked, and "*N* photos · *M* files".

**Patterns.** The name template (SETTINGS-001.21) is shown as two patterns: the *folder pattern*,
everything before its last `/`, and the *file pattern*, the rest, ending in `.{ext}`; the move
renders them joined. A `/` in the file pattern is a problem of its own: "A file name cannot
contain /; use the folder pattern".

**New names.** Step 2 offers the file presets as chips, *Date, time, job, number*, *Keep names*
and *Job and sequence*, and *Custom pattern*, which opens the file pattern field: a monospace
field, token chips that go in at the caret (never after the final `.{ext}`) and the caret line
under a problem's column with the problem in words (SETTINGS-001.18). Below them, "Into
*{folder}*" names the target and, with more than one conflict, *All conflicts:* sets every one.

The move summary is a table with *Before*, *After* and *Status*. With a target, the client probes
the target folders and the first photo's folders up to the target (MOVE-002) and plans the move
(MOVE-003); a job code or pattern change that changes the target folders probes again, and *Move*
waits for that answer. The photos are grouped by target subfolder in path order; each group has a
sticky header with its path, photo count and file count. A row shows the thumbnail, the old base
name with its files and size, an arrow, the new base name in monospace with the job code's part
highlighted and a collision suffix in bold warning colour, the status (*Ready*, *Suffix -N added*,
*Replaces existing file*, *Skipped*, the notes of MOVE-001.10), and a chevron that opens each
file's old and new path. A photo in conflict says "a file with this name is already in
*{folder}*" and offers *Add suffix* · *Skip* · *Replace*, *Add suffix* first; a skipped photo is
struck through. Filter chips *All*, *Conflicts* and *Not moved* count their photos and narrow the
list. Lists show 200 photos per page (MOVE-005.10). A picture whose target is outside the shared
folder or storage it is on is not moved and stands in a red *Not moved* group at the end:
"*{name}* is not moved: the target is outside its shared folder or storage" (MOVE-002.11).

**Confirm.** Step 3 sums the move up: *Into* and *First file*, each with *Change* back to its
step, *Moving* "*N* photos · *M* files", *Conflicts* with how they are resolved and *Review*, and
the *Not moved* photos with *Show*, which opens *New names* filtered. A note says the move keeps
shares, tags, comments and decisions on the same storage and that *Undo* moves the files back;
with a *Replace*, that replaced files stay in the Nextcloud trash bin. The switch *Remember these
patterns for the next move*, on by default, makes a move that moved a file save its joined
template as the setting. "Move *N* files" follows the skip choices and is disabled at 0 files and
while a probe runs.

**Missing input.** *Next* and *Move* stay enabled when input is missing: pressing one sends
nothing, opens the step that lacks it and says what is missing in the footer, the first of *Choose
a folder first.*, *Enter a job code first.*, *Fix the folder pattern first.* and *Fix the file
name pattern first.* (.30). `1`–`9` choose a chip and `Enter` presses the primary button while the
focus is in the dialog; the dialog listens itself, nothing on the window.

**Sending.** While the requests run, the dialog shows only "*{done}* of *{total}* photos sent"
with a progress bar and "Closing or reloading the window asks first while the move runs.", and
cannot be closed.

**Moving.** Confirming lists the pictures' folders again (.42, .43), then sends the plan's
request. The files that moved leave the listing, the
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
then they only move back. A file back under a new file id has its decision read again. When no
file left its path, the undo request is empty and *Undo* is not offered. `Ctrl+Z` does not undo a
move; the undo history holds only decisions.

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
- **When** the dialog opens on *Destination* and the user presses `2` with the focus in the dialog
- **Then** the chips show the favourites with ★ first, then the recent targets that are not
  favourites, at most 9, numbered from 1, and the second chip's folder is the target; the same key
  with the focus outside the dialog chooses nothing

### MOVE-004.4 – The inline folder tree

- **Given** the move dialog on *Destination*
- **When** the user opens folders in the tree and chooses one
- **Then** the tree shows a radio mark per row, tints the chosen row with *Target*, the breadcrumb
  starts with that folder, and the open folder set's folders cannot be chosen; no second dialog
  opens

### MOVE-004.5 – Add and remove a favourite target

- **Given** a chosen target that is not a favourite
- **When** the user taps *☆ Add to favourites* below the tree and then *★ Favourite*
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

### MOVE-004.8 – The move button

- **Given** *Confirm* with files to move, and with every picture skipped
- **When** it is shown
- **Then** the button says "Move *N* files" and `Enter` moves them, the note names *Undo*, the trash
  bin for replaced files and the shares that stay; with every picture skipped it is disabled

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
  still in the grid and skips those of the moved ones; a move in which no file left its path offers
  no *Undo*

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

### MOVE-004.24 – Three steps, a sheet on the phone

- **Given** the move dialog at 1280 and 390 px wide
- **When** it opens and the user presses *Next: new names*, *Next: confirm* and *Back*
- **Then** the step bar shows *Destination*, *New names* and *Confirm* numbered 1–3 with only the
  current step's content on screen, *Back* returns one step and keeps every input; at 390 px it
  is a full-height bottom sheet whose buttons and chips are at least 44 px high

### MOVE-004.25 – Patterns per move and Remember

- **Given** the dialog with the user's template
- **When** the user taps another folder preset and another file preset, then moves with *Remember
  these patterns for the next move* on, and another time with it off
- **Then** the presets are chosen, the breadcrumb and *New names* follow them; the first move saves
  the joined template as the setting, the second leaves the setting as it was

### MOVE-004.26 – The pattern editors

- **Given** *Custom pattern* in *New names* and *Advanced: edit the folder pattern* in *Destination*
- **When** the user taps a token chip with the caret inside the file pattern and with it after
  `.{ext}`, types `/` into the file pattern, and an invalid folder pattern
- **Then** the token goes in at the caret, or before `.{ext}` when the caret is after it; each
  invalid pattern shows the caret line and its problem, and pressing *Next* says *Fix the file
  name pattern first.* or *Fix the folder pattern first.* (.30)

### MOVE-004.27 – Filter chips

- **Given** a move with conflicts, a skipped photo and a photo that would leave its storage
- **When** the user taps *Conflicts*, then *Not moved*, then *All*
- **Then** each chip counts its photos; *Conflicts* lists the photos in conflict, *Not moved* the
  skipped and leaving ones, *All* every photo, each in its groups

### MOVE-004.28 – Job or pattern changes probe again

- **Given** a chosen target and a folder pattern with `{job}`
- **When** the user changes the job code
- **Then** the new target folders are probed, the breadcrumb tags and the move button wait for the
  answer, and the conflicts follow the new folders

### MOVE-004.29 – A partial failure tells failed from not sent; a running move guards the window

- **Given** a move whose first requests were answered
- **When** a later request fails or does not answer
- **Then** the report lists the files of that request as failed (*No answer in time: it may have
  moved on the server* after a timeout) and those of the later requests as *Not sent: an earlier
  request failed*, the toast counts them apart, and closing or reloading the window while the move
  runs asks first (DELETE-002.34)

### MOVE-004.30 – Next and Move name what is missing

- **Given** the move dialog without a target folder, with a job code the patterns need and lack,
  with an invalid folder pattern, or with an invalid file pattern
- **When** the user presses *Next* or *Move* (before that the dialog says nothing about it)
- **Then** nothing is sent, the dialog opens the step that lacks the input and the footer says
  *Choose a folder first.*, *Enter a job code first.*, *Fix the folder pattern first.* or *Fix the
  file name pattern first.*, the first missing in that order; the job code field also shows its
  error (MOVE-005.6). The button is disabled only at 0 files and while a probe runs (owner
  decision, review 2026-12-02 U6)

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

### MOVE-004.34 – The last target is chosen on opening

- **Given** recent targets, the first outside the open folder set, then the first inside it, then
  none
- **When** the dialog opens
- **Then** the first recent target is the target and *Next* goes on without asking for a folder;
  inside the open folder set or without recent targets nothing is chosen and *Next* says *Choose a
  folder first.*

### MOVE-004.35 – The breadcrumb tags each segment

- **Given** a target and a folder pattern whose first folder exists in the target and whose second
  does not
- **When** the probe answers
- **Then** *The photos will land in* shows the target's segments, the first subfolder tagged
  *exists*, the second tagged *new*, the first photo's new file name with the job code's part
  marked, and the photo and file counts

### MOVE-004.36 – Confirm sums the move up

- **Given** a move with a conflict resolved by *Replace* and a picture that would leave its storage
- **When** the user opens *Confirm* and taps *Show* beside *Not moved*
- **Then** the summary shows the target, the first file's new path, the photos and files that move,
  the conflict with its choice and the photo not moved; *Show* opens *New names* filtered to *Not
  moved*

### MOVE-004.37 – The sending view

- **Given** a move of more pictures than one request carries
- **When** the user presses *Move*
- **Then** in the same frame the footer shows "Moving *0* of *total* photos to *folder*…" with a
  full-width progress bar, *Stop* and *Run in background*, the confirm button is busy and inert, and
  the steps give way to the note that closing the window asks first; the counts follow each answer;
  the dialog cannot be cancelled while it runs

### MOVE-004.38 – Stop finishes the request in flight

- **Given** a move that is running
- **When** the user presses *Stop*
- **Then** the footer says "Stopping…", *Stop* is busy, no further request is sent, the request in
  flight finishes, and the move ends as *stopped*: "Stopped: moved *n* of *total* photos to *folder*",
  with the report listing the files not sent and *Retry*; work already done stays done

### MOVE-004.39 – A move can run in the background

- **Given** a move that is running, also while its folders are still listed again (.42)
- **When** the user presses *Run in background*
- **Then** the dialog closes, the move goes on as the job "Moving photos" in the shell's
  *Background jobs* with its counts, *Stop* and, once ended, *Dismiss*; a run that ended there stays
  a row until dismissed and its *Open* shows the move report; only one move runs at a time

### MOVE-004.40 – A move ends done, partial, stopped or failed

- **Given** a move that ended
- **When** its answers are in
- **Then** *done* toasts "Moved … to *folder*" with *Undo*; *partial* and *stopped* keep an error toast
  with *Undo* (or *Reload folder* when a request got no answer: "No answer in time: it may have
  moved on the server") and open the move report, whose *Retry* sends exactly the failed and unsent
  files again and merges both reports; *failed* (the first request failed) says what happened, with
  *Reload folder* where the server may have moved something; a failed move in the background stays
  a failed row in the job list

### MOVE-004.41 – The grid dims photos in flight and disables conflicting actions

- **Given** a move that is running
- **When** the grid shows its photos
- **Then** the photos in flight are dimmed and `aria-busy`, they come out of the listing only with
  the answers, and *Move* and *Delete* are disabled with the reason "Moving is running" (*Delete* only
  for a selection that holds a photo in flight); everything else stays usable

### MOVE-004.42 – A sidecar added since the listing moves along

- **Given** chosen pictures, and a sidecar another program wrote beside one of them since the folder
  was listed
- **When** the user confirms the move
- **Then** the folders of the pictures are listed again before anything is sent; the added sidecar
  goes with its picture under the picture's new name, a taken name in the target counting as a
  conflict of the whole picture; the toast's *Undo* brings it back too. A sidecar the page already
  knew keeps its ETag, so one changed since fails as `changed`

### MOVE-004.43 – A picture the listing cannot confirm stays

- **Given** that listing, in which a picture has other photo files than before, or which fails for a
  folder
- **When** the user confirms the move, taps *Retry*, or replaces for good
- **Then** that picture is not sent and stays whole, the others move, and the move report names its
  files: "File changed since the folder was listed; reload the folder, then move again", or "Not
  sent: its folder could not be listed again" where the folder could not be listed. *Retry* and *Replace
  permanently* list again; a picture that got a sidecar only then stays too, as the names were
  already checked without it. A picture of which only some files left their path is retried without
  this check; a file that was already in place does not count

### MOVE-004.44 – *Retry* confirms a photo the server moved without an answer

- **Given** a picture whose last request in this move got no answer (a timeout or another failure),
  and a server that may have moved it
- **When** the user taps *Retry* and the new listing no longer holds its photo files, or only some
  of them with no new photo file beside them
- **Then** it is sent again to the same names: the server finds each file by its id and answers
  `moved` for one already in place (MOVE-002.6), so it is reported as moved and leaves the grid, while
  the statistics count it no second time (STATS-001.102); a photo
  file that is really gone is answered `notFound`. Beside a new photo file the picture stays as
  `changed` (.43); where the folder cannot be listed it keeps "No answer in time: it may have moved
  on the server". A new move plans its names anew and does not send such a picture (.43)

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
| 2026-12-07 | Three guided steps with an inline folder tree, the last target chosen on opening, folder and file patterns split from the template, Remember in *Confirm*, a sending view and keys on the dialog only (.3–.5, .8, .24–.26, .28, .30 rewritten, .34–.37, honeycomb-226) |
| 2026-12-07 | Feedback concept: progress from the first frame, Stop, background job, four ends with *Retry*, the grid dims photos in flight (.37–.41, honeycomb-233, ADR 0086) |
| 2026-12-26 | The folders are listed again before a move: an added sidecar goes along, a picture that cannot be confirmed stays, *Retry* confirms one moved without an answer (.42–.44) |
| 2026-12-28 | No *Undo* when no file left its path (.11) |
| 2026-12-28 | A file already in place does not spare its picture the listing check on *Retry* (.43) |

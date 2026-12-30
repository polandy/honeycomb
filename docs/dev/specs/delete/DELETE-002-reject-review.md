# DELETE-002 – Reject review and delete

- Status: implemented
- Area: delete
- Origin: `docs/dev/plan.md` M4.2, Q11, Q12; ADR 0032, ADR 0040, ADR 0138
- Depends on: DELETE-001, DECISIONS-001

## Purpose

Lets the user check the rejected pictures once more, rescue a few, and move the rest — or any
chosen pictures — into the Nextcloud trash bin after a summary of what goes.

## Behaviour

*Review rejects* opens a grid of every rejected picture in the cull, whatever the filters show,
from the toolbar, the ⋯ menu at every width (which shows its key), `Ctrl+Backspace`, the empty
grid and after the loupe decided the last photo. Tapping a tile rescues it: its flag is cleared
like any decision. A tile says why its picture is here: *Series* for one rejected with its series,
*Rejected* for any other (DELETE-002.52). *Continue* opens the delete summary. *Delete…* on the
selection and the `Delete` key on the focused tile or the loupe's photo go straight to the summary.

The summary counts photos, files, bytes, pairs and singles, lists the folders and every file, and
says the files go to the Nextcloud trash bin, that the trash bin empties itself after its retention
time or sooner when space runs short, and to keep a backup. Confirming sends every member and
sidecar of each picture to the server run of ADR 0108. The pictures that went leave the listing and
the loupe; the strip's end says what was freed (DELETE-002.46). Failed files end in the panel's end
view, with a reason per file, *Close* and *Try again*. Deleting is not undone by `Ctrl+Z`; the trash
bin restores. A confirmed delete or *Remove RAWs* closes the dialog and runs in the job strip of
DELETE-005 *Background run*, in the same server run as a delete from the *Library* screen
(DELETE-002.49). No end of a delete shows a toast; the *delete report* named below is the panel's
end view (DELETE-002.9).

**Files the trash bin would not keep** (ADR 0036). When the answer refuses files as `noTrashBin` or
`tooLarge`, the run goes on with the others, the strip says a decision waits and a warning opens
(DELETE-005.14): *N files will be deleted permanently*, every such file with its reason (no trash
bin on this storage, larger than the trash bin allows), *Cancel* with the focus and a separate
destructive *Delete permanently*. No key confirms it: the key map is off while it is open, and Enter
or Space act on the focused *Cancel*. Confirming sends those files' pictures again, those files
marked `permanent`; the strip's end and the panel then count the files deleted for good apart, and
*Restore* leaves them out. *Cancel* leaves the files, and the report lists them with the warning's
words for their reason.

**Deleting by decision** (ADR 0040). Confirming the summary that came from the review writes the
waiting sidecars, waits for the flag saves in flight and lists the pictures' folders again; it reads
no sidecar and no embedded XMP. Each picture still rejected in the cull is sent with the files of
the fresh listing, so a sidecar made since the folder was listed goes too, and the run checks it
with `"expect": "rejected"` (DELETE-001.16). A picture is skipped, and stays, when its members
changed; one the server answers `decisionChanged` stays. The delete report lists the skipped photos
with the reason, e.g. *No longer rejected*. When a folder's fresh listing fails, nothing of it is
deleted: its pictures are skipped and the failure is logged; when the start is refused, nothing is
deleted and the strip's *failed* end says so. *Delete…* and the `Delete` key delete what the user
chose, whatever its flag, unless it is decided anew while it waits (DELETE-002.49).

**honeycomb's own writes** (ADR 0032). *Delete…* and the `Delete` key also write the waiting
sidecars first. Each sidecar honeycomb saved since the folder was listed is sent with the ETag of
that save, and a sidecar honeycomb created for a member goes with its picture, so honeycomb's own
writes are no change. A sidecar another program changed since the listing, before or after
honeycomb's write, keeps the listing's ETag and holds its picture as `changed`.

## Acceptance criteria

### DELETE-002.1 – Review and rescue

- **Given** a cull with rejected pictures
- **When** the user opens *Review rejects* from the toolbar and taps one reject
- **Then** the review shows a tile per reject with its folder and files, the tapped one is no
  longer rejected and leaves the review, and *Continue* leads to the summary of the rest

### DELETE-002.2 – Ctrl+Backspace

- **Given** the loupe is open on a cull with rejects
- **When** the user presses `Ctrl+Backspace`
- **Then** the loupe closes, the review opens, and the cull keys do nothing while a dialog is open

### DELETE-002.3 – Offered where culling ends

- **Given** a cull with rejects
- **When** the grid is empty under the filters, or the loupe decided the last photo
- **Then** the review is offered there; without rejects it is never offered

### DELETE-002.4 – Nothing to review

- **Given** a cull without rejected pictures, or a review whose last reject was rescued
- **When** the user asks for the review, or looks at the emptied review
- **Then** a toast says *No rejected photos* and no empty review opens, or the review says nothing
  is left to delete and cannot continue

### DELETE-002.5 – Delete… and the Delete key

- **Given** a focused tile, a selection, or the loupe on a photo
- **When** the user presses `Delete` or chooses *Delete…* in the action bar
- **Then** the summary opens for those pictures, without the review

### DELETE-002.6 – The summary

- **Given** pictures to delete
- **When** the summary opens
- **Then** it shows photos, files, bytes, pairs and singles, the folders in first-seen order, every
  file (rendered member, RAW member, every sidecar form) and the trash-bin note, which names the
  retention and space risk and advises a backup

### DELETE-002.7 – Back, and one confirm at a time

- **Given** the summary
- **When** it came from the review, or the user presses the confirm button twice
- **Then** *Back* returns to the review, and the first press closes the dialog, so nothing is sent
  twice

### DELETE-002.8 – Moving whole pictures

- **Given** the summary of pictures whose files all pass
- **When** the user confirms
- **Then** every file is sent with its listing ETag, the pictures leave the grid and the loupe
  (which shows the next photo, the previous at the end; when none is left it stays empty in
  *Cull*, LOUPE-002.31, and closes elsewhere) as each answer confirms them (DELETE-002.42), and
  the run ends *done* in the job strip (DELETE-002.46), with no toast

### DELETE-002.9 – The delete report

- **Given** a delete in which some files failed
- **When** the answer arrives
- **Then** the report lists each failed file with its reason, a picture that lost a member stays
  as what is left of it (a pair becomes a single with its sidecars, a picture left with only
  sidecars goes), and the run ends *partial* in the strip with how many moved and how many failed
  (DELETE-002.46), or *failed* when no photo moved; the report is the panel's end view, with no
  toast

### DELETE-002.10 – Try again

- **Given** a run that ended with failed photos
- **When** the user taps *Try again* in the panel
- **Then** only the failed photos go again, each whole; skipped photos are not sent again
- Photos the server holds go with the files and flags of the start; photos whose start failed are
  checked again first, so one rescued or decided anew since the confirm stays; a delete from the
  *Library* screen saves the waiting decisions before each try, and the server checks them
- With another folder set open the cull no longer knows their decisions: they go with the flag and
  the pairing of the confirm, and the server's own check decides (DELETE-005.28)

### DELETE-002.11 – A refused start changes nothing

- **Given** the trash bin is off, or the start of the run fails or gets no answer
- **When** the user confirms
- **Then** the grid is unchanged, the dialog closes and the run ends *failed* in the strip with
  the reason (DELETE-002.46), with no toast; *Try again* sends the same photos, except when the
  administrator turned deleting off

### DELETE-002.12 – Not undone by Ctrl+Z

- **Given** pictures just moved to the trash bin
- **When** the user presses `Ctrl+Z`
- **Then** the pictures do not come back; the undo history holds only decisions

### DELETE-002.13 – The strip shows the run from the press

- **Given** the summary of a delete
- **When** the user confirms
- **Then** in the same frame (before any `await`) the dialog closes and the job strip shows the
  run (`Checking the photos…`, then `Moving to trash · 0 of N`), also while the waiting sidecars
  are written and the photos checked; the count rises with each answer until the last arrives
  (DELETE-002.45). How the server splits the run into chunks is DELETE-005.45
- A delete confirmed beside a run counts in the strip from the press; its photos are dimmed once
  the server holds them. The strip shows no end while one is checked, so *Stop* still reaches it; a
  run that finished meanwhile goes on with it, its failures and *Restore* kept, and shows its end
  when none of them starts
- A delete confirmed while *Restore* runs takes over the strip, with *Stop*; the restore goes on,
  and the panel still lists what could not come back

### DELETE-002.14 – A later request fails (removed)

Withdrawn by ADR 0138: the server moves the photos, so no request of the page can fail between them;
a step without an answer is DELETE-005.46.

### DELETE-002.15 – Only what every sidecar rejects (removed)

Withdrawn by ADR 0040 (M8 PR 8); the server checks the flag (.26).

### DELETE-002.16 – The skipped photos are reported

- **Given** a delete by decision that skipped pictures
- **When** it ends
- **Then** the panel's end view lists each skipped photo with its reason, there is no *Try again*
  while no file failed, and the strip's end adds how many photos were skipped; when every picture
  was skipped, nothing is sent and the strip reads *Not moved*

### DELETE-002.17 – honeycomb's own writes are no change

- **Given** chosen pictures whose existing sidecar honeycomb saved and whose missing sidecar it
  created since the folder was listed, the last write still waiting
- **When** the user confirms *Delete…*
- **Then** the waiting write lands first, each saved sidecar is sent with the ETag of its last
  save, the created sidecar, `<member file>.xmp` or the pair's shared `<base>.xmp`, goes with its
  picture, and every picture moves to the trash bin. A sidecar honeycomb merged into where it
  would have created one (XMP-003.8) goes the same way. A shared sidecar belongs to every file of
  the pair, so it still goes with the one that is left at its path

### DELETE-002.18 – Another program's change still holds the picture

- **Given** a chosen picture whose sidecar another program changed after honeycomb saved it
- **When** the user confirms *Delete…*
- **Then** the sidecar reports `changed`, no file of that picture is touched, and the other
  pictures move to the trash bin

### DELETE-002.19 – From the ⋯ menu, whatever the filters show

- **Given** a cull with rejects that the flag filter hides, at any window width
- **When** the user opens the ⋯ menu and chooses *Review rejects*, shown with its count and
  `Ctrl+Backspace`
- **Then** the review opens on every reject of the cull and leads through the same summary and
  fresh check to the trash bin; without rejects the entry is held

### DELETE-002.20 – Warned before deleting for good

- **Given** a delete whose answer refuses files as `noTrashBin` or `tooLarge`
- **When** the answer arrives
- **Then** a warning *N files will be deleted permanently* lists each such file with its reason,
  the focus is on *Cancel*, and the confirm button *Delete permanently* is destructive

### DELETE-002.21 – Confirmed, the files go for good

- **Given** that warning
- **When** the user taps *Delete permanently*
- **Then** the refused files' pictures are sent again with `permanent` on exactly those files, the
  files that went leave the grid, the run goes on, and the strip's end and the panel count the
  files deleted permanently apart; *Restore* counts and asks for none of them, and a run that sent
  nothing to the trash bin ends `Deleted N photos permanently` without *Restore*

### DELETE-002.22 – Cancelled, nothing more goes

- **Given** that warning
- **When** the user taps *Cancel* or closes it
- **Then** nothing more is sent, the files stay, and the report lists them with the warning's words
  for their reason (*No trash bin on this storage*, *Larger than the trash bin allows*)

### DELETE-002.23 – A failed fresh check deletes what honeycomb knows, once confirmed (removed)

Withdrawn by ADR 0040 (M8 PR 8); a failed fresh listing deletes nothing of its folder (.27).

### DELETE-002.24 – No key deletes for good

- **Given** that warning
- **When** the user presses a key of the key map, e.g. Delete, Ctrl+Backspace or P, or Enter
- **Then** nothing is deleted for good: the key map's keys do nothing, and Enter acts on the
  focused *Cancel*, which closes the warning and leaves the files

### DELETE-002.25 – Cancelled before an unchecked delete, nothing goes (removed)

Withdrawn by ADR 0040 (M8 PR 8); there is no question before an unchecked delete (.27).

### DELETE-002.26 – The server decides what is still rejected

- **Given** the summary from the review with two rejected pictures, of which another user picks
  one after the summary opened, and a sidecar another program changed to *picked*
- **When** the user confirms
- **Then** no sidecar is looked up, both pictures are sent with `"expect": "rejected"`, the one
  picked by the other user stays and the report lists it as *No longer rejected*, and the other
  goes although its sidecar says *picked*

### DELETE-002.27 – A failed fresh listing deletes nothing of its folder

- **Given** the summary from the review with rejected pictures in two folders, the fresh listing
  of one failing
- **When** the user confirms
- **Then** no dialog asks, the pictures of the other folder go, those of the failed folder stay
  and are reported as skipped, and the failure is logged

### DELETE-002.28 – The flag saves land first

- **Given** the summary from the review, and a flag save of the cull still in flight
- **When** the user confirms
- **Then** the save answers before the folders are listed again and the request is sent, so the
  server sees the rows it wrote

### DELETE-002.29 – A listing or start that does not answer

- **Given** a delete of pictures
- **When** the fresh listing of a folder does not answer within 30 s, or the start of the run gets
  no answer
- **Then** the listing is aborted and its photos are skipped (DELETE-002.27); the start is sent
  once more (DELETE-005.52), and then the server is asked for the run: when it took the start, the
  strip goes on with it, else the run ends *failed* (DELETE-002.11), with *No answer in time: it may
  have run on the server* when it cannot be asked either; *Try again* is safe, since a picture
  already in the run is not added twice

### DELETE-002.30 – The frame of a reject stands out

- **Given** the *Review rejects* dialog with a reject, light and dark
- **When** it draws the reject's tile
- **Then** every tile has the same neutral frame, focused or not, with at least 3:1 contrast
  against the dialog; a tile carries no colour of its own, the dialog says they are rejects

### DELETE-002.31 – Flag saves that do not answer

- **Given** a flag save of the cull that does not answer
- **When** the user confirms a delete or a move
- **Then** a flag save is aborted after 30 s and its flags are taken back; the wait for the saves
  ends after 30 s, nothing is sent, and the strip's *failed* end says *Your flags are still saving,
  so nothing was deleted. Try again in a moment* (for a move a message, with *moved*)

### DELETE-002.32 – Rejects derived from rating −1

- **Given** a *Review rejects* summary with photos whose reject comes only from `xmp:Rating` −1
  (XMP-001.8)
- **When** the summary shows
- **Then** it lists them apart under *Derived from rating −1*, since digiKam shows no label for
  them; without such photos, or for a summary not opened from the review, there is no list

### DELETE-002.33 – A partial failure tells done, failed and not sent

- **Given** a delete in which some photos failed, or a part of its start did not reach the server
- **When** the run ends *partial*
- **Then** the strip says `Moved X of N · F failed`, and the panel names, per folder, the photos
  that failed with their reason, those of a part that did not start with that part's reason
  (DELETE-005.53)

### DELETE-002.34 – Closing the window asks only until the server has the run

- **Given** a confirmed delete
- **When** the user closes or reloads the window
- **Then** the browser asks before it leaves while the photos are checked and the start is sent;
  once the server has the run it does not ask, and the run goes on (DELETE-005.44); a move keeps
  its own guard (MOVE-004.29)

### DELETE-002.35 – A tile says why and names its files once

- **Given** a reject whose files are a JPEG, a NEF and two XMP sidecars
- **When** the review draws its tile
- **Then** the caption reads *Rejected · JPG + NEF + 2 XMP*: each kind once, with a count where
  there is more than one; a single JPEG reads *Rejected · JPG*. For a picture of DELETE-002.52
  *Series* stands in place of *Rejected*

### DELETE-002.36 – The destructive button reads as enabled

- **Given** *Continue: delete N* or the summary's *Delete N photos*, enabled
- **When** the dialog draws it
- **Then** it has the solid error colour with the text colour of a primary button, never the
  pale tint of a disabled one; only a disabled button is pale

### DELETE-002.37 – Protected originals offer no delete

- **Given** an admin turned the switch `protect_originals` on before the page loaded (ADR 0079)
- **When** the grid, its *More* menu, the selection bar, the empty state, the loupe and the
  shortcut sheet are drawn, or the user presses Delete or Ctrl+Backspace
- **Then** there is no *Review rejects*, no *Delete* and no *Review rejects* action on *All photos
  decided*; the keys do nothing, show no toast and are left out of the shortcut sheet; rejecting a
  picture still sets and saves its flag; the settings dialog's *General* section says *Deleting
  and moving is turned off by the administrator.*

### DELETE-002.38 – A protected answer names the switch

- **Given** a page loaded before the admin turned `protect_originals` on
- **When** the start of a delete answers `403` `{"error": "protected"}`
- **Then** nothing is deleted and the strip reads *Not moved* with *Deleting and moving is turned
  off by the administrator.*, never the status code, without *Try again*

### DELETE-002.39 – Permanent deletion turned off offers no delete for good

- **Given** the page data says `permanentDelete` is `false` because an admin set
  `allow_permanent_delete` to `no` (DELETE-001.24)
- **When** a delete finds files the trash bin would not keep
- **Then** the dialog lists them with their reasons and says *Permanent deletion is turned off by
  the administrator.*; there is no *Delete permanently* button, only *Close*

### DELETE-002.40 – One request in flight (removed)

Withdrawn by ADR 0138: the server's lease keeps one worker at a time (DELETE-005.47).

### DELETE-002.41 – A failed request in the background run (removed)

Withdrawn by ADR 0138: a step the page cannot send is asked again and the run goes on
(DELETE-005.46).

### DELETE-002.42 – Photos leave the grid as they are answered

- **Given** a delete that is running
- **When** a step is answered
- **Then** the photos it moved leave the grid and the loupe at once, the photos not yet answered are
  dimmed with a *queued* badge (*moving* on the next one), and a photo whose files failed stays with
  a *Not moved* badge until the strip is closed

### DELETE-002.43 – Run in background

- **Given** a delete that is running
- **When** the user looks for the run
- **Then** there is no *Run in background* button and no run dialog: the run is the job *Moving
  to trash* in the job strip and under *Background jobs* (APP-001.34), its panel is the run view
  of DELETE-002.44 to .47, and its ends are the strip's ends of DELETE-005.15, .29 and .12, with
  *Restore* for every photo the job moved (ADR 0093) and no toast with *Open trash bin*;
  the warning about files the trash bin would not keep opens as DELETE-005.14

### DELETE-002.44 – Stop after the photo in progress

- **Given** a delete that is running
- **When** the user presses *Stop* in the panel
- **Then** the strip reads `Stopping…` at once, the server finishes the chunk in flight and starts
  no other, and the run ends *stopped* as DELETE-005.12: `Stopped: moved X of N`, *Restore X* and
  *Close*; the photos not moved stay in the grid as they were, and what moved stays moved
- A delete still being checked at that press is not sent: its photos count as skipped, with *Stopped
  before it was sent*, and are no longer dimmed; one confirmed after the press goes, without the
  photos stopped before it (DELETE-005.27)
- *Stop* while a large start is sent in parts sends no further part; when it is unknown whether the
  start arrived, the server is asked to stop as well

### DELETE-002.45 – The run view counts

- **Given** a delete that is running
- **When** the strip and its panel show
- **Then** they show what DELETE-005.24 names: *X of N photos* with a bar, the files and space
  moved, *counting…* until 30 photos are answered and the time left after, and a row per folder;
  a run that ends before the first frame settles still shows the strip once before its end

### DELETE-002.46 – The four ends

- **Given** a delete that ended
- **Then** the strip shows its end until *Close*: *done* (every photo moved: green, *Restore N*,
  DELETE-005.15), *partial* (some photos failed: amber, DELETE-002.33, *Try
  again*, *Restore X*), *stopped* (DELETE-002.44) or *failed* (nothing was moved: the reason, as
  DELETE-002.11 words it); a partial or failed end brings a hidden strip back; no end offers an
  Undo (DELETE-002.12) and no end shows a toast
- *Restore* lists the open folder set again when a photo that came back lies in it, also after a
  reload or in a second tab; behind the folders list or a page that waits until the grid shows

### DELETE-002.47 – A stalled run says so

- **Given** a delete that is running
- **When** 10 s pass without an answer
- **Then** the strip's second line and the panel add *Still working — nothing is lost*, and the
  note goes with the next answer

### DELETE-002.48 – Protected originals promise no trash bin

- **Given** an admin turned the switch `protect_originals` on (ADR 0079)
- **When** the folder picker or *Orphaned sidecars* shows its introduction
- **Then** it says nothing about the trash bin: the picker ends with *Decisions save as you go
  and can be undone.*, and *Orphaned sidecars* only says what it finds

### DELETE-002.49 – The grid delete joins the background queue

- **Given** a delete from the grid, from *Review rejects*, *Delete…* or the `Delete` key, and
  perhaps a run of DELETE-005 in the strip
- **When** the user confirms the summary
- **Then** its pictures, and no other, join the server run of DELETE-005.27 with their listing
  ETags, go on with every page closed (DELETE-005.44), stay in place when rescued (DELETE-005.28),
  and the grid dims them with a *queued* badge until each answer removes them (DELETE-002.42)
- A photo of *Delete…* or the `Delete` key goes whatever its flag, but one decided anew after the
  start stays with `decisionChanged`, unless it is now rejected or confirmed again; *Restore* gives
  it back the flag it had (ADR 0138)

### DELETE-002.50 – A reject without a preview still shows and can be rescued

- **Given** the reject review with a photo whose small preview fails to load
- **When** its tile renders
- **Then** the tile shows a broken-image glyph, the photo's file type and *No preview* in place of
  the image, keeps its name and caption, and a tap rescues it as on any tile

### DELETE-002.51 – A created sidecar belongs to its file, not to its path

- **Given** a sidecar honeycomb created for a file since the folder was listed
- **When** another file later has that path and no sidecar
- **Then** the new file gets no created sidecar: its preview shows no earlier turn and a delete
  sends none with it

### DELETE-002.52 – A reject of a series says so

- **Given** rejected pictures, some in a series, stored (SERIES-005) or automatic (SERIES-001)
- **When** the review draws its tiles
- **Then** the caption reads *Series* instead of *Rejected* for a picture whose series has exactly
  one picked member and every other listed member rejected, the series formed as if no picture
  were rejected; every other tile reads *Rejected*, at the same size. A series an earlier reject
  had split, then decided as two, holds two picks and reads *Rejected*. No record says how a
  picture was rejected, so this rule stands for *Pick this, reject the rest*: rejecting the members
  one by one and picking the last reads the same, and after a rescue the series' other rejects read
  *Rejected*. The review asks the server nothing for it: the cull has read the stored series.

## Out of scope

The endpoint and its checks: DELETE-001. Removing only RAWs: DELETE-003.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M4.2 (#52) |
| 2026-11-10 | DELETE-002.12 proven by a Vitest test |
| 2026-12-04 | Review 2026-12-02 F3: a request's files that did not answer or were never sent are told apart; *Reload folder* after a timeout; a leave guard during the run (.33, .34) |
| 2026-11-15 | Requests in chunks with progress (DELETE-002.13, DELETE-002.14, ADR 0029) |
| 2026-11-15 | The trash-bin note names the retention and space risk and advises a backup; `noTrashBin` has its reason (DELETE-002.6, DELETE-002.9) |
| 2026-11-15 | Deleting by decision checks the sidecars afresh and reports the skipped photos (DELETE-002.15, DELETE-002.16, ADR 0032 PR 8) |
| 2026-11-15 | *Review rejects* in the ⋯ menu at every width, with its key (DELETE-002.19, owner) |
| 2026-11-15 | *Delete…* sends the sidecars as honeycomb last saved or created them; only another program's change holds a picture (DELETE-002.17, DELETE-002.18) |
| 2026-11-16 | The confirm button names the running step, and requests start at 5 pictures and double, so the count moves early (DELETE-002.13, ADR 0029) |
| 2026-11-18 | A warning before deleting for good what the trash bin would not keep (DELETE-002.20 to DELETE-002.22, ADR 0036, owner) |
| 2026-11-18 | No key confirms the warning, and the report words the reasons as the warning does (DELETE-002.22, DELETE-002.24, ADR 0036, owner) |
| 2026-11-18 | A failed fresh listing or lookup deletes the rejects honeycomb knows instead of aborting (DELETE-002.15, DELETE-002.23, ADR 0032, owner) |
| 2026-11-18 | A failed fresh check asks before deleting, instead of saying so in the toast after (DELETE-002.15, DELETE-002.23, DELETE-002.25, owner) |
| 2026-11-19 | ADR 0040 M8 PR 8: the server checks `expect: rejected`; no sidecar is read, a failed fresh listing deletes nothing of its folder, the question *Fresh check not possible* goes (.15, .23, .25 removed; .26, .27; .28 is the flag saves landing first) |
| 2026-11-19 | ADR 0040: the server checks the rejects, the fresh check reads no sidecar, no dialog on a failed check (.15, .23, .25 withdrawn; .26, .27 gaps) |
| 2026-11-19 | M8 PR 6: until M8 PR 8 the fresh check takes the flag from the fresh listing (.28) |
| 2026-11-21 | A listing or trash request that does not answer in time fails with a message (.29, E23/U7) |
| 2026-11-21 | Measured: a full 500-file chunk takes 15–17 s, under half of its 90 s timeout; the timeouts stay (DELETE-002.29, ADR 0029). |
| 2026-12-02 | Review X3: rejects derived from rating −1 are listed apart (.32) |
| 2026-11-29 | A reject tile frames in the element error colour, 3:1 against the dialog (.30) |
| 2026-12-04 | Neutral tile frame, reason and kind counts on a tile, solid destructive button (.30, .35, .36; review 2026-12-02 D8) |
| 2026-12-05 | Protected originals hide the delete and map a `protected` answer (.37, .38, ADR 0079, arch review H02b) |
| 2026-12-07 | Trash run UI by the feedback concept: counts from the first frame, per-answer grid removal, background job, Stop, stalled hint, four ends (.8, .13, .14, .34, .42 to .47, honeycomb-234) |
| 2026-12-07 | Requests start at 1 picture, double up to 10 and run 3 at once, so the count moves within a second and a large delete takes less time (.13, .40, .41, ADR 0029) |
| 2026-12-08 | DELETE-002.48: the picker and *Orphaned sidecars* promise no trash bin while originals are protected (#259) |
| 2026-12-09 | The delete runs in the background job strip with one request in flight and resume from `localStorage` (ADR 0093, owner 2026-12-08): .8, .9, .11, .13, .14, .16, .21, .29, .33, .34, .40 to .47 rewritten, .49 added, gaps for the build |
| 2026-12-23 | A sidecar honeycomb created belongs to the file it was created for, not to the path (.51) |
| 2026-12-23 | *Delete…* also sends a shared `<base>.xmp` honeycomb created, with whichever file of the pair is left, in one folder or in subfolders (DELETE-002.17) |
| 2026-12-26 | The delete report's note on skipped photos points to the listed reasons (.16) |
| 2026-12-28 | A sidecar merged where one would have been created goes with its picture (.17) |
| 2026-12-29 | A tile says *Series* for a picture rejected with its series, by the one-pick rule (.52) |
| 2026-12-29 | The server run holds a chosen photo decided anew, and *Restore* gives it back its flag (.49, ADR 0138) |
| 2026-12-29 | The grid delete joins the server run and the job strip; the run dialog and *Run in background* are gone (.8, .9, .11, .13, .16, .21, .29, .33, .34, .42 to .47, .49 built, .7, .10, .31, .38 reworded, .14, .40, .41 withdrawn, ADR 0138) |
| 2026-12-29 | Overlapping deletes: a second one counts from the press, *Stop* reaches a start in parts, a restore beside a new run, *Try again* with another folder set open (.10, .13, .44, .46) |

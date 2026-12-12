# DELETE-005 – Delete rejected photos across folders

- Status: accepted
- Area: delete
- Origin: Owner approval 2026-12-08 of the design study *Delete rejected photos globally*, variant A
  (mockup `docs/dev/mockup/delete-rejected/`), ADR 0091, ADR 0090; owner approval 2026-12-08 of the
  background run (mockup `docs/dev/mockup/background-delete.html`), ADR 0093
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
library or more than 1,000 photos needs the word *delete* typed, and one line says the run goes on
in the background) → **background run** (the dialog closes at once; chunks of the trash endpoint
with `expect: rejected` run as a job in the job strip, below) → **end** in the strip's panel
(*Close*, *Restore N*, *Try again*, the skipped and failed photos). The rejects come from `GET /api/v1/library/rejects`
(ADR 0090); a run is undone by `POST /api/v1/trash/restore` (ADR 0091). With `protect_originals`
on, a lock line replaces the entries and both endpoints answer 403 `protected`. Rejects that exist
only in an XMP sidecar are not part of it, and the scope step says so. Immich is not part of it.

**Background run** (ADR 0093).

A confirmed delete is one job of `useJobs()` (ADR 0086), kind *trash*, owned by the app shell. It
shows in the **job strip**: on desktop a floating card at the bottom right of the app content, on
a phone a full-width bar above the thumb zone. The strip shows a ring, the first line (*Moving to
trash · X of N*), a bar and the second line (the current folder and the time left). Tapping it
opens the **panel** (a popover above the strip on desktop, a bottom sheet on a phone): *X of N
photos*, a bar, files and space moved, the time left, one row per folder with its own count and
bar, a note that culling can go on and that a reload pauses the run, and *Stop* and *Hide*.
*Hide* hides the strip; the run then shows only under *Background jobs* (APP-001.32, .33), from
where it opens again. The grid delete of DELETE-002 runs in the same strip and queue
(DELETE-002.49).

| State | Strip, first line | Panel actions | Leaves by |
|---|---|---|---|
| checking | *Checking the photos…*, ring spinning | *Stop*, *Hide* | the first chunk sent → running |
| running | *Moving to trash · X of N* | *Stop*, *Hide* | queue empty → done, partial or failed (nothing moved); *Stop* → stopping; 429 → waiting; the warning of DELETE-005.14 → asking |
| waiting | *Waiting: the server asks for a pause* | *Stop*, *Hide* | 60 s passed → running (the same chunk again) |
| asking | *A decision waits* | the warning dialog | *Cancel* or *Delete permanently* → running |
| stopping | *Stopping…* | none | the request in flight answered → stopped |
| done | *Moved N photos to trash*, green | *Restore N*, *Close* | *Close* → gone; *Restore* → restoring |
| partial | *Moved X of N · F failed*, amber | *Restore X*, *Try again*, *Close* | *Try again* → running; *Close* → gone |
| stopped | *Stopped: moved X of N* | *Restore X*, *Close* | *Close* → gone |
| failed | *Not moved*, the reason, red | *Close* | *Close* → gone |
| restoring | *Restoring · X of N* | none | answered → restored |
| restored | *Restored N photos*, green | *Close* | *Close* → gone |
| paused | *Delete paused: R photos not moved yet* | *Resume*, *Cancel delete* | *Resume* → running; *Cancel delete* → gone |

*paused* is the state after a reload or a closed tab, from the queue kept in `localStorage`
(`docs/dev/state-matrix.md`); every other state lives in the tab only.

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
- **Then** every trash request carries `expect: rejected` and whole pictures, the first 1 picture
  and each next twice as many up to 10 pictures and 500 files, one request in flight at a time
  (ADR 0093), and the strip shows `Moving to trash · N of M`

### DELETE-005.12 – Stop ends after the running chunk

- **Given** a running delete with chunks left
- **When** the user presses *Stop* in the panel
- **Then** the strip says `Stopping…` at once, no further chunk is sent, the chunk in flight is
  answered, what moved stays in the trash bin, the stored queue is removed, and the strip ends
  `Stopped: moved X of N` with the count of rejected photos not moved and *Restore X*

### DELETE-005.13 – Rescued or changed meanwhile is skipped and counted

- **Given** a picture rescued on another device after the listing, and a file changed since
- **When** the run reaches them
- **Then** they stay in place and the result says how many photos stayed

### DELETE-005.14 – No trash bin or too large asks before deleting for good

- **Given** a background run, and a file the trash bin would not keep
- **When** the run reports it
- **Then** the run sends no further chunk, the strip says `A decision waits` and comes back if it
  was hidden, the permanent warning of DELETE-002 names the file with *Cancel* focused, only a
  confirm deletes it for good, and either answer lets the run go on; nothing is deleted for good
  without that confirm

### DELETE-005.15 – The end stays in the strip and offers Restore

- **Given** a run that moved 10 photos without a failure, the strip hidden
- **When** it ends
- **Then** the strip turns green with `Moved 10 photos to trash` and `120 MB freed · Restore
  possible`, the panel offers *Restore 10* and *Close*, the strip stays until *Close* (it shows
  again under *Background jobs* while hidden), and no toast is needed for *Restore* to be reachable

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

### DELETE-005.19 – Restore from the strip

- **Given** the end of a run that moved 10 photos
- **When** the user presses *Restore 10* in the panel
- **Then** the strip shows `Restoring · X of 10`, the files come back, the strip ends `Restored 10
  photos` and `They are rejected again`, and photos that could not come back are named with the
  reason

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

### DELETE-005.23 – The dialog closes when the run starts

- **Given** the summary of a delete of 214 photos in 4 folders
- **When** the user presses *Move N files to trash*
- **Then** the dialog closes in the same frame, focus returns to the element that opened it, the
  strip appears with `Checking the photos…` until the first request is answered and then `Moving
  to trash · X of 214`, and the
  summary said before that the run goes on in the background

### DELETE-005.24 – The strip opens its panel

- **Given** a running delete, on desktop and on a phone
- **When** the user taps the strip
- **Then** on desktop the panel opens above the strip, on a phone as a bottom sheet, with `X of N
  photos`, the files and space moved, the time left after 30 photos (*counting…* before), one row
  per folder with its count, and *Stop* and *Hide*; the strip is a button with `aria-expanded`, and
  its touch target is at least 44 px

### DELETE-005.25 – Hide leaves the run under Background jobs

- **Given** a running delete
- **When** the user presses *Hide*
- **Then** the strip goes, the run goes on, *Background jobs* shows it with its count, and opening
  it there shows the strip and panel again

### DELETE-005.26 – The run survives navigation and culling goes on

- **Given** a running delete started on the *Library* screen
- **When** the user opens another screen and a folder of the run
- **Then** the run goes on, the *Library* rows count their rejects down as chunks are answered, the
  folder's queued photos show dimmed with a *queued* badge (*moving* while in flight) and leave the
  grid as their answer lands, and flags still save; no sidecar is written for a photo the run
  holds, so a move under way never reports its sidecar as gone

### DELETE-005.27 – A second delete joins the running queue (gap)

- **Given** a running delete of 214 photos, and a second delete of 20 photos confirmed meanwhile,
  3 of them already queued
- **When** the second summary is confirmed
- **Then** there is still one job and one strip, the total becomes 231, the second run's folders
  are added to the panel, and the 3 photos are not sent twice; a delete confirmed while the strip
  shows an end joins the same way and the job runs again

### DELETE-005.28 – Rescuing a queued photo takes it out of the queue

- **Given** a running delete with a photo still queued
- **When** the user opens it and presses *Rescue* (or unflags it in the cull)
- **Then** its flag is saved unflagged, it leaves the queue and the stored queue, its *queued*
  badge goes, and the total drops by one; a photo already in a request in flight stays with the
  server's check (`decisionChanged`, DELETE-005.13)

### DELETE-005.29 – Failures show per folder and only they are tried again

- **Given** a run in which 3 photos of one folder could not be moved because their files are locked
- **When** the run ends
- **Then** the strip turns amber with `Moved X of N · 3 failed` and comes back if it was hidden,
  the folder's row names the cause (`3 photos: File is locked (another process is writing to it).
  Nothing of them moved.`), the panel says they stay rejected in their folder, and *Try again*
  sends only those 3 photos, whose files are listed afresh

### DELETE-005.30 – One request in flight, the first with one picture

- **Given** a delete of 500 pictures
- **When** it runs
- **Then** never more than one trash request is in flight, the first carries 1 picture, and every
  picture is sent exactly once

### DELETE-005.31 – Too many requests waits and sends again

- **Given** a running delete
- **When** a trash request answers `429`
- **Then** nothing of the chunk counts as moved or failed, the strip says `Waiting: the server asks
  for a pause`, and after 60 s (an injected scheduler) the same chunk is sent again; the third
  `429` in a row for one chunk fails it like DELETE-005.32

### DELETE-005.32 – A failed or unanswered request fails its chunk

- **Given** a running delete with chunks left
- **When** a trash request fails (network error, `5xx`) or does not answer within 90 s
- **Then** its photos count as failed (`No answer in time: it may have run on the server` after a
  timeout), the next chunk is sent, and after 3 failed requests in a row no further chunk is sent:
  the rest count as *Not sent*, the run ends *partial* and *Try again* sends the failed and not
  sent photos with fresh listings

### DELETE-005.33 – Protected originals are refused before the start

- **Given** `protect_originals` on, a page loaded before the admin turned it on, and a stored queue
- **When** the page loads, the user confirms a delete, and a chunk answers `403 protected`
- **Then** no delete is offered (DELETE-005.3) and the stored queue offers only *Cancel delete*
  with the switch named; a run whose request answers `403 protected` sends nothing more, removes
  the stored queue and ends *failed* with `Deleting and moving is turned off by the
  administrator.`

### DELETE-005.34 – The queue is stored after each answer

- **Given** a running delete of user `alice`
- **When** the run starts and each chunk is answered
- **Then** `localStorage` holds, under a key naming `alice`, the run id, the folders and, per
  picture not yet answered, its files' ids and ETags and `expect: rejected`, no file names; an
  answered, rescued or stopped picture is gone from it, and an end removes the entry

### DELETE-005.35 – After a reload the run is offered to resume

- **Given** a stored queue of 120 photos and no tab running it
- **When** honeycomb opens
- **Then** the strip shows `Delete paused: 120 photos not moved yet` and `Tap to resume or cancel`,
  the panel *Delete paused* with its folders at 0 and `The photos stay rejected in their folders
  until you resume.`, with *Resume* and *Cancel delete*; *Resume* sends the stored pictures with
  their stored ETags and `expect: rejected`, and pictures changed or rescued meanwhile answer
  `decisionChanged` or `changed`, stay in place and are counted as stayed (DELETE-005.13), and the
  result panel says `2 photos stayed in place: they changed or were rescued since the listing.`

### DELETE-005.36 – Cancel delete forgets the stored queue

- **Given** the offer to resume a stored queue
- **When** the user presses *Cancel delete*
- **Then** the entry is removed, no request is sent, the photos stay rejected in their folders,
  and the strip goes

### DELETE-005.37 – A second tab never resumes a live run

- **Given** a run in one tab, and honeycomb opened in a second tab of the same browser
- **When** the second tab starts
- **Then** it offers no resume while the first tab holds the run's Web Lock, and offers it once
  the first tab is closed

### DELETE-005.38 – A stored queue it cannot read is dropped

- **Given** a stored entry that is not valid JSON, has an unknown version, or belongs to another
  user's key
- **When** honeycomb opens
- **Then** an invalid entry of this user is removed and logged with no offer, and another user's
  entry is neither offered nor removed

### DELETE-005.39 – Without storage the run goes on without resume

- **Given** a browser where `localStorage` cannot be written
- **When** a delete runs
- **Then** the run goes on, and the panel says `This run cannot resume after a reload`; a run
  that is stored says `Reloading the page pauses the run; honeycomb offers to resume it.`

### DELETE-005.40 – Closing the tab mid-request asks first

- **Given** a background run with a request in flight
- **When** the user reloads or closes the tab
- **Then** the browser asks before it leaves; with no request in flight (waiting, paused, an end)
  it does not ask

### DELETE-005.41 – One status region tells the run

- **Given** a run of 214 photos
- **When** it starts, passes each quarter, ends and is restored
- **Then** the one `role="status"` region announces `Moving 214 photos to trash. It runs in the
  background.`, `Moving to trash: X of 214 photos` at 25, 50 and 75 %, the end (with the failed
  count when partial) and `Restored N photos. They are rejected again.`, and nothing in between

### DELETE-005.42 – Reduced motion stills the strip

- **Given** the browser asks for reduced motion
- **When** the strip and panel appear, the ring runs and photos leave the grid
- **Then** nothing slides or spins: the panel appears in place, the checking ring is static, and
  photos leave the grid without an animation

### DELETE-005.43 – The library figures stay put while a run goes on

- **Given** a background run of 4,412 photos while the *Library* screen shows `40,754 of 45,166
  photos open, 228 of 2,258 folders done`
- **When** the run's requests are answered, one after the other, and when the run ends
- **Then** the progress card never shows *Counting…* and never changes its height because of the
  run: the folders are not read during the run, and once it ends they are read once more without
  showing the scan, so the figures change in place when the new rows land

## History

- 2026-12-08: written for the owner's approval of the design study, variant A.
- 2026-12-08: the result says *Close*, not *Done*: the glossary keeps *Done* for leaving a mode.
- 2026-12-08: DELETE-005.20: the review tiles ask for a preview tier the image endpoint serves.
- 2026-12-08: the listing reads only folders with a rejected file (DELETE-005.21), and its timeout
  is a criterion (DELETE-005.22); found in the 0.8.0 release acceptance on a phone.
- 2026-12-09: the run goes to the background (owner approval of `background-delete.html`, ADR
  0093): .11, .12, .14, .15 and .19 rewritten for the job strip, .23 to .42 added, all gaps for
  the build; the mockup's *Keep it*, *Discard* and *Done* are *Rescue*, *Cancel delete* and
  *Close* by the glossary.
- 2026-12-09: the job strip and its panel are built for the *Library* delete (D1): the gaps of the
  run close except .27 (the grid delete joins in D2) and .33 (the stored queue, D3); the checking
  ring lasts until the first answer, and a folder's cause reuses the trash report's reason text.
- 2026-12-09: the stored queue, its Web Lock, *Resume* and *Cancel delete* after a reload and the
  leave guard while a request is in flight are built (D3): .33 to .40 close; a delete confirmed
  while one is paused takes the paused pictures along, and without Web Locks (an insecure
  context) the lock is granted at once.

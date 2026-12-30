# DELETE-005 – Delete rejected photos across folders

- Status: accepted
- Area: delete
- Origin: Owner approval 2026-12-08 of the design study *Delete rejected photos globally*, variant A
  (mockup `docs/dev/mockup/delete-rejected/`), ADR 0091, ADR 0090; owner approval 2026-12-08 of the
  background run (mockup `docs/dev/mockup/background-delete.html`), ADR 0093; owner request
  2026-12-15: the run goes on on the server, ADR 0108
- Depends on: DELETE-001, DELETE-002, FOLDERS-007, APP-005

## Purpose

A user who culled many folders frees the space of every rejected photo from the *Library* screen in
one run: for one folder, the shown level or the whole library, after a reject review where single
pictures are rescued, and with a way back through the Nextcloud trash bin.

## Behaviour

The progress card of the *Library* screen names the rejected photos of the shown level and offers
*Delete rejected…*; every folder row's ⋯ menu offers *Delete N rejected…* for that folder. Both open
the same flow: **scope** (*Only <folder>*, *<level> and subfolders*, *Whole library*, plus the
*Include folders shared by you* and *Only folders marked done* switches, both off) → **reject
review** (every rejected picture grouped by folder; a tap rescues one, which saves it unflagged,
database only) → **summary** (photos, files, *freed later*, pairs, singles, XMP sidecars, the folder
list, *Not touched*, trash retention and a backup note; *Cancel* has the focus; the whole library or
more than 1,000 photos needs the word *delete* typed, and one line says the run goes on in the
background) → **background run** (the dialog closes at once; the server moves the pictures with
`expect: rejected` in a run of its own, shown in the job strip, below) → **end** in the strip's
panel (*Close*, *Restore N*, *Try again*, the skipped and failed photos). The rejects come from `GET
/api/v1/library/rejects` (ADR 0090); a run is undone by `POST /api/v1/trash/restore` (ADR 0091).
With `protect_originals` on, a lock line replaces the entries and both endpoints answer 403
`protected`
([ADR 0079](../../adr/0079-protect-originals-switch.md)). Rejects that exist only in an XMP
sidecar are not part of it, and the scope step says so. Immich is not part of it.

**Background run** (ADR 0093, ADR 0108).

A confirmed delete starts the user's **server run** (`POST /api/v1/library/rejects/run`): the
server keeps the pictures, fixed at that moment, and moves them chunk by chunk, driven by the open
page and, with every page closed, by the cron job, until each has an answer. The run goes on when
the user leaves the view, reloads, closes the tab or the browser; the app takes it up when it opens
again, on any device. In the tab it is one job of `useJobs()` (ADR 0086), kind *trash*, owned by
the app shell, that mirrors the server's run. It shows in the **job strip**: on desktop a floating
card at the bottom right of the app content, on a phone a full-width bar above the thumb zone,
where it never covers the grid's end row (DELETE-005.55). The
strip shows a ring, the first line (*Moving to trash · X of N*), a bar and the second line (the
current folder and the time left). Tapping it opens the **panel** (a popover above the strip on
desktop, a bottom sheet on a phone): *X of N photos*, a bar, files and space moved, the time left,
one row per folder with its own count and bar, a note that culling can go on and that the server
goes on without the page, and *Stop* and *Hide*. *Hide* hides the strip; the run then shows only
under *Background jobs* (APP-001.32, .33), from where it opens again. The grid delete of DELETE-002
and *Remove RAWs…* of DELETE-003 join the same run (DELETE-002.49).

| State | Strip, first line | Panel actions | Leaves by |
|---|---|---|---|
| checking | *Checking the photos…*, ring spinning | *Stop*, *Hide* | the first answer → running |
| running | *Moving to trash · X of N* | *Stop*, *Hide* | the server ends the run → done, partial or failed (nothing moved); *Stop* → stopping; a file the trash bin would not keep → asking |
| asking | *A decision waits* | the warning dialog | *Cancel* or *Delete permanently* → back, the server went on meanwhile |
| stopping | *Stopping…* | none | the chunk in flight answered → stopped |
| done | *Moved N photos to trash*, green | *Restore N*, *Close* | *Close* → gone; *Restore* → restoring |
| partial | *Moved X of N · F failed*, amber | *Restore X*, *Try again*, *Close* | *Try again* → running; *Close* → gone |
| stopped | *Stopped: moved X of N* | *Restore X*, *Close* | *Close* → gone |
| failed | *Not moved*, the reason, red | *Close* | *Close* → gone |
| restoring | *Restoring · X of N* | none | answered → restored |
| restored | *Restored N photos*, green | *Close* | *Close* → gone |

The run's state lives on the server (`docs/dev/state-matrix.md`); *Close* of an end forgets it on
every device. Restore and the strip's states after the end live in the tab only.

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
  its members and its sidecars as `{fileId, name, size, etag}` and `keepRaw`, true when any member
  is marked *Keep RAW*; the picked, undecided and half
  rejected pictures are not in it

### DELETE-005.5 – The listing classifies shared, read-only and done folders

- **Given** a folder the user shares with someone, a folder below a shared one, a folder holding a
  shared file, a read-only folder and a folder marked done, each with a rejected picture
- **When** the listing runs for the whole root
- **Then** each folder is in it with `shared`, `writable` and `done` saying so, and the others say
  `false`, `true` and `false`; an expired share still counts, a received share inside the folder only
  once the user shares it on
- **Then** the user's shares are read once per listing, after its folders (ADR 0135), so a share made
  while they are read counts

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
  second saves them rejected again, and *Continue: delete N* counts without the rescued one; both
  saves keep the picture's *Keep RAW*
- **And** the rescued picture's folder shows it unflagged when it is opened next, also while its
  sidecar still states rejected (DECISIONS-001.47)

### DELETE-005.9 – The summary says what moves and what stays

- **Given** 3 folders with 10 rejected pictures: 6 pairs, 4 singles and 5 XMP sidecars, of 120 MB,
  and a shared folder left out
- **When** the user continues from the review
- **Then** the summary shows `10` photos, `21` files and `120 MB` *freed later* (for the very
  photos the card line named, the line's figure, so both read one size; after a rescue the real
  file sizes), `6 pairs (JPEG + RAW) · 4 singles · 5 XMP sidecars`, the folder list, `Not
  touched:` with the shared folder, and the trash retention and backup note; *Cancel* has the
  focus

### DELETE-005.10 – Enter never deletes, a large delete is typed

- **Given** the summary of the whole library, or of more than 1,000 photos
- **When** the user presses Enter, then types `delete` into the confirmation field
- **Then** Enter moves nothing, *Move N files to trash* stays disabled until the field says
  `delete` in any case (`Delete` and `DELETE` count, spaces around it do not matter), and a smaller
  delete of one folder needs no typing
- The field turns off the keyboard's capitals and corrections (`autocapitalize="none"`,
  `autocorrect="off"`): a phone or iPad keyboard that capitalised the first letter left the button
  disabled without a word

### DELETE-005.11 – The server moves whole pictures in chunks with `expect: rejected`

- **Given** a confirmed delete of 2 folders
- **When** the run starts
- **Then** the page posts the pictures once, the server sends them to the trash endpoint's service
  with `expect: rejected` and the ETags of the listing, whole pictures in chunks of 10 pictures and
  at most 500 files, one chunk at a time, saved after each (ADR 0108), and the strip shows `Moving
  to trash · N of M`

### DELETE-005.12 – Stop ends after the running chunk

- **Given** a running delete with chunks left
- **When** the user presses *Stop* in the panel
- **Then** the strip says `Stopping…` at once, the server sends no further chunk, the chunk in
  flight is answered (a run no worker holds ends at once), what moved stays in the trash bin, and
  the strip ends `Stopped: moved X of N` with the count of rejected photos not moved and *Restore X*

### DELETE-005.13 – Rescued, changed or vanished meanwhile is skipped and counted

- **Given** a picture rescued on another device after the listing, a file changed since and a file
  deleted since
- **When** the run reaches them
- **Then** they answer `decisionChanged`, `changed` and `notFound`, nothing else is moved in their
  place, and the result says how many photos stayed

### DELETE-005.14 – No trash bin or too large asks before deleting for good

- **Given** a background run, and a file the trash bin would not keep
- **When** the server answers it `noTrashBin` or `tooLarge`
- **Then** the server leaves the file in place and goes on with the run; the page that sees the
  answer says `A decision waits`, comes back if it was hidden, and opens the permanent warning of
  DELETE-002 naming the file with *Cancel* focused; only a confirm queues that file again to be
  deleted for good (`POST …/run/permanent`), and nothing is deleted for good without it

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
  strip appears with `Checking the photos…` until the server's first answer and then `Moving to
  trash · X of 214`, and the summary said before that the run goes on in the background

### DELETE-005.24 – The strip opens its panel

- **Given** a running delete, on desktop and on a phone
- **When** the user taps the strip
- **Then** on desktop the panel opens above the strip, on a phone as a bottom sheet, with `X of N
  photos`, the files and space moved, the time left after 30 photos (*counting…* before), one row
  per folder with its count, and *Stop* and *Hide*; the strip is a button with `aria-expanded`, and
  its touch target is at least 44 px
- The panel's title says the phase: *Moving to trash* while it runs, *Moved to trash* at a green or
  stopped end, *Moved to trash, with problems* at a partial end, and *Not moved* at a failed end,
  as the strip does, so a run that moved nothing never reads as moved

### DELETE-005.25 – Hide leaves the run under Background jobs

- **Given** a running delete
- **When** the user presses *Hide*
- **Then** the strip goes, the run goes on, *Background jobs* shows it with its count, and opening
  it there shows the strip and panel again

### DELETE-005.26 – The run survives navigation and culling goes on

- **Given** a running delete started on the *Library* screen
- **When** the user opens another screen and a folder of the run
- **Then** the run goes on, the *Library* rows count their rejects down as chunks are answered, the
  folder's photos not answered yet show dimmed with a *queued* badge and leave the grid as their
  answer lands, and flags still save; no sidecar is written for a photo the run holds, so a move
  under way never reports its sidecar as gone
- **Then** a flag given to such a photo is in its sidecar from the next visit on; a rating, label
  or tag is taken back, and the message says that the photo waits for the trash

### DELETE-005.27 – A second delete joins the running run

- **Given** a running delete of 214 photos, and a second delete of 20 photos confirmed meanwhile,
  3 of them already in the run
- **When** the second summary is confirmed
- **Then** the server adds the 17 others to the same run, there is still one job and one strip, the
  total becomes 231, the second run's folders are added to the panel, and the 3 photos are not
  sent twice; a delete confirmed after the run ended starts a new run
- A delete confirmed while the run stops (DELETE-005.12) moves its own photos only: those the run
  had not sent yet answer `skipped` and stay, and the panel says *Stop* came before them; a file
  that went meanwhile counts for the later delete when that holds it, and a confirm to delete for
  good that was not sent yet is taken back
- *Try again* and a confirmed permanent delete after *Stop* send only the photos they name, never
  those *Stop* held back

### DELETE-005.28 – Rescuing a photo of the run keeps it in place

- **Given** a running delete with a photo not answered yet
- **When** the user opens it and presses *Rescue* (or unflags it in the cull)
- **Then** its flag is saved unflagged, and when the run reaches it the server's check answers
  `decisionChanged`: it stays in its folder and counts as stayed (DELETE-005.13)

### DELETE-005.29 – Failures show per folder and only they are tried again

- **Given** a run in which 3 photos of one folder could not be moved because their files are locked
- **When** the run ends
- **Then** the strip turns amber with `Moved X of N · 3 failed` and comes back if it was hidden,
  the folder's row names the cause (`3 photos: File is locked (another process is writing to it).
  Nothing of them moved.`), the panel says they stay rejected in their folder, and *Try again* has
  the server send only those 3 photos again, with the files and ETags of the start; a run in which
  every photo failed offers it too

### DELETE-005.30 – One request in flight, the first with one picture (removed)

Replaced by the server run of ADR 0108: the server sends the chunks (DELETE-005.11, ADR 0108).

### DELETE-005.31 – Too many requests waits and sends again (removed)

Replaced by the server run of ADR 0108: the page sends no trash request; a step that fails is
asked again (DELETE-005.46).

### DELETE-005.32 – A failed or unanswered request fails its chunk (removed)

Replaced by the server run of ADR 0108: the server answers each chunk; a thrown call is sent again (DELETE-005.48).

### DELETE-005.33 – Protected originals are refused before the start

- **Given** `protect_originals` on, a page loaded before the admin turned it on, and a run going on
- **When** the page loads, the user confirms a delete, and the server reaches its next chunk
- **Then** no delete is offered (DELETE-005.3), a start answers `403 protected` and the strip ends
  *failed* with `Deleting and moving is turned off by the administrator.`, and the server ends the
  running run *failed* with the reason `protected`, the rest counted as not sent

### DELETE-005.34 – The queue is stored after each answer (removed)

Replaced by the server run of ADR 0108: the run is saved on the server (DELETE-005.44).

### DELETE-005.35 – After a reload the run is offered to resume (removed)

Replaced by the server run of ADR 0108: the app takes the server's run up (DELETE-005.46).

### DELETE-005.36 – Cancel delete forgets the stored queue (removed)

Replaced by the server run of ADR 0108: there is no stored queue; *Stop* ends the run (DELETE-005.12).

### DELETE-005.37 – A second tab never resumes a live run (removed)

Replaced by the server run of ADR 0108: the server lets one worker hold the run (DELETE-005.47).

### DELETE-005.38 – A stored queue it cannot read is dropped (removed)

Replaced by the server run of ADR 0108: a stored run the server cannot read is forgotten (DELETE-005.44).

### DELETE-005.39 – Without storage the run goes on without resume (removed)

Replaced by the server run of ADR 0108: the run needs no browser storage.

### DELETE-005.40 – Closing the tab mid-request asks first (removed)

Replaced by the server run of ADR 0108: closing the tab no longer stops the run, so nothing asks.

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

### DELETE-005.44 – The run lives on the server and ends with every page closed

- **Given** a confirmed delete of 12 photos, `files_trashbin` on and the originals not protected
- **When** the page posts it, then is closed, and cron runs
- **Then** the server stores the run with the pictures fixed at that moment and moves nothing yet,
  the cron job (`TrashRejectedPictures`) moves them to the trash bin until the run ends `done`; a
  malformed start (no list, a picture without files, a file id twice) stores nothing and answers
  400, a trash bin turned off answers 409 `trash-bin-disabled`, a run of a user that no longer
  exists is forgotten, and a stored run that cannot be read is logged and forgotten

### DELETE-005.45 – The open page steps the run

- **Given** a running run and the page open
- **When** the page asks `POST …/run/step` with its cursor
- **Then** the server moves chunks for at most 3 s, saving after each, and answers the run with
  the answers landed after the cursor; while another worker holds the run it moves nothing and the
  page asks again after 2 s
- The cursor counts every answer landed, so a picture sent again counts again; each picture
  answers once, with its latest answer, and one a later delete replaced (DELETE-005.27) answers
  only once it is answered again, under the id that delete gave it
- A step does no work per file beyond the checks and the move itself: core's move into the trash
  bin takes most of its time (35–39 ms a file on SQLite, measured 2026-12-16), the waits that keep
  files of one name in different seconds (ADR 0037) the rest, so a step is not batched further

### DELETE-005.46 – The page takes up the run from any device

- **Given** a run started on another device or before a reload, running or ended
- **When** honeycomb opens, or the server cannot be reached for a while
- **Then** the app reads the run in full (`GET …/run?after=0&full=1`), shows a running one in the
  strip and steps it to its end, shows an ended one with its end without announcing it, and shows
  nothing without a run; a step that fails says `Cannot reach the server. The run goes on there;
  honeycomb asks again.` and asks again after 10 s; *Close* of an end forgets the run on the
  server, and a run the server no longer knows leaves the strip

### DELETE-005.47 – A run interrupted resumes from its saved position

- **Given** a worker that died after its trash call but before it saved the answers, its lease
  still held
- **When** another worker runs before and after the lease of 300 s ran out
- **Then** it leaves the run alone before, and after it sends the chunk again: the files moved
  before answer `notFound`, so no file is deleted twice, and the run ends `done`. A worker that is
  alive but slow keeps the run: it renews the lease after a picture once the lease is 60 s old, so a
  chunk that takes longer than 300 s is not taken over and every file it moved answers `trashed`; a
  renewal that fails is logged and the answers stand

### DELETE-005.48 – A trash call that throws is sent again, then fails

- **Given** a running run whose trash call throws (the database cannot be read)
- **When** the run is stepped
- **Then** the chunk is sent again on the next step, and after 3 throws in a row its pictures
  answer `failed` and the run goes on; *Try again* sends them once more

### DELETE-005.49 – The cron job gives every user a turn

- **Given** several users with a running run and a cron run of at most 240 s for all of them
- **When** the cron job goes on with the runs
- **Then** each user in turn moves pictures for an equal share of the seconds left (at least 1 s),
  so a long run of an earlier user cannot use the whole budget and later users get a turn at
  every cron run; seconds an earlier user leaves unused go to the later ones

### DELETE-005.50 – Every result of a file has its own words

- **Given** a run whose photos stayed with each result the server can give: `notFound`, `changed`,
  `notPermitted`, `noTrashBin`, `tooLarge`, `locked`, `failed`, `skipped`, `decisionChanged`,
  `keeperChanged` and `notOrphaned`, or whose start the server did not accept
- **When** the panel names the cause of a folder's photos
- **Then** each result says its own words, no two the same; `Could not move the file to the trash
  bin` stands for `failed` alone, a result this client does not know counts as `failed`, and a
  start the server did not accept says `The server did not take the delete, so nothing moved`
  for every photo of the run, not that each file failed to move; a start that never reached the
  server (DELETE-005.52) says `Could not reach the server, so the delete did not start`, and one
  the app could not send says `honeycomb could not send the delete, so nothing moved`

### DELETE-005.51 – A chunk that moves no file is logged

- **Given** a chunk of the run in which no file went to the trash bin
- **When** the server has the answers and not every file was already gone
- **Then** it logs one warning, `A chunk of the delete-rejected run moved no file`, with the user,
  the number of pictures and the count of each result, so a run that fails is told from the log; a
  chunk that moved a file, or whose files were all gone before, logs nothing

### DELETE-005.52 – A start that gets no answer is sent once more

- **Given** a confirmed delete whose start request gets no answer: the browser gave up before the
  server answered (Safari fails a POST on a kept-alive connection the server already closed, and
  the request never reaches the server)
- **When** the app starts the run
- **Then** it sends the start once more at once; the server joins a second start into the run it
  holds (DELETE-005.27), so a start that did arrive is not doubled. A second start without an
  answer ends the run failed with `Could not reach the server, so the delete did not start` for
  every photo; an error before the request went out (the app's own) ends it with `honeycomb could
  not send the delete, so nothing moved`; a start the server answered with an error is not sent
  again (DELETE-005.50). In each case no file moved, the photos stay rejected in their folders,
  and the error is logged in the browser

### DELETE-005.53 – A large start goes in parts of at most 16 KiB

- **Given** a confirmed delete whose start would carry more than 16 KiB of JSON (about 70
  pictures; 640 RAW+JPEG+XMP pictures make about 150 KB)
- **When** the app starts the run
- **Then** it posts the pictures in parts of whole pictures, each at most 16 KiB, one after the
  other: the first part starts the run as a start of DELETE-005.44 (or joins the running one,
  DELETE-005.27), each later part posts `runId` with the run's id and joins that run; the app then
  reads the run in full once and shows it. A later part answers the run without its pictures, so
  the parts never answer the growing run again and again
- A later part joins like a second delete (DELETE-005.27, nothing sent twice) but keeps a Stop,
  and opens a run that ended `done` meanwhile again, so its pictures move in the same run; a part
  whose run is gone (dismissed, or replaced on another device) answers 404 `job-not-found` and
  stores nothing
- A part of a stopped start that arrives after another confirm lifted the Stop joins and moves: the
  server cannot tell it from a part of that confirm (ADR 0138)
- Each part is sent once more without an answer (DELETE-005.52). A part that fails after the run
  started ends its photos and those of the parts after it failed with the reason of DELETE-005.50
  (`Could not reach the server, so the delete did not start`, or the server's refusal), while the
  run moves what reached it; the panel shows them per folder, they stay rejected in their
  folders, and *Try again* checks and sends them again (DELETE-002.10)
- Why: the owner's prod run of 640 pictures never reached Nextcloud while one of 57 did; a
  limit on the request body in front of Apache dropped the large start without a trace in
  Nextcloud's logs (2026-12-17). 16 KiB is above the 57-picture start that went through; the
  write rate limit (600 a minute) holds the largest run of 20,000 pictures in about 300 parts

### DELETE-005.54 – The strip stays above the selection action bar

- **Given** a job strip (running or ended) and a selection action bar at the foot of the page, on a
  phone or a tablet
- **When** the page shows both
- **Then** the strip stands above the action bar, never over it, so every action of the bar can be
  tapped while the strip is shown (release acceptance 0.19.0: the strip covered Pick, Reject and
  Delete on 390x844 and 412x915)

### DELETE-005.55 – The strip never covers the grid's end row on a phone

- **Given** a phone width and a job strip over a grid
- **When** the grid is scrolled to its end
- **Then** the strip covers no control of the end row, as BROWSE-003.28 says

### DELETE-005.56 – One cron run keeps every user's photos in their own trash bin

- **Given** two users, each with a running run and every page closed
- **When** one execution of the cron job goes on with both runs
- **Then** each user's files lie in that user's own trash bin and both runs end `done`: the job
  tears Nextcloud's file system down before each user, as it otherwise keeps the first user's root
  for the whole process and the trash bin then deletes a later user's files for good; a file that
  still reached no trash bin answers `failed` (DELETE-001.26)

### DELETE-005.57 – A cron run acts in the user's name

- **Given** running runs of two users and no page open
- **When** the cron job goes on with them
- **Then** Nextcloud's activity records each user's files as trashed by that user, not by a
  "remote account", so it sends the user no notification about their own delete
- **Then** the job names the user (`IManager::setCurrentUserId`) only around that user's step and
  puts the previous actor back, also when the step throws; what is deleted, and when, is unchanged,
  other people who share the folder are notified as before, with the user's name, and
  notifications that already exist stay

### DELETE-005.58 – Shares that cannot be read fail the listing

- **Given** Nextcloud or one of its share providers cannot read the user's shares
- **When** the listing runs with a rejected picture in its scope
- **Then** it answers 500 `internal` with a reference and logs the error; no folder is reported as
  not shared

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
- 2026-12-15: the run moves to the server (owner request, ADR 0108): .11 to .14, .23, .26 to .29
  and .33 rewritten, .30 to .32 and .34 to .40 removed (no client requests, stored queue, Web Lock
  or leave guard), .44 to .48 added; the *waiting* and *paused* states go; a rescued photo stays in
  the run and the server's check skips it; *Try again* sends the start's files again; a file the
  trash bin would not keep no longer pauses the run.
- 2026-12-15: .49 added: the cron job shares its budget between users (follow-up of PR #857).
- 2026-12-15: .50 and .51 added: every result has its own words, a start the server did not accept
  says so, and a chunk that moves no file is logged (prod run of 0.13.0 showed `Could not move the
  file to the trash bin` for all photos with nothing in the log).
- 2026-12-16: .52 added and .50 extended: a start without an answer is sent once more, and a start
  that never reached the server or was never sent says so (prod 0.13.0 on Safari showed `Could not
  move the file to the trash bin` for 663 photos while the server never saw the start); .24: a
  failed end titles its panel *Not moved*.
- 2026-12-17: .53 added: a start goes in parts of at most 16 KiB that join one run (prod 0.13.0: a
  start of 640 pictures, about 150 KB, never reached Nextcloud on Brave for Android and Safari;
  one of 57 pictures did); .10: the typed word counts in any case and the field turns off
  capitals, which a phone keyboard put in.
- 2026-12-20: .54 added: the job strip stands above the selection action bar (release acceptance
  0.19.0).
- 2026-12-26: .47: a worker renews its lease in the middle of a chunk, so a slow chunk is not taken
  over and *Restore* offers every photo it moved (data-safety review, finding 29).
- 2026-12-26: a rescue keeps *Keep RAW* (.4, .8) and holds against a sidecar that still states
  rejected (data-safety review).
- 2026-12-26: .56 added: the cron job tears the file system down before each user (since #857 the
  files of every user after the first were deleted for good and reported `trashed`).
- 2026-12-26: .47: a worker renews its lease in the middle of a chunk, so a slow chunk is not taken
  over and *Restore* offers every photo it moved (data-safety review, finding 29).
- 2026-12-26: .57 added: a delete the cron job finishes is attributed to the user (seen in
  production: 680 files recorded as deleted by a "remote account", one notification each).
- 2026-12-29: .5: the listing reads the user's shares once instead of once per folder (ADR 0135); .58
  added: shares that cannot be read fail it.
- 2026-12-29: .45: a step takes at most 3 s instead of 10, so the counts and the grid follow; a run
  picture may carry the flag of a chosen photo and the subfolder names of a RAW (ADR 0138); .27: a
  delete confirmed while the run stops, *Try again* and the permanent delete no longer send the
  photos *Stop* held back.
- 2026-12-29: .27 covers the grid: *Review rejects*, *Delete…* and *Remove RAWs…* join the run (ADR
  0138); .29 and .53: *Try again* also after a run that moved nothing, and for the photos of a part
  that did not start.
- 2026-12-30: .26: a rating, label or tag of a waiting photo is refused instead of lost.

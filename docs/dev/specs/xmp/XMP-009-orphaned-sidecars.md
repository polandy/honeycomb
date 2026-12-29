# XMP-009 – Orphaned sidecars

- Status: implemented
- Area: xmp
- Origin: owner request 2026-11-21 (release 0.2.0, "XMP-Leichen bereinigen"); ADR 0047
- Depends on: DELETE-001

## Purpose

A sidecar whose photo was deleted outside honeycomb stays behind and clutters the folder. The page
*Orphaned sidecars* finds these sidecars in one folder tree or the whole library, shows them
without changing anything, and moves them to the trash bin only after the user confirms.

## Behaviour

- An **orphaned sidecar** is an `.xmp` file with no media file in its own folder that it belongs
  to. A media file is a photo (PhotoFiles::isPhoto: an `image/` type or a RAW extension) or a
  video (a `video/` type). Hidden files count as well. The sidecar `<stem>.xmp` belongs to a media
  file whose name is `<stem>` (the digiKam and darktable form, `IMG_0001.CR2.xmp`), whose name
  without its last extension is `<stem>` (the Adobe form, `IMG_0001.xmp`), or, for a darktable
  duplicate `IMG_0001_01.CR2.xmp`, whose name is `IMG_0001.CR2`. Names compare ignoring case,
  in every alphabet, as the cull does (XMP-009.34).
- *Orphaned sidecars* is a view of the app that opens from the navigation; the old address
  `/apps/honeycomb/orphaned-sidecars` redirects to it. It
  shows the user's folders to choose one, its subfolders always included, and offers *Whole
  library*, which is the user's folder `/`.
- `GET /apps/honeycomb/api/v1/sidecars/orphaned?path=/Photos&cursor=<cursor>` answers
  `{"sidecars": [{"fileId": 9, "etag": "…", "path": "/Photos/IMG_0001.CR2.xmp", "size": 4096}],
  "nextCursor": "<cursor>"}`: the orphaned sidecars of the folder and every folder below it,
  folder by folder in name order. A page ends after the folder in which it looked at its 1,000th file;
  `nextCursor` names that folder, `/` for the chosen folder itself, `null` when the walk is through.
  Hidden and unreadable folders, and folders of another mount (a share, a group folder, external
  storage), are skipped, as on the similarity page (SERIES-004). `404` for a path that is not the
  user's folder, `403` when it is not readable, `400` for a cursor that is not such a path. The
  scan changes nothing.
- *Find orphaned sidecars* starts the scan as a background job (APP-001.32): it asks for the pages
  one after another and lists every orphaned
  sidecar by folder: the folder's path, how many and how large, then each file name and size;
  above the list the total count and size. When none is found the page says *No orphaned
  sidecars found.*
- Nothing is moved before the user presses *Move N sidecars to trash*. A new scan or a new folder
  drops the list.
- The move is a **server job** of the user (ADR 0099). `POST /apps/honeycomb/api/v1/sidecars/orphaned/job`
  with `{"path": "/Photos", "sidecars": [{"fileId": 9, "etag": "…", "path": "/Photos/IMG_0001.CR2.xmp",
  "size": 4096}]}`, at most 50,000, each once, stores the confirmed list and answers the job's state
  `{"job": {"path": "/Photos", "state": "running", "total": 1, "answered": 0, "trashed": 0, "freed":
  0}}`; nothing moves yet. One job per user: `409` with the error `job-running` while one runs; a
  start after an ended job replaces it. `400` for a malformed list, `403 protected` while the
  originals are protected, `409` when the trash bin app is off for the user; nothing is stored then.
- `POST …/job/run` moves the job's next sidecars for about 10 s, 20 at a time, and answers its
  state; the background job `TrashOrphanedSidecars` does the same at every cron run, for every
  user's job, at most 240 s a run. One worker at a time: a worker holds the job for 300 s after its
  last chunk, and another worker leaves it alone meanwhile. The job is saved after every chunk.
- Each sidecar is checked again right before its move and answered with one of DELETE-001's
  results: `trashed`, `notFound` (gone, or no longer an `.xmp` file of the user), `changed`
  (another etag), `notPermitted`, `noTrashBin`, `tooLarge`, `locked`, `failed`, or `notOrphaned`
  when a media file it belongs to is now in its folder. A sidecar the trash bin would not keep is
  never deleted for good. Files of one name go to the trash bin in different seconds (ADR 0037).
- `GET …/job` answers `{"job": null}` or the state: `running`, `stopping`, `done`, `stopped`, or
  `failed` with a `reason` (`protected`, `trashBinDisabled`) when the server cannot go on; an ended
  job adds `skipped` (each sidecar with its `result`) and `left` (those without an answer).
  `POST …/job/stop` stops it after the chunk in flight; `DELETE …/job` forgets an ended job.
- The scan shows a bar without a total, with the sidecars found so far, their size, the folders they
  lie in and the folder it is looking at, and offers *Pause*, *Resume* and *Stop*. *Stop* keeps the
  list found so far. The record of a going scan (folder and cursor) is kept in the browser, so a
  reload offers *Resume scan*.
- The move shows as a background job (APP-001.32): the button turns busy at the click, the count
  reads *0 of N sidecars moved* from the first frame and grows with each run answer; *Stop* lets
  the chunk in flight finish. While it runs the page says the move goes on without it. The page
  runs the job while it is open; honeycomb takes up the user's job when it opens, from any tab or
  device, and shows it in the job strip. Scan and move never run at the same time: while one runs
  the view says *Locked while a job is running*.
- The move ends *done*, *partial* (some skipped by the server with their reason, or left), *stopped*
  or *failed*, as in the feedback concept (ADR 0086), with *Retry* for the sidecars with no answer or
  a `locked` or `failed` answer and *Open trash bin*; there is no Undo.
- Then the page says *N moved to the trash bin, M skipped*: the skipped ones are those the server
  answered with another result, listed with their path and reason. After a stopped job it also says
  how many sidecars got no answer; they are never counted as skipped. When two run requests in a row
  get no answer, the page stops following the job and says it may have run on the server; *Retry*
  follows it again.

## Acceptance criteria

### XMP-009.1 – Both sidecar forms with a media file are no orphans

- **Given** a folder with `A.CR2` and `A.CR2.xmp`, `B.JPG` and `b.xmp`, `C.MOV` and `C.MOV.XMP`,
  `D_01.NEF.xmp` and `D.NEF`, and `E.CR2.xmp`, `F.xmp` with no media file
- **When** the user scans the folder
- **Then** the answer lists exactly `E.CR2.xmp` and `F.xmp`

### XMP-009.2 – A sidecar belongs only to a media file of its own folder

- **Given** `/Photos/A.xmp` and `/Photos/2024/A.JPG`, and `/Photos/G.xmp` next to `G.txt`
- **When** the user scans `/Photos`
- **Then** both `A.xmp` and `G.xmp` are listed

### XMP-009.3 – The scan walks the tree folder by folder and changes nothing

- **Given** orphaned sidecars in a folder, its subfolders, a hidden folder, an unreadable folder
  and a shared folder
- **When** the user scans the folder
- **Then** the answer lists those of the folder and its readable, own, visible subfolders in name
  order with file id, etag, user path and size, `nextCursor` is `null`, and no file was deleted

### XMP-009.4 – A page ends after a folder and the next goes on after it

- **Given** more files than a page looks at, spread over the folder and its subfolders
- **When** the user asks for a page and then for the page after its `nextCursor`
- **Then** each page ends after a whole folder, `nextCursor` is `/` for the chosen folder itself, and
  the pages together list every orphaned sidecar once

### XMP-009.5 – The scan refuses a wrong folder or cursor

- **Given** a path that is not a folder of the user, or a cursor with an empty, `.` or `..`
  segment, or without a leading `/`
- **When** the user scans
- **Then** the answer is `404` for the path and `400` for the cursor

### XMP-009.6 – Confirmed sidecars move to the trash bin

- **Given** two orphaned sidecars with their listed etags
- **When** the user confirms them and the job runs
- **Then** both are in the trash bin and both results are `trashed`, in the order sent

### XMP-009.7 – A sidecar that found its media file is skipped

- **Given** an orphaned sidecar from the scan, and a matching photo added to its folder since
- **When** the job moves it
- **Then** its result is `notOrphaned` and the sidecar stays

### XMP-009.8 – A changed, foreign or unrestorable sidecar is skipped

- **Given** a sidecar with another etag, an id that is not an `.xmp` file of the user, an
  undeletable sidecar, one the trash bin would not keep and one outside the user's own storage
- **When** the job moves them
- **Then** the results are `changed`, `notFound`, `notPermitted`, `noTrashBin` and
  `notPermitted`, and none was deleted

### XMP-009.9 – A malformed request or a disabled trash bin touches nothing

- **Given** a list that is not one of file ids, etags, paths and sizes, names a file twice or holds
  more than 50,000 sidecars, or a user whose trash bin app is off
- **When** the user starts the job with it
- **Then** the answer is `400`, or `409` for the trash bin, and no file was deleted

### XMP-009.10 – Nothing moves without the confirmation

- **Given** the page found orphaned sidecars
- **When** the user does not press *Move N sidecars to trash*, scans again or chooses another
  folder; a click on the row of the chosen folder, such as the one library root chosen at the start,
  keeps it chosen
- **Then** no trash request is sent

### XMP-009.14 – A sidecar another request holds is trashed once the lock is free

- **Given** an orphaned sidecar that another request holds under core's file lock
- **When** the job moves it
- **Then** the delete tries again every 50 ms for at most 10 s, as a trash does (DELETE-001.19),
  and the sidecar is `trashed` once the lock is free; a lock held for the whole wait reports `locked`

### XMP-009.11 – The page lists the orphans by folder with count and size

- **Given** orphaned sidecars in two folders over two pages of the scan
- **When** the scan is through
- **Then** the page shows each folder with its count and size, each file, and the total count and
  size

### XMP-009.12 – The page reports what was moved, what was skipped and what got no answer

- **Given** a confirmed list of which the server trashes some and skips others, or whose second
  request fails twice
- **When** the move is through
- **Then** the page says how many moved to the trash bin and how many the server skipped, and lists
  each skipped sidecar with its reason; after the failed request, the sidecars without an answer
  are counted on their own, never as skipped

### XMP-009.13 – The view opens from the navigation

- **Given** the app
- **When** the user opens the navigation
- **Then** *Orphaned sidecars* is listed after *Statistics* and opens the view in the app

### XMP-009.15 – A library-sized move answers request by request inside the time limit (removed)

- **Given** 2,000 orphaned sidecars, a server that moves one in 75 ms and cuts off a request after
  30 s
- **When** the user moves them to the trash bin
- **Then** the first request carries 25, each answered within 5 s doubles the next, one over 15 s
  halves it, no request reaches the limit, and all 2,000 are moved

### XMP-009.16 – A limited or failed request is sent again (removed)

- **Given** a move whose first request fails or answers `429` with `Retry-After`
- **When** the move goes on
- **Then** a `429` is sent again after its wait, at most 60 s, as often as it comes; a failed request
  is sent once more and, if it answers, the run goes on from 25 sidecars per request; a request that
  fails twice stops the run

### XMP-009.17 – The move refuses while the admin protects the originals

- **Given** the admin switch `protect_originals` is on (APP-004.9)
- **When** the user starts the job
- **Then** the answer is `403` with the error `protected`, nothing is stored and no file was touched;
  with the switch off the job starts as before

### XMP-009.18 – The page does not offer the move while the originals are protected

- **Given** the admin switch `protect_originals` is on
- **When** the page lists orphaned sidecars
- **Then** the list shows, and *Move N sidecars to trash* is not offered; a note says that deleting
  and moving is turned off by the administrator

### XMP-009.19 – The view lives in the app and the old address leads to it

- **Given** the app, and a bookmark of `/apps/honeycomb/orphaned-sidecars`
- **When** the user opens *Orphaned sidecars* or the bookmark
- **Then** the view shows inside the app, without a page load of its own; the old address redirects
  to `#open=orphaned-sidecars`, for every user

### XMP-009.20 – The scan and the move show their progress from the first frame

- **Given** a folder to scan, and a list to move
- **When** the user presses *Find orphaned sidecars* or *Move N sidecars to trash*
- **Then** the button is busy before the first request, the scan shows found, size, folders and the
  current folder, the move shows *0 of N sidecars moved* and then the count of answered sidecars

### XMP-009.21 – Pause, Stop and the lock between scan and move

- **Given** a scan or a move that runs
- **When** the user presses *Pause*, *Resume* or *Stop*
- **Then** the scan pauses after its current page and goes on, or stops with the list found so far;
  the move offers no *Pause* and *Stop* ends it after the request in flight; while either runs the
  other cannot start and the view says *Locked while a job is running*

### XMP-009.22 – The move ends in one of four states, and a reload resumes a scan

- **Given** a move that finishes, is stopped, is skipped in part or fails, or a scan the reload cut
- **When** it ends
- **Then** the view says *done*, *stopped: moved X of N*, *partial* with the skipped and left
  sidecars, or *failed*, with *Open trash bin*; after a reload a record of the scan offers *Resume
  scan* from its cursor

### XMP-009.23 – Retry sends only what has no answer or failed

- **Given** a move that ended with sidecars unanswered, `locked` or `failed`
- **When** the user presses *Retry*
- **Then** only those are moved again, as a new job of the same folder, and its report covers them

### XMP-009.24 – A media file added during the move keeps its sidecar

- **Given** two orphaned sidecars in one folder, and a photo another client adds to that folder,
  matching the second, while the first is moved
- **When** the job goes on
- **Then** the second answers `notOrphaned` and stays, since its folder is read again for it

### XMP-009.25 – One server job per user, started from the confirmed list

- **Given** a confirmed list, a malformed one, or a job of the user that still runs
- **When** the user starts the job
- **Then** a valid list is stored and answered as `running` with its total and nothing moved; a
  second start while one runs answers `409 job-running` and keeps the first; a malformed list
  answers `400` and stores nothing; a start after an ended job replaces it
- A start that gets no answer (the browser gave up before the server answered, as Safari does
  for a POST on a kept-alive connection the server already closed) is sent once more at once, as
  the delete-rejected start is (DELETE-005.52); a start the server answered with an error is not
  sent again, and a second start without an answer ends the run failed with nothing moved
- A start of more than 16 KiB of JSON (about 140 sidecars) goes in parts of at most 16 KiB, as the
  delete-rejected start does (DELETE-005.53): the first part starts the job, each later part posts
  `part: true` and adds its sidecars to the user's job of the same path (a sidecar already in it is
  not added again; a Stop stays; a job that ended `done` meanwhile goes on); a part without such a
  job answers 404 `job-not-found` and stores nothing. A part that fails after the job started
  counts its sidecars and those of the later parts as not sent: the report says so and *Retry*
  sends them again, while the job moves what reached it

### XMP-009.26 – The job runs a slice at a time, saved after each chunk, and the page follows it

- **Given** a stored job, and a page open or reloaded
- **When** the page asks the server to run it, or honeycomb opens while it runs
- **Then** each run request moves chunks until its time is up and saves the answers after each
  chunk; a storage error answers that sidecar `failed`, an unexpected failure its chunk, and the job
  goes on; the page shows the counts, takes the job up after a reload and shows its report at the
  end; one failed run request is asked again, two in a row leave the job to the server

### XMP-009.27 – The job ends with every page closed and survives a restart

- **Given** a stored job and no page open, or a worker that died while it held the job
- **When** the background job runs
- **Then** it moves the job to its end within its time, which the users with a job share equally
  (`UserRunRound`, DELETE-005.49); a job another worker holds is left alone until that worker's
  hold runs out, then taken over; a worker that is alive but slow renews its hold after a sidecar
  once it is 60 s old, so its job is not taken over; a stored job that cannot be read is logged and
  forgotten, as is the job of a user that no longer exists

### XMP-009.28 – Stop ends the job after the chunk in flight

- **Given** a running job
- **When** the user presses *Stop*
- **Then** a job no worker runs ends `stopped` at once; a running one ends `stopped` after its chunk,
  with the sidecars without an answer listed as left

### XMP-009.29 – The report of an ended job, until it is dismissed

- **Given** a job that ended
- **When** the page asks for it
- **Then** the answer holds the counts, the freed size, each skipped sidecar with its reason and those
  left; after *Dismiss* (`DELETE …/job`) the answer is `{"job": null}`; a running job is not
  dismissed

### XMP-009.30 – Protected originals turned on mid-job end it

- **Given** a running job, and the admin turns `protect_originals` on
- **When** the job runs again
- **Then** it ends `failed` with the reason `protected` and moves nothing more; the page ends
  *partial* when some sidecars had moved, else *failed*

### XMP-009.31 – One cron run keeps every user's sidecars in their own trash bin

- **Given** two users, each with a running job and every page closed
- **When** one execution of the background job goes on with both jobs
- **Then** each user's sidecars lie in that user's own trash bin and both jobs end `done`; the file
  system is torn down before each user, as in DELETE-005.56

### XMP-009.32 – A sidecar that reached no trash bin is never reported as moved

- **Given** a sidecar Nextcloud deletes for good without an error, although the check before the
  move said its trash bin keeps it
- **When** its delete returns
- **Then** it answers `failed`, not `trashed`, an error with its file id and the user is logged, and
  the other sidecars go on, as in DELETE-001.26

### XMP-009.33 – A cron run acts in the user's name

- **Given** stored jobs of two users and no page open
- **When** the background job runs
- **Then** Nextcloud's activity records each user's sidecars as trashed by that user; the actor is
  named only around that user's step and put back after it, also when it throws (as DELETE-005.57)

### XMP-009.34 – Names compare ignoring case beyond ASCII too

- **Given** a folder with `ÜBERSEE.NEF` and `übersee.xmp`, and `ÉTÉ.JPG` with `été.jpg.xmp` and the
  darktable duplicate `été_01.jpg.xmp`
- **When** the user scans the folder
- **Then** none of these sidecars is listed; `ubersee.xmp`, another name, is

### XMP-009.35 – A busy database never leaves the job locked

- **Given** a read or write of the job, on SQLite with other requests writing at once
- **When** the database is busy while the job's lock is taken or freed, or the read or write fails
  and leaves a transaction open
- **Then** the open transaction is rolled back before the lock is freed, unless it was open before
  the lock was taken; a busy database is waited out as a held lock is, every 50 ms for at most
  10 s; a lock that still cannot be freed is logged and the answer stands; the next request reads
  the job at once. The delete-rejected run (DELETE-005) and an export share this lock

### XMP-009.36 – Reading a job writes nothing

- **Given** no job of any user was ever stored, as at the first open of the app
- **When** the page asks for the job's status, a job is forgotten, or the background job looks for
  users with a job
- **Then** the answer is no job, without creating the folder of the jobs, so it does not fail while
  another request writes to the database; the first save creates the folder. A process that read
  before the first save, such as a long-running background worker, finds the job on its next read.
  A folder that cannot be read, the data directory itself included, is an error, never no job. The
  delete-rejected run (DELETE-005) is stored the same way

### XMP-009.37 – The re-check reads the folder's names with one query, afresh for every sidecar

- **Given** orphaned sidecars in a folder of the user's home storage
- **When** each is checked again before its move
- **Then** one file cache query reads the names and MIME types in its folder, and it sees what
  listing the folder would: hidden files, videos, RAW files, subfolders (which own nothing), a
  photo added by a share recipient, and, where Nextcloud checks the storage for changes
  (`filesystem_check_changes`), a file put there by another program

### XMP-009.38 – A folder that cannot be read keeps its sidecar

- **Given** an orphaned sidecar whose folder the user may not read, or whose query fails, meets an
  unknown MIME type or returns no row for the sidecar itself
- **When** it is checked again
- **Then** it stays: `notPermitted`, `failed` or `notFound`, the last two logged with its file id

### XMP-009.39 – A folder holding a mount is still listed

- **Given** a sidecar in a folder that holds a share or another mount itself, such as a photo another
  user shared into it
- **When** it is checked again
- **Then** the folder is listed as before, since a mounted file has no file cache row under the
  folder, and the photo keeps its sidecar

## Out of scope

- Sidecars whose media file lies in another folder, such as the RAW subfolder of *Separate
  subfolders*: they are orphans here; the preview shows them before anything moves.
- Counting the moved sidecars in the statistics (STATS-001 counts pictures and their files).

## History

| Date | Change |
|---|---|
| 2026-11-21 | Created with the feature (owner request for 0.2.0). |
| 2026-12-04 | A trash of an orphaned sidecar waits for a lock (XMP-009.14, review 2026-12-02 B7) |
| 2026-12-07 | Requests sized by their answer time, a `429` waited out, a failed request sent once more, the sidecars without an answer counted apart from the skipped (XMP-009.12, .15, .16; owner task 229) |
| 2026-12-07 | The trash endpoint and page obey protect-originals (XMP-009.17, XMP-009.18, issue 215) |
| 2026-12-07 | Orphaned sidecars becomes an in-app view; scan and move are background jobs with feedback by the concept, the old address redirects (XMP-009.13, .19–.23; owner task 232). The mockup has no frame of this view, so it stays unchanged. |
| 2026-12-12 | The move runs as a server job that survives a closed tab and a restart; the trash endpoint and the request sizing go; XMP-009.15 and .16 removed (XMP-009.24–.30; owner task 360, ADR 0099) |
| 2026-12-16 | A start without an answer is sent once more (XMP-009.25; prod 0.13.0 on Safari: the start never reached the server) |
| 2026-12-17 | A large start goes in parts of at most 16 KiB (XMP-009.25; prod 0.13.0: a large start never reached Nextcloud, DELETE-005.53) |
| 2026-12-26 | The cron run shares its time equally among the users, as the delete-rejected run does (XMP-009.27, ADR 0133) |
| 2026-12-26 | One cron run keeps each user's sidecars in their own trash bin, and a sidecar that reached none answers `failed` (XMP-009.31, .32) |
| 2026-12-26 | Names compare ignoring case beyond ASCII too (XMP-009.34); a slow worker keeps its job (XMP-009.27; data-safety review, findings 29 and 30) |
| 2026-12-26 | A job the cron run goes on with is attributed to its user in Nextcloud's activity (XMP-009.33) |
| 2026-12-26 | Names compare ignoring case beyond ASCII too (XMP-009.34); a slow worker keeps its job (XMP-009.27; data-safety review, findings 29 and 30) |
| 2026-12-26 | A busy database no longer leaves the job locked, which made every later start and status answer 500 (XMP-009.35) |
| 2026-12-27 | Reading a job no longer creates its folder; on SQLite two such reads at the first open of the app could answer 500 `database is locked` (XMP-009.36) |
| 2026-12-29 | The re-check before each move reads the folder's names with one file cache query; a folder holding a mount is still listed (XMP-009.37–.39, ADR 0099) |

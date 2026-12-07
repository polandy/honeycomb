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
  duplicate `IMG_0001_01.CR2.xmp`, whose name is `IMG_0001.CR2`. Names compare ignoring case.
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
- `POST /apps/honeycomb/api/v1/sidecars/orphaned/trash` with
  `{"sidecars": [{"fileId": 9, "etag": "…"}]}`, at most 500, each once, checks each sidecar again
  and answers `{"sidecars": [{"fileId": 9, "result": "trashed"}]}` in the order sent. The result
  is one of DELETE-001's: `trashed`, `notFound` (gone, or no longer an `.xmp` file of the user),
  `changed` (another etag), `notPermitted`, `noTrashBin`, `tooLarge`, `locked`, `failed`, or
  `notOrphaned` when a media file it belongs to is now in its folder. A sidecar the trash bin
  would not keep is never deleted for good. Files of one name go to the trash bin in different
  seconds (ADR 0037). `409` when the trash bin app is off for the user, `400` for a malformed
  request; nothing is touched then.
- The page sends the sidecars in requests sized to answer well inside a server's time limit:
  Nextcloud's own move into the trash bin takes about 75 ms per sidecar (measured 2026-12-07), so
  500 in one request ran 37 s and a proxy's or PHP's limit cut it off. The first request carries
  25 sidecars; one answered within 5 s doubles the next, one over 15 s halves it, between 25 and 500.
  A `429` is waited out for its `Retry-After`, at most 60 s, and sent again. A failed request is
  sent once more, and the requests after it start again at 25; a second failure stops the run.
- The scan shows a bar without a total, with the sidecars found so far, their size, the folders they
  lie in and the folder it is looking at, and offers *Pause*, *Resume* and *Stop*. *Stop* keeps the
  list found so far. The record of a going scan (folder and cursor) is kept in the browser, so a
  reload offers *Resume scan*.
- The move is a background job too: the button turns busy at the click, the count reads *0 of N
  sidecars moved* from the first frame and grows request by request; *Stop* lets the request in
  flight finish. Scan and move never run at the same time: while one runs the view says *Locked
  while a job is running*.
- The move ends *done*, *partial* (some skipped by the server with their reason, or left), *stopped*
  or *failed*, as in the feedback concept (ADR 0086), with *Retry* for the sidecars with no answer or
  a `locked` or `failed` answer and *Open trash bin*; there is no Undo.
- Then the page says *N moved to the trash bin, M skipped*: the skipped ones are those the server
  answered with another result, listed with their path and reason. After a stopped run it also says
  how many sidecars got no answer, the failed request's and those never sent; they are never counted
  as skipped. A retried request's sidecars that its lost first answer had already moved come back
  `notFound`.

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
- **When** the user sends them to the trash endpoint
- **Then** both are in the trash bin and both results are `trashed`, in the order sent

### XMP-009.7 – A sidecar that found its media file is skipped

- **Given** an orphaned sidecar from the scan, and a matching photo added to its folder since
- **When** the user sends it to the trash endpoint
- **Then** its result is `notOrphaned` and the sidecar stays

### XMP-009.8 – A changed, foreign or unrestorable sidecar is skipped

- **Given** a sidecar with another etag, an id that is not an `.xmp` file of the user, an
  undeletable sidecar, one the trash bin would not keep and one outside the user's own storage
- **When** the user sends them to the trash endpoint
- **Then** the results are `changed`, `notFound`, `notPermitted`, `noTrashBin` and
  `notPermitted`, and none was deleted

### XMP-009.9 – A malformed request or a disabled trash bin touches nothing

- **Given** a request that is not a list of file ids and etags, names a file twice or holds more
  than 500 sidecars, or a user whose trash bin app is off
- **When** the user sends it to the trash endpoint
- **Then** the answer is `400`, or `409` for the trash bin, and no file was deleted

### XMP-009.10 – Nothing moves without the confirmation

- **Given** the page found orphaned sidecars
- **When** the user does not press *Move N sidecars to trash*, scans again or chooses another
  folder
- **Then** no trash request is sent

### XMP-009.14 – A sidecar another request holds is trashed once the lock is free

- **Given** an orphaned sidecar that another request holds under core's file lock
- **When** the user sends it to the trash endpoint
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

### XMP-009.15 – A library-sized move answers request by request inside the time limit

- **Given** 2,000 orphaned sidecars, a server that moves one in 75 ms and cuts off a request after
  30 s
- **When** the user moves them to the trash bin
- **Then** the first request carries 25, each answered within 5 s doubles the next, one over 15 s
  halves it, no request reaches the limit, and all 2,000 are moved

### XMP-009.16 – A limited or failed request is sent again

- **Given** a move whose first request fails or answers `429` with `Retry-After`
- **When** the move goes on
- **Then** a `429` is sent again after its wait, at most 60 s, as often as it comes; a failed request
  is sent once more and, if it answers, the run goes on from 25 sidecars per request; a request that
  fails twice stops the run

### XMP-009.17 – The trash endpoint refuses while the admin protects the originals

- **Given** the admin switch `protect_originals` is on (APP-004.9)
- **When** the user sends sidecars to the trash endpoint
- **Then** the answer is `403` with the error `protected` and no file was touched; with the switch
  off the endpoint trashes as before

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
- **Then** only those are sent again, in requests sized as before, and their answers join the
  report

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

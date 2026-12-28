# SERIES-011 – The server hash run

- Status: implemented
- Area: series
- Origin: owner request 2026-12-12 (similarity must finish on large libraries without an open
  tab); ADR 0098
- Depends on: SERIES-003, SERIES-004, FOLDERS-004, APP-003, DUPLICATES-001

## Purpose

The Similarity view hashes in the browser, so a library of tens of thousands of photos only
finishes if a tab stays open for hours. The server computes the same visual hashes in a
background job instead: in short runs, from where the last one stopped, only for photos without
a hash of their current version, and without touching a photo file.

## Behaviour

- **The hash:** the server loads the small grid tier of a photo (256 px, the preview the grid
  hashes, IMAGES-001), scales it to 9 × 8 pixels and takes the difference hash of SERIES-001 with
  the same luma weights and bit order as `src/logic/visual-hash.ts`. It is stored as method 1
  with the etag the photo had when it was listed (SERIES-003), so the browser and the cull treat it
  like a hash they computed.
- **A run** covers one folder of a user and every folder below it, the photos the Similarity view
  would list (SERIES-004.1: own mount, not hidden, readable). It asks for pages of 100 photos
  without a current hash, hashes each, saves the page's hashes and records the cursor, so a run
  that ends for any reason, a crash or a restart, goes on after the last saved page. A run stops
  starting pages after 60 s and is queued again. Only photos without a hash of their current etag
  are loaded: a photo moved or renamed keeps its file id and its hash (ADR 0024).
- **A failed photo** (no preview, a preview that does not decode) is logged with its file id,
  counted and its path kept (the first 20); the run goes on. Its failure is recorded with its etag
  as a `visual` hash failure, the same record the library hashing keeps (DUPLICATES-001, ADR 0111).
  A later pass does not load a photo whose failure of its current etag is recorded: it counts it
  as failed with its path again, so `found` = `hashed` + `failed` still holds when the pass is
  done. A photo whose etag changed is tried again. Another error while hashing a photo (not a
  failed preview) counts it as failed for this pass only and records nothing.
- **One run per user at a time:** a run takes the user's run lock in core's locking; a second
  run of the same user that finds it held does nothing and is queued again. The lock ends with
  the run, or with core's lock timeout after a crash. The lock key holds a hash of the user id,
  so it stays within the 64 characters core's database locking keeps, for any user id.
- **The run state** of each folder is kept per user: `pending` (queued by the user), `running`
  (a pass is under way), `done` (the pass reached the end), `failed` (the folder could not be
  walked, with the reason `folder-not-found` or `folder-not-readable`, or the run broke off,
  `error`), with the photos `found` so far, `hashed`, `failed`, whether the pass has `listed`
  every page, the failed paths and when it changed.
- **A new pass** starts from the folder's beginning when the state is `pending`, `done` or
  `failed` for its folder; `running`, and `failed` with the reason `error`, go on from the last
  saved page with the counts kept. A `done` folder whose etag is still the one the
  finished pass started from is not walked again: nothing below it changed.
- **Hourly:** a timed job queues a run for each library root of each seen user (FOLDERS-004),
  unless one is queued. A run that is still `running` after its time budget queues itself again.
  The job records its last run and error class like the other jobs (APP-003, `hashes`).
- **API:** `GET /apps/honeycomb/api/v1/visual-hashes/runs` answers `{"runs": [{"path",
  "status", "found", "hashed", "failed", "listed", "reason", "failedPaths", "updatedAt"}]}`, the
  runs of the user sorted by path. `POST` to the same address with `{"paths": ["/Photos"]}`, 1 to
  20 folders inside the library roots, sets each to `pending` with zero counts, queues its run
  and answers the runs; `400` for no path, more than 20, a path that is not a string or one
  outside the library roots, `404` for a path that is not the user's folder, `403` for one the
  user cannot read; nothing is queued then.
- **The Similarity view** has a card *On the server* at its foot: a row per run with its path, its
  state in words and, while it runs, a bar of the photos done of found. *Waiting*; *Hashing… 120
  done, 300 found so far* while not every page is listed, then *Hashing 130 of 300 photos…*;
  *Hashed 300 photos*, with *· 2 failed* when photos failed, *Nothing new since the last run · 2
  failed* when none was hashed and some failed, or *Up to date* when none was missing; *Failed:
  the folder no longer exists.*, *Failed: the folder cannot be read.* or *Failed: the run broke
  off. The next run goes on from there.* Each row keeps the bar's place while not running, so a
  row never changes its height. A finished row with failed photos adds a line *8 of 10 photos
  compared* (hashed of found in the pass) and a disclosure *2 photos could not be compared* that
  lists each failed path, with no reason, as the server fails a photo for any error; once a run is
  done the card says *Series show in the cull*, a link to the cull. The button *Run on the server*
  (busy *Queuing…*, disabled with no chosen folder) queues the chosen folders. While a run waits
  or runs the card asks for the runs every 10 s while the view shows. A failed request keeps the
  last rows and says *Could not load the server runs.*; a failed queue says *Could not start the
  run on the server. Try again.* There is no Stop: the run only fills a cache and the hourly queue
  starts it anyway.
- **occ:** `occ honeycomb:hashes <user> <path>` runs a pass in the foreground until it is done,
  under the same lock, and prints the counts; it exits with `1` when another run holds the lock
  or the folder cannot be walked.
- **From the loupe:** the group view of a photo queues the folders of its scope that hold photos
  without a hash through the same endpoint (LOUPE-005.26).
- **Read only:** a run reads previews and writes only `honeycomb_hashes` and the run state; it
  never writes, moves or deletes a photo file or a sidecar.

## Acceptance criteria

### SERIES-011.1 – The same hash as the browser

- **Given** the 9 × 8 pixels of a test image and the hash `src/logic/visual-hash.ts` gives them
- **When** the server hashes the same pixels
- **Then** it gives the same 16 hex digits

### SERIES-011.2 – A run hashes the missing photos page by page

- **Given** a folder of photos, some with a hash of their current etag
- **When** a run goes through it
- **Then** only the photos without one are loaded and hashed, their hashes are stored as method 1
  with their etag, and the state is `done` with the photos found and hashed

### SERIES-011.3 – A run resumes after an interruption

- **Given** a run that stopped after its time budget, or broke off, in the middle of a folder
- **When** the next run goes
- **Then** it starts after the last saved page, loads no photo of an earlier page again, and the
  counts go on from the stored ones

### SERIES-011.4 – One failed photo does not end the run

- **Given** a folder in which one photo has no preview
- **When** a run goes through it
- **Then** that photo is logged, counted as failed with its path and its failure recorded with its
  etag, and every other photo is hashed

### SERIES-011.5 – Two runs never overlap

- **Given** a run of the user holding the run lock
- **When** a second run of the same user starts
- **Then** it loads no photo and stores nothing, and the job queues itself again
- **And** a user with a 64-character id runs under a lock key of at most 64 characters

### SERIES-011.6 – An unchanged folder is not walked again

- **Given** a `done` folder whose etag is the one its pass started from, and one whose etag changed
- **When** the next run goes
- **Then** the first lists no page, the second starts a new pass from the beginning

### SERIES-011.7 – A folder that cannot be walked

- **Given** a run of a folder that no longer exists, and one the user cannot read
- **When** the run goes
- **Then** its state is `failed` with the reason `folder-not-found` or `folder-not-readable`

### SERIES-011.8 – The hourly queue

- **Given** users with library roots, one root's run already queued
- **When** the hourly job goes
- **Then** a run is queued for every other root of every seen user

### SERIES-011.9 – The job queues itself while running

- **Given** a run that is still `running` after its time budget, one that is `done`, and a job for
  a user that no longer exists
- **When** the job ends
- **Then** only the first is queued again, the job's last run is recorded, and the third is logged
  and ends

### SERIES-011.10 – The runs endpoint

- **Given** a user with runs of two folders
- **When** the browser asks for the runs
- **Then** it gets both sorted by path with their status and counts

### SERIES-011.11 – Queue a run from the browser

- **Given** chosen folders inside the library roots
- **When** the browser posts them
- **Then** each is `pending` with zero counts and a run is queued unless one is; no path, more
  than 20, a path that is not a string or outside the roots give `400`, a missing folder `404`,
  an unreadable one `403`, and nothing is queued

### SERIES-011.12 – The occ command

- **Given** a folder with photos without a hash, and a run of the same user holding the lock
- **When** the admin runs `occ honeycomb:hashes alice /Photos`
- **Then** the first runs to the end and prints the counts, the second prints that a run is
  going and exits with `1`

### SERIES-011.13 – The card on the Similarity view

- **Given** runs that are pending, running, done and failed
- **When** the Similarity view shows
- **Then** the card *On the server* shows a row each with *Waiting*, *Hashing 5 of 10 photos…*,
  *Hashed 8 photos · 2 failed* and *Failed: the folder no longer exists.*, and the running row a
  bar

### SERIES-011.14 – Run on the server

- **Given** chosen folders
- **When** the user presses *Run on the server*
- **Then** the folders are posted, the card shows them waiting, and it asks again every 10 s while
  a run is waiting or running, and no more once every run is done or failed

### SERIES-011.15 – A failed load keeps the rows

- **Given** the card with rows
- **When** asking for the runs again fails
- **Then** the rows stay and the card says *Could not load the server runs.*

### SERIES-011.16 – Read only on photo files

- **Given** a run over a folder of photos with sidecars
- **When** it goes
- **Then** no photo file or sidecar is written, moved or deleted

### SERIES-011.17 – A real run end to end

- **Given** a folder of photos without hashes in a real Nextcloud
- **When** the user presses *Run on the server* and the background jobs run
- **Then** the card shows the folder hashed, no photo is missing its hash, and the listing hands
  out the stored hash as method 1

### SERIES-011.18 – A failed photo is not loaded again

- **Given** a photo whose preview failed in an earlier pass and whose etag is unchanged, and one
  whose etag changed since its failure
- **When** a new pass goes through the folder
- **Then** the first is not loaded and is counted as failed with its path, and the second is loaded
  and hashed

### SERIES-011.19 – The result and the failures

- **Given** a done run that hashed 0 and failed 2 of 2 photos, one that hashed 8 and failed 2 of 10,
  and one that failed none
- **When** the card shows them
- **Then** the first says *None of the 2 photos can be compared* and no coverage line, the second
  *Hashed 8 photos · 2 cannot be compared* and *8 of 10 photos compared*, the third no coverage
  line, both failing rows a disclosure listing each path alone, and the card the link *Series show
  in the cull*; a pass that hashed 0 new photos beside 2 failed of 10 says *Nothing new since the
  last run · 2 cannot be compared* and *8 of 10 photos compared*, since a photo that failed before
  stays failed and counts only as not comparable; multi-digit numbers are grouped (*53,131 of
  53,904 photos compared*)

### SERIES-011.20 – Compare them from the loupe group

- **Given** the loupe's group view of a photo whose scope folders hold photos without a hash
- **When** the user presses *Compare them*
- **Then** the same endpoint queues those folders (SERIES-011.11), the run shows in the background
  jobs, and the group looks the photo up again when the runs are over (LOUPE-005.26)

## Out of scope

- Sharpness on the server: measuring a full-size photo pixel by pixel in PHP is the next
  bottleneck (ADR 0098); it stays the browser's pass of SERIES-004.
- A forced recompute of hashes that are current: a hash is true of its file version, so a run
  only ever computes the missing ones.
- An admin switch to turn the hourly runs off.

## History

| Date | Change |
|---|---|
| 2026-12-12 | Written (owner request 2026-12-12, ADR 0098) |
| 2026-12-15 | A failed photo is recorded and not loaded again until its etag changes (.4, .18, ADR 0111) |
| 2026-12-15 | The result and the failures on the card (SERIES-011.19) |
| 2026-12-21 | *Compare them* in the loupe's group view (.20, LOUPE-005.26) |
| 2026-12-26 | The run lock's key fits core's 64 characters for any user id (.5) |

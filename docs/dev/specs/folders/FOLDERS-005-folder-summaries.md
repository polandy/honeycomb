# FOLDERS-005 – Folder summaries and the library endpoints

- Status: implemented
- Area: folders
- Origin: owner decisions 2026-11-22 (folders to cull, milestone M12); ADR 0049
- Depends on: LISTING-002, LISTING-003, DECISIONS-001, SERIES-005

## Purpose

*Folders* ranks the folders below the user's library roots by the work and gain left in them. The
server counts each folder's photos once per content version and keeps the count; the decision
counts are read live on every request. This spec covers the two endpoints the list reads; the
done status writes, the ranking and the screen follow in their own specs.

## Behaviour

- A **library folder** is the root or a folder below it on the root's own storage, without a
  hidden name (`.` first) on the way; folders of another storage mounted below (shares, group
  folders, external storage) are left out. A folder's own photos are the files directly in it.
- A folder's **summary**, kept per folder for every user in `honeycomb_folder_summary`:
  - `photos`: its pictures as the default pairing lists count them (LISTING-002, LISTING-003.20):
    a RAW and a rendered file of one base name are one picture, a video is one by itself
    (LISTING-002.12), hidden files are left out.
  - `bytes`: the size of all its photo files, RAW included; `rawBytes`: the size of its RAW files.
  - A list row also answers `rawRemovable` and `rawRemovableBytes`: for a done, rateable folder,
    the pictures of one RAW and a rendered file that are neither rejected nor marked *Keep RAW*
    on any member, and the bytes of those RAWs; 0 for every other row (ADR 0114). They are read
    from the folder's files and decisions when the page is listed, not stored.
  - `bursts`: the pictures whose capture time is at most 3 s after the previous picture's, in
    capture time order (the series gap, `SERIES_GAP_SECONDS` of `src/logic/series.ts`). A
    picture's capture time is its earliest member's, from Nextcloud's file metadata; a picture
    without one is never a burst and never anyone's predecessor.
  - `oldest`, `newest`: the earliest and latest capture time, Unix seconds, `null` without any.
  - `lastActivity`: the latest modification time of its photo files, Unix seconds, `null` without
    a photo.
  - `previews`: up to 3 pictures that stand for the folder, `{fileId, mtime}` of each one's
    rendered file (a RAW alone is no candidate), taken from the candidates in capture time order
    (those without one come last, in name order) at the first, the middle and the last place
    (the first and the last of two, the one of one); empty without a candidate. The scan takes
    them from the files it reads anyway. Each preview also has `sidecarIds`: the file ids of its
    picture's sidecars in that folder (paired as LISTING-002, without subfolders), in ascending
    order and at most 4, by which the cover reads the edit (EDIT-007.2); kept in the column
    `preview_sidecars` (ADR 0128).
  - `shotDays`: how many of its pictures were shot on each day, `{day: "YYYY-MM-DD", photos: n}`
    in day order, empty without a photo. A picture's shot time is its earliest member's capture
    time, else its earliest member's modification time; its day is the scanning user's day in their
    Nextcloud time zone, UTC without one (STATS-001.81).
  - It is **fresh** while it was taken from the folder's current etag by the current way of
    counting. A stale summary is listed with its stored values until a scan replaces it.
- `GET /apps/honeycomb/api/v1/library/folders?root=<path>&cursor=<fileId>&limit=<n>` answers
  `{"folders": [...], "nextCursor": <fileId>|null, "withoutPhotos": n,
  "scanning": {"done": d, "total": t}|null}`.
  - `folders`: the library folders below `root` that have a summary with at least one photo, in
    file id order, those with a file id above `cursor` (default 0), at most `limit` (1 to 200,
    default 200). `nextCursor` is the last listed file id when more follow, else `null`.
  - `withoutPhotos`: how many library folders below `root` have a summary without a photo, the
    same on every page (FOLDERS-005.25, ADR 0068); a folder not yet summarised is not counted.
  - Each row: `fileId`, `root` and `path` (paths in the user's files, `/` first), `photos`,
    `bytes`, `rawBytes`, `bursts`, `oldest`, `newest`, `lastActivity`, `picked`, `rejected`,
    `undecided`, `unflagged`, `previews`, `scannedAt` and `shotDays` (the summary's),
    `permissions` (the folder's Nextcloud permission bits) and `done`:
    `{"by": <user id>, "at": <Unix seconds>, "photos": n}` when the folder is marked done, else
    `null`.
  - `picked` and `rejected`: the folder's pictures with that flag now (DECISIONS-001; a picture
    whose members' rows differ counts by the latest one). `unflagged`: `photos` less the picked,
    the rejected and the unflagged pictures in a done series of the requesting user (SERIES-005),
    at least 0. `undecided`: `unflagged`, and for a done folder at most its *n new*
    (FOLDERS-006.19).
  - `scanning`: `null` when every library folder below `root` has a fresh summary, else `total`
    the library folders and `done` those with a fresh summary.
- `POST /apps/honeycomb/api/v1/library/scan` with `{"root": <path>}` takes up to 50 library
  folders below `root` without a fresh summary, in path order, stores their summaries and
  answers `{"scanning": {"done": d, "total": t}}` counted after the scan. A user may scan at most
  600 times a minute (ADR 0031).
- A background job keeps the summaries fresh without an open tab (ADR 0049): every hour it queues
  one scan job per library root of each user, and a job scans up to 10 batches of its root, then
  queues itself again while folders stay stale. The `POST` above is the *scan now* of the open
  screen; the two never store different summaries.
- `root` is a path in the user's files: `400` when it is no folder there, leaves the user's files
  or lies on a share, group folder or external storage (mount type other than the home
  storage's); `403` when the user may not read it. `400` for a `cursor` that is no integer of at
  least 0 or a `limit` that is no integer from 1 to 200. `401` without a user.
- The daily clean-up removes the summaries and done statuses of folders deleted for good; a
  renamed or moved folder keeps its file id, its summary and its done status.

## Acceptance criteria

### FOLDERS-005.1 – Photos counted per folder by the pairing rules

- **Given** a folder with a JPEG and a RAW of one base name, a JPEG alone, a text file, a hidden
  JPEG, and a subfolder with a photo
- **When** the folder is scanned
- **Then** its summary has 2 photos; the subfolder has a summary of its own with 1

### FOLDERS-005.2 – Bytes and RAW bytes

- **Given** a folder with a pair of a 3 MB JPEG and a 25 MB RAW, and a 4 MB JPEG alone
- **When** it is scanned
- **Then** `bytes` is 32 MB and `rawBytes` 25 MB

### FOLDERS-005.3 – Bursts by the series gap

- **Given** pictures taken at 0 s, 2 s, 5 s, 9 s and 12 s, and one without a capture time
- **When** the folder is scanned
- **Then** `bursts` is 3 (2 s, 5 s, 12 s); the gap is the series constant of `src/logic/series.ts`

### FOLDERS-005.4 – Capture times and the last activity

- **Given** a folder whose photos have capture times and modification times, and a pair whose
  members' capture times differ
- **When** it is scanned
- **Then** `oldest` and `newest` are the earliest and latest capture time, the pair counts by its
  earlier member, `lastActivity` is the latest modification time; a folder without capture times
  has `oldest` and `newest` `null`

### FOLDERS-005.5 – A scan takes a fixed batch in path order

- **Given** a root with 60 library folders without a summary
- **When** the user scans it
- **Then** the first 50 folders in path order get a summary and the answer is `{"scanning":
  {"done": 50, "total": 60}}`; the next scan stores the remaining 10 and answers 60 of 60

### FOLDERS-005.6 – Fresh by etag

- **Given** a scanned folder whose etag is unchanged and one whose etag changed since
- **When** the user lists and then scans the root
- **Then** the list shows both with their stored values and `scanning` counts only the first as
  done; the scan replaces only the second folder's summary

### FOLDERS-005.7 – The list pages by file id

- **Given** summaries of three folders with photos and one with none
- **When** the user lists with `limit=2`, then with `cursor` set to `nextCursor`
- **Then** the first page has the first two folders by file id and `nextCursor` the second's file id,
  the second page the third and `nextCursor` `null`; the folder without photos is not listed

### FOLDERS-005.8 – Scanning is null once every folder is fresh

- **Given** a root whose library folders all have a fresh summary
- **When** the user lists it
- **Then** `scanning` is `null`

### FOLDERS-005.9 – Decisions counted live per picture

- **Given** a scanned folder of 6 photos with a picked pair whose RAW's row is older and
  rejected, a rejected photo, an unflagged photo in a done series of the user, an unflagged photo
  in an open series, one in another user's done series and one without a flag
- **When** the user lists the root, without a new scan
- **Then** the row has `picked` 1, `rejected` 1 and `undecided` 3; a flag saved afterwards shows
  on the next list without a scan, and `undecided` is never below 0

### FOLDERS-005.10 – The done status

- **Given** one folder marked done by a user and one not
- **When** any user lists the root
- **Then** the first row's `done` is `{"by", "at", "photos"}` of that mark, the second's `null`

### FOLDERS-005.11 – The folder's permissions

- **Given** a library folder the user may read but not change
- **When** the user lists the root
- **Then** its row's `permissions` lack the update bit

### FOLDERS-005.12 – Hidden folders and other storages are left out

- **Given** a root, whose name may hold `_` or `%`, with a hidden folder, a folder below a
  hidden one, and a share mounted below it
- **When** the user scans and lists the root
- **Then** none of them is scanned, listed or counted in `scanning`; where the root's storage has a
  Team folder's advanced permissions, a folder they deny the user is left out too, with everything
  below it, and the others carry the user's own rights. The duplicates, rejects and RAWs across
  folders read the same folders

### FOLDERS-005.13 – A root outside the home storage

- **Given** a root that does not exist, is a file, contains `..`, or is a share, group folder or
  external storage
- **When** the user lists or scans it
- **Then** the answer is `400` and nothing is stored; a root the user may not read is `403`

### FOLDERS-005.14 – A malformed page

- **Given** a `cursor` below 0 or not an integer, or a `limit` of 0, above 200 or not an integer
- **When** the user lists
- **Then** the answer is `400`

### FOLDERS-005.15 – Without a user

- **Given** no logged-in user
- **When** a list or a scan arrives
- **Then** the answer is `401` and nothing is stored

### FOLDERS-005.16 – Scans are limited per user

- **Given** a user who scans
- **When** they scan more than 600 times within a minute
- **Then** Nextcloud answers the further scans `429`

### FOLDERS-005.17 – Folders deleted for good

- **Given** a summary and a done status of a folder deleted for good, and of a folder that exists
- **When** the daily clean-up runs
- **Then** the first folder's rows are gone and the second's stay

### FOLDERS-005.18 – Preview pictures

- **Given** a folder of five JPEGs taken in the order `a`, `b`, `c`, `d`, `e`, a folder of one
  JPEG, a folder of a RAW alone and a folder of a RAW and a JPEG pair
- **When** the folders are scanned and listed
- **Then** the first folder's `previews` are the files of `a`, `c` and `e` with their `mtime`, the
  one-JPEG folder's is that file, the RAW-only folder's is the RAW's file (shown by its embedded
  JPEG, IMAGES-001) and the pair's is its JPEG; a folder of two has its first and last; a folder
  without photos has `[]`

### FOLDERS-005.19 – Summaries from before the previews (removed)

- **Given** a summary of a folder with photos and one of a folder without, both written before the
  summary had `previews`, and a summary with previews
- **When** honeycomb updates to a release with the repair migration
- **Then** the first summary is gone, so the next scan writes it with its previews; the other two
  stay

### FOLDERS-005.22 – Shot days

- **Given** a folder with a JPEG+RAW pair shot on 24 November 2026, a JPEG with the capture time of
  24 November and one without a capture time changed on 20 November, for a user in Europe/Zurich
- **When** a scan summarises the folder
- **Then** `shotDays` is `[{"day": "2026-11-20", "photos": 1}, {"day": "2026-11-24", "photos": 2}]`,
  the pair counted once by its earliest member's capture time

### FOLDERS-005.28 – A zero capture date and a stored bad shot day

- **Given** a folder with a photo whose capture time is the Exif zero date (`0000:00:00 00:00:00`,
  before the year 1800), and a stored summary whose `shot_days` holds a day that is no
  `YYYY-MM-DD`, such as `-0001-11-30`
- **When** a scan summarises the folder, and when the stored summary is read
- **Then** the photo counts as one without a capture time (on its file time, in no burst), and the
  read drops the bad day, logs it once and keeps the folder's other days; the overview answers 200

### FOLDERS-005.23 – Summaries from before the shot days (removed)

- **Given** a summary of a folder with photos and one of a folder without, both written before the
  summary had `shotDays`, and a summary with shot days
- **When** honeycomb updates to a release with the migration that adds `shot_days`
- **Then** the first summary is gone, so the next scan writes it with its shot days; the other two
  stay

### FOLDERS-005.24 – Summaries from before a RAW-only picture had a preview (removed)

- **Given** a summary of a folder with photos and no previews (a RAW-only folder), one of a folder
  without photos, and a summary with previews
- **When** honeycomb updates to a release with the repair migration
- **Then** the first summary is gone, so the next scan writes it with its RAW's preview; the other
  two stay

### FOLDERS-005.34 – Summaries from before videos were counted

- **Given** a summary written before videos were counted, of a folder whose etag has not changed
- **When** a scan runs
- **Then** the folder is summarised again, its videos counted as pictures; until then the stored
  values are listed

### FOLDERS-005.35 – Previews name their sidecars

- **Given** a folder of photos with sidecars, and a summary stored before previews named them
- **When** a scan runs and the folders are listed
- **Then** the folder is summarised again; each preview names the sidecars of its own picture in
  its own folder, at most 4 of them, and `[]` without any; the row carries `scannedAt`, when the
  summary was taken, and a cover reads its edits again once that changes

### FOLDERS-005.25 – Folders without photos are counted

- **Given** summaries of two folders without photos and a folder without a summary yet
- **When** the user lists any page
- **Then** `withoutPhotos` is 2 on every page, and those folders are not listed

### FOLDERS-005.20 – Only the library roots are listed and scanned

- **Given** the library roots `/Photos`, and the folders `/Photos-old` and `/Photos/2024`
- **When** the user lists or scans `/`, `/Photos-old`, `/Photos/../Other`, a root that was removed
  from the roots, or `/Photos/2024`
- **Then** the first four answer `400` with `bad-path` and return and store nothing; `/Photos/2024`,
  which lies inside a root, is answered; while no root is set every folder of the own storage is
  answered (the library setup, SETTINGS-001.36)

### FOLDERS-005.21 – Checking a candidate root

- **Given** the roots `/Photos` and a candidate `/Archive`
- **When** the setup calls `GET /apps/honeycomb/api/v1/library/root?root=<path>`
- **Then** it answers `204` for a folder of the user's own storage, whatever the roots, and `400` or
  `403` as FOLDERS-005.13 for any other; it returns no folder

### FOLDERS-005.26 – The library roots are queued for a scan every hour

- **Given** alice with the library roots `/Photos` and `/Family`, bob with none, and a scan job of
  alice for `/Photos` already queued
- **When** the hourly job runs
- **Then** a scan job for `/Family` of alice is queued, none for `/Photos` and none for bob

### FOLDERS-005.27 – A scan job summarises without a tab and continues while folders are stale

- **Given** 120 folders below `/Photos` without a fresh summary
- **When** the scan job of alice for `/Photos` runs, and then runs again
- **Then** the first run stores all 120 summaries (up to 10 batches of 50, in path order) and queues
  no further scan, only the root's hashing (DUPLICATES-001.1); with 600 stale folders the first
  run stores 500 and queues itself once; a root that is gone or unreadable is logged and queues
  nothing

### FOLDERS-005.29 – A done, rateable row counts its RAWs to decide

- **Given** a done folder with a pair, a pair whose JPEG is marked *Keep RAW*, a rejected pair, a
  RAW-only picture and a JPEG-only picture; a not-done folder with a pair; and a done read-only
  folder with a pair
- **When** the library list answers
- **Then** the done folder answers `rawRemovable: 1` and the bytes of that one RAW; the other two
  answer 0 and 0, and the done status of every row carries `rawsKeptAt` (null until *Keep all
  RAWs*)

## Out of scope

- Marking a folder done and reopening it (FOLDERS-006).
- The score, the reason text, the filters and sorts (pure TypeScript, `src/logic/folder-score.ts`).
- The library roots setting and its validation (client side, ADR 0049).
- Shares, group folders and Immich albums as library folders (phase 2): IMMICH-005.

## History

| Date | Change |
|---|---|
| 2026-11-22 | Created with the backend of *Folders* (M12 PR 2, ADR 0049). |
| 2026-11-25 | `previews` in the summary and the row (FOLDERS-005.18). |
| 2026-11-25 | Summaries from before the previews are scanned again (FOLDERS-005.19). |
| 2026-11-26 | Only the library roots are listed and scanned; the candidate root check (FOLDERS-005.20, .21). |
| 2026-11-27 | The summary's shot days, for *Photos added* on the statistics page (FOLDERS-005.22, .23; ADR 0062). |
| 2026-11-28 | A RAW-only picture stands for its folder by its RAW (FOLDERS-005.18); RAW-only summaries are scanned again (FOLDERS-005.24). |
| 2026-12-03 | The migrations behind FOLDERS-005.19, .23 and .24 are squashed into the baseline (ADR 0055), so those criteria are removed. |
| 2026-12-03 | `withoutPhotos` in the list answer (FOLDERS-005.25, ADR 0068; review 2026-12-02 U2). |
| 2026-12-21 | Videos are counted as pictures, and summaries from before are scanned again (FOLDERS-005.34, ADR 0125). |
| 2026-12-17 | `rawRemovable`, `rawRemovableBytes` and `rawsKeptAt` in the row, for *RAWs to decide* (FOLDERS-005.29, ADR 0114). |
| 2026-12-04 | The scan runs as a background job too (FOLDERS-005.26, .27; review 2026-12-02 A2). |
| 2026-12-12 | A complete scan queues the root's hashing (FOLDERS-005.27, DUPLICATES-001.1, ADR 0097). |
| 2026-12-25 | Previews name their sidecars and the row carries `scannedAt`; summaries from before are scanned again (FOLDERS-005.35, ADR 0128). |
| 2026-12-26 | Hidden folders stay out below a root named with `_` or `%` on SQLite too, and folders advanced permissions deny (.12) |

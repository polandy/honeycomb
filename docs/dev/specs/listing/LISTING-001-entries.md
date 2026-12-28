# LISTING-001 – Entries of a folder set

- Status: implemented
- Area: listing
- Origin: plan.md M1.2, Multiple folders; ADR 0009; decisions.md (2026-11-10, listing)
- Depends on: –

## Purpose

The client needs every photo file and sidecar of a folder set, with the facts to pair, sort and
show them, from one request per folder. The server lists and, to cap a set, pairs files into pictures
(ADR 0082); the client still pairs, sorts and shows them (ADR 0006).

## Behaviour

`GET /apps/honeycomb/api/v1/entries?path=<folder>[&subfolders=1][&excluded[]=<folder>...][&rawExtensions[]=<ext>...][&renderedExtensions[]=<ext>...][&rawSubfolder=<name>&renderedSubfolder=<name>]`,
logged in, with the CSRF token. `path` is relative to the user's files; empty is the root. The
answer is `{"entries": [...], "truncated": <bool>, "total": <n>, "folders": [...], "fileId": <n>}`,
`fileId` being the listed folder's, `total` the pictures of the set before the cap and `truncated`
whether the cap left some out. The extension lists default as in LISTING-002; the two subfolder
names together pick the separate-subfolders mode of the pairing settings. An entry has `fileId`, `path`
(from the user's files, leading `/`), `size`, `mtime`, `etag`, `mime` and `captureTime`,
`orientation`, `width`, `height` from Nextcloud's file metadata, each `null` where it has none,
`visualHash`, the stored visual hash of the file's current version with its method or `null` (SERIES-003),
`quality`, the stored quality value of the file's current version or `null` (SERIES-006),
`exposure`, the EXIF exposure facts or `null` (SERIES-009), and
the file's `flag`, `keepRaw`, `flagUpdated` (Unix seconds) and `sidecarEtag` (ADR 0056) from
`honeycomb_decisions`, each `null` while the file has no row (DECISIONS-001.21).
`folders` has one item per folder that holds an entry, `{"path": "/Photos", "permissions": 31}`
(ADR 0040). `permissions` are Nextcloud's bits of the folder for the user (READ 1, UPDATE 2,
CREATE 4, DELETE 8, SHARE 16), with the share mask, reshares, ACLs and read-only mounts in them.
No share or versions lookup is made.

Listed are files whose mime type is `image/*` or `video/*` (LISTING-001.26) or whose name ends in
`.xmp`, `.cr3` or `.srw`
(case-insensitive): Nextcloud types Canon and Samsung RAW files `application/octet-stream`. Without
`subfolders` only the folder's own files; with it every folder below, through every mount inside,
except hidden folders and files (a segment starting with `.`) below the picked folder and the
`excluded` folders (paths like `path`, at most 1,000), which are never opened (ADR 0035). Folders
outside the user's files (trash bin, preview folders) never match. A set of more than 20,000
pictures (paired as LISTING-002 does) keeps the earliest pictures across the whole set, in listing
order, and sets `truncated`; `total` still counts them all. The cut never separates the files of
one picture: its unit is the group of all listed files of one pairing folder that share a base name,
sidecars with them (`IMG.xmp`, `IMG.NEF.xmp`, a sidecar its picture owns), an orphaned sidecar a
group of its own. Groups sort by the earliest capture time of their files that have one, a group
without any last, ties by folder path and base name; the cut keeps groups in that order and stops
before the first one whose pictures would pass 20,000 (.24).

| Case | Answer |
|---|---|
| Path with `..`, a vanished folder, a file, a folder outside the user's files | `404`, `{"error": "folder-not-found"}` |
| `excluded` not a list of paths, a path with `..`, more than 1,000 | `400` |
| A folder the user may not read | `403`, `{"error": "folder-not-readable"}` |
| The file cache cannot be read | `500`, `{"error": "storage"}`, logged |
| No logged-in user | `401` |

The client lists each ticked folder and merges the answers, so a file is listed once even when a
ticked parent with subfolders and a ticked child both hold it.

## Acceptance criteria

### LISTING-001.1 – Photos and sidecars of the folder

- **Given** a folder with JPEG, RAW, XMP and other files and a subfolder
- **When** the user lists it without `subfolders`
- **Then** the answer holds its image files and sidecars as entries, and nothing else

### LISTING-001.2 – An entry carries the file and its EXIF basics

- **Given** a listed file with capture time, orientation, dimensions and camera in its metadata
- **When** it is listed
- **Then** its entry has file id, path, size, mtime, ETag, mime type and those values; the camera
  is make and model, trimmed and joined by a space, or the one of them that is there

### LISTING-001.3 – Missing metadata is null

- **Given** a file whose metadata lacks some or all EXIF basics
- **When** it is listed
- **Then** each missing value is `null` and the entry is still listed

### LISTING-001.4 – Subfolders at any depth

- **Given** a folder with nested subfolders
- **When** the user lists it with `subfolders=1`
- **Then** the answer holds the photos and sidecars of every folder below, read folder by folder:
  each folder's listing once, each file once, a folder the user may not read never

### LISTING-001.5 – Hidden folders and files are skipped

- **Given** hidden folders and files below the picked folder, whose name may hold `_` or `%`
- **When** the folder is listed with `subfolders=1`
- **Then** they are left out and a hidden folder is never opened; a hidden folder picked on purpose
  is listed

### LISTING-001.6 – The picture limit

- **Given** a folder set with more than 20,000 pictures, a RAW and its JPEG being one
- **When** it is listed
- **Then** the answer holds the files of the 20,000 pictures with the earliest capture times,
  whatever the order the files are stored in, `truncated` is true and `total` is the number of all
  pictures; exactly 20,000 pictures is complete, `truncated` false and `total` 20,000
- Amended by .24: the cut keeps whole groups of one base name, a group without a capture time
  sorts last

### LISTING-001.7 – A foreign or vanished path reveals nothing

- **Given** a path with `..`, a folder outside the user's files, a vanished folder or a file
- **When** it is listed
- **Then** the answer is `404` with `{"error": "folder-not-found"}`

### LISTING-001.8 – An unreadable folder is forbidden

- **Given** a folder the user may not read, open or search
- **When** it is listed
- **Then** the answer is `403` with `{"error": "folder-not-readable"}`

### LISTING-001.9 – Logged in, with the CSRF token

- **Given** the entries route
- **When** it is called without a user
- **Then** the answer is `401`; the route is a `GET` for every user that checks the CSRF token

### LISTING-001.10 – 2,000 pairs without stalls

- **Given** a folder set of 2,000 RAW+JPEG pairs
- **When** it is listed with `subfolders=1`
- **Then** it takes a few file-cache queries per page of files, not one per folder or per file

### LISTING-001.11 – Overlapping folders list a file once

- **Given** a ticked parent with subfolders and a ticked child folder
- **When** the client merges their listings
- **Then** each file is listed once, in listing order

### LISTING-001.12 – Each folder says whether it is shared (removed)

Withdrawn by ADR 0040 (M8 PR 3); a folder names its path and permissions only (.19).

### LISTING-001.13 – RAW files Nextcloud does not type are listed

- **Given** a `.CR3` and a `.SRW` file typed `application/octet-stream`, and another file of that
  type
- **When** their folder is listed, with or without `subfolders`
- **Then** the `.CR3` and `.SRW` files are entries and the other file is not

### LISTING-001.14 – Each folder names the user's permissions

- **Given** entries in a folder of the user's own and in a folder shared with the user read-only
- **When** the client lists them
- **Then** each folder's `permissions` are its bits for the user: all of them for the own folder,
  READ without UPDATE and CREATE for the read-only share

### LISTING-001.15 – Each folder says whether it keeps versions (removed)

Withdrawn by ADR 0040 (M8 PR 3); a folder names its path and permissions only (.19).

### LISTING-001.16 – Excluded folders are left out

- **Given** a folder with subfolders, two of them excluded, one of those nested deeper
- **When** the client lists it with `subfolders=1` and `excluded[]`, or with a malformed `excluded`
- **Then** the excluded folders and everything below them are neither listed nor opened, the
  others are; a malformed `excluded` answers `400`

### LISTING-001.17 – The shares are read once per listing (removed)

Withdrawn by ADR 0040 (M8 PR 3); a folder names its path and permissions only (.19).

### LISTING-001.18 – Each entry carries its flag

- **Given** a photo with a row in `honeycomb_decisions` saying *rejected* with *Keep RAW*, a photo
  without a row and a sidecar
- **When** the client lists them
- **Then** the first entry has `flag` `rejected`, `keepRaw` true, `flagUpdated` the row's time and
  `sidecarEtag` the row's ETag or `null`; the other two have `null` in all four, and the flags are
  read in one query per 1,000 entries

### LISTING-001.19 – A folder names its path and permissions only

- **Given** entries in a folder of the user's own, in a folder shared with the user and on
  external storage
- **When** the client lists them
- **Then** each `folders` item has `path` and `permissions` only, and no share or versions lookup
  is made

### LISTING-001.20 – Each entry carries its exposure facts

- **Given** a file whose `photos-exif` metadata holds `ExposureTime` `1/15`, `FocalLength` `200/1`,
  `FocalLengthIn35mmFilm` 300, `FNumber` `56/10` and `ISOSpeedRatings` 800, one holding the same
  as numbers, one holding only some of them, one holding none or text that is no number, and one
  without metadata
- **When** they are listed
- **Then** the first two have `exposure` `{exposureTime, focalLength, focalLength35, aperture,
  iso}` of 0.0667 s, 200 mm, 300 mm, 5.6 and 800; the third has `null` for each missing member;
  the last two have `exposure` `null`; a zero or negative number or a rational with denominator 0
  reads as missing

### LISTING-001.26 – Videos are listed

- **Given** a folder with `clip.mp4` (`video/mp4`), a JPEG and an `.mp3` file
- **When** it is listed, with or without `subfolders`, and its pictures are counted (LISTING-003)
- **Then** the video is an entry with its `mime`, `width`, `height` and `captureTime` `null` where
  Nextcloud has none, and counts as one picture; the audio file is not listed; a video under the
  picture limit is cut with its group like any file (.24)

## Out of scope

- Grouping entries into pictures: LISTING-002.
- The notice that names the cap: GRID-001.11.

### LISTING-001.21 – A listing too large to read answers `too-large`

- **Given** a folder set with more than 120,000 listed files (twice the entry limit), such as a
  library root with subfolders
- **When** it is listed
- **Then** the listing stops at the first page of files over the limit and the answer is `413` with
  `{"error": "too-large"}`, never an empty `500`; exactly 120,000 files is listed, cut to the entry
  limit as LISTING-001.6 says (the former 60,000-entry limit is gone; this one stands alone)

### LISTING-001.22 – A page costs the page, not the folder set

- **Given** one folder of 2,500 photos and 250 folders of 10 photos each
- **When** each set is read from the file cache
- **Then** both cost the same number of queries, a few per set and one per page of at most 1,000
  files, never one per folder or per file (ADR 0083); a set of 50,000 files and one of 40,000
  stay within the same query and memory budget

### LISTING-001.23 – A file cache failure answers `storage`

- **Given** a database that fails while the file cache is read
- **When** a folder is listed
- **Then** the answer is `500` with `{"error": "storage"}` and the failure is logged

### LISTING-001.24 – A cut keeps a picture's files together

- **Given** a folder set over the picture limit with several photos of one base name (a JPEG, a NEF
  and a CR3, or 400 files of one base name), their sidecars, a RAW without a capture time beside a
  JPEG with one, and the same base name in two folders
- **When** it is listed with the limit falling inside such a group or just after it
- **Then** each group's files are kept or left out together, the cut stops before the first group
  that would pass the limit, a group in another folder is another group, and a group without any
  capture time sorts after every group with one, ties by path

### LISTING-001.25 – A set up to the listed file limit is cut without holding every file

- **Given** a folder set of 120,000 listed files (60,000 RAW and JPEG pairs), such as a library root
  with subfolders
- **When** it is listed
- **Then** the answer is the earliest 20,000 pictures with `truncated` and `total` 60,000, never an
  empty `500` from an exhausted PHP memory: only the ids and paths of the files are kept while the
  cut is chosen, the kept files are read again, and the listing adds under 110 MiB (over 300 MiB
  before)

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged code of #37 and #41 (ADR 0015) |
| 2026-11-10 | `folders` with the shared flag (ADR 0017) |
| 2026-11-10 | Public links, mail shares and external storage of several users count as shared (owner review) |
| 2026-11-11 | `.cr3` and `.srw` files are listed by name (`TODO.md`, owner 2026-11-10) |
| 2026-11-14 | A folder shared with the user is shared without asking the share manager |
| 2026-11-14 | `visualHash` on every entry (SERIES-003, ADR 0024) |
| 2026-11-15 | `permissions` and `versions` per folder (.14, .15; ADR 0032) |
| 2026-11-15 | The listed folder's `fileId` (XMP-008.4) |
| 2026-11-17 | `excluded` folders left out (.16; ADR 0035) |
| 2026-11-18 | The shares are read once per listing, not per folder (.17; `docs/dev/plan.md` Multiple folders item 9) |
| 2026-11-19 | ADR 0040: `shared` and `versions` go, each entry carries its flag (.12, .15, .17 withdrawn; .18, .19 gaps) |
| 2026-11-19 | M8 PR 3: folders carry `path` and `permissions` only (.12, .15, .17 removed; .19 implemented) |
| 2026-11-19 | M8 PR 5: each entry carries its flag (.18 implemented) |
| 2026-11-20 | `quality` on every entry; `visualHash` for every user of the file (SERIES-006, ADR 0046) |
| 2026-11-21 | `exposure` on every entry (SERIES-009, ADR 0046) |
| 2026-11-24 | `visualHash` carries its method (SERIES-003.30) |
| 2026-11-24 | `sidecarEtag` on every entry (.18, ADR 0056) |
| 2026-12-05 | The entry limit cuts by capture time across the set, not by storage order (.6) |
| 2026-12-05 | The server pairs and caps at 20,000 pictures, answers `total`; `truncated` counts pictures (.6, ADR 0082) |
| 2026-12-05 | A listing over 120,000 listed files answers `too-large`, not an empty `500` (.21) |
| 2026-12-06 | Files read from file cache rows a page at a time, in listing order (.22, .23; ADR 0083) |
| 2026-12-06 | A cut keeps every file of one base name together; a group without a capture time sorts last (.24; .6 amended, arch review H10b) |
| 2026-12-06 | A set up to 120,000 files is cut without holding all its files in memory (.25) |
| 2026-12-21 | Files of `video/*` are listed and counted as pictures (.26, ADR 0125) |
| 2026-12-26 | Hidden folders and files stay out below a folder named with `_` or `%` on SQLite too (.5) |

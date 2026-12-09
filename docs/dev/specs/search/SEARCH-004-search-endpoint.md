# SEARCH-004 – Search endpoint

- Status: accepted
- Area: search
- Origin: ADR 0092, ADR 0052, ADR 0083; owner approval 2026-12-08
- Depends on: APP-004, FOLDERS-004, FOLDERS-005, LISTING-001, LISTING-002, SEARCH-001

## Purpose

Finds photos by base name below the library roots without an index of its own: each request reads
one bounded page of the file cache and answers what it found, how far it got and where to go on,
so the browser can show results while it searches and stop at any time.

## Behaviour

- **Route.** `GET /apps/honeycomb/api/v1/search?q=<query>&root=<root>&path=<path>&cursor=<cursor>`.
  `q` is required: trimmed, 2 to 200 characters, matched as SEARCH-001 says (words, case-folded,
  substring, all words in the base name). Without `root` the run covers every library root in the
  order of the roots list (FOLDERS-004), or the whole home folder `/` while no roots are set; with
  `root` that root, and with `path` (a user path such as `/Photos/2026`, inside `root`) only that
  folder and its subfolders (scope *This folder*). A `path` without a `root` answers `400` with
  `bad-value`.
- **Walk.** The run walks the folders in the folder tree's order (depth first, by name), skipping
  hidden folders and files as the listing does (LISTING-001). It reads file cache rows of the
  listed kinds (LISTING-001) in keyset pages (ADR 0083) and pairs them server-side (LISTING-002),
  so a pair is one match and is never split across two pages. Within a folder the rows are read by
  name, and a page that stops inside a folder holds back the files sharing the last base name, so
  the next page starts with the whole pair. Shares and external storages below the root are walked
  as the listing walks them.
- **Pages.** One request reads at most 1,000 file cache rows (ADR 0038's batch size) and costs a
  bounded number of queries, whatever the library's size: it reads whole folders, up to 100 at a
  time, while they fit, and the first folder that does not fit in pages by name. A page walks one
  root; the next root starts on the next page.
- **Answer.** `200` with
  `{"matches": [...], "scanned": <n>, "folder": "<path>", "nextCursor": "<cursor>"|null,`
  `"unreadable": [{"path": "<path>", "reason": "<reason>"}]}`.
  Each match carries `root`, `folder` (the user path of the folder holding it, such as
  `/Photos/2026/B`), `name` (the base name), `permissions` (the folder's Nextcloud permission
  bits, as the listing's `folders` carry them, so a result in a read-only folder shows its lock,
  XMP-008) and its `files` (`fileId`, `name`, `kind`, `mime`, `size`, `mtime`, `etag`, and the
  flag row's `flag`, `keepRaw`, `flagUpdated` and `sidecarEtag`, `null` without a row) as an
  entry of LISTING-001 does, so a result is decided as in its folder (SEARCH-005). `scanned`
  counts the photos (pairs as one) the page looked at, matching or not;
  `folder` is the last folder the page read.
  `nextCursor` follows APP-004: opaque, `null` after the last page. Matches arrive in the walk's
  order.
- **Unreadable folders.** A folder or storage that cannot be read (an unavailable external storage,
  a folder the user may no longer read) is skipped and named once in `unreadable` with the reason
  `unavailable` or `not-readable`; the run goes on. A library root that was removed or may no
  longer be read is named the same way when the run covers every root.
- **Cursor.** The cursor holds the position of the walk and the query and scope it was made for.
  A cursor that cannot be read, or that was made for another query or scope (a change of the
  library roots counts as one), answers `400` `{"error": "request", "reason": "bad-cursor"}`.
  A cursor whose folder was removed since goes on with the next folder in the tree's order.
- **Errors.** A `q` shorter than 2 or longer than 200 characters answers `400` with `bad-value`.
  A `root` that is not one of the user's library roots, or a `path` that does not exist below it,
  answers `404` `{"error": "folder-not-found"}`; a chosen `root` or `path` the user may not read
  answers `403` `{"error": "folder-not-readable"}`. A failure of the whole request answers `500` as
  APP-004 says; the browser keeps its cursor and can ask again (SEARCH-002).
- **Reads only.** The endpoint reads; it never writes a file, a sidecar or a summary.
- **Speed.** On the 50,000-file library of `docs/dev/performance.md`, the first page answers in
  under 0.5 s and every page costs the same few queries; query count and memory are budgeted there.

## Acceptance criteria

### SEARCH-004.1 – A page answers matches, scanned and the next cursor

- **Given** a library root with 3,000 files in 30 folders and `IMG_0042.CR3` + `IMG_0042.JPG` in
  the first folder
- **When** the client asks `GET …/search?q=0042`
- **Then** the answer is `200` with one match named `IMG_0042` holding both files, `scanned` > 0,
  `folder` the last folder read, a non-null `nextCursor` and an empty `unreadable`

### SEARCH-004.2 – Following the cursors finds every match once

- **Given** the library of SEARCH-004.1 with 12 matches spread over its folders
- **When** the client follows `nextCursor` until it is `null`
- **Then** the matches of all pages together are the 12, each once, in the folder tree's order,
  and the `scanned` of all pages add up to the library's photo count

### SEARCH-004.3 – A page reads at most 1,000 rows

- **Given** a folder of 2,500 files
- **When** the client asks for the first page
- **Then** the page read at most 1,000 file cache rows and its query count stays within the budget
  of `docs/dev/performance.md`

### SEARCH-004.4 – A pair is never split across pages

- **Given** a page boundary that would fall between `IMG_0999.CR3` and `IMG_0999.JPG`
- **When** the client follows the cursors
- **Then** `IMG_0999` is one match on one page with both files

### SEARCH-004.5 – The scope limits the walk

- **Given** a match in `Photos/2025/A` and one in `Photos/2026/B`
- **When** the client asks with `root` and `path=Photos/2026`
- **Then** only the match in `Photos/2026/B` is answered

### SEARCH-004.6 – Hidden folders are not searched

- **Given** `IMG_0042.JPG` in `Photos/.thumbs`
- **When** the client searches for "0042"
- **Then** it is not a match

### SEARCH-004.7 – An unreadable folder is reported and skipped

- **Given** an external storage below the root that throws when read
- **When** the walk reaches it
- **Then** the page names its path in `unreadable` with the reason `unavailable`, and the walk
  continues with the next folder

### SEARCH-004.8 – A bad cursor is a 400

- **Given** a cursor that is not one the endpoint made, or one made for the query "dolo"
- **When** the client sends it with `q=dolo` changed to `q=img`, or as it is
- **Then** the answer is `400` `{"error": "request", "reason": "bad-cursor"}`

### SEARCH-004.9 – A removed folder does not break the cursor

- **Given** a cursor pointing after folder `B`, which was deleted before the next request
- **When** the client sends it
- **Then** the walk goes on with the folder after `B` in the tree's order

### SEARCH-004.10 – A short or long query is a 400

- **Given** `q` of 1 or of 201 characters after trimming
- **When** the client asks
- **Then** the answer is `400` `{"error": "request", "reason": "bad-value"}`

### SEARCH-004.11 – An unknown root or path is a 404

- **Given** a `root` that is not a library root of the user, or a `path` that does not exist
- **When** the client asks
- **Then** the answer is `404` `{"error": "folder-not-found"}`

### SEARCH-004.12 – Another user's files are never answered

- **Given** another user's folder with a file named `IMG_0042.JPG` that is not shared with the user
- **When** the user searches for "0042"
- **Then** it is not a match

### SEARCH-004.13 – The first page is fast on a large library

- **Given** the 50,000-file library of `docs/dev/performance.md`
- **When** the client asks for the first page
- **Then** its query count and peak memory stay within the budget recorded there; the 0.5 s
  target is measured there, never asserted by a test

### SEARCH-004.14 – A match carries its folder's permissions and its files' flags

- **Given** `IMG_0042.JPG` picked in honeycomb, in a folder the user may read but not update
- **When** the client searches `0042`
- **Then** the match's `permissions` lack UPDATE and its file carries `flag` `pick`, `keepRaw`,
  `flagUpdated` and `sidecarEtag` as the listing would; a file without a row carries `null`

## Out of scope

- Folder matches: found in the browser (SEARCH-001).
- An index, metadata search, or a provider for the Nextcloud unified search: later (ADR 0092).

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | Implemented: no roots walk `/`, `path` is a user path inside `root`, `folder` a user path, the file fields, one root per page, a removed or unreadable root named in `unreadable` or answered `403` when chosen, a roots change makes a bad cursor. |
| 2026-12-09 | A match carries its folder's `permissions` and its files' flag rows, so results are decided as in their folder (SEARCH-004.14, SEARCH-005). |

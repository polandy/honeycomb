# XMP-006 – XMP cache

- Status: implemented
- Area: xmp
- Origin: ADR 0032, `docs/dev/06-xmp-interop.md` Reading
- Depends on: LISTING-001, XMP-002, XMP-005, SETTINGS-001

## Purpose

Keeps, per user and source file, the values the client derived from a sidecar's or a JPEG's
embedded XMP bytes, so a folder visit reads only the files whose ETag changed. The cache can be
cleared at any time and is rebuilt from the files; it is never the base of a write (ADR 0032).

## Behaviour

- A row is `fileId`, `kind` (`sidecar` or `embedded`), `etag` (of the bytes read), `reader` (the
  version of the reading rules), `state` (`read`, `refused`, `none`), `reason` (only for
  `refused`), `rating` −1 to 5 (−1: a reject derived only from `xmp:Rating` −1, XMP-001.8), `flag`
  (`picked`, `rejected`, `unflagged`), `colourLabel` (one of nine),
  `keepRaw`, `orientation` (1 to 8, LOUPE-004.3), `edit` and `tags` (a list of tag paths). Each value
  is `null` when the source says nothing. One row per user and file id. A saved row may leave out
  `orientation` and `edit`, as an older open page does; they are then `null`.
- `edit` is the edit of a sidecar as text (EDIT-001.16): a JSON object of the properties honeycomb
  owns (EDIT-001, EDIT-011), name to text as the sidecar states them, keys sorted, no spaces, as in
  `{"crs:Exposure2012":"+0.65","crs:HasSettings":"True"}`. It includes a RAW's white balance,
  profile and noise reduction and the as-shot note; another program's settings are left out. A
  sidecar with nothing but `crs:HasSettings` or the as-shot note among them has no edit. An
  embedded XMP never has one, because an edit lives in sidecars. The cache holds the sidecar's
  text, not honeycomb's numbers, because reading a sidecar knows neither the photo's size nor its
  input kind; whoever shows the edit reads the text with both. A text that is no such object
  counts as no edit.
- The column holds 2,000 bytes of UTF-8. The server stores a longer `edit` as `null`, with a warning
  that names the file id and the length, never the content: the grid then shows the picture as
  unedited, and Edit still reads its sidecar.
- A picture's edit is that of its newest read sidecar, a tie going to the RAW member's, also when an
  embedded XMP is newer and decides the rest. A newest sidecar without an edit means no edit. A
  refused sidecar takes no part, as for the decision: an older read sidecar's edit then counts,
  although Edit itself does not open while the newest sidecar cannot be read (XMP-003.59).
- `POST /apps/honeycomb/api/v1/xmp-cache/lookup` with `{"fileIds": [...]}` answers
  `{"entries": [...]}` with the stored rows only; `PUT /apps/honeycomb/api/v1/xmp-cache` with
  `{"entries": [...]}` stores whole rows, replacing a stored one; at most 60,000 each, in one
  transaction. `DELETE /apps/honeycomb/api/v1/xmp-cache` removes every row of the user; the visual
  hashes and quality values, which every user of a file shares (ADR 0046), stay.
- `400` for a malformed body; one malformed item writes nothing. `401` without a user.
- A save writes only the file ids the user reaches: a sidecar for `sidecar`, a JPEG for
  `embedded`; any other id is skipped (ADR 0031). The ids are looked up 1,000 at a time
  (ADR 0038). Saves and the `DELETE` are rate limited per user (APP-001.9).
- Under ADR 0040 the `flag` and `keepRaw` of a row no longer show in the cull: they serve the
  take-over of a picture without a row in `honeycomb_decisions` (XMP-003.34), the sync of
  ADR 0056 (XMP-003.46–.48) and the count of *Write picks/rejects to XMP* (XMP-003.39). Rating,
  colour label and tags show as before.
- A save adds the tags of the rows it stores to the user's tag list (TAGS-003.13).
- A row is valid while its `etag` equals the ETag the listing gives the file and its `reader`
  states the same decision, orientation and tags as the current version, 4: readers 3 and 4 do. The
  client reads every other listed source again and stores the new row.
  The cull reads every picture through the cache this way (XMP-003.1), and stores the row of each
  sidecar it saves, from the bytes saved and the new ETag. A row read before such a
  save is not stored after it.
- Reader 4 only added a sidecar's edit. A sidecar's row of reader 3 therefore counts at once, and
  its file is read again behind the answer for the edit (.15); an embedded XMP's row of reader 3
  misses nothing and is not read again.
- **Reading order** (.16). The client looks the cache up first, three requests at a time. It then
  reads the files without a valid row in batches of at most 500 of one kind, sidecars before
  embedded XMP, three batches at a time. The rows of a batch are stored as soon as it is read, one
  save after another, and the cull does not wait for a save. Last come the files read for the edit
  alone, one batch at a time.
- `occ honeycomb:cache:clear [<user>]` removes the XMP cache rows of one user, or without an
  argument those of every user and every visual hash and quality value, and prints how many
  rows it removed. An unknown user fails with a message and removes nothing.
- *Clear cache* in the settings' *Cache* section sends the `DELETE` (SETTINGS-001.25).
- Neither the `DELETE` nor the command touches a sidecar, a position, a stored series, the settings
  or the tag list.
- The daily background job removes the rows of files deleted for good, like the other file row
  tables (DECISIONS-001). Deleting a user removes their rows.

## Acceptance criteria

### XMP-006.1 – Stored rows are looked up

- **Given** stored rows for a sidecar and for a JPEG's embedded XMP
- **When** they and an id without a row are looked up
- **Then** the answer has the two rows with every field as stored, and nothing for the third id

### XMP-006.2 – A save replaces whole rows

- **Given** a stored row for a sidecar
- **When** a row with another ETag and other values is saved for it
- **Then** a lookup answers only the new row

### XMP-006.3 – Ids the user does not reach are skipped

- **Given** a foreign file id, a vanished one, and an image id saved as `sidecar`
- **When** they are saved
- **Then** none of them gets a row, and the rows of the ids the user reaches are stored

### XMP-006.4 – A malformed body writes nothing

- **Given** a body with one malformed row, a body with more than 60,000 rows, or a request
  without a user
- **When** it is sent
- **Then** the answer is `400` (or `401`) and no row is written

### XMP-006.5 – Clear cache removes the user's cache only

- **Given** a user with cache rows, visual hashes, a position, a stored series and a tag list, and
  another user with cache rows
- **When** the user sends `DELETE /apps/honeycomb/api/v1/xmp-cache`
- **Then** the user's cache rows are gone; the visual hashes, position, series, tag list and the
  other user's rows stay

### XMP-006.6 – The occ command clears one user or every user

- **Given** two users with cache rows, and visual hashes
- **When** `occ honeycomb:cache:clear alice` runs, then `occ honeycomb:cache:clear`
- **Then** the first removes only alice's cache rows and names the count, the second the rest and
  every visual hash and quality value; an
  unknown user fails with a message and removes nothing

### XMP-006.7 – A stale row is read again

- **Given** a cache row whose `etag` differs from the listed ETag, one with a `reader` below 3 or
  above the current version, one valid row, and a listed sidecar without a row
- **When** the cull opens them
- **Then** the first two and the fourth file are read again and their new rows stored; the third
  is not read, and its picture shows the row's values

### XMP-006.8 – Rows of deleted files and users go

- **Given** a row of a file deleted for good and the rows of a deleted user
- **When** the daily job runs and the user is deleted
- **Then** both sets of rows are removed

### XMP-006.9 – A save adds its tags to the tag list

- **Given** a row with the tags `Places/Rome` and `Trip` for a sidecar the user reaches, and one with
  the tag `Hidden` for a file the user does not reach
- **When** both are saved
- **Then** the user's tag list holds `Places/Rome` and `Trip`, not `Hidden`

### XMP-006.10 – A saved sidecar's row is stored

- **Given** a sidecar the cull saves with a rating of 4
- **When** the save answers `saved` with a new ETag
- **Then** the cache stores the sidecar's row with that ETag and the rating 4, so the next visit
  does not read it

### XMP-006.11 – A save looks its file ids up in batches

- **Given** a save of 2,000 rows
- **When** it is stored
- **Then** its file ids are looked up 1,000 at a time in the user's files, shares included, not
  one by one, and the same ids are reached as by a lookup of each (ADR 0038)

### XMP-006.12 – The flag fields serve the take-over and the count

- **Given** the setting *Write picks, rejects and Keep RAW to XMP sidecars* off, and a picture with
  a row in `honeycomb_decisions` saying *rejected*, whose sidecar's cache row states picked
- **When** the cull opens
- **Then** the picture shows *rejected* and no take-over is sent; *Write picks/rejects to XMP*
  counting the sidecar as differing is XMP-003.39

### XMP-006.13 – The cache is read and stored in bounded requests

- **Given** 5,000 files to look up, or 5,000 rows to store
- **When** the cull reads or stores them
- **Then** requests of at most 2,000 ids or rows are sent, look-ups up to three at a time and saves
  one after another, the rows read in the order asked; a failing request rejects the call, no
  further one starts and the rows already stored stay

### XMP-006.14 – An over-long edit is stored as null

- **Given** a row to save whose `edit` has 2,000 bytes, and one with 2,001
- **When** they are saved
- **Then** the first is stored as sent; the second is stored with `edit` null and every other field
  as sent, and one warning names its file id and length, not its content

### XMP-006.15 – A row without the edit counts at once

- **Given** a sidecar's row of reader 3 and an embedded XMP's row of reader 3, both with the listed
  ETag
- **When** the cull opens their pictures
- **Then** both show the decision, orientation and tags of their rows without waiting for a file,
  and the decided count is final (DECISIONS-002.26)
- **And** only the sidecar is read again behind it, once also when its picture is read a second time
  meanwhile; its new row with the edit is then shown and stored
- **And** a sidecar honeycomb saved meanwhile keeps the row of that save; after a failed read the
  old row stays and the next opening reads the sidecar again

### XMP-006.16 – Files are read side by side and kept as they arrive

- **Given** a folder set with 1,001 sidecars and 501 embedded XMPs without a row
- **When** the cull opens it
- **Then** they are read in five batches of at most 500, three at a time, a next one once one
  answered, and every file once
- **And** the rows of a batch are stored while others are still read, so an opening that is left
  early does not start over; the pictures do not wait for the rows to be stored
- **And** a batch that fails leaves only its own files unread

## Out of scope

- A cache shared between users per file id and ETag (ADR 0032 Consequences).

## History

| Date | Change |
|---|---|
| 2026-11-15 | Accepted with ADR 0032 |
| 2026-11-15 | The endpoints, the command and *Clear cache* (ADR 0032 PR 4); the save answers the ids stored |
| 2026-11-18 | The cull reads through the cache and stores the rows of the sidecars it saves (XMP-006.7, .10); a save feeds the tag list (.9) |
| 2026-11-18 | A save looks its file ids up 1,000 at a time (XMP-006.11, ADR 0038) |
| 2026-11-19 | ADR 0040: the flag fields serve only the take-over and the export count (.12 gap until M8 PR 6) |
| 2026-11-19 | M8 PR 6: a row wins over the cached flag fields (.12 implemented, its count with XMP-003.39) |
| 2026-11-20 | Hashes and quality values are every user's: only the command without a user clears them (.5, .6, ADR 0046) |
| 2026-11-24 | ADR 0056: .12 with the setting off; the flag fields also serve the sync |
| 2026-12-05 | The cache is read and stored in requests of at most 2,000 (.13, arch review H11) |
| 2026-12-24 | The rows carry the edit, reader version 4 (.14, EDIT-001.16, task T17) |
| 2026-12-26 | Rows of reader 3 count at once, files are read side by side and stored per batch (.7, .13, .15, .16) |
| 2026-12-29 | Files are read in batches of at most 500 (.16, XMP-003.66) |

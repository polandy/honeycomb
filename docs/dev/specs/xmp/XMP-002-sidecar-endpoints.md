# XMP-002 – Sidecar endpoints

- Status: implemented
- Area: xmp
- Origin: `docs/dev/plan.md` M5, `docs/dev/06-xmp-interop.md` Writing, ADR 0005, ADR 0017,
  Framehive CORE-009
- Depends on: LISTING-001, XMP-001

## Purpose

Hands the client the bytes of the sidecars it listed and saves the bytes it merged, so the pure
XMP module (XMP-001) can read and write sidecars while the backend only touches files through
`OCP\Files` and never overwrites a sidecar the client has not seen.

## Behaviour

`POST /apps/honeycomb/api/v1/sidecars/lookup` takes `{"fileIds": [9, …]}`, at most 1,000, and
answers `{"sidecars": [{"fileId": 9, "result": "read", "content": "<base64>", "etag": "…",
"size": 812, "mtime": 1700000000}, …]}` in the order sent.

`PUT /apps/honeycomb/api/v1/sidecars` takes `{"sidecars": [...]}`, at most 1,000, each either an
existing sidecar `{"fileId": 9, "etag": "…", "size": 812, "content": "<base64>"}` or a new one
`{"path": "/Photos/IMG_0001.NEF.xmp", "content": "<base64>"}`, content at most 1 MiB. Each is
saved by the checked save: the target is checked, then written at once, an existing sidecar in
place with `File::putContent()` and a new one with `Folder::newFile()`, so a sidecar keeps its
file id and the replaced bytes become a version; no file is written beside it. The answer is
`{"sidecars": [{"result": "saved", "fileId": 9, "etag": "…", "size": 830, "mtime": …}, …]}` in
the order sent. A new sidecar that answers `changed` also names the file that holds its path, as
`"fileId"`, so the client can read and merge it (XMP-003.8).

An item may name `"members": [1, 2]`, the photos whose sidecar it is, at most two. Once it is saved,
the server records its new ETag on their rows in `honeycomb_decisions` (ADR 0056) and answers the
ones recorded as `"recorded": [1, 2]`.

An existing sidecar is overwritten whether or not its folder keeps versions (ADR 0040): honeycomb
changes only its own fields and keeps the rest of the sidecar (`06-xmp-interop.md` Writing).

Both endpoints first ask the storage whether a sidecar changed behind Nextcloud's file cache (another
program writing the storage directly): `IStorage::hasUpdated()` against the cache's
`storage_mtime`, or a storage mtime older than it. When so, the file is rescanned: the lookup then
answers the storage's bytes with the fresh ETag, size and mtime, and the save answers `changed`
without writing. A new sidecar's name is also asked of the storage, so a file only the storage
knows is never replaced. A new sidecar is created under the lock on names that moves take (ADR
0018), after one more look in the file cache. A change to an existing sidecar between the check and
the write is not detected.

| Result | Lookup | Save |
|---|---|---|
| `read` | The bytes, ETag, size and mtime | – |
| `saved` | – | Saved; the sidecar's file id, ETag, size and mtime |
| `notFound` | Vanished, foreign, a folder or not `.xmp` | An existing sidecar vanished or is not `.xmp`; a new one's image is missing |
| `changed` | – | Another ETag or size, changed on the storage behind Nextcloud, or a new one that exists meanwhile |
| `tooLarge` | Over 1 MiB | – |
| `deferred` | Left out to keep the answer within 16 MiB; ask again (XMP-002.20) | – |
| `notPermitted` | The user may not read it | The user may not update it or an image it belongs to (.23); for a new one, create files in its folder |
| `locked` | Being written by another process | Locked by another process; for a new one, another request still holds its name after 10 s |
| `noSpace` | – | The storage or the owner's quota is full, by its free space or the error (ADR 0040) |
| `failed` | Any other storage error (`OCP\Files`), logged as a warning | Any other storage error (`OCP\Files`), logged as a warning |

| Case | Answer |
|---|---|
| A malformed body, an id or path given twice, a path with `..` or not ending in `.xmp`, content not base64, over 1 MiB or not an XMP packet, `members` not a list of at most two different file ids, more than 1,000 items | `400` `{"error": "request", "reason": "<reason>"}`, nothing read or written |
| No logged-in user | `401` |

## Acceptance criteria

### XMP-002.1 – Lookup answers the bytes of each sidecar

- **Given** listed sidecars
- **When** the client looks up their file ids
- **Then** each answers `read` with its bytes in base64, its ETag, size and mtime, in the order
  sent

### XMP-002.2 – Lookup reports what it cannot read

- **Given** a vanished or foreign id, an image, a sidecar over 1 MiB, an unreadable one, one being
  written (a settled one that is only locked is read, .25) and a broken one
- **When** the client looks them up
- **Then** they answer `notFound`, `notFound`, `tooLarge`, `notPermitted`, `locked` and `failed`
  without bytes, the broken one is logged, and the others still answer `read`

### XMP-002.3 – An existing sidecar is saved in place

- **Given** an existing sidecar with the ETag and size the client sends, in a folder that allows
  updating files but not creating them
- **When** the client saves new bytes to it
- **Then** the bytes are written into the sidecar itself, no file is written beside it, and the
  answer is `saved` with the same file id and the new ETag, size and mtime

### XMP-002.4 – A new sidecar is created beside its image

- **Given** an image `/Photos/IMG_0001.NEF` without `/Photos/IMG_0001.NEF.xmp`
- **When** the client saves bytes to the path `/Photos/IMG_0001.NEF.xmp`
- **Then** the sidecar is created with the bytes, no other file is written, and the answer is
  `saved` with its new file id; the path `/Photos/IMG_0001.xmp` creates a shared sidecar beside
  the image sharing that base name, and `notFound` where none does or where a file or folder that is
  no image has the exact name `IMG_0001`

### XMP-002.5 – A sidecar changed since it was read is not overwritten

- **Given** an existing sidecar with another ETag or size than the client sends, or a new path
  that exists, when the save checks it right before writing
- **When** the client saves it
- **Then** it answers `changed`, the sidecar keeps its bytes and nothing is written

### XMP-002.6 – Save reports what it cannot write

- **Given** a vanished existing sidecar, an id of an image, a new path whose image is missing, a
  sidecar the user may not update, a new sidecar in a folder that does not allow creating files,
  and a refusal, a lock, a vanished file, a sidecar created by another request meanwhile and a
  storage error while writing
- **When** the client saves them with a valid sidecar
- **Then** they answer `notFound`, `notFound`, `notFound`, `notPermitted`, `notPermitted`,
  `notPermitted`, `locked`, `notFound`, `changed` and `failed`, no other file is written, the
  storage error is logged with the sidecar's file id, never its path, and the valid sidecar is `saved`

### XMP-002.7 – A malformed request touches nothing

- **Given** a body that is not a list, an id or path given twice, a path with `..` or not ending
  in `.xmp`, content that is not base64, over 1 MiB or not an XMP packet (XMP-002.14),
  or more than 1,000 items
- **When** the client sends it to either endpoint
- **Then** the answer is `400` with `{"error": "request"}` and no file is read or written

### XMP-002.8 – Logged in, with the CSRF token

- **Given** no logged-in user
- **When** a client calls either endpoint
- **Then** it answers `401`; both routes are open to every user and keep the CSRF check

### XMP-002.9 – The save keeps the file id against a real Nextcloud

- **Given** a sidecar uploaded to a real Nextcloud, on the oldest and the newest Nextcloud e2e runs
  on
- **When** the client saves new bytes to it and looks it up
- **Then** the lookup answers the new bytes under the same file id, and the file's versions hold
  the old bytes

### XMP-002.10 – No existing sidecar is overwritten without file versions (removed)

Withdrawn by ADR 0040 (M8 PR 3); an existing sidecar is overwritten without versions too (.11).

### XMP-002.11 – An existing sidecar is overwritten without file versions too

- **Given** an existing sidecar whose folder keeps no versions, such as external storage
- **When** the client saves it with the ETag and size read
- **Then** it is `saved` in place; no `noVersions` is answered

### XMP-002.12 – A full storage answers `noSpace`

- **Given** a new sidecar in a folder whose storage or owner's quota is full, and an existing one
  whose save fails for the same reason
- **When** the client saves both
- **Then** both answer `noSpace`, nothing is left beside them, and the other sidecars of the
  request are saved

### XMP-002.13 – Every save path runs against a real Nextcloud's files

- **Given** a real Nextcloud on the newest version e2e runs on, a part file `IMG_0001.NEF.xmp.part`
  left beside a sidecar by an older save, a folder shared read-only with the user, and a sidecar
  another request holds a lock on
- **When** the client saves a new sidecar, an existing one, one with a stale ETag, one in the
  read-only folder, a new one there, and the locked one
- **Then** they answer `saved` (new file id), `saved` (same file id, the old bytes in its versions),
  `changed`, `notPermitted`, `notPermitted` and `locked`; the refused sidecars keep their bytes,
  the left part file stays as it was, and no file is written beside any of them

### XMP-002.14 – Content that is not an XMP packet touches nothing

- **Given** a save in which one sidecar's content is empty, only whitespace, an HTML page, a packet
  cut off before `</rdf:RDF>`, UTF-16, or has a `<!DOCTYPE` or `<!ENTITY`, however many valid ones
  come with it
- **When** the client saves it
- **Then** the answer is `400` with `{"error": "request", "reason": "not-xmp"}`, no sidecar of the
  request is written, and an existing sidecar keeps its bytes and ETag; the browser reports the
  sidecars of that request as `failed`
- Content counts as a packet by byte checks only, no XML parser: at least 64 bytes, valid UTF-8
  with an optional byte order mark, no NUL byte, no `<!DOCTYPE` or `<!ENTITY` in any case, starting
  (after the mark and whitespace) with `<?xpacket`, `<x:xmpmeta` or `<?xml`, holding `<rdf:RDF` and
  then `</rdf:RDF>`, and ending in `>` once trailing whitespace is dropped; every real sidecar
  fixture of digiKam, darktable and ExifTool passes

### XMP-002.15 – A sidecar changed on the storage behind Nextcloud is not overwritten

- **Given** an existing sidecar whose bytes another program changed directly on the storage, with a
  newer or an older mtime, while Nextcloud's file cache still holds the ETag and size the client
  sends, in a request with other sidecars
- **When** the client saves it
- **Then** it answers `changed`, the storage keeps the other program's bytes, nothing is written to
  it, and the other sidecars of the request are saved; one deleted on the storage answers
  `notFound`; a storage that fails while asked answers `locked` or `failed` and nothing is written

### XMP-002.16 – Lookup answers the storage's bytes

- **Given** a sidecar whose bytes another program changed directly on the storage
- **When** the client looks it up
- **Then** it answers `read` with the storage's bytes and the ETag, size and mtime after a rescan,
  so the next save is checked against what was read; a storage that fails while asked answers
  `locked` or `failed`

### XMP-002.17 – A new sidecar never replaces a file only the storage knows

- **Given** a new sidecar's path where another program created a file directly on the storage,
  which Nextcloud's file cache does not know yet
- **When** the client saves it
- **Then** it answers `changed`, the file keeps its bytes and is scanned into the file cache

### XMP-002.18 – A sidecar stored shorter than sent answers `failed`

- **Given** a save whose stored file, read back from the node after the write, has another size than
  the bytes sent, or whose size cannot be read
- **When** the client saves it
- **Then** it answers `failed`, logs an error with the file id and both sizes (no path, no content),
  and leaves the file as it is; the guarantees and the ones it lacks are in ADR 0080

### XMP-002.19 – A request above the total size touches nothing

- **Given** a save whose sidecars together decode to more than 16 MiB, each within the 1 MiB limit
- **When** the client sends it
- **Then** the answer is `413` with `{"error": "too-large"}` and no file is written, so every
  sidecar keeps its ETag; a save of exactly 16 MiB is accepted

### XMP-002.20 – A lookup defers what does not fit

- **Given** a lookup whose sidecars together would pass 16 MiB
- **When** the server answers
- **Then** it reads sidecars in order until the next would pass the limit and answers the rest
  `deferred` without bytes; the client asks for those again in its next request, and a sidecar
  `deferred` again in a request of its own answers `failed`

### XMP-002.21 – A save records the ETag for its members

- **Given** a save whose sidecar names the photos it belongs to
- **When** the server saved it
- **Then** the rows of those photos hold the new ETag, their flags are unchanged, and the answer
  names them in `recorded`; a photo without a row, out of the user's reach or in a folder the user
  may not flag in is left out; a sidecar not saved records nothing, and an item without `members`
  answers no `recorded`
- **And** a database error is logged as a warning and leaves the answer `saved`

### XMP-002.22 – A new sidecar never replaces one created after the check

- **Given** a new sidecar's path that was free when the save checked it
- **When** another request creates that file before the save writes it
- **Then** it answers `changed`, the file keeps its bytes and the other sidecars of the request are
  saved
- A name another request still holds after 10 s answers `locked` and nothing is created

### XMP-002.23 – An image the user may not update gets no sidecar

- **Given** a photo the user may not update in a folder that allows updating and creating files, as
  one shared alone and read only lies in, without a sidecar or with one the user may update; the
  sidecar is named after the photo or shared with the images of its base name
- **When** the client saves its sidecar
- **Then** it answers `notPermitted`, no sidecar is created and an existing one keeps its bytes; a
  shared sidecar needs the right on every image of its base name, and an existing sidecar without an
  image is saved

### XMP-002.24 – A new sidecar's `changed` names the file there

- **Given** a new sidecar whose path a file holds: in the file cache, only on the storage, or
  created by another request after the check
- **When** the client saves it
- **Then** it answers `changed` with that file's id; where a folder holds the path, without an id

### XMP-002.25 – A lookup runs no queries of its own per sidecar

- **Given** a lookup of 5 and one of 60 unchanged sidecars in several folders, the user's own, in a
  shared folder or shared alone
- **When** the server answers them
- **Then** both run the same number of database queries beyond those the storage itself runs to hand
  out the bytes (the `files_lock` app checks each file there), and take no file lock
- **And** Nextcloud announces each sidecar read once (`BeforeNodeReadEvent`), as for any other read,
  so the audit log names it

### XMP-002.26 – A sidecar written while it is looked up is never answered half

- **Given** a sidecar that another request or program is writing: the storage hands out fewer bytes
  than the file cache states, or its modification time differs from the cached one before or after
  the read (object storage reports no such time, and SMB none that moves within a request, so there
  a change during the read shows in the size only)
- **When** the client looks it up
- **Then** it is read again under Nextcloud's file lock and answers its whole bytes, or `locked`

## Out of scope

- When the client reads and writes sidecars: [XMP-003](XMP-003-sidecars-in-the-cull.md).

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written with the endpoints (ADR 0017) |
| 2026-11-15 | No overwrite without file versions (XMP-002.10) |
| 2026-11-15 | Versions checked per folder, by owner and storage (ADR 0032) |
| 2026-11-18 | Saved in place instead of through a part file, which Nextcloud 35.0.3 refuses to move (ADR 0017) |
| 2026-11-19 | ADR 0040: a sidecar is overwritten without versions too, a full storage answers `noSpace` (.10 withdrawn; .11, .12 gaps) |
| 2026-11-19 | M8 PR 3: no `noVersions`, `noSpace` by free space or error (.10 removed; .11, .12 implemented) |
| 2026-11-20 | Every save path tested against a real Nextcloud (.13) |
| 2026-11-20 | The storage error is logged without the path (E18/B25, owner) |
| 2026-12-04 | A sidecar created by another request meanwhile answers `changed` (XMP-002.6, review 2026-12-02 B7) |
| 2026-12-05 | Content that is not an XMP packet is refused whole with `not-xmp` (.14, arch review H03) |
| 2026-12-05 | A sidecar changed on the storage behind the file cache is noticed (.15–.17, arch review H04) |
| 2026-12-06 | The stored size is verified after a save (.18, arch review H08, ADR 0080) |
| 2026-12-06 | The bytes of one request are capped at 16 MiB; a lookup defers the rest (.19, .20, arch review H13) |
| 2026-12-26 | A save records the new ETag on the rows of the photos it names (.21) |
| 2026-12-26 | A new sidecar is created under the lock on names, so one created after the check is not replaced (.22, ADR 0018) |
| 2026-12-26 | No sidecar is written for an image the user may not update (.23, XMP-008.29); an entry named exactly like the base name refuses a new shared sidecar (.4) |
| 2026-12-28 | A new sidecar's `changed` names the file that holds its path (.24) |
| 2026-12-29 | A lookup finds its sidecars with two queries and reads unchanged ones without a file lock (.25, .26, ADR 0017) |

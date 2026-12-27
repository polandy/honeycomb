# DELETE-001 – Trash endpoint

- Status: implemented
- Area: delete
- Origin: `docs/dev/plan.md` M4.1, ADR 0013, ADR 0030, ADR 0036, ADR 0037,
  ADR 0040, CLAUDE.md rule 2
- Depends on: LISTING-001, DECISIONS-001

## Purpose

Moves whole pictures — every member and sidecar — into the user's Nextcloud trash bin, and reports
the result of each file, so a partial failure leaves a state the user can trace. A file the trash
bin would not keep is deleted for good only when the request says so for that file (ADR 0036).

## Behaviour

`POST /apps/honeycomb/api/v1/trash` takes `{"pictures": [[{"fileId": 7, "etag": "…"}, …], …]}`:
a list of pictures, each the list of its files with the ETag from the listing, at most 500
files, so one request ends well inside a proxy or PHP timeout (ADR 0029). A file the user
confirmed to delete for good also carries `"permanent": true` (ADR 0036). The server does not
pair; it checks each file and trashes through `OCP\Files`.

For each picture:

1. Every file is checked before any is trashed: it must exist in the user's files, be a file whose
   mime type is `image/*` or whose name ends in `.xmp`, `.cr3` or `.srw`, carry the given ETag,
   be deletable and be kept by the trash bin (below), unless it carries `permanent`.
2. The files are then trashed in order, sidecars (`.xmp`) after the members. A file with
   `permanent` that the trash bin would not keep is deleted for good; one it would keep is trashed.
3. The first failure stops the picture; its remaining files are `skipped`. Files already trashed
   stay in the trash bin. One picture's failure does not stop the others.

The answer is `200` with `{"pictures": [[{"fileId": 7, "result": "trashed"}, …], …]}` in the order
sent. `result` is one of:

| Result | Meaning |
|---|---|
| `trashed` | Moved into the trash bin |
| `deleted` | Deleted for good, as its `permanent` asked |
| `notFound` | Vanished, foreign, a folder or not a type the listing lists |
| `changed` | Another ETag than the listing's |
| `notPermitted` | The user may not delete it |
| `noTrashBin` | Its storage has no trash bin, so deleting it would be for good |
| `tooLarge` | It is at least as large as the trash bin size, so deleting it would be for good |
| `locked` | Locked by another request for the whole wait of DELETE-001.19 or DELETE-001.25 |
| `failed` | Any other storage error (`OCP\Files`), logged as a warning, or a file that reached no trash bin (DELETE-001.26) |
| `decisionChanged` | Its picture's rows no longer say what `expect` asked |
| `skipped` | Not tried, because another file of the picture failed |

**By decision (ADR 0040).** A request may carry `"expect": "rejected"` (from *Delete rejected*)
or `"expect": "rawRemovable"` (from *Remove RAWs*: neither *Keep RAW* nor rejected) for all its
pictures. Once every file of a picture passed step 1, the server reads the rows of its members
(the files that are not sidecars) in `honeycomb_decisions`, a member without a row counting as
unflagged without *Keep RAW*. When any of them no longer says so, every file of the picture
answers `decisionChanged` and none is touched; checking and trashing are one request. A request
without `expect` is not checked so. The server run of *Remove RAWs* also names the JPEG each RAW
leaves behind, which must still lie beside it (DELETE-006.14); a request of the endpoint names none
and is not checked so; its client reads the folder afresh when *Remove RAWs* starts.

**The JPEG a RAW leaves behind.** With `"expect": "rawRemovable"` the request also names it, in
`keep`: one list of file ids per picture, in the order of `pictures`, as the server run of *Remove
RAWs* does (DELETE-006.14). Right before the move each of them must be a photo in the RAW's folder,
and before a delete for good still on its storage; in separate-subfolders mode the request carries
`rawSubfolder` and `renderedSubfolder` too, and both folders may lie in one of those subfolders of a
shared parent, or one in the parent itself. A picture whose JPEG is gone or elsewhere, or that names
none or one of its own files, answers `decisionChanged` and stays: the RAW is then the photo.

**The rows go with the files.** The rows of the files a request trashed or deleted are removed in
the same request, so a restore from the trash bin brings no flag back; a file that failed keeps
its row. When removing them fails, the failure is logged and the answer stands; the orphaned rows
go with the next clean-up.

Nextcloud's trash bin deletes a file for good instead of keeping it when its storage is not
wrapped by the trash bin, or when the file is at least as large as the trash bin size
(`trashbin_size`, the owner's setting, else the server's). A size of `-1`, the Nextcloud default,
means the free quota of the owner: the file must be smaller than the free space left, and an
unlimited quota keeps every file. A Team folder keeps its own trash bin
without that size. So before trashing, each file is checked against these rules (ADR 0030).

Nextcloud names a trashed file `<name>.d<seconds>` and overwrites the trash copy of an earlier
file of the same name trashed in the same second, e.g. `IMG_0001.jpg` from two folders of a
folder set. So within a request two files of one name are never trashed in the same second: a
picture whose file shares a name with one trashed in the current second waits while the other
pictures go first, and the request pauses for the next second only when every remaining picture
waits (ADR 0037). The same holds between requests and for everything honeycomb sends to a trash bin:
photos, sidecars, folders, a file a move or a copy replaces, the copies an undo or a failed copy
removes, the parts of an Immich copy, a half-written export and the empty folders of a failed move.
What counts is the trash bin a delete reaches, not who deletes: a file shared with the user goes to
its owner's trash bin and, as a copy, to the user's own; Team folders have trash bins of their own.

## Acceptance criteria

### DELETE-001.1 – Whole pictures, sidecars last

- **Given** pictures whose files all pass their check
- **When** the client posts them
- **Then** every file is trashed, each picture's sidecars after its members, and the answer lists
  `trashed` for each file in the order sent

### DELETE-001.2 – A failed check leaves the picture untouched

- **Given** a picture with a file that vanished, is a folder, is not a listed type, has another
  ETag or may not be deleted
- **When** the client posts it with another, valid picture
- **Then** no file of that picture is touched, the failing file reports `notFound`, `changed` or
  `notPermitted`, its other files `skipped`, and the other picture is trashed

### DELETE-001.3 – A failed trash stops the picture and keeps its sidecars

- **Given** a picture whose member cannot be trashed (no permission, a lock, vanished meanwhile, a
  storage error)
- **When** the client posts it with another picture
- **Then** the files before it stay trashed, it reports `notPermitted`, `locked`, `notFound` or
  `failed`, the remaining files — the sidecars among them — report `skipped`, and the other
  picture is trashed

### DELETE-001.4 – Storage errors are logged

- **Given** a file whose trashing throws a storage error
- **When** the client posts its picture
- **Then** the file reports `failed` and a warning with the file id and the exception is logged

### DELETE-001.5 – No trash bin, no delete

- **Given** the trash bin app is disabled for the user
- **When** the client posts pictures
- **Then** the answer is `409` and nothing is touched

### DELETE-001.6 – Malformed requests touch nothing

- **Given** a body that is no list, a picture that is no list or empty, a file that is no object,
  a file id that is no positive integer, a missing or empty ETag, a file id given twice, or more
  files than the limit of 500
- **When** the client posts it
- **Then** the answer is `400` and nothing is touched; a request of exactly the limit is accepted

### DELETE-001.7 – Logged-in users only, with the CSRF check

- **Given** the route
- **When** it is called without a user
- **Then** the answer is `401` and nothing is trashed; the route is open to every user and keeps
  Nextcloud's CSRF check

### DELETE-001.8 – Decisions survive the trash bin (removed)

Withdrawn by ADR 0040 (M8 PR 8); the rows go with the files (.15).

### DELETE-001.9 – A file the trash bin would not keep is not deleted

- **Given** a picture with a file on a storage without the trash bin, or a file at least as large
  as the trash bin size (with a size of `-1`: as the free quota left), outside a Team folder
- **When** the client posts it with another, valid picture
- **Then** no file of that picture is touched, that file reports `noTrashBin` for the storage or
  `tooLarge` for the size, its other files `skipped` unless they fail too, and the other picture
  is trashed

### DELETE-001.10 – Team folders and External Storage

- **Given** a pair in a Team folder, or on local External Storage
- **When** the client posts it
- **Then** both files are trashed and appear in the user's trash bin

### DELETE-001.11 – Deleted for good only when the file asks

- **Given** a picture with a file the trash bin would not keep, sent with `"permanent": true`
- **When** the client posts it
- **Then** that file is deleted for good and reports `deleted`, its other files are trashed, and a
  file the trash bin would keep is trashed and reports `trashed` despite the flag

### DELETE-001.12 – The flag skips only the trash bin check

- **Given** a file with `"permanent": true` that changed since the listing, may not be deleted or
  vanished, or a picture whose other file the trash bin would not keep without the flag
- **When** the client posts it
- **Then** no file of that picture is touched and the files report `changed`, `notPermitted`,
  `notFound`, `noTrashBin` or `tooLarge` as without the flag; a `permanent` that is not `true` or
  `false` is a malformed request (`400`)

### DELETE-001.13 – Files of one name stay apart in the trash bin

- **Given** pictures from different folders whose files share a name, e.g. `IMG_0001.jpg`
- **When** the client posts them in one request
- **Then** each file of that name is trashed in another second than the others, the pictures
  without such a file go first, the answer keeps the order sent, and every file can be restored
  from the trash bin; a file deleted for good does not wait

### DELETE-001.14 – Every file deleted for good is logged

- **Given** a picture with a file sent with `"permanent": true` that the trash bin would not keep
- **When** the client posts it and the file is deleted for good
- **Then** a warning with the file id and the user is logged for that file, never its path or
  name; a file the trash bin keeps, or one whose delete fails, logs no such entry

### DELETE-001.15 – The rows go with the files

- **Given** a pair with rows saying *rejected*, of which the JPEG is trashed and the RAW fails as
  `locked`
- **When** the request ends, and the JPEG is later restored from the trash bin
- **Then** the JPEG's row is gone and the RAW's row stays; the restored JPEG has no flag and is
  taken over again from its sources (XMP-003.34)

### DELETE-001.16 – A picture whose decision changed is not touched

- **Given** two pictures sent in a request with `"expect": "rejected"`, the first rejected in every
  member's row, the second picked meanwhile by another user in one member's row
- **When** the request arrives
- **Then** the first is trashed and the second answers `decisionChanged` for every file and keeps
  its files and rows

### DELETE-001.17 – A RAW is removed only while it may go

- **Given** pictures sent in a request with `"expect": "rawRemovable"`, one without *Keep RAW* and not
  rejected, one marked *Keep RAW* and one rejected in its rows
- **When** the request arrives
- **Then** the first one's files are trashed, the other two answer `decisionChanged`

### DELETE-001.18 – A malformed expectation touches nothing

- **Given** a request whose `expect` is not `rejected` or `rawRemovable`
- **When** it arrives
- **Then** the answer is `400` and nothing is trashed

### DELETE-001.19 – A trash waits for another request's lock

- **Given** a file that another request reads, as the warm-up renders its previews, and so holds
  under core's file lock
- **When** the client posts its picture
- **Then** the delete tries again every 50 ms for at most 10 s and the file is trashed once the
  lock is free; a lock held for the whole wait reports `locked`, and the picture's remaining files
  are `skipped` (DELETE-001.3)

### DELETE-001.20 – One file's failure does not lose the report

- **Given** a picture whose file raises an unexpected error while it is checked or deleted
- **When** the client posts it with other pictures
- **Then** that file is reported `failed` (when only checked: its picture's other files
  `skipped`), the other pictures are trashed, the answer lists every file, and the rows of the
  files already in the trash bin are removed

### DELETE-001.21 – A delete for good rescans the file first

- **Given** a file sent with `"permanent": true` that the trash bin would not keep, and one
  changed on its storage since the listing, which the file cache has not seen yet
- **When** the client posts them
- **Then** each file is rescanned from its storage before it is deleted: the changed one reports
  `changed` and stays, the other reports `deleted`; the flag never skips the ETag check

### DELETE-001.22 – Requests do not overwrite each other's trash copies

- **Given** two requests that trash files of one name, e.g. `IMG_0001.jpg` of two folders, in the
  same second
- **When** both run
- **Then** the later one waits for the next second, so both files stay in the trash bin and can
  be restored; a request that already ended its delete in the current second counts too, as does
  one still running (ADR 0037). It holds for files and for whole folders, for every delete that
  reaches a trash bin, and for two users whose deletes reach one trash bin: the owner of a share and
  its recipient, or two members of a Team folder. A recipient's delete also keeps clear of the
  recipient's own trash bin, which gets a copy. The same name of another user whose delete reaches
  another trash bin does not wait

### DELETE-001.23 – Protected originals refuse the trash

- **Given** an admin turned the switch `protect_originals` on (ADR 0079)
- **When** any trash request arrives, to the trash bin, for good or with an expectation
- **Then** it answers `403` with `{"error": "protected"}` before any file or row is touched; no file
  goes to the trash bin or is deleted for good. Trashing orphaned sidecars (XMP-009) still runs

### DELETE-001.24 – An admin switch forbids permanent deletion

- **Given** an admin set the app config `allow_permanent_delete` to `no` (`yes` is the default; a value
  that is not `yes` or cannot be read counts as `no`)
- **When** a trash request marks a file `permanent` that the trash bin would not keep
- **Then** that file is answered as if no `permanent` flag was sent (`tooLarge` or `noTrashBin`) and
  no file is deleted for good; files the trash bin keeps are trashed as before. With
  `protect_originals` on too, DELETE-001.23 wins: `403` before anything

### DELETE-001.25 – The deletes into one trash bin run one at a time

- **Given** two requests that trash files of one user, or into one trash bin, at once, e.g. a Stop
  that releases the held requests together on SQLite
- **When** both run
- **Then** each move to the trash bin waits for the other request's to end, trying every 50 ms
  for at most 10 s, and a database another connection keeps busy is waited out the same way; a
  wait in vain reports the file `locked`, the request's later files try once without waiting, and
  a lock the database would not free is logged; every request answers, never with a server error.
  The lock's key holds a hash of the user id, so it fits core's 64 characters for every user id
  and differs per user (ADR 0037)

### DELETE-001.26 – A file that reached no trash bin is never reported as trashed

- **Given** a file Nextcloud deletes for good without an error although every check before the
  delete said its trash bin keeps it
- **When** its delete returns
- **Then** the server looks the file's id up once more: a trashed file keeps its id in Nextcloud's
  file cache, one deleted for good has none. Without it the file reports `failed`, not `trashed`,
  an error with its file id and the user is logged, its picture's remaining files are `skipped`
  and its row stays for the clean-up; a file sent with `"permanent": true` that is deleted as asked
  is not looked up

### DELETE-001.27 – A RAW goes only while its JPEG is there

- **Given** a *Remove RAWs* request inside a folder, and a JPEG deleted or moved away after the
  folder was read again
- **When** the server reaches the picture
- **Then** every file of it answers `decisionChanged` and the delete report lists it as skipped; a
  picture of a request that names no JPEG, or names the RAW itself, stays the same way. The client
  names the JPEG of each pair it sends

### DELETE-001.28 – The JPEG in the other subfolder

- **Given** separate-subfolders mode, the RAW in `Trip/RAW` and its JPEG in `Trip/JPEG`
- **When** the request carries the two subfolder names
- **Then** the RAW goes; a JPEG in another pairing folder or in a subfolder the mode does not name,
  or a request without the names, keeps it

### DELETE-001.29 – A malformed `keep` touches nothing

- **Given** a `keep` that is no list, has another length than `pictures` or an entry that is no list
  of file ids, or one subfolder name without the other
- **When** the request arrives
- **Then** it answers 400 and nothing is touched

## Out of scope

Choosing what to delete, the summary and the report: DELETE-002. Removing only RAWs: DELETE-003.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M4.1 (#51) |
| 2026-11-10 | DELETE-001.8 proven by an e2e test |
| 2026-11-11 | `.cr3` and `.srw` files Nextcloud does not type are trashed like any picture file |
| 2026-11-15 | At most 500 files per request instead of 60,000 (ADR 0029) |
| 2026-11-15 | A file the trash bin would not keep reports `noTrashBin` (DELETE-001.9, ADR 0030); Team folders and External Storage proven by e2e tests (DELETE-001.10) |
| 2026-11-18 | `tooLarge` splits from `noTrashBin`; a file with `permanent` the trash bin would not keep is deleted for good (DELETE-001.11, DELETE-001.12, ADR 0036, owner) |
| 2026-11-18 | Every file deleted for good is logged as a warning with its file id and the user (DELETE-001.14, ADR 0036, owner) |
| 2026-11-18 | Files of one name are trashed in different seconds, so the trash bin keeps each (DELETE-001.13, ADR 0037) |
| 2026-11-19 | ADR 0040: the trash endpoint checks `expect` against the flags and removes the rows of what it trashed (.8 withdrawn; .15–.18 gaps) |
| 2026-11-19 | `expect` is checked per request and answers `decisionChanged`; the rows go with the files (DELETE-001.15–.18, ADR 0040 M8 PR 8) |
| 2026-12-02 | A trash waits for another request's lock, as a move does (DELETE-001.19, MOVE-002.14) |
| 2026-12-02 | An unexpected error fails its file, not the request (DELETE-001.20, MOVE-002.4) |
| 2026-12-04 | A delete for good rescans the file and checks its ETag again (DELETE-001.21, review 2026-12-02 B7) |
| 2026-12-04 | A lock per user, name and second keeps parallel requests apart (DELETE-001.22, review 2026-12-02 B7) |
| 2026-12-05 | The lock covers the current and the next second, as a delete may cross the boundary (DELETE-001.22) |
| 2026-12-05 | Protected originals refuse the trash (DELETE-001.23, ADR 0079) |
| 2026-12-06 | An admin switch forbids permanent deletion (DELETE-001.24, review H30) |
| 2026-12-06 | A lock per name while a delete runs and the second it ended in kept in the cache, as Nextcloud frees a request's locks when it ends (DELETE-001.22) |
| 2026-12-08 | One user's trash deletes run one at a time with a bounded wait, so concurrent requests answer on SQLite (DELETE-001.25, #284) |
| 2026-12-26 | The name spacing covers every delete that reaches a trash bin, folders included, and goes by the trash bin instead of the acting user (DELETE-001.22, .25; data-safety review, finding 16) |
| 2026-12-26 | A file that reached no trash bin reports `failed` instead of `trashed` (DELETE-001.26, review of the background delete) |
| 2026-12-26 | The name spacing covers every delete that reaches a trash bin, folders included, and goes by the trash bin instead of the acting user (DELETE-001.22, .25; data-safety review, finding 16) |
| 2026-12-26 | A RAW of *Remove RAWs* inside a folder stays when its JPEG is gone: the request names it (DELETE-001.27–.29, #806) |

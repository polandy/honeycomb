# MOVE-002 – Move endpoints

- Status: implemented
- Area: move
- Origin: `docs/dev/plan.md` Moving pictures, M7.2, ADR 0018
- Depends on: LISTING-001, DELETE-001

## Purpose

Tells the client which names its target folders already hold, and moves whole pictures — every
member and sidecar — to the paths the client rendered, each picture all or nothing, and reports
the result of each file.

## Behaviour

**Probe.** `POST /apps/honeycomb/api/v1/move/targets` takes `{"folders": ["/Sorted/2026", …],
"sources": ["/Trip", …]}`, paths from the user's files with a leading `/`, at most 60,000 each;
`sources` is optional. The answer is `200` with `{"folders": [{"path": "/Sorted/2026", "storage":
"/", "children": [{"name": "a.RAF", "fileId": 9, "etag": "…"}, …]}, …], "sources": [{"path":
"/Trip", "storage": "/"}, …]}` in the order sent: every child file and folder. A folder that does
not exist yet, is a file or may not be read has no children. `storage` is where the storage of the
deepest folder on the path that exists and may be read is mounted, as a path of the user's files:
`/` for the user's own storage, else the folder of the share, group folder or external storage.

**Move.** `POST /apps/honeycomb/api/v1/move` takes `{"pictures": [[{"fileId": 7, "etag": "…",
"path": "/Sorted/2026/a.RAF", "replace": {"fileId": 9, "etag": "…"}}, …], …]}`: a list of
pictures, each the list of its files with the ETag from the listing and its new path; `replace` is
optional and may carry `"permanent": true` once the user confirmed replacing its file for good
(ADR 0048). At most 500 files, so one request ends well inside a proxy or PHP timeout (ADR 0029).
For each picture:

1. Every file is checked before any moves. The source must exist in the user's files, be a file the
   listing lists, carry the given ETag and be deletable. The target path must be free, hold the
   source itself, or hold the file `replace` names with its ETag, deletable. The deepest existing
   folder on the target path must be a folder the user may create in, on the source's storage, as
   must the file `replace` names, and the trash bin must keep that file (ADR 0036): its storage
   has a trash bin and it is smaller than the trash bin size. A `replace` marked `permanent` passes
   this last check (ADR 0048).
2. The files then move in order, sidecars (`.xmp`) after the members. Missing folders are created;
   a replaced file goes to the trash bin just before its file takes its place, or, marked
   `permanent` and not kept by the trash bin, is deleted for good, logged without its path.
   Right before each file takes a name, the server looks again that the name is free, under a lock
   no other honeycomb request passes (MOVE-002.22, ADR 0018).
3. If a move fails, the picture's files already moved go back to their old paths, last first, and
   its remaining files are `skipped`. A file whose old path was taken meanwhile stays at its new
   path and is reported there. A file that was already at its path never moved back: it is
   `moved`, or `skipped` when the move did not reach it. One picture's failure does not stop the
   others.
4. A file that gets a new file id anyway takes its flag row (DECISIONS-001) and every other row of
   the file along to the new id, every user's, also when it moves back: in a shared folder the file
   id is the same for all its users. The rows move in one transaction: when one cannot be carried
   over, none is, the failure is logged as an error and the file stays where it moved.

The answer is `200` with `{"pictures": [[{"fileId": 7, "result": "moved", "replaced": false, "path":
"/Sorted/2026/a.RAF", "newFileId": 7, "etag": "…"}, …], …]}` in the order sent; `path`,
`newFileId` and `etag` come with `moved` only, `replaced` with every file. `result` is one of:

| Result | Meaning |
|---|---|
| `moved` | At its new path, possibly under a new file id; its decision follows it |
| `notFound` | Vanished, foreign, a folder or not a type the listing lists |
| `changed` | Another ETag than the listing's |
| `notPermitted` | The user may not move it or create in the target folder |
| `locked` | The file or its new name locked by another request for the whole wait of MOVE-002.14 |
| `exists` | The target path is taken, at the check or since, and not by the file `replace` names with its ETag |
| `failed` | Any other storage error (`OCP\Files`) |
| `skipped` | Not tried, because another file of the picture failed |
| `movedBack` | Moved, then moved back because another file of the picture failed |
| `otherStorage` | The target is on another storage than the file, see MOVE-002.11 |
| `noTrashBin` | The file `replace` names lies on a storage without a trash bin and is not marked `permanent`, see MOVE-002.5 |
| `tooLarge` | The file `replace` names is at least as large as the trash bin size and is not marked `permanent`, see MOVE-002.5 |

## Acceptance criteria

### MOVE-002.1 – The probe lists every child of each target folder

- **Given** target folders that exist, one that does not, one that is a file and one the user may
  not read
- **When** the client posts them to the probe
- **Then** each existing folder lists every child file and folder with name, file id and ETag, the
  others list no children, in the order sent

### MOVE-002.2 – Whole pictures move, sidecars last, into created folders

- **Given** pictures whose files all pass their check, with target folders that do not exist yet
- **When** the client posts them
- **Then** the folders are created, every file moves to its path, each picture's sidecars after its
  members, and the answer lists `moved` with the new path, file id and ETag in the order sent

### MOVE-002.3 – A failed check leaves the picture untouched

- **Given** a picture with one file that vanished, is not listed, changed, may not be deleted, or
  whose target is taken, lies below a file or in a folder the user may not create in
- **When** the client posts it with another picture
- **Then** that file is reported as `notFound`, `changed`, `notPermitted` or `exists`, the
  picture's other files are `skipped` and stay, and the other picture moves

### MOVE-002.4 – A failed move moves the picture back

- **Given** a picture whose second file fails to move
- **When** the client posts it
- **Then** that file is reported as `notPermitted`, `locked`, `notFound`, `exists` or `failed`, the
  first file is moved back and reported `movedBack`, the rest are `skipped`; a file that cannot be
  moved back stays `moved` at its new path, as does a file already at its path that the move had
  reached, and each file that failed is logged as a warning with its file id and result; an
  unexpected error fails its file the same way instead of the request

### MOVE-002.5 – Replace sends the target to the trash bin

- **Given** a file whose target holds the file its `replace` names, with that file's ETag
- **When** the client posts it
- **Then** that file goes to the trash bin, the file moves to its path and is reported with
  `replaced: true`; a `replace` whose file has another ETag or id is reported `exists`; a
  `replace` whose file the trash bin would not keep, on a storage without one or at least as large
  as the owner's or the server's trash bin size, and not marked `permanent`, is reported
  `noTrashBin` or `tooLarge`, the picture's other files are `skipped`, and nothing is deleted

### MOVE-002.6 – A file already at its path stays

- **Given** a file whose target path is its own path
- **When** the client posts it
- **Then** nothing moves and it is reported `moved` at that path

### MOVE-002.7 – No trash bin, no replace

- **Given** the trash bin app is disabled for the user
- **When** the client posts a request in which a file names a `replace`
- **Then** the answer is `409` and nothing is touched; a request without `replace` moves as usual

### MOVE-002.8 – Malformed requests touch nothing

- **Given** a body that is not a list of non-empty pictures of files with a positive file id, an
  ETag and a path; a path that is not absolute or holds an empty, `.` or `..` segment, a backslash
  or a NUL; a file id or a target path (case-insensitively) given twice; a `replace` that names a
  file of the request; more than 500 files; or a probe whose `folders` or `sources` is not a list
  of such paths or holds more than 60,000
- **When** the client posts it
- **Then** the answer is `400` with `{"error": "request"}` and nothing is touched

### MOVE-002.9 – Logged-in users only, with the CSRF check

- **Given** a request without a logged-in user, or the routes' attributes
- **When** it reaches either endpoint
- **Then** the answer is `401`, and both routes are `POST`, need no admin and keep the CSRF check

### MOVE-002.10 – Rows follow a new file id

- **Given** a file with a flag row that gets a new file id when it moves, or when it moves back
- **When** the client posts it
- **Then** the row is stored under the new file id and none is left under the old, whoever set
  it; every user's other rows of the file follow it, series members and XMP cache rows too; when
  one row cannot be carried over, every row stays under the old file id, the failure is logged as
  an error and the file is still reported `moved`

### MOVE-002.11 – A move stays on its storage

- **Given** a picture in an incoming share, a group folder or external storage whose target lies
  outside it, a picture whose target lies in one (also in a folder still to be created there), or
  a `replace` that names a file mounted from another storage
- **When** the client posts it with a picture that moves within its share
- **Then** the files of the first are reported `otherStorage` and stay, nothing goes to the trash
  bin, and the other picture moves

### MOVE-002.12 – The probe names each folder's storage

- **Given** target folders in and below a share, one in the user's own storage, and source folders
  in both
- **When** the client probes them
- **Then** each target and source folder is answered with its `storage`, the share's folder or
  `/`, in the order sent; a malformed `sources` list is a `400`

### MOVE-002.13 – A replace marked permanent deletes for good

- **Given** a file whose `replace` is marked `permanent` and names a file the trash bin would not
  keep, on a storage without one or at least as large as the trash bin size, and another whose
  marked `replace` the trash bin would keep
- **When** the client posts them
- **Then** the first replaced file is deleted for good, the second goes to the trash bin, both
  files move and report `replaced: true`, and each delete for good is logged as a warning with the
  file id and without its path; a `permanent` that is not a boolean is a `400`

### MOVE-002.14 – A move waits for another request's lock

- **Given** a file that another request reads, as the warm-up renders its previews, and so holds
  under core's file lock
- **When** the client posts its move, its move back, or a replace whose file is held
- **Then** the move tries again every 50 ms for at most 10 s and the file moves once the lock is
  free; a lock held for the whole wait reports `locked` and moves the picture back

### MOVE-002.15 – A replace places the file before it trashes the other

- **Given** a picture whose file replaces a file at its target, and a failed move that created
  folders for the picture
- **When** the client posts the move
- **Then** every member is checked first; the file is placed under the temporary name
  of MOVE-002.18 in the target folder, the file to replace goes to the trash bin, then the
  file takes its name; a file that cannot be placed leaves the other in place, a file to replace
  that cannot be trashed sends the file back; at the first failure the folders the move created,
  deepest first, are removed when they are empty (MOVE-002.23);
  a file that cannot go back keeps its temporary name (MOVE-002.18),
  logged with both ids, and
  its rows follow it to the id it has when it is back

### MOVE-002.16 – Protected originals refuse the move

- **Given** an admin turned the switch `protect_originals` on (ADR 0079)
- **When** any move request arrives, also one where every file stays at its path
- **Then** it answers `403` with `{"error": "protected"}` before any file, folder or row is touched

### MOVE-002.17 – Protected originals still answer the probe

- **Given** an admin turned the switch `protect_originals` on
- **When** the client asks `POST /api/v1/move/targets`
- **Then** it answers the folders as before, as the probe only reads

### MOVE-002.18 – The temporary name keeps the file's name

- **Given** a picture whose file replaces a file at its target
- **When** the file waits under its temporary name (MOVE-002.15)
- **Then** the name is `.honeycomb-<file id>-<file name>`, the file id before the move and the
  name with its extension; a name that would be longer than 250 bytes is cut in the base name,
  at a whole character, never in the extension, so a process that ends between the steps
  (timeout, kill, restart) leaves a file whose name says what it was (ADR 0081)

### MOVE-002.19 – A stranded file is found and restored by the admin command

- **Given** a file left under a temporary name, `.honeycomb-<id>-<name>` or the older
  `.honeycomb-<id>`, in a user's files
- **When** the admin runs `occ honeycomb:move:recover <user>|--all [--dry-run]`
- **Then** each such file is listed with its file id, its folder's file id and its path, and,
  without `--dry-run`, renamed in its folder to the name it had, the older form to
  `recovered-<file id>` plus the extension Nextcloud knows for its MIME type; its file id stays.
  A file named otherwise, as `.honeycomb-notes`, is not touched. The command waits up to 10 s for
  a file another request holds. A file that cannot be renamed
  (still locked, not permitted, both names taken) is reported with that reason, keeps its temporary
  name, the others go on, and the command exits non-zero. It renames only, never deletes, and
  also runs while the originals are protected (ADR 0079). The daily sweep counts these files of
  every user who opened honeycomb and logs one warning with the count when there are any; it
  restores nothing

### MOVE-002.20 – A restore never overwrites

- **Given** a stranded file whose name was taken again in its folder, or two stranded files of one
  name in one folder
- **When** the admin command restores them
- **Then** a file whose name is taken gets `<base> (recovered <file id>).<extension>` instead, so
  every file keeps a name of its own and no file is overwritten. The command looks and renames
  while no other honeycomb request can take the name (MOVE-002.22); a name another request holds
  for the whole wait of 10 s leaves the file under its temporary name, reported `locked`, also
  when the recovered name would be free. A program that does not take honeycomb's lock keeps a
  window of milliseconds between the look and the rename (ADR 0018)

### MOVE-002.21 – An admin switch forbids a permanent replace

- **Given** an admin set `allow_permanent_delete` to `no` (DELETE-001.24)
- **When** a move sends `replace.permanent: true` for a file the trash bin would not keep
- **Then** that file is answered as without the flag (`tooLarge` or `noTrashBin`), nothing is
  moved and no file is deleted for good

### MOVE-002.22 – A name taken after the check is never overwritten

- **Given** a picture that passed its check, and another request or program that creates a file at
  a path the picture still needs: a target, the target of a replace once the replaced file went to
  the trash bin, a temporary name, or the old path of a file that has to go back
- **When** the move reaches that path
- **Then** the server looks again while no other honeycomb request can take the name; the other
  file stays as it is, the picture's file is reported `exists` and the picture moves back; a file
  whose old path is taken stays `moved` at its new path, or under its temporary name
  (MOVE-002.15), and is logged. The wait for the name and the wait for a held file are at most 10 s
  each. A program that does not take honeycomb's lock keeps a window of
  milliseconds between the look and the rename (ADR 0018)

### MOVE-002.23 – A created folder goes only when it is really empty

- **Given** a failed move that created folders, one of which now holds something the user may not see
  or a file Nextcloud has not scanned yet, or whose content cannot be read
- **When** the move removes the folders it created
- **Then** that folder and those above it stay with their content, and a folder that cannot be read
  is logged as a warning; the files are reported as without it

## Out of scope

The name template is MOVE-001; the move plan, conflict choices, report and undo are MOVE-003; the
move dialog and move summary are M7.3. Rows of resume positions (DECISIONS-002) are not carried
over.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written and implemented with M7.2 (ADR 0018). |
| 2026-11-10 | Decision rows follow a new file id (MOVE-002.10). |
| 2026-11-15 | At most 500 files per move request instead of 60,000 (ADR 0029). |
| 2026-11-15 | A move stays on its storage (MOVE-002.11); the probe names storages (MOVE-002.12). |
| 2026-11-19 | M8 PR 5: the flag row follows a new file id, whoever set it (MOVE-002.10, ADR 0040). |
| 2026-11-21 | A replace whose file the trash bin would not keep is refused (MOVE-002.5, ADR 0036). |
| 2026-11-21 | A replace marked `permanent` deletes such a file for good (MOVE-002.13, ADR 0048). |
| 2026-11-24 | Every user's rows follow a new file id, all in one transaction (MOVE-002.10, #187). |
| 2026-12-04 | A replace places the file under a temporary name before it trashes the other, and a failed move removes the folders it created (MOVE-002.15, review 2026-12-02 B3). |
| 2026-12-01 | A move waits for another request's lock (MOVE-002.14); every failed file is logged (MOVE-002.4). |
| 2026-12-02 | An unexpected error fails its file, not the request (MOVE-002.3, .4) |
| 2026-12-05 | Protected originals refuse the move, the probe still answers (MOVE-002.16, .17, ADR 0079) |
| 2026-12-06 | The temporary name keeps the file's name; `occ honeycomb:move:recover` restores a stranded file (MOVE-002.18, .19, .20, ADR 0081) |
| 2026-12-26 | A name taken after the check answers `exists` instead of being overwritten, also on the way back (MOVE-002.22, ADR 0018) |
| 2026-12-28 | A folder a failed move created stays when it holds what the user cannot see or cannot be read (MOVE-002.23) |
| 2026-12-28 | `occ honeycomb:move:recover` renames only while it holds the name (MOVE-002.20) |
| 2026-12-28 | A file already at its path that the move had reached stays `moved` when a later file of its picture fails, not `movedBack` (MOVE-002.4) |

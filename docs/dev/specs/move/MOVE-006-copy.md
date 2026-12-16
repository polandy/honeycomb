# MOVE-006 – *Copy…*: copy the selection to any folder, as a server job

- Status: implemented
- Area: move
- Origin: owner request of 2026-12-15 (mockup variant A: an own *Copy…* action, honeycomb's dialog
  with a *Library | All files* scope), ADR 0112
- Depends on: MOVE-002, GRID-003, XMP-001, DECISIONS-001, FOLDERS-004

## Purpose

Copies the selected photos of the grid, whole or only their JPEG or RAW files, into any folder of
the user's Nextcloud, also outside the library. The copy runs on the server as a background job:
the page may be closed or reloaded while it runs, and the UI finds the job again when it opens.
This spec holds the server part; the dialog and the job's progress in the UI follow in their own
pull request.

## Behaviour

**Photos.** A request names each photo by its files: `{"files": [{"fileId": 7, "etag": "…",
"kind": "raw"}, …], "xmp": "…"}`, `kind` one of `raw`, `rendered` (the JPEG or other rendered
member) and `sidecar` (an `.xmp`), as the client paired them (LISTING-002). `xmp` is optional, see
*Write decisions*. A photo's id in the answers is the id of its first file. At most 20,000 photos,
20 files a photo, and an `xmp` of at most 1 MiB (XMP-002).

**What to copy** (`what`): `whole` copies every file of the photo; `raw` its RAW files and its
sidecars; `jpeg` its rendered files only, no sidecar. A photo with no file of the mode is
`skipped` with the reason `nothing`.

**Target.** `target` is a folder path of the user's files with a leading `/`, at most 4,000 bytes,
no `.` or `..` step. It must exist and be a folder the user may read: the user's own storage, a
share, a group folder or an external storage mounted in the user's files. It must allow creating
files, or the start is refused. The target is inside the library when it is a library root or
lies in one (FOLDERS-004); with no root set, every folder is.

**Probe.** `POST /apps/honeycomb/api/v1/copy/plan` takes `{"target", "what", "pictures"}` (files
without ETag check, `xmp` ignored) and answers `200` with `{"target": "/Sorted", "writable": true,
"freeBytes": 12345 | null, "neededBytes": 678, "fits": true, "inLibrary": false, "existing":
["A.RAF", …]}`: whether the user may create in the target, the free space of its storage (`null`
when unknown or unlimited), the bytes the mode would copy, whether they fit, and the names of the
files to copy that the target already holds, sorted.

**Start.** `POST /apps/honeycomb/api/v1/copy/jobs` takes `{"target", "what", "conflict",
"writeDecisions", "permanent", "pictures"}`; `conflict` is `suffix`, `skip` or `replace`,
`writeDecisions` and `permanent` are optional booleans (default `false`). The start checks the
target and that the bytes fit the free space, stores the job with its photos in the order sent and
hands it to Nextcloud's job runner. It answers `200` with the job. The job runner copies the photos
one after the other, with no further request of the client, while the page is open or closed.

**Conflicts.** At a photo's turn, the names its files would take in the target are checked:

| Rule | A name is taken |
|---|---|
| `suffix` | Every file of the photo gets a space and `(n)` after its stem, the smallest `n` from 2 for which none of its names is taken: `A.RAF`, `A.JPG`, `A.RAF.xmp` become `A (2).RAF`, `A (2).JPG`, `A (2).RAF.xmp` |
| `skip` | The photo is `skipped` with the reason `exists` on each taken name; nothing is copied |
| `replace` | The file at that name goes to the trash bin just before its copy takes its place (MOVE-002.15). When the trash bin would not keep it, the photo fails `noTrashBin` or `tooLarge`, unless the start carried `permanent: true` (the warning of ADR 0048 confirmed) and the admin allows deleting for good, then it is deleted for good |

A taken name that is a folder fails the photo with `exists` under every rule but `suffix`.
`replace` never sends a file of the job's own photos to the trash bin: a taken name that is any
photo's source file, such as a copy into the source's own folder or a name a later photo still
needs, fails the photo with `source` on that file, and nothing of the photo is copied.

**Per photo all or nothing.** Each file is copied with `OCP\Files` (`File::copy`), the members
before the sidecars. Before its copy each file is looked up again by id in the user's files; it
must be a file the listing lists and carry the ETag of the start. When one file fails, the copies
already made for the photo go to the trash bin, the photo is `failed`, and each of its files
carries a reason; one photo's failure does not stop the others. Files a replace already sent to the
trash bin stay there. A half copy on a storage without a trash bin is deleted for good: it is a
copy of a file that stays.

**Write decisions.** With `writeDecisions` on and an `xmp` sent for a photo (the client renders it
in TypeScript from the photo's sidecar and decision in digiKam's form, `docs/dev/06-xmp-interop.md`,
ADR 0006), the job writes those bytes into the photo's copied sidecar, or, when the photo has none,
into a new sidecar beside the copy named after its first copied RAW, else its first copied file,
with `.xmp` appended (`A (2).RAF.xmp`); in the job's answer that sidecar carries `fileId` `0`.
The `jpeg` mode writes no sidecar. With it off, a sidecar is copied byte for byte and none is
created. An `xmp` that cannot be an XMP packet refuses the
start with `not-xmp`.

**Rows.** A copy inside the library gets the decision row (flag and *Keep RAW*, DECISIONS-001) of
its source file under its new file id, stamped by the user; its rating and colour label are in its
copied sidecar. Hash, quality and series rows are not copied: they are keyed by ETag or belong to
the source's series, and the scans make them anew. A copy outside the library writes nothing to
honeycomb's tables.

**The job.** `{"id": 3, "state": "running", "reason": null, "target": "/Sorted", "what": "whole",
"conflict": "suffix", "writeDecisions": false, "total": 120, "counts": {"pending": 80, "copied":
38, "skipped": 1, "failed": 1, "undone": 0}, "photos": [{"pictureId": 7, "result": "failed",
"files": [{"fileId": 7, "name": "A.RAF", "result": "failed", "reason": "changed"}, …]}, …],
"createdAt": 1765800000, "updatedAt": 1765800042}`. `photos` lists the photos that are not
`pending`, in the order sent; a copied file carries `newFileId`, `path` and `replaced`, a failed
one `reason`.

| State | Meaning |
|---|---|
| `running` | Photos are waiting or being copied |
| `stopping` | *Stop* was asked; ends after the photo in flight |
| `stopped` | Stopped; the waiting photos stay `pending` |
| `done` | Every photo has its result |
| `failed` | The target vanished or lost its create permission (`reason` `targetGone`), or the user's account is gone (`userGone`) |
| `undoing` | *Undo* is moving the job's copies to the trash bin |
| `undone` | *Undo* has ended |

| File reason | Meaning |
|---|---|
| `notFound` | Vanished, foreign, a folder or not a type the listing lists |
| `changed` | Another ETag than at the start |
| `exists` | Its name is taken (`skip`, or a folder under `replace`) |
| `source` | Under `replace`, its name is taken by a source file of the job, which is never replaced |
| `notPermitted` | The user may not create in the target or delete the file to replace |
| `locked` | Locked by another request for the whole wait of MOVE-002.14 |
| `noTrashBin`, `tooLarge` | The file to replace would not be kept by the trash bin, see *Conflicts* |
| `quota` | The target's storage had no room left |
| `failed` | Any other storage error |
| `skipped` | Not copied, because another file of the photo failed |
| `nothing` | The photo has no file of the mode |

**Status, list, stop, undo.** `GET …/copy/jobs` answers `{"jobs": [job, …]}`, the user's 20
newest, newest first, so a reopened page finds a running or ended job. `GET …/copy/jobs/{id}`
answers one job; `POST …/copy/jobs/{id}/stop` stops it after the photo in flight, at once when no
worker holds it. `POST …/copy/jobs/{id}/undo` on a `done`, `stopped` or `failed` job moves every
file the job created to the trash bin, photo by photo, in the job runner; a copied photo becomes
`undone`. A copy that changed or vanished since stays and its file carries `changed` or
`notFound`. A job of another user, or none, answers `404` `job-not-found`.

**Resume.** The job runner works at most 240 s per cron run, takes a lease of 300 s on the job and
renews it after each photo. A runner stopped mid-job (a restart, a killed process) leaves its lease
to run out; the next run goes on from the job's rows. A photo that was being copied loses the
copies saved for it to the trash bin and is copied once more; a copied photo is never copied again.
The one window left: a runner killed between a file's copy and the save of its id leaves that copy
unknown to the job, so the resumed photo finds its name taken and the rule applies to it (`suffix`
copies it beside it, `skip` skips the photo); *Undo* does not see that copy.

**Errors.** A missing target answers `404` `folder-not-found`, an unreadable one `403`
`folder-not-readable`, a target the user may not create in `403` `folder-not-writable`, bytes over
the free space `507` `quota`, `replace` or *Undo* with the trash bin turned off `409`
`trash-bin-disabled`, `replace` while the admin protects the originals `403` `protected`, *Undo*
of a job that has not ended `409` `job-running`, a malformed request `400` `request` with its
reason (APP-004). A refused start stores nothing.

## Acceptance criteria

### MOVE-006.1 – The probe tells writable, free space and taken names

- **Given** a target folder that holds `A.RAF` and whose storage has 10,000 bytes free
- **When** the client probes it with a RAW+JPEG photo named `A` in the mode `whole`
- **Then** the answer says writable, `freeBytes` 10,000, `neededBytes` the sum of the files'
  sizes, `fits`, and `existing` `["A.RAF"]`; a read-only target says not writable

### MOVE-006.2 – A missing or unreadable target is refused

- **Given** a target path that does not exist, and one the user may not read
- **When** the client probes or starts a copy to it
- **Then** the answers are `404` `folder-not-found` and `403` `folder-not-readable`, and no job is
  stored

### MOVE-006.3 – A read-only target is refused

- **Given** a target folder the user may read but not create in
- **When** the client starts a copy to it
- **Then** the answer is `403` `folder-not-writable` and no job is stored or queued

### MOVE-006.4 – The quota is checked before the start

- **Given** a target whose storage has fewer bytes free than the photos to copy
- **When** the client starts the copy
- **Then** the answer is `507` `quota` and no job is stored or queued

### MOVE-006.5 – The job runs to its end with no client request

- **Given** a started copy of two photos
- **When** Nextcloud's job runner runs the queued job, with no further request of the client
- **Then** both photos are copied into the target, the job is `done`, and the queued job is gone

### MOVE-006.6 – The mode chooses the files

- **Given** a photo of a RAW, a JPEG and the RAW's sidecar
- **When** it is copied in the modes `whole`, `raw` and `jpeg`
- **Then** `whole` copies all three, `raw` the RAW and the sidecar, `jpeg` the JPEG only; a photo
  without a file of the mode is `skipped` with `nothing`

### MOVE-006.7 – A photo is copied all or nothing

- **Given** a RAW+JPEG photo whose JPEG cannot be copied
- **When** the job copies it
- **Then** the RAW's copy goes to the trash bin, the photo is `failed`, the JPEG carries `failed`
  and the RAW `skipped`, the target holds none of its files, and the next photo is still copied

### MOVE-006.8 – A changed source fails its photo

- **Given** a photo whose file has another ETag than at the start when its turn comes
- **When** the job reaches it
- **Then** nothing of the photo is copied and the file carries `changed`

### MOVE-006.9 – `suffix` gives the whole photo one free suffix

- **Given** a target that holds `A.JPG` and `A (2).RAF`
- **When** a photo `A.RAF`, `A.JPG`, `A.RAF.xmp` is copied with `suffix`
- **Then** its copies are `A (3).RAF`, `A (3).JPG` and `A (3).RAF.xmp`, and the files that were
  there are untouched

### MOVE-006.10 – `skip` leaves a photo with a taken name

- **Given** a target that holds `A.JPG`
- **When** the photo `A` is copied with `skip`
- **Then** none of its files is copied, the photo is `skipped` and `A.JPG` carries `exists`

### MOVE-006.11 – `replace` sends the taken file to the trash bin

- **Given** a target that holds `A.JPG`
- **When** the photo `A` is copied with `replace`
- **Then** the old `A.JPG` is in the trash bin, the copy has its name, and the file says `replaced`

### MOVE-006.12 – `replace` deletes for good only after the warning

- **Given** a taken name whose file the trash bin would not keep
- **When** the photo is copied with `replace`, once without and once with `permanent: true`
- **Then** without it the photo fails `noTrashBin` and the file stays; with it the file is deleted
  for good and the copy takes its name

### MOVE-006.13 – *Write decisions* writes the sent packet into the copied sidecar

- **Given** a photo with a sidecar and one without, each with an `xmp` sent, and *Write decisions*
  on
- **When** the job copies them
- **Then** the copied sidecar holds the sent bytes, the photo without one gets `<RAW name>.xmp`
  with them beside its copy, and the sources' sidecars are unchanged

### MOVE-006.14 – Without *Write decisions* the sidecar is copied as it is

- **Given** a photo with a sidecar and an `xmp` sent, *Write decisions* off
- **When** the job copies it
- **Then** the copied sidecar holds the source's bytes and no sidecar is created for a photo
  without one

### MOVE-006.15 – Rows follow a copy inside the library, none outside

- **Given** a picked photo, copied once into a library root and once into a folder outside every
  root
- **When** the job ends
- **Then** the copies in the library carry the decision of their sources under their new file ids,
  the copies outside have no row, and the sources keep theirs

### MOVE-006.16 – Stop ends the job after the photo in flight

- **Given** a job of three photos with one copied
- **When** the user stops it and the job runner runs again
- **Then** the job is `stopped`, the copied photo stays, the other two stay `pending` and nothing
  more is copied; a job no worker holds stops at once

### MOVE-006.17 – Undo trashes only the files the job created

- **Given** an ended job that copied a photo and replaced a file, and a file in the target it did
  not create
- **When** the user asks for *Undo* and the job runner runs
- **Then** exactly the job's copies are in the trash bin, the photo is `undone`, the job is
  `undone`, the replaced file stays in the trash bin and the other file stays; *Undo* of a running
  job answers `409` `job-running`

### MOVE-006.18 – An interrupted job resumes without copying a photo twice

- **Given** a job whose runner was stopped while copying its second photo, after its first file,
  with its lease run out
- **When** the job runner runs again
- **Then** the half copy is in the trash bin, the second photo is copied once, the first photo is
  not copied again, and the job is `done`

### MOVE-006.19 – One worker at a time

- **Given** a job whose lease another runner holds
- **When** a second runner starts on it
- **Then** it copies nothing and leaves the job queued

### MOVE-006.20 – A reopened page finds the job

- **Given** a running job and an ended one of the user, and a job of another user
- **When** the page lists the jobs and asks for each by id
- **Then** the list holds the user's two jobs newest first with their states, and the other
  user's job answers `404` `job-not-found`

### MOVE-006.21 – A malformed request stores nothing

- **Given** a request with an unknown mode, conflict rule, file kind, a bad path or an `xmp` that
  cannot be an XMP packet
- **When** the client starts it
- **Then** the answer is `400` `request` with its reason and no job is stored

### MOVE-006.22 – A vanished target fails the job

- **Given** a running job whose target folder is deleted
- **When** the job runner reaches the next photo
- **Then** the job is `failed` with `targetGone` and the waiting photos stay `pending`

### MOVE-006.23 – `replace` respects the trash bin and the protected originals

- **Given** the trash bin turned off, or the originals protected by the admin
- **When** the client starts a copy with `replace`, or asks for *Undo* with the trash bin off
- **Then** the answers are `409` `trash-bin-disabled` and `403` `protected`, and nothing is stored

### MOVE-006.24 – `replace` never trashes a source of the job

- **Given** a copy with `replace` into the source's own folder, and a job whose first photo's name
  is taken by the second photo's source
- **When** the job runner runs the job
- **Then** no file is in the trash bin, every source stays where it was, and each such photo is
  `failed` with `source` on its taken names

### MOVE-006.25 – A job whose user is gone ends

- **Given** a job whose user was deleted before the job runner ran it
- **When** the job runner runs
- **Then** the job is `failed` with `userGone`, nothing is copied, and the job leaves the queue

## Out of scope

- The *Copy…* action, the dialog with its *Library | All files* scope and the job in the UI: the
  next task, built on the selection bar (GRID-003).
- Sweeping old jobs: a job stays until the user is deleted.

## History

| Date | Change |
|---|---|
| 2026-12-15 | Server part: endpoints, the job table and the job runner (ADR 0112) |
| 2026-12-16 | `replace` never trashes a source of the job (`source`); a job whose user is gone fails (`userGone`); the resume's crash window |

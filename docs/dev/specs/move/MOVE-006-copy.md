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
The server part comes first, the UI part (*The dialog and the job in the UI*) after it.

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
["A.RAF", …], "notPermitted": 0}`: whether the user may create in the target,
the free space of its storage (`null`
when unknown or unlimited), the bytes the mode would copy, whether they fit, and the names of the
files to copy that the target already holds, sorted, and how many photos stay because their share
allows no download; the bytes and names leave those photos out.

**A share without download.** A file of a share whose sharer turned *Allow download* off is never
copied out of that share: its photo fails `notPermitted` before anything is copied or replaced.
Within the same share the copy is allowed, as it keeps the restriction. This is Nextcloud's own
rule for a DAV copy.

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
needs, fails the photo with `source` on that file, and nothing of the photo is copied. Nor does it
send a copy the job itself made there: of two photos with the same name the first is copied and the
second fails with `exists`. A copy an earlier job made is replaced like any other file.

The copy is flat. A photo two of whose files have the same name ignoring case, as the sidecars
`raw/IMG.xmp` and `jpg/IMG.xmp` of a photo in separate subfolders, fails under every rule with
`exists` on those files, and nothing of it is copied.

A name taken after this check is never overwritten: right before each copy the server looks again
under the lock of MOVE-002.22, and a taken name fails the photo with `exists` under every rule.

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
with `.xmp` appended (`A (2).RAF.xmp`); for a JPEG alone that packet must start from the JPEG's
embedded XMP, which the sidecar hides (XMP-003.65; the dialog sends none). In the job's answer that
sidecar carries `fileId` `0`. The `jpeg` mode writes no sidecar. With it off, a sidecar is copied
byte for byte and none is created. An `xmp` that cannot be an XMP packet refuses the start with
`not-xmp`.

**Rows.** A copy inside the library gets the decision row (flag and *Keep RAW*, DECISIONS-001) of
its source file under its new file id, stamped by the user; its rating and colour label are in its
copied sidecar. Hash, quality and series rows are not copied: they are keyed by ETag or belong to
the source's series, and the scans make them anew. A copy outside the library writes nothing to
honeycomb's tables.

**The job.** `{"id": 3, "state": "running", "reason": null, "target": "/Sorted", "what": "whole",
"conflict": "suffix", "writeDecisions": false, "total": 120, "counts": {"pending": 80, "copied":
38, "skipped": 1, "failed": 1, "undone": 0}, "halfCopy": false, "photos": [{"pictureId": 7,
"result": "failed", "files": [{"fileId": 7, "name": "A.RAF", "result": "failed", "reason":
"changed"}, …]}, …], "createdAt": 1765800000, "updatedAt": 1765800042}`. `photos` lists the photos
that are not `pending`, in the order sent; `halfCopy` says that an ended job left a photo half
copied, which `counts` holds as `pending` (MOVE-006.42); a copied file carries `newFileId`, `path`
and `replaced`, a failed one `reason`.

| State | Meaning |
|---|---|
| `running` | Photos are waiting or being copied |
| `stopping` | *Stop* was asked; ends after the photo in flight |
| `stopped` | Stopped, or an *Undo* that could not remove a half copy; the waiting photos stay `pending` |
| `done` | Every photo has its result |
| `failed` | The target vanished or lost its create permission (`reason` `targetGone`), or the user's account is gone (`userGone`) |
| `undoing` | *Undo* is moving the job's copies to the trash bin |
| `undone` | *Undo* has ended |

| File reason | Meaning |
|---|---|
| `notFound` | Vanished, foreign, a folder or not a type the listing lists |
| `changed` | Another ETag than at the start |
| `exists` | Its name is taken: under `skip`; by a folder or a copy of the same job under `replace`; by another file of the photo; or by a file that came after the check |
| `source` | Under `replace`, its name is taken by a source file of the job, which is never replaced |
| `notPermitted` | The user may not create in the target or delete the file to replace, or the file's share allows no download |
| `locked` | The file or the copy's name locked by another request for the whole wait of MOVE-002.14 |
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
A job that ends before that, by *Stop* or because the target is gone, removes those copies the same
way and the photo is `pending` again; a copy that cannot be removed then is removed by *Undo*.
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

### MOVE-006.38 – The job runner acts in the user's name

- **Given** started copy jobs of two users
- **When** the job runner copies, and later undoes
- **Then** Nextcloud's activity records each job's files as created or trashed by its user, not by a
  "remote account"; the actor is named only around that job's work and put back after it, also when
  it throws (as DELETE-005.57)

### MOVE-006.39 – A copy never overwrites a file that took its name

- **Given** a photo whose names were free at its turn, and another request or program that creates
  a file at one of them while the photo's earlier files are copied
- **When** the job copies the file of that name, or creates the sidecar of that name
- **Then** the other file stays as it is, the photo is `failed` with `exists` on that file, and its
  copies so far go to the trash bin, under every conflict rule

### MOVE-006.40 – `replace` never trashes a copy of its own job

- **Given** two photos `100/IMG.JPG` and `101/IMG.JPG` and a target that holds `IMG.JPG`
- **When** they are copied with `replace`
- **Then** only the old `IMG.JPG` is in the trash bin, the first photo's copy has the name and the
  second photo is `failed` with `exists`; a copy made by an earlier job is replaced

### MOVE-006.41 – Files of one photo with the same name are not copied

- **Given** a photo of `raw/IMG.RAF`, `jpg/IMG.JPG`, `raw/IMG.xmp` and `jpg/IMG.xmp`, or one whose
  names differ in case only
- **When** it is copied under any conflict rule
- **Then** nothing of it is copied or replaced, the photo is `failed`, and the files that share a
  name carry `exists`

### MOVE-006.42 – A job that ends early leaves no half copy

- **Given** a job whose runner was killed after the first file of a photo was copied
- **When** the user stops it, a runner ends the stopping job, or the target takes no more files
- **Then** the half copy is in the trash bin and the photo is `pending`, before the job is
  `stopped` or `failed`
- **And** when the half copy could not be removed, the job says `halfCopy`; the message and the panel
  name it and offer *Undo*, also with no photo copied; *Undo* moves it to the trash bin, or, when it
  still cannot, ends the job `stopped` so that *Undo* can be asked again

## The dialog and the job in the UI

**The action.** *Copy…* stands in the grid's selection bar right after *Move…* and falls into *More*
right before it, by the bar's rule (GRID-003.22); the key `C` opens it on the selection, else on
the focused tile or, in the loupe, on the photo shown (KEYS-001). It is disabled with no photo
selected and while a copy runs, with the reason. Where the admin protects the originals (ADR
0079) it stays, because a copy leaves the originals as they are; the Immich screen has no *Copy…*.

**The dialog** has two steps, *Destination* and *What to copy*, and the confirm button *Copy N
files*. *Destination* shares the recent and favourite folders with *Move…* (keys `1`–`9`) and shows
the folder tree in a scope, *Library* (the library roots) or *All files* (every folder of the user's
files), with *New folder…*. A folder carries the badge *Library* or *Outside the library*; a target
the probe says is not writable carries *Read only* and cannot be copied to. Under the tree a note
says that a copy outside the library is not shown in honeycomb. *What to copy* offers *Whole
photos*, *RAW only* and *JPEG only* with the counts of photos, files and bytes each gives, the
photos with no file of the choice named, the photos in a share without download counted (with only
those the copy cannot start), the free space of the target, and, when the probe lists
taken names, the photos in conflict with the rule *Add suffix* (`suffix`, the default, as in
*Move…*), *Skip* or *Replace*, and the new names of the first photo in conflict. A taken name is the
probe's `existing`; the new names follow the server's rule of *Conflicts* (a space and the number in
brackets: *IMG_1 (2).JPG*, *IMG_1 (3).JPG*). *Replace* sends the file there to the trash bin; a
checkbox, off, lets a file the trash bin cannot keep be deleted for good (`permanent`, ADR 0048).
The dialog sends no *Write decisions*: a sidecar is copied as it is.

**The run.** A copy of fewer than 20 files keeps the confirm button busy until the job ends (the
dialog says that the copy goes on in Nextcloud if the page closes), then closes it and shows a
toast. Twenty files or more, and a *Try again*, close the dialog at once and show the job strip
with the counts, and *Stop* and *Hide* in its panel. The page asks the server for the job every two
seconds. A reopened page finds the newest job of the user, a running one or an ended one the user
has not closed (*Close* keeps the job's id in the browser's storage), and shows it again with no
toast. One job at a time: while one runs, *Copy…* is disabled with the reason; *Stop* ends it. A
copy into a folder of the open set lists that set again when the job ends. The job ends *done*,
*partial*, *stopped* or *failed*; the toast and the panel offer *Open folder* (Nextcloud *Files*,
at the
target) and *Undo*; the panel lists the failed photos with a reason each and *Try again* copies only
the failed ones in a new job.

### MOVE-006.26 – *Copy…* follows *Move…* in the bar and has the key `C`

- **Given** the grid's selection bar
- **When** it shows its actions, and at a width where *Move…* falls into *More*
- **Then** *Copy…* stands right after *Move…* and falls into *More* right before it; `C` opens the
  dialog on the selection, and with nothing selected *Copy…* is disabled; the Immich screen's key
  sheet has no `C`

### MOVE-006.27 – The plan counts the files of the choice

- **Given** photos with RAW, JPEG and sidecar files, and one with a JPEG only
- **When** the choice is *Whole photos*, *RAW only* or *JPEG only*
- **Then** the files, photos and bytes follow the mode of MOVE-006.6 and the photo with no file of
  the choice is counted as having nothing to copy and not sent

### MOVE-006.28 – A taken name shows the new names

- **Given** a target that holds `A.JPG` and `A (2).RAF`
- **When** the photo `A.RAF`, `A.JPG` is in the dialog with *Keep both*
- **Then** the dialog counts it as in conflict and shows `A (3).RAF` and `A (3).JPG`; with *Skip* it
  says the photo is skipped, with *Replace* the file that is replaced

### MOVE-006.29 – The dialog chooses a folder in a scope

- **Given** the dialog's *Destination* step
- **When** the user switches between *Library* and *All files*, and chooses a folder
- **Then** *Library* shows the library roots' folders only and *All files* every folder; the chosen
  folder says *Library* or *Outside the library*, the outside note shows for the latter, and the
  recent and favourite folders of *Move…* stand as chips with the keys `1`–`9`

### MOVE-006.30 – A read-only target cannot be copied to

- **Given** a target folder the probe says is not writable
- **When** it is chosen
- **Then** it says *Read only*, the confirm button is disabled and no job is started

### MOVE-006.31 – One photo copies with a busy button and a toast

- **Given** one selected photo and a target
- **When** the user confirms
- **Then** the button is busy until the job ends, then the dialog closes, no strip shows, and a
  toast says the photo is copied, with *Open folder* and *Undo*

### MOVE-006.32 – A larger copy shows the strip and ends done

- **Given** a copy of twenty files or more
- **When** the user confirms
- **Then** the dialog closes at once, the job strip shows the counts and the panel *Stop* and *Hide*,
  and the strip ends *done* with the toast of MOVE-006.31; the files exist in the target and the
  sources are unchanged

### MOVE-006.33 – A reloaded page finds the job

- **Given** a running job and a reload of the page
- **When** the page opens
- **Then** the strip shows the same job with its counts and ends *done*

### MOVE-006.34 – A partial end reports each failed photo

- **Given** a job in which some photos failed
- **When** it ends
- **Then** the strip says *partial*, the panel lists each failed photo with its reason, and *Try again*
  (offered while the failed photos are in the open listing) starts a new job of those photos only

### MOVE-006.35 – Undo moves the copies to the trash bin

- **Given** an ended job that copied photos
- **When** the user taps *Undo* in the toast or the panel
- **Then** the copies are in the trash bin, the job ends *undone* and the toast says how many
  photos were taken back

### MOVE-006.36 – A phone shows a sheet and the bar above the action row

- **Given** a phone width (390 px)
- **When** the dialog opens, and a job runs
- **Then** the dialog is a full-height sheet with 44 px buttons, and the job bar is a full-width
  bar at the foot of the screen, over the grid; at every width, while the selection bar shows, the
  job bar stands above its row and covers none of its buttons; on a phone it never covers the
  grid's end row either (BROWSE-003.28)

### MOVE-006.37 – A share without download keeps its photos

- **Given** a photo in a folder shared with the user with *Allow download* off, and one of their own
- **When** the client probes a target outside the share and the job copies both
- **Then** the probe answers `notPermitted` 1 and leaves the photo out of the bytes and names; the
  dialog says "1 photo is in a share without download and is not copied." and, when no other photo
  is chosen, disables *Copy* and shows no summary of what goes to the target; the job fails the
  photo with `notPermitted` on its files, creates no file of it and copies the other one; a copy
  into a folder of the same share is allowed

### MOVE-006.43 – honeycomb's own sidecar writes are copied too

- **Given** chosen photos whose existing sidecar honeycomb saved and whose missing sidecar it
  created since the folder was listed, the last write still waiting or its decision save still on
  the way
- **When** the user confirms *Copy…*, or taps *Try again* on the photos that failed
- **Then** the waiting write lands first, each saved sidecar is sent with the ETag of its last save
  and a created one goes with its photo, so the copies hold the ratings, labels and tags just
  given; when the decision saves do not answer in time, nothing is copied and an error says *Your
  flags are still saving, so nothing was copied. Try again in a moment.*

### MOVE-006.44 – One cron process keeps every user's files in their own trash bin

- **Given** copy jobs of two users that one cron process runs one after the other
- **When** each job replaces a taken file, or undoes its copies
- **Then** each user's replaced or undone files lie in that user's own trash bin, as the job runner
  tears the file system down before each job

## UI decisions

- **Conflict names** follow the server's rule (*IMG_1 (2).JPG*, *IMG_1 (3).JPG*), so the preview
  shows what the job writes.
- **Badges** on the chosen folder are *Library*, *Outside the library* and *Read only*; *Shared* is
  left out, because the folder listing carries no such field and the probe already refuses a folder
  the user may not write to.
- **Big or small:** fewer than 20 files keep the dialog busy and end in a toast; 20 files or more
  show the job strip.
- **Closing** a finished job is remembered per user in the browser, because the server has no
  dismiss call; a reloaded page does not show it again.
- **One job at a time:** *Copy…* waits while a job runs. It stays where the originals are
  protected, as it leaves them alone, and the dialog sends no *Write decisions*.

## Out of scope

- *Write decisions* in the dialog: the server takes it, the dialog sends it off.
- Sweeping old jobs: a job stays until the user is deleted.

## History

| Date | Change |
|---|---|
| 2026-12-15 | Server part: endpoints, the job table and the job runner (ADR 0112) |
| 2026-12-16 | `replace` never trashes a source of the job (`source`); a job whose user is gone fails (`userGone`); the resume's crash window |
| 2026-12-16 | The UI: *Copy…* in the bar, the two-step dialog, the job strip and panel, *Undo* and *Try again* (MOVE-006.26–.36) |
| 2026-12-26 | A photo of a share without download is not copied out of it (MOVE-006.37) |
| 2026-12-26 | The job runner's copies and undos are attributed to the job's user in Nextcloud's activity (MOVE-006.38) |
| 2026-12-26 | A copy never overwrites a file that took its name, `replace` keeps the job's own copies, files of one name fail the photo, and a job that ends early removes a half copy, or names it with *Undo* (MOVE-006.39–.42) |
| 2026-12-26 | A copy waits for honeycomb's own sidecar writes and sends the sidecars as last saved or created (.43) |
| 2026-12-28 | The job runner tears the file system down before each copy job, so a second user's replaced or undone files are no longer deleted for good (MOVE-006.44) |

# DUPLICATES-006 – The cleanup: merge, confirmation, trash job, report and *Restore*

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`,
  *Cleanup flow and safety*, *Merging picks, rejects, ratings, tags and XMP*; mockup
  `docs/dev/mockup/duplicates.html`), build slice X5; ADR 0101
- Depends on: DUPLICATES-002, DUPLICATES-005, DELETE-001, DELETE-007, XMP-002, DECISIONS-001, ADR 0079,
  ADR 0091, ADR 0122

## Purpose

The group detail can now move the copies the user does not keep to the Nextcloud trash bin. Before a
copy goes, the decisions made on it are merged into the kept copy, so removing a copy never loses a
pick, a rating or a tag. Nothing goes without a confirmation, the server checks the keeper again
just before, the last copy is never removed and everything can be restored.

## Behaviour

- **Removal.** In an open group whose kept copies leave at least one copy out, *Move 2 copies to
  trash…* opens the confirmation. The copy that takes the merge is the suggested keeper while it is
  kept, else the first kept copy; the other kept copies are left as they are.
- **Confirmation.** A dialog *Move 2 copies to the trash bin?* lists the copies removed, the files
  moved (photos, RAWs, sidecars) and the space freed, says what the merge writes ("Written to the
  keeper before anything is trashed: rating 4 ★ (highest); tags trip." or "Nothing to merge: …") and
  that everything goes to the trash bin. Below the totals it sums the removal **per source folder**,
  the folder of each removed copy, most copies first: "From Handy-Backup 2020/DCIM/Camera" with "398
  copies, 412 files" and its space; then "Kept in 2020/2020-08 Gardasee" with the number of kept
  copies that take a merge, per folder. *Cancel* has focus; the destructive button *Move 2 copies to
  trash* is not preselected. While picks and rejects are not written to sidecars (*write XMP* off) and
  the merge changes the flag, it says "Picks and rejects are merged in honeycomb only, not written to
  sidecars." The merge it names is read from the files (*What the copies hold*, below). Until that is
  read it says "Reading the ratings, labels and tags of the copies…" and the destructive button is
  blocked with that reason; *Cancel* works. Groups that cannot be read are counted: "The ratings,
  labels and tags of 2 groups could not be read. A group that still cannot be read when the cleanup
  reaches it keeps its copies." "Nothing to merge" is said only when every group was read.
- **What the copies hold.** The listing knows ratings, labels and tags only from the XMP cache, which
  holds nothing of a folder never opened. So both the confirmation and the job read the sidecars of
  every copy of the group, and the embedded XMP of a JPEG without a sidecar of its own (TAGS-002),
  and compute the merge from those values; the job reads again right before it writes. A copy with
  several sources has the highest of their ratings, the first colour label and all tags, as in the
  listing. A pick, a reject or *Keep RAW* in them adds to the decision store's, a reject before a
  pick. A sidecar that is gone, locked or no XMP packet, or a failed request, makes the group
  unreadable: what it held is unknown, so the group keeps its copies.
- **Merge,** computed from every copy of the group into the keeper, only the fields that change:

  | Field | Rule |
  |---|---|
  | Flag | Picked if a copy is picked and none rejected; rejected if a copy is rejected and none picked; both: no merge |
  | *Keep RAW* | On if any copy has it; never turned off |
  | Rating | The highest; never lowered |
  | Colour label | The keeper's; else the first of the others in copy order |
  | Tags | Added: the tags of the other copies the keeper lacks |
  | Everything else | Left alone |

  Rating, colour label and tags go into the keeper's sidecars through the sidecar writer (XMP-002),
  each existing sidecar changed in place at the etag it was read with, a missing one created beside
  the photo; flag and *Keep RAW* go into the decision store (ADR 0040) for every photo file of the
  keeper, and into the sidecars too while *write XMP* is on. No other file is written.
- **The job.** A confirmed cleanup runs as the background job *Cleaning up duplicates* in the
  navigation's job list and as a card on the page: "Moving to trash: 3 of 24 groups", a bar and
  *Stop*. Per group, the copies are read and the merge is written first; if either fails the group is
  skipped whole (*its metadata could not be merged*) and nothing of it is trashed. Then its removed
  copies go in one request. *Stop* ends the run between groups, never inside one.
- **The server re-check.** `POST /apps/honeycomb/api/v1/duplicates/trash` takes
  `{"groups": [{"tier": "exact", "keeper": [{"fileId": 1, "etag": "…"}, …], "copies": [[{"fileId": 4,
  "etag": "…"}, …], …]}]}`: per group the keeper's photo files and each removed copy with its
  sidecars, each lead first. A group's copies are trashed (DELETE-001, without `permanent`) only while
  every keeper file is still at its etag and, in an `exact` group, the keeper's lead and every removed
  copy's lead have one stored content hash of the etags sent, and every other photo file of a removed
  copy has the hash of one of the keeper's files; otherwise every file of the group answers
  `keeperChanged` and none is touched. One request of a user is checked and trashed at a time, so
  two cleanups at once never remove each other's keeper (.22). A malformed body (no list, a group
  without tier `exact` or `same`, an empty keeper or copy, a bad file, a file sent twice, the keeper
  among the copies, more than 500 files) answers `400` and touches nothing. The answer is
  `{"groups": [[[{"fileId": 4, "result": "trashed"}, …], …], …]}`, by group, copy and file in the
  order sent, with DELETE-001's results. The body may carry `"run": "<key>"`; the answer carries
  `"run"`, the key of the run log the trashed files were written to (below), or null while nothing
  of the run was trashed yet.
  When the user keeps a copy without a RAW and removes one that holds a RAW, the client sends the
  tier `same`: the removed RAW has no equal by the user's own choice, so only the etags are checked.
- **`protect_originals`** (ADR 0079): the page shows "Removing is switched off by your admin" in place
  of the button; the endpoint answers `403 protected` and touches nothing, and a run that meets it ends
  at once. The scan and the list stay.
- **Locked copies** (ADR 0119, owner 2026-12-18). A copy whose folder is of kind `selection` or
  `slideshow` (DUPLICATES-008, the user's override first) belongs to *Selection folders*
  (SELFOLDERS-001): it is **locked** here. `GET /api/v1/duplicates` marks each copy `locked: true`
  or `false`. The group detail shows its verdict *Locked: selection folder* in place of *Remove*,
  with no remove button; the removal, the batch and `savedBytes` leave it out, so a group of trip,
  slideshow and backup still loses its backup copy and the locked copy stays. A kept locked copy
  stays kept. `POST /api/v1/duplicates/trash` refuses a request in which any removed copy's lead lies
  in a locked folder with `400 locked` and touches nothing of any group, as for a malformed body.
- **Copies that stay** (ADR 0136). A copy that could not go to the trash bin whole is never offered:
  the listing and the loupe's look-up (DUPLICATES-009) check every file of each copy they answer,
  sidecars included, and give the copy `kept`, null or the first reason met:

  | `kept` | When | Verdict in the group detail |
  |---|---|---|
  | `version` | A file of it is a digiKam version (DUPLICATES-002.21) | *Version, kept* |
  | `unreadable` | Whether it is one cannot be read (DUPLICATES-002.22) | *Kept: its edit history could not be read* |
  | `notPermitted` | The user may not delete a file of it (its permissions, or a folder read-only on the server), or does not reach one; a share is never listed (DUPLICATES-001), and would answer the same | *Kept: you may not delete it* |
  | `noTrashBin` | The trash bin is off, the storage has none, or the check failed | *Kept: the trash bin would not keep it* |
  | `tooLarge` | A file is not below the trash bin's size limit or the free quota (ADR 0030) | *Kept: too large for the trash bin* |

  Its verdict stands in place of *Remove*, as for a locked copy, which reads *Locked* whatever else
  holds. The removal, the batch and `savedBytes` leave it out; the other copies of the group go as
  before. A copy that is `version` or `unreadable` has no choice, and reads so even as the kept one
  of a group of versions; every other copy that stays can be chosen with *Keep this one instead* or
  *Keep this one too* (*Keep this one* while nothing is kept), and a suggested keeper that stays is
  still the keeper; it has no *Remove this copy*. A group of which no copy may go shows no saving,
  its tick is off with "No copy is marked Remove", and it offers no removal. The trash endpoint
  checks each file again right before the move and leaves the copy whole when one is refused
  (DELETE-001). It also reads each copy and the kept one for a digiKam history, with every
  photo and sidecar of their pictures (LISTING-002) also when the request leaves them out, from the
  files and not from what the listing remembers: a version or an unreadable copy stays whole with
  the result `version`, and a group whose kept copy is one answers `keeperChanged` and stays whole.
- **Release.** Once *Selection folders* moved a copy out of a folder (any of its tag runs logged a
  `trashed` copy for it, SELFOLDERS-006) and no copy in it waits any more, its remaining copies are
  not locked: they read *Remove* or *Keep* as any copy, and the endpoint lets them go. A copy waits
  while the last scan matched it to an original and it is neither in the trash bin, nor excluded,
  nor marked *Not a copy*, whatever the run log says about tags (SELFOLDERS-001.14). While one copy
  waits, the whole folder stays locked. It also stays locked while it is in doubt: for any photo
  file in it, seen by the user or not, that the last scan does not list, or whose original the
  user cannot be shown. That is a copy for which the scan found no original, also an excluded one,
  as the original may lie where the scan does not look, and a copy whose original is by now gone,
  hidden or denied. A folder that cannot be read is in doubt too. The page never says which photo
  keeps the lock, nor that hidden ones exist: it shows the same lock as for any selection folder. An
  *Empty* folder is a resolved one with
  nothing left, so it holds no copy to lock. A folder that is *done* in the cull and receives
  photos stays done (FOLDERS-006); nothing here reopens it.
- **Hand-off.** An opened pair whose state is `selection` (DUPLICATES-008) shows, in place of its
  rule, the note "Locked: selection folder. Copies in {folder} belong to Selection folders. It tags
  the trip first and only then moves the verified copy to the trash bin. This page never moves
  them." with the primary *Open in Selection folders*, and "The pair disappears after the next scan,
  once Selection folders has handled the folder." The button closes Duplicates and opens *Selection
  folders* on that folder: its detail when the latest scan lists the folder, else the scope screen
  with only that folder ticked (SELFOLDERS-001.14). While the module is removed (ADR 0104) the lock
  still holds, and the note reads "Selection folder: keep or remove it in Files." without a button.
- **Report.** At the end the card reads "Moved 41 copies to the trash bin. Cleaned 38 groups, 41
  copies, 612 MB; 2 groups skipped: changed since the scan", lists each skipped group by its keeper's
  name with why (*changed since the scan*, *its metadata could not be merged*, *a file could not be
  moved*); under a group whose files could not be moved it lists **each such file** by name with
  the delete report's reason ("IMG_0001.jpg: You may not delete this file"), and offers *Restore
  all*, *Try again* (for the groups whose merge or move failed; a changed group needs a new scan)
  and *Close*. The list is loaded again, so the skipped groups stay in it. A
  request that fails ends the run, says so and leaves the remaining groups untouched.
- **The run log** (ADR 0122). Every file the trash endpoint moved is written to the user's cleanup
  log, `honeycomb_cleanup_log`: the run key, the copy's lead, the file, its folder (id and path), its
  size, when, and its state `trashed`, `restored` or `gone`. The first request of a run sends no key;
  the server makes one (16 random characters) when it trashes the first file and answers it, and
  the client sends it with every later group of the run. Entries older than 30 days (the trash
  bin's default retention) are dropped when the user next cleans up.
- **Restore.** *Restore all* and a *Recent cleanups* row call `POST
  /apps/honeycomb/api/v1/duplicates/cleanups/{run}/restore`. The server takes the run's copies still
  `trashed`, lead first, and restores them through the restore of ADR 0091 (which marks the
  restored photos rejected) in chunks of at most 500 files. A copy whose files all came back is
  `restored`; one the trash bin no longer holds (`notInTrash`) is `gone`; any other result
  (`conflict`, `folderGone`, `notPermitted`, `failed`) leaves it `trashed`, so *Restore* can try it
  again. The answer is `{"restored": n, "gone": n, "failed": n}` in copies; an unknown run, or one
  of another user, answers `404 notFound`; `protect_originals` `403 protected`. The card reads
  "Restored 41 copies from the trash bin."; a restore that brought back only some reads "Restored 38
  of 41 copies. 2 are no longer in the trash bin. 1 could not be restored, its place is taken or not
  writable. Try again." The keeper's merged metadata stays. A failed request says "Could not restore
  the copies. Try again."
- **Recent cleanups.** The folder pairs view lists, below the pairs, the user's runs of the last 30
  days, newest first, at most 10 (`GET /apps/honeycomb/api/v1/duplicates/cleanups`: `{"runs":
  [{"run", "at", "copies", "files", "bytes", "folders": [{"folderId", "path", "copies"}], "left",
  "restored", "gone"}]}`, counts in copies). Each row reads "41 copies from Handy-Backup
  2020/DCIM/Camera · 612 MB · Dec 19, 2026, 1:00 AM" (its date and time; "and 2 more folders" for
  a run of several) with *Restore* while `left` > 0, else the word *Restored*, or *No longer in the
  trash bin* when nothing came back. It survives a reload, another device and a closed tab. While
  the admin protects the originals *Restore* is disabled. The list loads with the page and again
  after each run and restore; a failed load says "Could not load the recent cleanups." with *Try
  again*.
- **Remove empty folder…** After a run, the report offers *Remove empty folder {name}…* for each
  source folder of the run that is now empty (`GET …/cleanups/{run}/empty` answers `{"folders":
  [{"folderId", "path"}]}`: the run's folders that still exist and hold nothing, hidden files
  and what the user may not see included; never the user's root or a library root). Never automatic.
  It opens a confirm "Move the empty folder {path} to the trash bin?" with *Cancel* in focus and the
  red *Move folder to trash*.
  `POST …/cleanups/{run}/folders/{folderId}/trash` checks right before that the folder is one of the
  run's and holds nothing (`409 notEmpty`, `404 notFound`; `409 unreadable` when its content cannot
  be read, .26), then moves it through *Delete folder*
  (DELETE-007, ADR 0118) with its answers (`403 protected`, `409 libraryRoot`, `409 noTrashBin`, …).
  Done: the button goes and the card says "Moved the folder {name} to the trash bin."; a refusal
  says "Could not move the folder: it is not empty any more." or "Could not move the folder. Try
  again."

## Acceptance criteria

### DUPLICATES-006.1 – The merge rules

- **Given** a group with a keeper and copies that differ in flag, *Keep RAW*, rating, colour label and
  tags
- **Then** the merge is the pick or the reject the copies agree on (none when both are present),
  *Keep RAW* on when any copy has it, the highest rating, the keeper's colour label else the first of
  the others, and the tags the keeper lacks; a keeper that already holds everything gets no merge

### DUPLICATES-006.2 – The merge is written to the keeper

- **Given** a merge of rating, tags, flag and *Keep RAW*
- **Then** rating and tags are written into the keeper's sidecar at the etag read, or a new sidecar
  beside the photo; flag and *Keep RAW* are saved for every photo file of the keeper, and go into the
  sidecar only while *write XMP* is on; an empty merge writes nothing

### DUPLICATES-006.3 – A failed merge keeps the group

- **Given** a keeper whose sidecar cannot be read or saved, or whose flag is not saved
- **When** the cleanup reaches its group
- **Then** no copy of the group is trashed, the group is reported as skipped and the run goes on with
  the next group

### DUPLICATES-006.4 – The confirmation

- **Given** an open group with a copy marked *Remove*
- **When** the user presses *Move 1 copy to trash…*
- **Then** a dialog lists the copies removed, the files moved, the space freed and the merge, with
  *Cancel* in focus; *Cancel* removes nothing; a group whose copies are all kept offers no removal

### DUPLICATES-006.5 – The background job

- **Given** a confirmed cleanup of two groups
- **Then** it runs as a job, merges each keeper before its copies go, one group after the other, and
  *Stop* ends it after the group in hand

### DUPLICATES-006.6 – An unchanged keeper lets its copies go

- **Given** `POST /api/v1/duplicates/trash` with groups whose keepers are as listed
- **Then** every removed copy, its sidecars included, is moved to the trash bin and the keeper is not
  touched; the answer lists each file by group and copy

### DUPLICATES-006.7 – A changed keeper skips its group

- **Given** a group whose keeper file has another etag or is gone, or an `exact` group whose keeper
  or copy has no stored hash of the etag sent or another hash
- **Then** every file of that group answers `keeperChanged` and is not touched, the other groups go,
  and the report lists the group as *changed since the scan*; a `same` group checks the etags only

### DUPLICATES-006.8 – The last copy is never removed

- **Given** a request whose group has no keeper, no copy, the keeper among its copies, a file twice,
  a bad file or tier, or more than 500 files
- **Then** the answer is `400` and nothing is touched

### DUPLICATES-006.9 – Protected originals

- **Given** `protect_originals` on
- **Then** the group detail says "Removing is switched off by your admin" in place of the button, the
  endpoint answers `403 protected` touching nothing, and a running cleanup ends at once

### DUPLICATES-006.10 – The report and *Try again*

- **Given** a run that cleaned some groups and skipped others
- **Then** the card reads the groups cleaned, copies and space moved, the skipped count with why, lists
  each skipped group with every file of it that did not move and its reason, and *Try again* runs
  the groups whose merge or move failed

### DUPLICATES-006.11 – *Restore all*

- **Given** an ended run that moved copies
- **When** the user presses *Restore all*
- **Then** every file the run moved is restored and the card says how many copies came back; a
  failed restore says so

### DUPLICATES-006.12 – A locked copy refuses the request

- **Given** `POST /api/v1/duplicates/trash` with two groups, one of whose removed copies lies in a
  folder of kind `selection` or `slideshow` (by name or by the user's override) that *Selection
  folders* has not resolved
- **Then** the answer is `400 locked` and no file of either group is touched

### DUPLICATES-006.13 – A locked copy is never suggested for removal

- **Given** a group of a trip copy, a slideshow copy and a backup copy, the trip copy kept
- **Then** the listing marks the slideshow copy `locked`, the detail reads *Locked: selection
  folder* for it and *Remove* for the backup copy, the removal sends only the backup copy and the
  space freed counts only it

### DUPLICATES-006.14 – A resolved selection folder releases the lock

- **Given** a selection folder for which any tag run of *Selection folders* logged a `trashed` copy,
  scanned in full, with one copy left in it that is excluded or marked *Not a copy* and whose
  original the user can open
- **Then** the listing marks that copy `locked: false`, and the trash endpoint moves it to the trash
  bin; without the module (ADR 0104) no folder is released
- **Given** a matched copy in it that is not trashed yet
- **Then** every copy of the folder stays `locked: true`, whether or not step 1 ran for it
- **Given** a photo below it that the last scan does not list: hidden (its name or a folder above it
  starts with a dot) or in a subfolder denied to the user, at the scan or now, also one that is
  visible by now, or one added since
- **Then** every copy of the folder stays `locked: true` and the trash endpoint answers `400
  locked`, until the photo is gone or a scan lists it and the user settles it; a hidden file that is
  no photo does not lock
- **Given** a copy in it, excluded or not, for which the scan found no original, as when the only one
  lies in a hidden library folder, or whose original is by now gone, hidden or denied
- **Then** the folder stays locked the same way, until that copy left the folder or a scan finds an
  original the user can open

### DUPLICATES-006.15 – *Open in Selection folders*

- **Given** an opened pair of a trip folder and a selection folder that the latest selection-folder
  scan lists
- **When** the user presses *Open in Selection folders*
- **Then** *Selection folders* shows that folder's detail, on a phone, a tablet and a desktop; with
  no module the note reads "Selection folder: keep or remove it in Files." and offers no button

### DUPLICATES-006.16 – The confirmation sums per source folder

- **Given** removals whose copies lie in two source folders and whose keepers lie in one folder
- **Then** the dialog lists each source folder with its copies, files and space, the folder with
  the most copies first, and the kept folder with the number of its keepers

### DUPLICATES-006.17 – The run log

- **Given** a run of two groups, the first sent without a run key
- **Then** the server writes each trashed file with its copy's lead, folder, size and state
  `trashed`, answers the new key, writes the second group under the same key, and writes nothing
  for a group whose keeper changed; entries older than 30 days are dropped

### DUPLICATES-006.18 – Restore after a reload

- **Given** a run that moved copies, and the page loaded again
- **When** the user presses *Restore* on its row in *Recent cleanups*
- **Then** every copy of the run still in the trash bin comes back, the row reads *Restored*, and a
  second *Restore* has nothing left to bring back

### DUPLICATES-006.19 – A restore that partly fails

- **Given** a run of three copies, one gone from the trash bin and one whose place is taken
- **When** the run is restored
- **Then** the answer is 1 restored, 1 gone, 1 failed, the first is `restored`, the second `gone`,
  the third stays `trashed` for a later *Restore*, and the card names the counts

### DUPLICATES-006.20 – Only an empty folder is offered

- **Given** a run whose source folders are one now empty and one still holding a file (a hidden
  one counts)
- **Then** only the empty one is offered as *Remove empty folder…*, and the folder route answers
  `409 notEmpty` for the other, for a folder that got a file after the check, and `404 notFound`
  for a folder that is not the run's, touching nothing

### DUPLICATES-006.21 – Removing an empty folder

- **Given** an empty source folder of a run
- **When** the user confirms *Move folder to trash*
- **Then** the folder is in the trash bin and the card says so; *Cancel* moves nothing

### DUPLICATES-006.22 – Two cleanups at once never remove both copies

- **Given** two requests of one user at about the same time, one keeping copy X and removing Y, the
  other keeping Y and removing X
- **When** both run
- **Then** the second waits up to 10 s for the first to end and then checks its keeper, which is
  gone (`keeperChanged`); when the first takes longer, every file of the second answers `locked` and
  stays, and *Try again* sends it again

### DUPLICATES-006.23 – The merge comes from the files, not from the listing

- **Given** a listing that knows no rating of the keeper, whose sidecar says 5 stars and red, and a
  copy of 3 stars and blue
- **When** the group is confirmed and cleaned
- **Then** the confirmation says nothing is merged and the keeper stays at 5 stars and red
- **Given** the reverse: the copy the listing knows no rating of holds the 5 stars, a label and tags,
  in its sidecar or embedded in its JPEG
- **Then** the confirmation names them and they are in the keeper's sidecar before the copy goes

### DUPLICATES-006.24 – A copy that cannot be read keeps its group

- **Given** a group in which a copy's sidecar or embedded XMP cannot be read
- **When** the cleanup is confirmed
- **Then** the confirmation counts the group as not readable and never says "Nothing to merge", the
  cleanup trashes nothing of it and reports *its metadata could not be merged*, and the other groups
  go

### DUPLICATES-006.25 – A removed RAW has its equal in the keeper

- **Given** an `exact` group whose removed copy holds a RAW
- **Then** its files go only while the RAW's stored hash of the etag sent equals that of one of the
  keeper's files; another hash, or none on either side, answers `keeperChanged` for the whole group
- **Given** the user keeps the copy without the RAW instead
- **Then** the request is sent as `same`

### DUPLICATES-006.26 – What the user cannot see keeps the folder

- **Given** a source folder of a run that looks empty to the user, but holds something a Team
  folder's advanced permissions hide from them, or a file Nextcloud has not scanned yet
- **Then** it is not offered, the folder route answers `409 notEmpty`, and the folder stays with its
  content
- **Given** a source folder whose content cannot be read
- **Then** it is not offered, the folder route answers `409 unreadable`, the folder stays, the card
  says "Could not move the folder. Try again.", and the run's other empty folders are still offered

### DUPLICATES-006.27 – A copy that cannot go is never offered

- **Given** a group in which the user may not delete one file of a copy, its storage has no trash
  bin, the trash bin is off, or one of its files is too large for the trash bin
- **Then** the listing names the reason in the copy's `kept` and leaves it out of `savedBytes`; the
  group detail and the loupe show the reason in place of *Remove*; no removal and no batch holds the
  copy, while another copy of the group still goes; a group with nothing else to remove cannot be
  ticked; while such a copy is the kept one it reads *Keep*, but a digiKam version or an unreadable
  copy reads its reason even then
- **Given** a copy that cannot be checked, or of which the user does not reach a file
- **Then** it stays the same way

### DUPLICATES-006.28 – The removal checks again

- **Given** `POST /api/v1/duplicates/trash` with a copy of which the user may no longer delete a file,
  or whose storage or size the trash bin does not take, since the page was built
- **Then** no file of the copy is moved, the refused file answers `notPermitted`, `noTrashBin` or
  `tooLarge` and the others `skipped`, and the other groups go
- **Given** a removed copy that is a digiKam version, or whose history cannot be read
- **Then** each of its files answers `version` and none is moved, while the other copies go; when the
  kept copy is one, every file of the group answers `keeperChanged` and none is moved; a history
  only in a photo or sidecar of the picture the request does not name counts too
- **Given** the trash bin was switched off since
- **Then** the whole request is refused with `409` and nothing is moved (DELETE-001)

## Out of scope

- The batch *Keep suggested* and *Select all suggested* (DUPLICATES-007).
- Resuming a cleanup after a reload: a reload ends it between groups (ADR 0101); what it moved stays
  in *Recent cleanups*.
- Removing a folder that is not empty, or an empty folder without a click.
- Deleting a copy for good that the trash bin would not keep.

## History

| Date | Change |
|---|---|
| 2026-12-13 | Written with the merge, the confirmation, the job, the server re-check, the report and *Restore* (slice X5) |
| 2026-12-18 | Locked copies in selection and slideshow folders, `400 locked`, the release by a *Resolved* folder and *Open in Selection folders* (overhaul step D7) |
| 2026-12-19 | The confirmation per source folder, the run log, *Recent cleanups* with *Restore* after a reload, *Remove empty folder…* (overhaul step D8, ADR 0122) |
| 2026-12-20 | The report lists each file that did not move with its reason; the loupe's group view removes copies through this cleanup (LOUPE-005, loupe step L6) |
| 2026-12-26 | One cleanup request of a user at a time (.22; data-safety review, finding 18) |
| 2026-12-26 | The merge and its confirmation are computed from the sidecars and embedded XMP read just before (.23, .24); an exact group's removed RAWs need an equal in the keeper (.25) |
| 2026-12-26 | A `trashed` copy of any tag run releases a selection folder, not only of the latest, and only once no matched copy in it waits (DUPLICATES-006.14, ADR 0130) |
| 2026-12-27 | Any photo the scan does not list, and any copy without an original the user can be shown, keeps the folder locked (DUPLICATES-006.14) |
| 2026-12-28 | A folder that holds what the user cannot see, or that cannot be read, is not removed as empty (.26) |
| 2026-12-29 | A copy the user may not delete or the trash bin would not keep is marked `kept` and leaves every removal and batch (.27, .28; ADR 0136) |
| 2026-12-29 | digiKam versions stay too, read again at the removal (.27, .28, ADR 0137) |

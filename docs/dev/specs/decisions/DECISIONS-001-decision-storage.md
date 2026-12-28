# DECISIONS-001 – Flag storage

- Status: implemented
- Area: decisions
- Origin: `docs/dev/plan.md` M2.4, Keep RAW and Remove RAWs; Q2, Q20; ADR 0005, ADR 0012,
  ADR 0040, ADR 0054
- Depends on: LISTING-001, LISTING-002

## Purpose

The flag and *Keep RAW* are kept per picture on the server, as the file rows of
`honeycomb_decisions` (ADR 0054), the same for every user who reaches the photo, so a cull
continues on any device and the users of a shared folder see one state (ADR 0040).
Rating, colour label and tags live in the sidecars (XMP-003).

## Behaviour

ADR 0040 replaced the per-user rows of `honeycomb_decisions` by `honeycomb_flags` (M8 PR 5): the
migration drops the old table and its endpoints, and the criteria withdrawn below are removed.
ADR 0054 moved the rows into `honeycomb_decisions`, the decision table that the Immich decisions
(IMMICH-003) share; the migration drops `honeycomb_flags` and its rows.

**Flags:**

- A row is `fileId`, `flag` (`picked`, `rejected`, `unflagged`), `keepRaw` and `updatedAt` from
  the injected clock, one row per member file id, shared by every user, of the source `file`. It
  notes in `updated_by` who saved or took it over last, for information only: nothing reads it to
  decide what a user sees, and deleting that user empties it and keeps the row (.37). The flags
  never read, change, carry or sweep a row of another source (.36). A save of *unflagged* without
  *Keep RAW* stores a row like any other (.47), as a take-over does (XMP-003.34): only a row tells
  that the user cleared a flag a sidecar still states.
- The listing carries each entry's `flag`, `keepRaw`, `flagUpdated` and `sidecarEtag`, `null`
  without a row (LISTING-001.18). There is no lookup of arbitrary file ids.
- `sidecar_etag` is the ETag of the member's sidecar as honeycomb last knew it (ADR 0056). A save
  keeps it (.42); the take-over takes it per item as `sidecarEtag`, optional (.41);
  `PUT /apps/honeycomb/api/v1/flags/sidecar-etags` with `{"etags": [{"fileId", "sidecarEtag"}]}`,
  at most 60,000, sets it on existing rows only, with the save's checks, and changes no other
  column; it answers like a save, with `missing` for a file without a row (.40).
- `PUT /apps/honeycomb/api/v1/flags` with `{"flags": [{"fileId", "flag", "keepRaw"}]}`, at most
  60,000, stores whole states in one transaction and answers `{"saved": [...], "skipped":
  [{"fileId", "reason"}]}`: `notFound` for an id the user does not reach as a photo, `notPermitted`
  for a file whose folder lacks UPDATE or CREATE or that itself lacks UPDATE, as one shared alone
  and read only does (XMP-008.29). The last save wins.
- The save takes any file the user reaches, also outside the open folder set: the loupe's group view
  flags similar photos in sibling and parent folders through it, each member's whole state with the
  counts, and takes a step back the same way (LOUPE-005). It writes the rows only; with
  `writeFlagsToXmp` on, the folder's next visit writes them into the sidecars (XMP-003.48). A done
  folder stays done (FOLDERS-006).
- `POST /apps/honeycomb/api/v1/flags/take-over` with the same body inserts a row only where the
  file id has none and never changes a row; it needs the same rights as a save: it answers the
  inserted ids under `saved`, an id that already has a row under `skipped` with `exists` and a
  file the user may not rate with `notPermitted` (.27). It reads the rows before
  its transaction, so on SQLite it waits for another save instead of failing (.34).
- A picture whose members' rows differ reads as the row with the latest `updatedAt` (Unix
  seconds); of rows saved in the same second the first member's wins, in the picture's member
  order.
- `400` for a malformed body; one malformed item writes nothing. `401` without a user. Both
  endpoints are rate limited per user (APP-001.9).
- A move that gives a file a new id carries its row over (MOVE-002). Deleting a picture through
  honeycomb removes the rows of the files it trashed or deleted (DELETE-001.15). Deleting a user
  leaves the rows and empties their `updated_by`.
- `occ honeycomb:cleanup` and *Clean up orphaned data* (SETTINGS-001.27) remove the rows whose
  file id no longer exists or lies in a trash bin, and report how many.

**Clean-up:**

- A daily background job removes the rows of files deleted for good. For each of the flag, visual
  hash, series and XMP cache tables it reads 1,000 rows at a time in row id order, asks the file
  cache which of their file ids still exist, without a join, and stops after 100 chunks. The row
  id it stopped at is kept in the app config, so the next run goes on from there; at the end of
  a table the next run starts again from the beginning.

## Acceptance criteria

### DECISIONS-001.1 – Lookup answers the stored rows (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.2 – Whole states, overwritten (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.3 – The default removes the row (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.4 – Each user apart (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.5 – A malformed save writes nothing (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.6 – A malformed lookup (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.7 – Without a user (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.8 – A picture's decision (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.9 – A failed lookup (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.10 – Nothing to ask (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.11 – A file deleted for good

- **Given** flags of a file in the trash bin and of a file still in place
- **When** the file is deleted from the trash bin and the clean-up job runs
- **Then** its row is gone; the other file keeps its flag, and the job run again removes nothing
  more

### DECISIONS-001.12 – A deleted user (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.13 – Saves of one file at once

- **Given** two saves of the same file that reach the server at the same time, so that one hits the
  unique key of a row the other just inserted
- **When** the second one fails with that unique-key conflict, or on MySQL with a deadlock or a
  lock wait timeout on the other's locks
- **Then** the save is repeated, at most three attempts in all, and stores its state (the last
  writer wins); any other database error, or one of these on every attempt, is not repeated
  further and nothing of that save is stored

### DECISIONS-001.14 – One save at a time per tab (removed)

The cull saves no decision any more (ADR 0032, XMP-006.7).

### DECISIONS-001.15 – A failed save puts back only what no later save stored (removed)

The cull saves no decision any more (ADR 0032, XMP-006.7).

### DECISIONS-001.16 – The clean-up goes through a table in chunks

- **Given** no rows, exactly 1,000 rows, 1,001 rows, or rows of files that are all deleted for good
- **When** the clean-up job runs
- **Then** it reads the rows 1,000 at a time after the last row id of the chunk before, removes
  the rows whose file is gone, and ends the pass at the first chunk shorter than 1,000

### DECISIONS-001.17 – A long table is cleaned over several runs

- **Given** more rows than one run reads
- **When** the clean-up job runs again
- **Then** it goes on after the last row id of the run before, and after the last row it starts
  again from the first

### DECISIONS-001.18 – A failed clean-up of one table

- **Given** a database error while one table is cleaned
- **When** the clean-up job runs
- **Then** the error is logged, the other tables are cleaned, and the next run goes on after the
  last chunk that was finished

### DECISIONS-001.19 – A file the user does not reach (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.20 – A save looks its file ids up in batches (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` and its endpoints are gone (M8 PR 5).

### DECISIONS-001.21 – The listing carries the flags

- **Given** a folder with a photo that has a row and one that has none
- **When** the user lists it
- **Then** the first entry carries its `flag`, `keepRaw` and `flagUpdated`, the second `null` in
  all three

### DECISIONS-001.22 – One state for every user

- **Given** a folder shared between two users, and one of them sets a flag
- **When** the other lists the folder
- **Then** the other reads the same flag and *Keep RAW*; the row is one for both users

### DECISIONS-001.23 – A save stores whole states, the last one wins

- **Given** a stored row
- **When** the user saves a new state for the same file id, also *unflagged* without *Keep RAW*
- **Then** it replaces the whole earlier state, keeps the row, sets `updatedAt` from the clock and
  answers the id under `saved`

### DECISIONS-001.24 – A save skips what the user may not set

- **Given** a save naming a file the user does not reach as a photo and one whose folder lacks
  UPDATE or CREATE, or that itself lacks UPDATE
- **When** it is stored
- **Then** the other ids are stored, those two are answered under `skipped` with `notFound` and
  `notPermitted`, and their rows are neither written nor removed

### DECISIONS-001.25 – A malformed save writes nothing

- **Given** a save or take-over with one malformed item, an unknown flag, a file id twice or more
  than 60,000 items
- **When** it arrives
- **Then** the answer is `400` and no row changes

### DECISIONS-001.26 – Without a user

- **Given** no logged-in user
- **When** a save or take-over arrives
- **Then** the answer is `401` and nothing is written

### DECISIONS-001.27 – Taking over inserts only

- **Given** a file with a row, one without, in a folder the user may write to, and a file in a
  folder the user may only read
- **When** the user takes over a state for all three
- **Then** the file without a row gets it and is answered under `saved`; the row of the other is
  unchanged and its id is answered under `skipped` with `exists`; the read-only file gets no row
  and is answered under `skipped` with `notPermitted`

### DECISIONS-001.28 – Members that disagree

- **Given** a picture whose JPEG row says *picked* and whose RAW row, changed later, says
  *rejected*
- **When** the client reads the picture
- **Then** it is *rejected*; without any row it is not taken over yet

### DECISIONS-001.29 – A save resolves its ids per folder

- **Given** a save of 2,000 flags in three folders
- **When** it is stored
- **Then** the rights are read once per folder, not per file, and the same ids are stored as by a
  save of each alone (ADR 0038)

### DECISIONS-001.30 – Saves of one file at once

- **Given** two saves or take-overs of the same file at the same time
- **When** one hits the unique key or, on MySQL, a deadlock or lock wait timeout
- **Then** it is repeated as in .13; a take-over that loses the race leaves the other's row

### DECISIONS-001.31 – The clean-up job cleans the flags

- **Given** flag rows of a file deleted for good and of a file still in place
- **When** the clean-up job runs
- **Then** the first row is gone, the second stays, in chunks as in .16 to .18

### DECISIONS-001.32 – Cleaning up orphaned data

- **Given** flag rows of a file that no longer exists, of a file in a trash bin, also a Team
  folder's, and of a file in place
- **When** an admin runs `occ honeycomb:cleanup`
- **Then** the first two rows are gone, the third stays, and the command prints how many it
  removed; run again it removes none

### DECISIONS-001.33 – A deleted user leaves the flags

- **Given** a user who set flags in a folder another user reaches
- **When** the user is deleted
- **Then** the rows stay and the other user still reads them

### DECISIONS-001.34 – A take-over beside another save

- **Given** a take-over while another save commits, such as a cull opening while another tab saves
  its flags on SQLite
- **When** it is stored
- **Then** it waits for that save instead of failing: the first statement of its transaction is a
  write, and an id another save inserted meanwhile is repeated as in .30

### DECISIONS-001.35 – Cleaning up all data

- **Given** rows in every honeycomb table and in the users' honeycomb preferences
- **When** an admin runs `occ honeycomb:cleanup --all --dry-run`
- **Then** it prints the row count of each and deletes nothing

- **Given** the same rows
- **When** an admin runs `occ honeycomb:cleanup --all`
- **Then** every table and the preferences are empty and the command prints how many rows went from
  each; the tables, the `oc_migrations` rows and the app's state stay; this covers every
  `honeycomb_*` table the migrations leave in the schema, which a test enumerates

- **Given** the database fails while the tables are emptied
- **When** an admin runs `occ honeycomb:cleanup --all`
- **Then** every deletion is rolled back, the command names the failure, exits non-zero and prints
  no success line

- **Given** `--dry-run` without `--all`
- **When** an admin runs `occ honeycomb:cleanup --dry-run`
- **Then** the command refuses, exits non-zero and removes nothing

### DECISIONS-001.36 – Rows of another source stay apart

- **Given** a row of the source `immich` in `honeycomb_decisions` beside file rows
- **When** the flags are read, saved, taken over, removed or carried over, or the clean-up job runs
- **Then** that row is never read, changed or removed, and every row the flags write is of the
  source `file`

### DECISIONS-001.37 – A row notes who decided last

- **Given** a row saved by one user and a file whose state another user takes over
- **When** the first user saves the row again, and then that user is deleted
- **Then** the save notes the first user in `updated_by`, the take-over the other; after the
  deletion the first row keeps its flag with an empty `updated_by`, and the other row is unchanged

### DECISIONS-001.38 – Removing all data and the schema

- **Given** honeycomb's tables, also a table of an older release such as `honeycomb_flags`, and
  its rows in `oc_migrations`, `oc_preferences`, `oc_jobs` and `oc_appconfig`
- **When** an admin runs `occ honeycomb:cleanup --all --drop`
- **Then** every one of them is gone, the rows of other apps stay, and the command names each
  dropped table and says to enable or remove the app next; run again, it drops nothing and
  succeeds; this covers every `honeycomb_*` table the migrations create, which a test enumerates

- **Given** the same data
- **When** an admin runs `occ honeycomb:cleanup --all --drop --dry-run`
- **Then** it names the tables it would drop and removes nothing

- **Given** the database fails during the drop
- **When** an admin runs `occ honeycomb:cleanup --all --drop`
- **Then** the command names the failure, exits non-zero and prints no success line; what it
  removed before stays removed, and running it again removes the rest

- **Given** `--drop` without `--all`
- **When** an admin runs `occ honeycomb:cleanup --drop`
- **Then** the command refuses, exits non-zero and removes nothing

### DECISIONS-001.39 – Installing again over an instance from before 0.2.0

- **Given** an instance installed before 0.2.0, with honeycomb's tables, and the admin set
  `occ config:app:set honeycomb reinstall --value=yes`
- **When** honeycomb updates to 0.2.0
- **Then** before the migrations a repair step drops the tables, also those of older releases,
  and forgets the migrations, so the baseline creates them empty; it names the dropped tables,
  deletes the value and keeps the users' settings and the app config

- **Given** the same instance without that value
- **When** honeycomb updates
- **Then** the step changes nothing and the baseline stops, naming the tables and the value

- **Given** an instance at 0.2.0 or later with that value set
- **When** honeycomb updates
- **Then** the step drops nothing, warns and deletes the value

### DECISIONS-001.40 – The sidecar ETags are set on existing rows only

- **Given** a file with a row saying *rejected*, one without a row, one in a folder without
  UPDATE and one the user does not reach
- **When** the user sets `sidecarEtag` `"e2"` for all four
- **Then** the first row has `sidecar_etag` `e2` and keeps its flag, `updatedAt` and `updatedBy`;
  the others are answered under `skipped` with `missing`, `notPermitted` and `notFound`, and no
  row is inserted; a malformed item or an ETag over 40 characters answers `400` and sets nothing

### DECISIONS-001.41 – A take-over records the sidecar's ETag

- **Given** a take-over of two files without rows, one item with `sidecarEtag` `"e1"` and one
  without
- **When** it is stored
- **Then** the first row has `sidecar_etag` `e1`, the second `null`

### DECISIONS-001.42 – A save keeps the sidecar's ETag

- **Given** a row with `sidecar_etag` `e1`
- **When** the user saves a new state for the file
- **Then** the row has the new state and still `sidecar_etag` `e1`

### DECISIONS-001.43 – A large save goes in bounded requests, a failure takes back the unsaved

- **Given** a save, take-over or ETag record of 5,000 files
- **When** it is sent
- **Then** it goes in three requests of at most 2,000 files one after another, the answers' `saved`
  and `skipped` joined in order; when the second request of a save fails, the files of the first
  stay saved and only those of the second and third are taken back (a failed take-over or ETag
  record is only logged)

### DECISIONS-001.44 – A save without an answer is settled by asking the server

- **Given** a flag save of a tab that times out or fails without an answer from the server
- **When** it fails
- **Then** the tab looks up the current flags of exactly the files of that request (.45), with
  its own time limit: a file the server holds with the sent flag and *Keep RAW* counts as saved,
  keeps its decision and its sidecar write; a file the server holds with another state is not
  saved and shows the server's state; a file without a row is taken back; when the lookup fails
  or times out too, every file of the request is taken back; a later decision on the same file is
  sent after the lookup and wins

### DECISIONS-001.45 – Looking up the flags of files

- **Given** a file with a row saying *picked* in a folder the user may write, one with a row in a
  read-only share, one without a row, one the user does not reach and a text file
- **When** the user looks up their flags through `POST /api/v1/flags/lookup` with `fileIds`
- **Then** the answer `flags` lists `fileId`, `flag`, `keepRaw` and `updatedAt` of the first two in
  the given order, and nothing of the others; more than 60,000 ids, a file id given twice or one
  that is not a positive integer answers `400`

### DECISIONS-001.51 – A late save of a page never overwrites its newer one

- **Given** a page that sent a save of file `7` as *rejected* with `order` `{session: s, seq: 1}`
  and then one of `7` as *picked* and `8` as *rejected* with `{session: s, seq: 2}`
- **When** the second save commits first, then the first one (as when the page hides while the
  first is in flight, XMP-008.27)
- **Then** `7` stays *picked* and `8` *rejected*; the first save answers `7` as saved, writes
  nothing of it and still counts what it carries (STATS-001); the same holds when the second save
  turned `7` back to *unflagged* (.47). A save of another session, or one
  without `order`, writes as before, the last to commit winning (ADR 0116). A save sent again
  after a rate limit keeps its number and writes again. `session` is 1 to 32 letters, digits or
  `-`, `seq` a positive integer; another `order` answers `400` before any write

### DECISIONS-001.49 – A save refuses an entry that is no photo

- **Given** a save through `PUT /api/v1/flags` with a photo and an entry the user reaches that is
  no photo (an XMP sidecar or a text file)
- **When** it is sent
- **Then** the answer is `400` with `{"error": "request", "reason": "not-a-photo", "fileId": <the
  entry's id>}` and nothing of the request is written; a file id the user does not reach stays a
  `notFound` skip

### DECISIONS-001.50 – Cleaning up flags of files that are no photo

- **Given** flag rows of an XMP sidecar, of a text file and of a photo
- **When** an admin runs `occ honeycomb:cleanup --non-photos --dry-run`
- **Then** it prints how many rows it would remove (the first two) and removes none

- **Given** the same rows
- **When** an admin runs `occ honeycomb:cleanup --non-photos`
- **Then** the first two rows are gone, the photo's stays, and the command prints how many it
  removed; run again it removes none

### DECISIONS-001.46 – Deleting everything needs a yes or --force

- **Given** rows in the honeycomb tables
- **When** an admin runs `occ honeycomb:cleanup --all` or `--all --drop` in a terminal
- **Then** the command prints the row counts (with `--drop` the tables), asks "Delete these rows?
  This cannot be undone." with the default no, and deletes only after a yes; after a no it
  deletes nothing, prints "Nothing was removed." and exits `0`

- **Given** the same rows and no terminal
- **When** an admin runs either without `--force`
- **Then** nothing is deleted, one line names `--force` and the command exits `1`; with `--force`
  it deletes without asking, and `--dry-run` never asks; `occ honeycomb:stats:reset` asks
  through the same class (STATS-001.3)

### DECISIONS-001.47 – Unflagging keeps a row that says so (changed)

- **Given** rows for a rejected file with *Keep RAW* and a sidecar ETag, a picked file and a picked
  file with *Keep RAW*, and a file without a row
- **When** the user saves *unflagged* without *Keep RAW* for the first and the last, and
  *unflagged* with *Keep RAW* for the third
- **Then** the first row states *unflagged* and keeps its sidecar ETag, the second stays, the third
  states *unflagged* and *Keep RAW*, and the last file gets a row stating *unflagged*. The row holds
  against a sidecar that still states the old flag: a photo rescued in the reject review
  (DELETE-005.8), unflagged in the loupe's group view or unflagged with the setting off or a failed
  sidecar write is not taken over again (XMP-003.34), and with the setting on the next visit writes
  the row into the sidecar (XMP-003.48)

### DECISIONS-001.48 – Cleaning up the stored unflagged rows

- **Given** rows stating *unflagged* without *Keep RAW*, one stating *unflagged* with *Keep RAW*, one
  picked, and an Immich row stating *unflagged*
- **When** an admin runs `occ honeycomb:cleanup --unflagged --dry-run`, then without `--dry-run`
- **Then** the dry run prints how many rows would go and removes none; the real run removes the
  first kind only and prints how many it removed; no migration or job does this.
  A photo whose sidecar still states a pick or reject takes it over again at its next visit, as it
  has no row any more (XMP-003.34); the option's help and the admin docs say so
- **Given** `--unflagged` together with `--all` or `--drop`, or `--dry-run` alone
- **When** an admin runs the command
- **Then** it fails naming the rule (*--unflagged cannot go with --all or --drop.*, *--dry-run needs
  --all or --unflagged.*) and removes nothing

## Out of scope

Bulk changes (GRID-003), decisions in the loupe (LOUPE-002), undo (KEYS-001), XMP sidecars (M5).

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M2.4 (#42) |
| 2026-11-10 | Rows of files deleted for good and of deleted users are removed (DECISIONS-001.11, .12) |
| 2026-11-11 | A save that loses a race on the unique key is repeated (DECISIONS-001.13) |
| 2026-11-14 | A tab sends one save at a time, the newest state per file (DECISIONS-001.14, .15) |
| 2026-11-14 | A deadlock or lock wait timeout is repeated like a unique-key conflict (DECISIONS-001.13) |
| 2026-11-14 | The clean-up job pages by row id without joining the file cache (DECISIONS-001.16–.18) |
| 2026-11-15 | A save skips file ids that are not the user's photos (DECISIONS-001.19, ADR 0031, risk review R10) |
| 2026-11-18 | The cull reads the rows as legacy rows and saves none (.14, .15 removed, ADR 0032, XMP-006.7) |
| 2026-11-18 | A save looks its file ids up 1,000 at a time (DECISIONS-001.20, ADR 0038) |
| 2026-11-19 | ADR 0040: flags per picture in `honeycomb_flags`, the old rows withdrawn (.21–.33 gaps until M8 PR 5) |
| 2026-11-19 | M8 PR 4: the rows lock nothing and nothing migrates them; M8 PR 5 drops them |
| 2026-11-19 | M8 PR 5: `honeycomb_flags` built (.21–.33), `honeycomb_decisions` dropped (.1–.10, .12, .19, .20 removed) |
| 2026-11-19 | M8 PR 6: a take-over reads before its transaction, so SQLite does not fail it (.34) |
| 2026-11-20 | `occ honeycomb:cleanup --all [--dry-run]` empties all honeycomb data (.35, E16/B17) |
| 2026-11-23 | ADR 0054: the flags are the file rows of `honeycomb_decisions`; rows of another source stay apart (.36) |
| 2026-11-24 | A row notes who decided last in `updated_by` (.37, ADR 0055) |
| 2026-11-24 | `sidecar_etag`: the listing, the take-over and the ETag endpoint carry it, a save keeps it (.40–.42, ADR 0056) |
| 2026-11-24 | `occ honeycomb:cleanup --all --drop` removes the tables and the app's rows (.38), an opt-in repair step reinstalls an instance from before 0.2.0 (.39, ADR 0053) |
| 2026-12-04 | The clean-up also removes the rows of files in a Team folder's trash bin (DECISIONS-001.32, review 2026-12-02 B7) |
| 2026-12-05 | A large save is sent in requests of at most 2,000 files (.43, review H11) |
| 2026-12-06 | A save without an answer is settled by looking up the server's flags (.44, .45, arch review H17) |
| 2026-12-06 | `cleanup --all` and `--drop` ask first and need `--force` without a terminal (.46, arch review H20) |
| 2026-12-06 | A save refuses an entry that is no photo whole with `not-a-photo`; `cleanup --non-photos` removes such rows (.49, .50) |
| 2026-12-06 | A save of *unflagged* removes the row; `cleanup --unflagged` removes the stored ones (.47, .48) |
| 2026-12-17 | Release acceptance 0.16.0 S6: a flag save carries the page's save order, so a late save never overwrites a newer one of the same page (.51, ADR 0116) |
| 2026-12-20 | The loupe's group view saves the flags of similar photos outside the open folder set (LOUPE-005.13–.18) |
| 2026-12-26 | A save, a take-over and a sidecar ETag also need UPDATE on the file itself (.24, XMP-008.29) |
| 2026-12-26 | A save of *unflagged* keeps the row, so a rescued photo is not rejected again by its sidecar (.47 changed, .48 warns, data-safety review) |

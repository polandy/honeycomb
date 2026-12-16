# DUPLICATES-001 – Library hashing

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`),
  build slice X1; ADR 0097; ADR 0111 (failed files, the 0.12.0 probe)
- Depends on: FOLDERS-005, SERIES-003

## Purpose

Finding duplicates must not read the library on request. A background job keeps two values per
file of the user's library roots: a **content hash** (SHA-256 of the bytes) for files that share
their size with another photo file, and the **visual hash** of SERIES-003 for every photo, so the
grouping (DUPLICATES-002) compares stored values only.

## Behaviour

- `HashLibraryFiles` runs per user and library root. `ScanLibraryFolders` queues it once the
  root's scan is complete, unless it is queued for that root already.
- It looks at the photo files of the root's own folders, as the library scan does: hidden folders,
  shared folders, group folders and external storage stay out.
- Phase `content`: each photo file whose size another photo file of the root has, and whose stored
  content hash is missing or of another etag, gets its SHA-256 stored in
  `honeycomb_content_hashes` with its etag and size.
- Phase `rendered`, then phase `raw`: each rendered photo, then each RAW without a rendered file of
  the same name stem in its folder, whose stored visual hash is missing, of another etag or of
  another method, gets the method 1 visual hash of its 256 px preview (ADR 0097) stored in
  `honeycomb_hashes`. A RAW beside its rendered file is not hashed.
- A run takes at most 200 files or 60 s, in file id order, keeps its phase and the last file id it
  took for the user and root, and queues itself; the next run goes on after that id. After `raw`
  the kept place is removed and nothing is queued. A kept place that cannot be read starts over.
- A file that cannot be read, rendered or decoded is skipped and logged; the run goes on. The
  failure is recorded in `honeycomb_hash_failures` with the file id, the kind of hash (`content`
  for the `content` phase, `visual` for `rendered` and `raw`) and the file's etag (ADR 0111). A file
  with a recorded failure of its current etag counts as due no more: no later run reads it again
  for that kind. A file whose etag changed, or whose failure row is gone, is tried again; a new
  failure replaces the row, so a file keeps at most one row per kind. Only a failure of the file
  itself (`HashFailedException`) is recorded; any other error, such as a database error, records
  nothing, and the next run tries the file again.
- A job without a user and a root, or for a user that does not exist, logs a warning and does
  nothing.

## Acceptance criteria

### DUPLICATES-001.1 – The scan queues the hashing

- **Given** a library root whose scan completes in a run of `ScanLibraryFolders`
- **When** the run ends
- **Then** `HashLibraryFiles` is queued for the user and root in phase `content`, unless it is
  queued for them already; a scan that is not complete queues no hashing

### DUPLICATES-001.2 – Only size collisions are content-hashed

- **Given** photo files of a root, two of them with the same size
- **When** the `content` phase runs
- **Then** those two get a content hash (SHA-256 of their bytes, their etag and size) and no other
  file is read

### DUPLICATES-001.3 – A current value is not taken again

- **Given** a stored content hash or visual hash whose etag is the file's current etag (and, for a
  visual hash, method 1)
- **When** its phase runs
- **Then** the file is not read again; a value of another etag is replaced

### DUPLICATES-001.4 – The visual hash of the preview

- **Given** a rendered photo without a current visual hash
- **When** the `rendered` phase runs
- **Then** its 256 px preview is reduced to 9 × 8 pixels by area average and its dHash is stored
  with method 1, the same value `src/logic/visual-hash.ts` gives for those 9 × 8 pixels

### DUPLICATES-001.5 – RAW-only units last, pairs once

- **Given** a folder with `A.jpg`, `A.nef` and `B.nef`
- **When** the job runs through its phases
- **Then** `A.jpg` is hashed in `rendered`, `B.nef` in `raw` from its preview, and `A.nef` is not
  visually hashed

### DUPLICATES-001.6 – A bounded run goes on where it stopped

- **Given** more files to hash than a run takes
- **When** a run reaches 200 files or 60 s
- **Then** it queues itself, and the next run starts after the last file id it took, in the same
  phase; a run that finishes a phase goes on with the next one, and after `raw` nothing is queued

### DUPLICATES-001.7 – A file that fails is skipped

- **Given** a file whose bytes cannot be read or whose preview cannot be rendered or decoded
- **When** its phase runs
- **Then** no hash is stored for it, its failure is recorded with its etag and the kind of hash, a
  warning is logged and the run goes on with the next file

### DUPLICATES-001.8 – A malformed job does nothing

- **Given** a job argument without a user and a root, or a user that does not exist
- **When** it runs
- **Then** it logs a warning, stores nothing and queues nothing

### DUPLICATES-001.9 – Content hash and hash failure rows follow their file

- **Given** stored content hashes and hash failures
- **When** a file is deleted for good, moved to a new file id, or an admin clears the cache
- **Then** the daily sweep removes its row, the move carries the row to the new id, and the clear
  removes every row

### DUPLICATES-001.10 – A failed file is not tried again

- **Given** a file whose hash failed and was recorded with its etag
- **When** later runs go through its phase
- **Then** they do not read it again while its etag is the recorded one; once its etag changes the
  next run tries it again, and a failure in the `content` phase does not keep it from the visual
  phases

## Out of scope

- Grouping, the keeper suggestion and the listing endpoint (DUPLICATES-002, build slice X2).
- The page, the run status with *Pause* and *Stop*, and a run started by the user (build slice X3).

## History

| Date | Change |
|---|---|
| 2026-12-12 | Written with the content hash table, the job and the server visual hash (ADR 0097, slice X1) |
| 2026-12-15 | A failed file is recorded with its etag and not read again until it changes (.7, .9, .10, ADR 0111) |

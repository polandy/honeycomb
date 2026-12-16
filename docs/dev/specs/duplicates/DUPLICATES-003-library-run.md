# DUPLICATES-003 – The library hashing run: status, start and stop

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`,
  *Scale and cost*, background job), build slice X3; ADR 0097
- Depends on: DUPLICATES-001, APP-004

## Purpose

The *Duplicates* page shows the library hashing as a background run (F3): how far it is, and a
button to start and to stop it. The server answers from the stored hashes, so the answer is the
same whichever browser asks and after a restart.

## Behaviour

- `GET /apps/honeycomb/api/v1/duplicates/run` answers `{"run": {...}}`:
  `{"state": "idle"|"running", "done": n, "total": m, "failed": f, "failedPaths": [...], "phases":
  [...]}` with a phase `{"phase": "content"|"rendered"|"raw", "done": n, "total": m, "failed": f}`
  in this order. `total` is what the phase plans for all library roots of the user (HashPlan),
  `done` how many of those already have a hash of the file's current etag or a recorded failure of
  it (DUPLICATES-001.10), `failed` how many of the done ones failed; `done`, `total` and `failed` of
  the run are the sums, so a run whose only open files failed reaches `done` = `total`.
  `failedPaths` are the paths below the user's files of the failed files, each once, the first 20
  root by root in the order of the settings, then by phase and file id. The page shows the counts
  as before; it does not list the failed files.
  `running` while `HashLibraryFiles` is queued for any root. Without library roots every count is 0.
- `POST` of the same URL queues `HashLibraryFiles` for each library root that has no queued job and
  answers the run. It starts where the kept place of the root says, so a stopped run goes on.
- `DELETE` of the same URL removes the queued jobs of the user's roots and answers the run. The kept
  place stays; a later `POST` goes on from it.
- The routes are for every user; `POST` and `DELETE` carry the write rate limit, `GET` the read one.
  Errors follow APP-004.

## Acceptance criteria

### DUPLICATES-003.1 – The counts per phase

- **Given** a library root whose files plan content hashing for two files and visual hashing for
  three, one of the two with a current content hash
- **When** the run is asked
- **Then** `content` is 1 of 2, `rendered` 0 of 3, and the run's `done` is 1 and `total` 5; a hash of
  another etag does not count as done

### DUPLICATES-003.2 – Start queues each root once

- **Given** two library roots, one with its hashing queued already
- **When** the run is started
- **Then** `HashLibraryFiles` is queued for the other root only, and the answer's state is `running`

### DUPLICATES-003.3 – Stop removes the jobs and keeps the place

- **Given** a run whose hashing is queued
- **When** the run is stopped
- **Then** the jobs of the user's roots are removed, the answer's state is `idle`, and the kept place
  is not cleared

### DUPLICATES-003.4 – No library roots

- **Given** a user without library roots
- **When** the run is asked or started
- **Then** it answers `idle` with zero counts and queues nothing

### DUPLICATES-003.5 – The routes

- **Given** the three routes
- **Then** they are `GET`, `POST` and `DELETE` of `/api/v1/duplicates/run`, open to every user,
  and the two writes carry the write rate limit

### DUPLICATES-003.6 – A root that cannot be read

- **Given** a library root that is gone or not the user's own
- **When** the run is asked
- **Then** that root counts nothing and the others are counted; the answer is not an error

### DUPLICATES-003.7 – A failed file counts as done with its path

- **Given** a library root with a file whose visual hash failed at its current etag, and one whose
  failure was recorded at another etag
- **When** the run is asked
- **Then** the first counts as done and failed in its phase and its path is in `failedPaths`; the
  second counts as neither done nor failed

### DUPLICATES-003.8 – A file without a preview in a real run

- **Given** a library root in a real Nextcloud with a photo and a `.jpg` file that has no preview
- **When** the user scans the library and the background jobs run
- **Then** the run reaches `done` = `total` with `failed` 1 and the file's path in `failedPaths`

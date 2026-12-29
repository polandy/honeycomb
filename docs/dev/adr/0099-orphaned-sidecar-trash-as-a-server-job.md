# 0099 – The orphaned-sidecar trash runs as a server job

- Status: accepted
- Date: 2026-12-12
- Amends: [0047](0047-orphaned-sidecars-found-and-rechecked-on-the-server.md) (the trash endpoint),
  [0093](0093-delete-runs-as-a-client-background-job.md) (*a server job can follow*)

## Context

The owner reported on 2026-12-12 that deleting rejected photos and orphaned XMP sidecars takes very
long, and asked whether it can run in the background or the page must stay open. The page sent
the confirmed sidecars to `POST /api/v1/sidecars/orphaned/trash` request by request, so closing the
tab stopped the move.

Measured with `scripts/measure-delete.sh` (Nextcloud 35, SQLite, 10 folders of 1,500 files, 1,800
orphaned sidecars and 1,000 rejected pictures of JPEG, RAW and XMP), per file:

| Step | Orphaned sidecar | Rejected picture |
|---|---|---|
| Nextcloud's `File::delete` into the trash bin | 42.3 ms (71 %) | about 42 ms |
| Re-check: the sidecar's folder listed again | 9.9 ms (17 %), linear in the folder's size | – |
| Lookup by id, trash bin guard, per-user trash lock and the rest | about 7 ms | about 23 ms |
| Whole service call | 59.6 ms | 65.2 ms (195 ms a picture) |

The per-user write rate limit (600 requests a minute) is never reached: a sidecar request carried
25 to 500 sidecars, a reject request up to 10 pictures, both one at a time. The round trips cost
milliseconds against seconds of server time. Nextcloud's own move dominates and takes a lock per
user (ADR 0093), so parallel moves gain nothing. Speed cannot change much; the page must stop being
needed.

## Decision

- **A server job per user.** *Move N sidecars to trash* posts the confirmed list (file id, ETag,
  path, size) to `POST /api/v1/sidecars/orphaned/job`. The server keeps it as one JSON file per
  user in the app's data (`IAppData`, folder `orphaned-trash-jobs`, the file named by a SHA-256 of
  the user id), with each sidecar's answer, a Stop flag and the end. One job per user: a second
  start while one runs answers `409 job-running`; an ended job is replaced. A start over 16 KiB goes
  in parts, each later one with `part: true` (XMP-009.25, 2026-12-17).
- **Two workers, one at a time.** The open page asks `POST …/job/run`, which moves sidecars for
  10 s and answers the job's state. The `TrashOrphanedSidecars` background job (every cron run, at
  most 240 s for all users) goes on with every job, so the move ends with every page closed. A
  worker takes a lease of 300 s, renewed after each chunk of 20 sidecars and, since
  2026-12-26, after a sidecar once it is 60 s old; another worker leaves a
  leased job alone. A worker that died (a restart) lets the job go when its lease runs out. A
  short per-user lock of core's locking provider guards each read and write of the file. Before it
  is freed, a transaction the read or write left open is rolled back, and a busy database is waited
  out (amended 2026-12-26, XMP-009.35: on SQLite a failed read left its transaction open, which
  refused the release, so the job stayed locked for every later request). Only a save creates the
  folder of the jobs; a read never writes (amended 2026-12-27, XMP-009.36: creating it makes core
  scan the parent folder in a transaction, and two reads at the first open of the app collided).
  A read looks the folder up through `IRootFolder`, since `IAppData` remembers a missing folder for
  the life of the process and would hide a later job from a long-running background worker.
- **One user's file system at a time** (2026-12-26). The background job tears Nextcloud's file
  system down before each user, for the reason ADR 0108 gives (XMP-009.31).
- **Saved after every chunk.** The answers of each chunk are written before the next one, so a
  restart loses at most the chunk in flight; its sidecars are sent again and the moved ones answer
  `notFound`.
- **The same checks.** Each chunk goes through `OrphanedSidecarTrash`: the sidecar is looked up
  again, its ETag compared and its folder listed right before its move, protect-originals and the
  trash bin app are checked per chunk, files of one name keep apart by a second (ADR 0037), and
  nothing is deleted for good. Protected originals or a trash bin turned off end the job
  `failed` with that reason; an unexpected failure answers its chunk `failed` and the job goes on.
- **The re-check reads names, not nodes** (amended 2026-12-29, XMP-009.37–.39). One file cache
  query of the folder's children (name and MIME type) replaces `getDirectoryListing()`, still once
  per sidecar. At 1,500 files a folder the check took 14.1 ms a sidecar by listing and 1.8 ms by
  query (`scripts/measure-delete.sh`, both on one machine). A folder that holds a mount is still
  listed. A failed query, or one without the sidecar's own row, keeps the sidecar.
- **Status and report.** `GET …/job` answers the counts while it runs; once it ended also each
  skipped sidecar with its reason and those left without an answer. `POST …/job/stop` stops it
  after the chunk in flight, at once when no worker holds it; `DELETE …/job` forgets an ended job.
  The app takes up the user's job when it opens and shows it in the job strip.
- The old `POST /api/v1/sidecars/orphaned/trash` and the page's adaptive request sizes go.

## Consequences

- A move of orphaned sidecars survives a closed tab, a reload, another device and a server
  restart. With every page closed it starts at the next cron run: within five minutes on system
  cron, only while someone browses on *AJAX* cron.
- A sidecar the cron job moves is recorded by Nextcloud's trash bin with its folder as `/Photos`
  rather than `Photos`, since no web request set up the user's view; Nextcloud's restore puts it
  back in place all the same (checked with `occ trashbin:restore`).
- The JSON file holds file ids, ETags, user paths and sizes of the user's own sidecars; it goes
  when the job is dismissed or replaced, or when the user no longer exists.
- *Retry* starts a new job of the sidecars left, `locked` or `failed`; its report covers those.
- Not done here: the delete of rejected pictures stays a client job (ADR 0093) until it moves onto
  the same server job (`TODO.md`).
- Considered and rejected: a new table (a migration and schema fixture for state read and written
  whole by one worker), the job argument of `oc_jobs` (limited to 4,000 characters), a cron-only
  job (up to five minutes before anything moves while the page is open), and reusing a folder
  listing while its ETag is unchanged (it misses a photo another client adds during our own move).

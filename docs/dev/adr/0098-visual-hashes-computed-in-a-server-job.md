# 0098 – Visual hashes computed in a server job

- Status: accepted
- Date: 2026-12-12
- Extends: [0024](0024-visual-hashes-stored-on-the-server.md), the server fills the same table;
  [0025](0025-missing-visual-hashes-by-path-cursor.md), the job walks with the same cursor;
  [0072](0072-library-scan-as-a-background-job.md), hashes no longer need an open tab

## Context

The owner asked on 2026-12-12 that the similarity of a large library finishes without an open tab.
The Similarity view (ADR 0025) hashes in the browser: every photo costs a request for its 256 px
preview, which the server renders first, and the run ends when the tab closes. On a library of
tens of thousands of RAW+JPEG photos that is hours of an open tab (numbers in the pull request
that introduced this ADR).

The server already renders that preview (`IPreview`) and runs background jobs (ADR 0072). What
it lacked was the hash itself, a run that survives a restart, and a state the browser can show.

Options for the run state:

- **A new table:** a migration and a schema fixture for a handful of values per folder.
- **The user's app config:** one JSON value per user and folder, read only by that user's
  requests and runs.

Options for keeping two runs apart:

- **Queued once per argument** (`IJobList::has`): a run queued by the hourly job and one queued
  by the user can still overlap, and so can the occ command.
- **Core's locking:** a lock per user, held for the run, freed by core's lock timeout after a
  crash.

## Decision

- **The hash:** the 256 px preview is decoded with `OCP\Image` (GD), reduced to 9 × 8 pixels by an
  area average, and hashed by `DifferenceHash`, a port of `src/logic/visual-hash.ts` with the same
  luma weights and bit order. It differs from the browser's smoothed canvas draw by rounding only,
  so it is stored as method 1 and the browser treats it as its own.
- **`ServerHashRun`:** walks one folder with `MissingVisualHashes` in pages of 100, loads and
  hashes the page's photos, saves the page's hashes and then the cursor. It starts no page after
  60 s. A failed photo (`\Exception`) is logged and counted and the run goes on; any other
  `\Throwable` ends the run as `failed` with the reason `error`, and the next run goes on from
  the saved cursor.
- **State:** `hash_run_<sha1 of the path>` in the user's app config, JSON of `HashRunState`. A
  `done` folder keeps the etag its pass started from; while the folder's etag is unchanged the
  next run does not walk it.
- **Lock:** `honeycomb/hash-run/<user>` exclusive in core's locking, per user, so a user's runs
  never overlap and one user cannot hold more than one cron worker.
- **Jobs:** `QueueHashRuns` (`TimedJob`, hourly) queues `ComputeVisualHashes` (`QueuedJob`,
  `{userId, path}`) for each library root of each seen user. The job queues itself again while
  the run is `running` or the lock is held. `POST /api/v1/visual-hashes/runs` queues chosen
  folders and `occ honeycomb:hashes <user> <path>` runs a pass in the foreground.
- **Sharpness stays in the browser.** It measures every pixel of a full-size photo; in PHP that
  costs seconds per photo and would become the next bottleneck.

## Consequences

- A library gets its hashes with no tab open; the browser run of ADR 0025 stays for a strong
  computer and finds only what the server has not done.
- Every photo below a library root gets its 256 px preview rendered once, which the grid needs
  anyway.
- The duplicates concept (`docs/dev/plans/duplicates-concept.md`) can read the stored hashes as
  they are: one row per file, method 1, current while the etag matches.
- A photo that fails is tried again only in the next pass, which needs a change below the folder
  or a run queued by the user.

# 0072 – The folder scan runs as a background job

- Status: accepted
- Date: 2026-12-04
- Extends: [0049](0049-folders-to-cull-done-status-and-library-progress.md)
- Amended by: [0098](0098-visual-hashes-computed-in-a-server-job.md), hashes no longer need an
  open tab

## Context

Review 2026-12-02 (A2, owner decision 3) found that the browser was the scheduler: the folder
summaries of *Folders* were scanned only by `POST /api/v1/library/scan` calls of an open tab, so
they went stale while nobody had honeycomb open. Visual hashes and sharpness values are computed
in the browser too (ADR 0024, ADR 0025), but they need pixels the server does not decode; the
summaries need only the file index.

## Decision

- `QueueLibraryScans`, a `TimedJob` registered in `info.xml`, runs hourly: for each seen user and
  each of their library roots it queues a `ScanLibraryFolders` job, unless one with the same
  `{userId, root}` is queued.
- `ScanLibraryFolders`, a `QueuedJob`, calls `LibraryFolderService::scan` up to 10 times (500
  folders) and queues itself again while folders stay stale, so one run stays short and cron
  carries on.
- The `POST` stays as *scan now* of the open screen; both call the same service method, so they
  store the same summaries. No new table, no new endpoint.
- Hashes and sharpness still need an open tab; the user docs say so.
- Sidecar writes on a hiding page are `fetch` with `keepalive` in packs of at most 24 KiB, sent
  together: the browser caps the body of all in-flight keepalive requests at 64 KiB, and axios
  cannot set the flag. A server-side catch-up for lost writes is evaluated, not built:
  [`../xmp-server-catch-up.md`](../xmp-server-catch-up.md).

## Consequences

- Summaries stay fresh without a tab; the hourly cost is one listing per root, and a full scan
  only for folders whose etag changed.
- A sidecar pack over 24 KiB goes alone and may be refused by the browser on hide; the next visit
  reads the sidecars again and the decision is in the database anyway (ADR 0056).

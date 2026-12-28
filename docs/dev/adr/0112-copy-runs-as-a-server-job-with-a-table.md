# 0112 – *Copy…* runs as a server job with a job table

- Status: accepted
- Date: 2026-12-15
- Related: [0018](0018-move-endpoint-and-pair-atomicity.md) (move endpoints), [0036](0036-delete-for-good-after-an-explicit-warning.md)
  and [0048](0048-replace-for-good-on-a-move-after-an-explicit-warning.md) (replace), [0055](0055-one-baseline-migration-before-the-first-deployment.md)
  (migrations), [0006](0006-thin-php-backend-logic-in-typescript.md) (XMP in TypeScript), [0108](0108-delete-rejected-as-a-server-run.md)

## Context

The owner asked on 2026-12-15 for *Copy…* beside *Move…*: the selected photos of the grid go to any
folder of the user's Nextcloud, inside or outside the library, and the copy runs on the server, so
the page may be closed or reloaded while it runs (mockup variant A). A copy of a few thousand RAWs
takes minutes; one request cannot carry it, and a client that drives chunks stops with the page.
ADR 0108 keeps its run in a JSON file per user; a copy has many jobs per user, a per-photo state
that a worker updates after each file, and an *Undo* that needs the file ids it created, so it
gets tables.

## Decision

- **Two tables.** `honeycomb_copy_jobs` holds one row per job: the user, the target folder's path
  and file id, the mode (`whole`, `jpeg`, `raw`), the conflict rule (`suffix`, `skip`, `replace`),
  *Write decisions*, the confirmed permanent replace, the state, its reason, a worker's lease and
  the times. `honeycomb_copy_items` holds one row per photo: its files with the ETags of the start,
  the XMP packet to write, its result and the files the job created for it, saved after each file.
  Migration `Version000212Date20261216120000`; the rows go with the user.
- **Started by the request, run by Nextcloud's job runner.** `POST copy/jobs` checks the target and
  the quota, stores the job and queues a `CopyPhotos` `QueuedJob` with the job id. No client request
  drives the copy. The job runs for at most 240 s per cron run and queues itself again until the
  job ends.
- **A lease, and a job that queues itself first.** Core removes a `QueuedJob` before it runs it, so
  a runner that dies would lose it. `CopyPhotos` therefore queues itself again before it works,
  takes a lease of 300 s on the job row by one conditional `UPDATE`, renews it after each photo and
  removes itself once the job has ended. A second runner that meets a live lease returns at once.
- **One user's file system at a time** (2026-12-28). The job tears Nextcloud's file system down
  (`ISetupManager::tearDown()`) before it works, as ADR 0108 explains: one cron process may run the
  jobs of several users, and replace and *Undo* delete files (MOVE-006.44).
- **Resume without copying twice.** A photo is `copying` from its first file on; each file the job
  creates is saved in the photo's row before the next. A worker that meets a `copying` photo (its
  predecessor died) moves the files saved there to the trash bin and copies the photo again; a
  `copied` photo is never touched again.
- **Per photo all or nothing**, the RAW, JPEG and sidecar files of a photo checked at their turn
  against the ETags of the start. A failing file removes the photo's copies made so far (to the
  trash bin) and fails the photo with a reason per file.
- **Files only through `OCP\Files`.** `File::copy` into the target folder, resolved from the user's
  folder by path and file id at every turn; the target is any folder the user may create in: their
  home storage and shares or group folders with create permission. A replaced file goes to the
  trash bin through `Node::delete()`, or for good only when the start confirmed it (ADR 0048).
- **XMP stays in TypeScript.** With *Write decisions* on, the start carries each photo's XMP packet,
  rendered by the client from the photo's sidecar and decision in digiKam's form (`docs/dev/06-xmp-interop.md`);
  the job writes those bytes into the copied sidecar, or a new one beside the copy, after
  `SidecarContent::isPacket`. The server never parses XMP.
- **Rows only inside the library.** A copy into a library root gets the decision row of its source
  file under its new file id; ratings and colour labels travel in its sidecar. Outside the
  library nothing is written to the database. Hashes, quality and series rows are not copied:
  they are keyed by ETag or belong to the source's series.
- **Undo** sets the job `undoing`; the job runner moves the files the job created to the trash
  bin, photo by photo. Files a replace sent to the trash bin stay there for the user to restore.
  A half copy that cannot be removed ends the job `stopped`, so *Undo* stays on offer (MOVE-006.42).

## Consequences

- The copy survives a closed tab, a reload, another device and a server restart; with no page open
  it goes on at the next cron run (within five minutes on system cron, only while someone browses
  on *AJAX* cron).
- One row per photo of up to 20,000; a job's rows go when the user is deleted. Old jobs are not
  swept yet: the UI's *Close* (next task) forgets a job.
- A half copy from a dead runner reaches the trash bin, not the void; the trash bin may hold a few
  partial files after a crash.
- Considered and rejected: a client-driven chunked copy (stops with the page), a JSON file per user
  as ADR 0108 (many jobs per user and per-file saves), a `TimedJob` sweeping all jobs (the owner
  named the queued job; the self-queueing covers the crash), parsing XMP in PHP (ADR 0006).

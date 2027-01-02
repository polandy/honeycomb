# 0108 – Delete rejected runs on the server

- Status: accepted
- Date: 2026-12-15
- Amended by: [0115](0115-removable-raws-listing-and-raw-run.md) (a run picture may name files
  to keep; RAW pictures go with `expect: rawRemovable`; each picture is re-checked right before
  its move), [0138](0138-chosen-photos-and-grid-raws-in-the-server-run.md) (chosen photos with
  their flag, RAWs across subfolders, steps of 3 s)
- Supersedes in part: [0093](0093-delete-runs-as-a-client-background-job.md) (the client job, its
  requests, `localStorage` resume, Web Lock and leave guard; the job strip and *Restore* stay)
- Extends: [0099](0099-orphaned-sidecar-trash-as-a-server-job.md) (same store, lock, lease and cron
  pattern)

## Context

The owner asked on 2026-12-15 that a started *Delete rejected* goes on until it is done, whether
the user leaves the view, closes the tab or the browser. ADR 0093 ran it as a client job: it
stopped with the page and only resumed after a reload in the same browser. ADR 0099 moved the
orphaned-sidecar trash onto a server job and named the delete of rejected pictures as the next
one. Deleting stays as slow as before (about 195 ms a picture, 70 % of it Nextcloud's own move,
`scripts/measure-delete.sh`); only who drives it changes.

## Decision

- **A server run per user.** *Move N files to trash* posts the confirmed pictures (id, folder,
  size, each file's id and ETag) to `POST /api/v1/library/rejects/run`. The server keeps the run as
  one JSON file per user in the app's data (`IAppData`, folder `rejects-trash-runs`, named by a
  SHA-256 of the user id), like ADR 0099: the pictures fixed at the start, each file's answer, the
  pictures still queued, the order answers landed in, the files confirmed for good, Stop, the end
  and a worker's lease. A start while a run is on joins it (a picture already queued or gone is not
  added twice); a start after an ended run replaces it. A start over 16 KiB goes in parts that join
  the run by its `runId` (DELETE-005.53, 2026-12-17: a proxy's body limit dropped a 150 KB start).
- **The set is fixed at the start.** Each chunk of 10 pictures and at most 500 files goes through
  `TrashService` with `expect: rejected` and the ETags of the start: a picture rescued or changed
  meanwhile answers `decisionChanged` or `changed`, a vanished file `notFound`; each stays where it
  is and is counted. Nothing is listed again, so no file outside the set is ever touched. *Try
  again* queues the failed pictures again with the same files and ETags.
- **Two workers, one at a time.** The open page asks `POST …/run/step`, which moves pictures for
  10 s and answers the answers that landed after the page's cursor. The `TrashRejectedPictures`
  background job (every cron run, at most 240 s for all users, shared equally, DELETE-005.49) goes
  on with every run, so the run ends with every page closed. Workers take a lease of 300 s,
  renewed after each saved chunk and, since 2026-12-26, after a picture once the lease is 60 s old,
  so a chunk slower than the lease is not taken over, under a short per-user lock of core's locking
  provider (`UserJobLock`, shared with ADR 0099).
- **One user's file system at a time** (2026-12-26). The background job tears Nextcloud's file
  system down (`OCP\Files\ISetupManager::tearDown()`) before each user. Without it the first user's
  root stays for the whole process, the trash bin refuses a later user's file and Nextcloud
  deletes it for good, reported as a success (DELETE-005.56). One queued job per user, as
  `CopyPhotos` has, was rejected for now: it changes how runs are queued and shared out in time and
  protects no better than the teardown.
- **Resume from the saved position.** The run is saved after every chunk. A worker that died (a
  restart, a killed process) lets the run go when its lease runs out; the next worker sends the
  chunk in flight again. Files moved before the death answer `notFound`, so nothing is deleted
  twice. A trash call that throws is sent again; after 3 throws in a row its chunk answers
  `failed`, so one broken file cannot hold the run.
- **Never silent for good.** A file the trash bin would not keep answers `noTrashBin` or
  `tooLarge`; the run goes on. The page shows the confirmed warning of ADR 0036 when it sees such
  an answer, and only its confirm (`POST …/run/permanent`) queues those files again to be deleted
  for good.
- **Stop, status and end.** `POST …/run/stop` ends the run after the chunk in flight, at once when
  no worker holds it. `GET …/run?after=N&full=1` answers the run in full; the app takes up the
  user's run when it opens, on any device, and shows a running one in the job strip or an ended one
  with its end. `DELETE …/run` (the strip's *Close*) forgets an ended run on every device.
  Protected originals or a trash bin turned off refuse the start, and end a running run `failed`
  with that reason.
- **The client keeps only the mirror.** The tab's delete queue becomes the mirror of the server
  run that the strip, panel, folder rows and *queued* marks read. The client's chunked sending, its
  429 waits, the `localStorage` resume, the Web Lock and the leave guard go: the run no longer
  depends on the page.

## Consequences

- *Delete rejected* survives a closed tab, a reload, another device and a server restart. With
  every page closed it goes on at the next cron run: within five minutes on system cron, only while
  someone browses on *AJAX* cron.
- A rescued photo no longer leaves the run at once; the server's check skips it when its turn
  comes, and it counts as stayed (DELETE-005.28).
- A picture moved just before a worker died counts as gone rather than moved, as its files answer
  `notFound` when sent again; the trash bin holds it all the same, but the strip's *Restore* leaves
  it out.
- The JSON file holds file ids, ETags, folder paths and sizes of the user's own pictures; it goes
  when the run is closed or replaced, or when the user no longer exists. A run of the
  20,000-picture cap is about 2 MB, rewritten once a chunk.
- The grid delete (DELETE-002) still runs its own client run; joining it to the server run stays a
  gap (DELETE-002.49).
- Considered and rejected: a new table (ADR 0099's reasons hold), pausing the run on a file the
  trash bin would not keep (it would stall with every page closed), a keep endpoint for a rescued
  photo (the server check already skips it), and relisting failed pictures for *Try again* (it
  would re-resolve the set the owner fixed at the start).

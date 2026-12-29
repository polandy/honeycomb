# 0093 – Delete runs as a client background job with resume from localStorage

- Status: accepted
- Date: 2026-12-09
- Amended by: [0115](0115-removable-raws-listing-and-raw-run.md) (the strip shows RAW removals,
  run by ADR 0108; no client job kind *raw*),
  [0138](0138-chosen-photos-and-grid-raws-in-the-server-run.md) (the grid delete joins the server run)
- Superseded in part by: [0108](0108-delete-rejected-as-a-server-run.md) (the run moves to the server;
  the client requests, the `localStorage` resume, the Web Lock and the leave guard go)
- Amends: [0029](0029-move-and-trash-requests-in-chunks.md) (requests in flight),
  [0086](0086-one-feedback-concept-for-actions-that-take-time.md) (trash run, rule 8, leaving honeycomb)
- Extends: [0037](0037-trash-files-of-one-name-in-different-seconds.md), [0091](0091-restore-after-delete-rejected.md)

## Context

Moving a file to the Nextcloud trash bin costs about 40–90 ms, almost all of it in Nextcloud's
`File::delete`; the trash bin takes a lock per user, so parallel requests of one user wait for
each other and gain nothing (measured 2026-12-08). A delete of a few thousand rejected photos
therefore takes minutes whatever honeycomb does. Today the library-wide run (DELETE-005) holds a
modal dialog with only *Stop* for that time, and the grid delete (DELETE-002) holds its dialog
until the user sends it to the background. Deleting cannot get much faster; it must stop
blocking. The owner approved the design `docs/dev/mockup/background-delete.html`, variant A, on
2026-12-08.

## Decision

- **A client job, no server job.** A confirmed delete closes its dialog at once and runs as one
  job of `useJobs()` (ADR 0086), kind *trash*, driven from the app shell, so it survives
  navigation inside honeycomb. The job strip (desktop: a floating card bottom right; phone: a
  full-width bar above the thumb zone) shows it and opens a panel (a bottom sheet on a phone) with
  progress per folder, time left, *Stop* and *Hide*, and at the end *Try again*, *Restore*
  (ADR 0091) and *Close*. Specs: DELETE-005 *Background run*, DELETE-002.49.
- **One queue.** A second delete confirmed while a run is in the strip, from the grid or the
  *Library* screen, is appended to the same queue: one job, one strip, the total grows. A picture
  already queued is not added twice.
- **Restore for the whole job.** The end offers *Restore* for every photo the job moved, those
  of a grid delete included (ADR 0086 rule 8, as amended by ADR 0091, now covers the grid delete
  too); *Open trash bin* leaves the grid delete's end.
- **One request at a time.** Trash requests go with 1 in flight; the first carries 1 picture,
  then twice as many up to 10 pictures and 500 files (ADR 0029 amended: 3 in flight is dropped,
  the per-user trash lock serialises them). Restore keeps its own chunks (ADR 0091).
- **Resume after a reload.** Before the first request and after each answer, the queue that is
  left (run id, folders, per picture its members' and sidecars' file ids with their ETags) is
  written to `localStorage` under a key per user. A closed tab or a reload leaves it there; the
  next open of honeycomb offers *Resume* or *Cancel delete*. This is safe because the server
  still checks every request: `expect: rejected` and the ETags answer `decisionChanged` or
  `changed` for whatever changed meanwhile (DELETE-001.16, ADR 0040), and a file that is gone
  answers `notFound`. The running tab holds a Web Lock, so a second tab never resumes a live run.
  `beforeunload` warns while a request is in flight. Files of one name in one second still wait
  for the next second on the server (ADR 0037).
- **Never silent for good.** Files the trash bin would not keep still open the confirmed warning
  of ADR 0036; the run pauses on it and the strip says a decision waits. Nothing is deleted for
  good in the background.
- **Protected originals refuse before the start.** With `protect_originals` on no delete is
  offered and a stored queue is offered only as *Cancel delete*; a `403 protected` answer ends the
  run at once with nothing more sent.

## Consequences

- The dialogs lose their *Run in background* and run views; `TrashRunDialog` and the step
  *running* of `LibraryRejectsDialog` go, the strip and its panel are new shared pieces.
- Delete is a little slower than with 3 requests in flight on MySQL and PostgreSQL (ADR 0029
  measured 75 s against 114 s for 500 pictures with small requests one at a time); it no longer
  blocks, and the measured lock gives parallel requests little in practice.
- `localStorage` holds file ids and ETags of the user's own files, no names; it is per browser.
  Where it cannot be written (private mode, quota), the run goes on without resume and its panel
  says so.
- **Considered and rejected for now: a server job** (a queued `IJob` per run). It would survive a
  closed browser and another device, but it needs a new table for the queue and its state, a
  progress endpoint polled by the client, and a background job that runs as the user against the
  user's trash lock; on Nextcloud's default AJAX cron it would only run while someone browses.
  The client run already resumes from the browser, the server already checks each request, and
  restore stays the same; a server job can follow when runs across devices are asked for.

# 0101 – The duplicates cleanup: a keeper re-check endpoint and a client job per group

- Status: accepted
- Date: 2026-12-13
- Extends: [0097](0097-duplicates-content-hashes-and-server-visual-hash.md) (the stored hashes),
  [0013](0013-trash-endpoint-and-pair-atomicity.md) (the trash service),
  [0091](0091-restore-after-delete-rejected.md) (*Restore*)
- Amends: [0093](0093-delete-runs-as-a-client-background-job.md) for duplicates only

## Context

The owner approved the duplicates concept on 2026-12-12
([`../plans/duplicates-concept.md`](../plans/duplicates-concept.md)). Its *Cleanup flow and
safety* asks that the keeper is checked again at the server just before its copies go (its etag
and, for exact copies, the stored hash), that the last copy is never removed whatever the client
sent, that the metadata merge is written first, per group, and that a cleanup runs as a client job
with *Stop*, a report and *Restore*. The existing `POST /api/v1/trash` checks each picture by its
own files and rows; it knows nothing of a keeper. The listing (DUPLICATES-002) sends no hash.

## Decision

- **A new endpoint, `POST /api/v1/duplicates/trash`,** takes per group its tier, the keeper's
  photo files and the removed copies, each lead first (DUPLICATES-006). It refuses a request with
  the keeper among the copies, an empty keeper or no copy (`400`), refuses everything while
  `protect_originals` is on (`403`), and checks every keeper file at its etag and, in an `exact`
  group, that the keeper's lead and each removed lead share one stored content hash of the etags
  sent. A group that fails answers `keeperChanged` per file; the others go through the existing
  `TrashService` in one call, so sidecars, locks, the trash bin guard and the name spacing stay one
  code path. No hash travels on the wire: equal stored hashes prove equal bytes now, which is more
  than matching what the listing showed. A lock per user spans the check and the move (2026-12-26),
  so two cleanups at once cannot remove each other's keeper.
- **The merge is computed and written by the client** through the existing sidecar writer and the
  flag endpoint (ADR 0006: logic in TypeScript, PHP only writes), before the group's trash request.
- **The job is its own client job of `useJobs()`, kind `duplicates-cleanup`,** one group at a time,
  not the delete queue of ADR 0093. That queue is built around folders, pictures and
  `expect: rejected`; the duplicates unit is a group whose merge must come first. *Stop* acts
  between groups. There is no resume after a reload: a reload ends the run between groups, and the
  page shows what is left in the list.
- **Restore reuses `POST /api/v1/trash/restore`** of ADR 0091; the restored copies come back
  marked rejected, as every restore does. The keeper's merged metadata stays.

## Consequences

- Removing a duplicate needs the keeper to be unchanged since the listing; a changed group comes
  back with the next listing and is cleaned after the user looks again.
- A cleanup interrupted by a reload is not resumed; X6 may add it if large batches need it.

## Note 2026-12-26: every removed photo file

In an `exact` group the server now also asks, for every photo file beside a removed copy's lead (its
RAW), for a stored content hash that equals one of the keeper's files; before, only the leads were
compared and a RAW that existed once could go. The merge is still computed by the client, now from
the sidecars and embedded XMP it reads right before, not from the listing (DUPLICATES-006.23, .25).

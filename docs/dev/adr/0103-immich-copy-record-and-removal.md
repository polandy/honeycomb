<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0103 – Move to Nextcloud, phase 2: a copy record table and a rechecked removal into Immich's trash

- Status: accepted
- Date: 2026-12-13
- Extends: [0102](0102-immich-copy-endpoint-and-part-verify.md) (the copy phase),
  [0041](0041-immich-as-an-external-picture-source.md) (Immich through its API, nothing deleted for
  good), [0079](0079-protect-originals-switch.md) (`protect_originals`)

## Context

Phase 2 of the owner-approved concept
[`../plans/immich-to-nextcloud-concept.md`](../plans/immich-to-nextcloud-concept.md) removes the
pictures whose copy is verified from Immich, after a separate confirmation, right after the copy or
later from the *In Nextcloud* tiles. The server must know which asset was verified where without
trusting the client, recheck that copy right before the trash request, keep a pair whole, and never
delete for good. ADR 0102 left the record to this phase.

## Decision

- **A copy record table** `honeycomb_immich_copies`, one row per user, connection and asset: the
  picture it belongs to (the asset id of the picture's first member, so the members of a pair share
  it), how many members the picture has, the Nextcloud file id, the size, Immich's SHA-1 (base64),
  the file's etag at the copy, whether the asset is a live photo's motion part, when it was recorded
  and when it left Immich (`removed_at`, null while it is in Immich). The copy writes the rows of
  every member when it answers `verified` or `identical`; a later copy of the same asset replaces
  its row. The rows go with the user (`UserRowStore`) and with a connection that is gone past its
  grace ([ADR 0085](0085-immich-decisions-outlive-a-removed-connection.md)).
- **The route** `POST /api/v1/immich/{connection}/remove` takes 1 to 100 asset ids. The server
  widens them to whole pictures by the record, then rechecks each picture right before the trash
  request: every member has a row (as many rows as the recorded member count, which
  includes a live photo's motion part the copy left out), its file still exists
  by file id with the recorded size, and an etag other than the recorded one recomputes the SHA-1. A
  picture that fails any of it stays in Immich with its reason; a member without a row keeps the
  whole picture. The server then asks Immich for each still: a motion part it names without a row
  keeps the picture, since older copies did not count a part they left out, and so does a still
  Immich no longer shows or a question it does not answer. The pictures that pass go to Immich in
  one `DELETE /assets` call with `force`
  always `false`, the motion parts left out (Immich trashes a live photo whole). Only after Immich
  accepted the call are their rows marked removed; a picture already marked answers `removed`
  without a call, so a repeated block after a reload is safe. A call Immich refuses for an unknown
  asset is repeated per picture.
- **`protect_originals`** refuses the route before any Immich call, as the write to Immich does
  (ADR 0079); the client hides the removal while it is on.
- **The listing** marks an asset with a row not yet removed as `inNextcloud`, for the tile marker
  and the later removal.
- **The client** runs the removal as a second stage of the copy job (`immich-copy`), in blocks of
  at most 100 asset ids that never split a picture, stored with the run so a reload pauses it and
  *Resume* goes on. The confirmation is the red `ConfirmDialog` with the focus on *Cancel*; it reads
  the shared albums and the `asset.delete` scope through the write check of IMMICH-004.

## Consequences

- A copy moved or renamed in Nextcloud is still found by its file id; a copy edited since fails the
  recheck and stays in Immich.
- A copy made before this table exists has no row; copying it again answers `identical` and writes
  the row, so it can then be removed.
- *Copied before* reads the same record: a picture whose recorded copy still holds at another path is
  not copied again (IMMICH-008.32).

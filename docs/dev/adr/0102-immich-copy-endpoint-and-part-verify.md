<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0102 – Move to Nextcloud, phase 1: a copy endpoint, verified hidden parts, no copy record

- Status: accepted
- Date: 2026-12-13
- Extends: [0041](0041-immich-as-an-external-picture-source.md) (Immich through its API),
  [0093](0093-delete-runs-as-a-client-background-job.md) (a client job in the job strip)

## Context

The owner approved the concept [`../plans/immich-to-nextcloud-concept.md`](../plans/immich-to-nextcloud-concept.md)
on 2026-12-13. Phase 1 copies Immich pictures into a Nextcloud target folder, renamed by the name
template, and verifies each copy; nothing in Immich changes. Immich offers the original through
`GET /assets/{id}/original` (scope `asset.download`) and its SHA-1 as `checksum`. A copy must never
leave a bad file under a real name, never overwrite, keep a pair whole and be safe to run twice.

## Decision

- **Three routes under the user's connection:** `POST …/copy/facts` reads what a copy needs of up to
  100 assets (name, size, checksum, capture time, camera, kind, motion part) through
  `POST /search/metadata`; `POST …/copy/check` answers for up to 500 planned pictures whether their
  names are new, identical or a conflict, the next free suffix, and whether the target takes new
  files; `POST …/copy` copies one picture. The client renders the names and plans (ADR 0006); PHP
  rechecks every path segment and reads size and checksum from Immich itself, never from the client.
- **Streamed into hidden parts, verified, then renamed together.** Each member streams into
  `.<name>.honeycomb-part` in the target subfolder through `OCP\Files`, counting size and SHA-1 on
  the way. Only when every member matches Immich are all parts renamed, members and sidecar
  together; any failure moves every part, and any file already renamed, to the trash bin and removes
  the folders the copy created. The suffix is not `.part`: Nextcloud refuses names ending in
  `.part` (`forbidden_filename_extensions`), so such a file could be created but not moved.
  The bytes go in through `File::putContent` with a read filter that counts them, so no file is
  opened for writing in `lib/`; the part files are a reviewed file site of
  `FileMutationSitesTest`, in their own package `Service\ImmichCopy`, and each file that gets its
  name or goes to the trash bin records an audit line (`immich-copy`, `trash`).
- **Never overwrite.** A name whose files are all identical (size and SHA-1) is not copied and
  answers `identical`; this also covers an earlier request that finished meanwhile. Another file at
  the name gets the next free suffix `-2` … `-999`, or the picture is skipped. A name taken while
  the bytes streamed gets the next suffix. There is no replace.
- **The client job** is kind `immich-copy` of `useJobs()`, one picture per request in sequence,
  stored in the browser per user, paused after a reload with *Resume*; it ends done, partial,
  stopped or failed (APP-005.4).
- **The sidecar** is built by the client with the existing digiKam-first writer from the asset's
  decision; the server checks it is an XMP packet within the sidecar limit and writes the flag and
  *Keep RAW* into the flag rows of the new files.
- **No copy record table in phase 1.** Idempotency comes from the identical check at the target
  path. Phase 2, the removal from Immich, needs a record of which asset was verified where; its
  table and migration come with it.
- **The key needs `asset.download`.** Without it the copy answers the scope error.

## Consequences

- A re-run of the same copy is a no-op that reports the photos as already in Nextcloud.
- A moved or renamed copy is not found by a re-run, which then copies again under a free name;
  phase 2's record will close that gap before anything leaves Immich.
- One picture per request keeps *Stop* and resume simple; two run at a time (IMMICH-008.31).

## Amendment 2026-12-26

Two requests that copied different pictures of one name into one folder shared the part name
`.<name>.honeycomb-part`: the second trashed the first one's part as a leftover, and the first then
renamed the second's bytes and recorded them as its own verified copy. The part is now
`.<name>.<token>.honeycomb-part` with a token of 8 random characters per request. A leftover is any
part of the name that no running request holds under the lock of ADR 0018, so a retry right after a
broken copy still cleans up; after a request the server killed, the lock keeps its parts for up to
an hour, and a copy after that cleans up. The random token means that the target folder is listed
once per picture to find them. A name too long for its part is cut, with a hash of the whole name.
The rename to the final name goes through the same lock and look; a name taken in between fails the
picture. Of the review's two choices this is the first; the second, a comparison of file ids, would
have kept two requests writing to one path.

## Amendment 2026-12-29: the sidecar of a JPEG alone follows the copy

A sidecar written with the copy held only the decision and hid all the JPEG embeds. The server
parses no XMP (ADR 0006) and the browser never has the original, so for a JPEG alone the copy names
the sidecar without its bytes: the server places the file, answers its id as `awaitsSidecar` and
records the copy as awaiting its sidecar; the browser reads the embedded XMP by that id, creates
the sidecar through the sidecar endpoint and asks the copy again. The server records the copy as
verified only when it finds the file and a whole sidecar, so the removal of ADR 0103 is refused by
the server whatever happened to the tab.

The awaiting record has the member count 0. The removal needs as many records as that count, so it
refuses the picture, and no migration is needed. Writing no record instead was tried and dropped: a
later run could not tell a photo honeycomb still owed its sidecar from one that was there before,
so a shared sidecar or that of its RAW stood in for it and the decision was lost.

While the sidecar is awaited the server writes no flag row either: a row honeycomb wrote itself
could not be told from a decision made in Nextcloud, which keeps an identical file without a new
sidecar.

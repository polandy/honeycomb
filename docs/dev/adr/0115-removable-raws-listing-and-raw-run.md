<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0115 – The removable-RAWs listing and RAW pictures in the server run

- Status: accepted
- Date: 2026-12-17
- Extended by: [0138](0138-chosen-photos-and-grid-raws-in-the-server-run.md) (subfolder names)
- Amends: [0108](0108-delete-rejected-as-a-server-run.md) (a run picture may name files to keep),
  [0091](0091-restore-after-delete-rejected.md) (a restored RAW takes its JPEG's flag),
  [0093](0093-delete-runs-as-a-client-background-job.md) (the strip shows RAW runs too)
- Amended by: [0135](0135-the-users-shares-read-once-per-listing.md) (the shares are read once per
  listing)
- Extends: [0090](0090-rejects-listing-across-library-folders.md) (the same scope, checks and cap),
  [0114](0114-raw-decision-per-done-folder.md), [0040](0040-flags-per-picture-in-the-database.md)

## Context

*Remove RAWs…* across folders (DELETE-006) needs the removable RAWs of many done folders without
listing each folder in the browser, and a run that survives a closed tab like *Delete rejected*.
The owner set a rule on 2026-12-16: a picture marked *Keep RAW* never loses its RAW, at every
layer, also when *Keep RAW* is set after the listing or the review, by this or another user or
session.

## Decision

- **Listing.** `GET /api/v1/library/raws?root=&folder=&subfolders=` takes the scope, checks and
  cap of ADR 0090 and answers 403 `protected` while `protect_originals` is on. It lists the done
  folders of the scope without `rawsKeptAt` that hold at least one removable RAW (ADR 0114), each
  as `{fileId, path, shared, writable, pictures}`, a picture as `{raw, rendered, sidecars,
  keepRaw, flag}` with `{fileId, name, size, etag}` files. Pairs marked *Keep RAW* are listed with
  `keepRaw: true` so the review shows what stays; `flag` lets a toggle save both members as they
  were. The response carries `truncated` like ADR 0090.
- **The ADR 0108 run, not a new job.** A RAW removal starts the same server run (`POST
  /library/rejects/run`). A run picture may carry `keep`: the file ids that stay, the JPEG of the
  pair. Such a picture is the RAW and its own sidecars, moved with `expect: rawRemovable`; the
  rows of the `keep` files count for the expectation. A picture without `keep` is moved with
  `expect: rejected`, as before. One user has one run, so a RAW removal started while a reject
  run goes joins it, as a second *Delete rejected* does. ADR 0093's client job kind *raw* is not
  built: the client job is superseded for trash by ADR 0108.
- **Re-check right before each move.** The trash path reads the decision rows of each picture
  and its `keep` files again immediately before it moves the picture, not only once per
  request. A *Keep RAW* or a reject set after the listing, the review or the start still wins:
  every file of the picture answers `decisionChanged`, stays in place, and the end reports it as
  kept.
- **The JPEG must still be there** (amended 2026-12-26, data-safety review, finding 2). A missing
  decision row does not tell an undecided JPEG from a deleted one, so right before each move the
  trash path also looks up every `keep` file as a photo in the RAW's folder, and on its storage
  before a delete for good. One that is gone or elsewhere, or an empty `keep`, answers
  `decisionChanged`: the RAW is the photo and stays. The ETag of a `keep` file is not compared,
  because the run does not hold it.
- **JPEG sidecar first.** The browser seeds the JPEG's sidecar from the RAW's (DELETE-003.12)
  before the start, for the pairs that need it; a pair whose seed fails is not started and is
  named in a toast.
- **Restore.** `POST /trash/restore` accepts a picture as `{files, keep}`: its restored files
  take the flag of the first `keep` file that has a row, `keepRaw` false, instead of
  `rejected`; with no such row they get no row. A `keep` file the user does not reach counts as one
  without a row here. In the re-check it answers `decisionChanged`, whatever its row says
  (DELETE-006.15).

## Consequences

- No new store, lock, cron or strip: the RAW removal inherits the run's resume, budget, *Stop*
  and *Restore*.
- The per-picture re-read costs one decision query per picture of a chunk, and one lookup of
  each `keep` file; chunks stay small (ADR 0108), so this is a few milliseconds per chunk.
- The end's counts do not tell RAW pictures from rejected ones in a joined run; the strip says
  *photos* for both.

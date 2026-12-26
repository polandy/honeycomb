<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0123 – One look-up for the copies and similar photos of one photo, no new table

- Status: accepted
- Date: 2026-12-19
- Extends: [0097](0097-duplicates-content-hashes-and-server-visual-hash.md) (content hashes),
  [0110](0110-duplicate-list-pages-without-a-cache.md) (list pages without a cache),
  [0024](0024-visual-hashes-stored-on-the-server.md) (visual hashes)
- Concept: [loupe-similar-concept](../plans/loupe-similar-concept.md)

## Context

The loupe should say "3 copies · 6 similar" for the shown photo. `GET /api/v1/duplicates` answers for
a whole subtree, and the series is computed in the browser over the open folder set, so neither
answers for one photo. The owner approved (2026-12-18): look up on demand on the server, no
precomputed table, similar photos only in the photo's own folder, its sibling folders and its
parent folder, copies from anywhere.

Options:

- **On demand, server-side, cached in the browser.** About 50–300 ms per photo.
- **A table of near pairs.** Needs invalidation on every hash, move, trash and rename, a migration,
  and competes with the duplicates engine.
- **In the browser.** Lists 12+ sibling folders of up to 60,000 entries each.

## Decision

- **One read-only route:** `GET /api/v1/photos/{fileId}/lookalikes?scope=own,siblings,parent`. The
  scope is a comma list of `own`, `siblings`, `parent` (default all); an unknown word is a 400.
- **Answer:** `copies` (the duplicate-group rows of the D2 engine for this file, with folder kind and
  verdict), `similar` (file id, path, distance in bits, time offset, series flag, folder kind, locked
  and done flags), `notCompared` (scope photos without a hash) and `unreadable` (folders that could
  not be read). Copies are not repeated under `similar`.
- **Copies** use the existing grouping code, asked for one file, so a group dismissed as *Not
  duplicates* stays dismissed. A size collision without a SHA-256 hashes at most 8 candidates through
  `OCP\Files`; the rest count as not checked yet.
- **Similar** are the photos of the scope, read from the file cache by parent id and joined to
  `honeycomb_hashes`, whose Hamming distance to the shown photo is at most 10 of 64 bits (the series
  threshold), a star around the shown photo, no chaining. Subfolders of the photo's folder are not in
  the scope, parents and siblings are not recursive.
- **No new table, no migration.** The look-up reads `honeycomb_hashes`, `honeycomb_content_hashes`
  and the file cache; it writes nothing.
- **Caching is the client's:** by file id and etag for the session, cleared by a trash, move or flag
  change in the group. The client fires it after a 400 ms dwell and aborts it on the next photo.
- **Only the user's own files:** every row is checked through the user's folder (`OCP\Files`); a file
  the user cannot read is not in the answer.
- Trashing copies and flagging similar photos use the existing routes (`POST /duplicates/trash`,
  `PUT /flags`); this ADR adds no write path.

## Consequences

- The cost grows with the scope, not with the library; it is measured with the PHPUnit benchmark
  fixture in the build PR, and the dwell hides about 250 ms.
- A later need for pairs across the whole library is a new ADR, not a quiet extension of this route.

## Note 2026-12-26: a bound per user and a narrower read

On a production instance one person paging in the loupe had up to 23 look-ups computing at once, until
the container ran out of memory: PHP computes on after the browser aborts a request. Two points of
the decision change; the route, the answer and "no table, writes nothing about photos" stay.

- **The client no longer aborts.** It keeps at most two requests open and sends the next when one
  ended (LOUPE-005.28). The server lets one look-up per user compute and one more wait, and a newer
  look-up of the same page ends the older between two steps (DUPLICATES-009.15 to .18). The bound is
  a set of locks in core's file locking, as for previews (ADR 0050) and jobs (ADR 0099). Core
  forgets the lock of a killed process only after an hour, so each lock covers two time slots of five
  minutes instead. Rejected: a wait without a limit (each waiting request holds a worker), a cancel
  route (needs a shared store of its own), and ending any older look-up (two tabs would end each
  other's for ever).
- **The copies no longer pair the whole library.** Pairing the file names of every library folder
  for each photo took most of the time and memory. The look-up now compares the hashes alone and
  pairs only the folders that hold a candidate; the scope is read 20 folders at a time. Measured
  before and after in [performance.md](../performance.md). Rejected: a server cache of the paired
  names, which every upload, move and pairing setting would have to clear.

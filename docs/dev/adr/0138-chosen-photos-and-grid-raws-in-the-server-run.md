<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0138 – Chosen photos and the grid's RAWs in the server run

- Status: accepted
- Date: 2026-12-29
- Amends: [0108](0108-delete-rejected-as-a-server-run.md) (what a run picture may carry),
  [0091](0091-restore-after-delete-rejected.md) (restore gives back a named flag),
  [0093](0093-delete-runs-as-a-client-background-job.md) (the grid delete joins the server run)
- Extends: [0115](0115-removable-raws-listing-and-raw-run.md)

## Context

ADR 0093 has the grid delete join the queue of the *Library* delete, and ADR 0108 moved that queue
to the server. Its run knows two kinds of picture: a rejected one, checked with `expect: rejected`,
and a RAW whose JPEG stays (ADR 0115). The grid has two more cases. *Delete…* and the `Delete` key
delete what the user chose, whatever its flag, so `expect: rejected` would keep it. And a RAW and
its JPEG may lie in separate subfolders, which the server pairs only when it is told their names.
A chosen photo can wait minutes in the run, so the user may decide it anew before its turn.

## Decision

- **A picture may carry `flag`**, the flag the user saw when choosing it (`picked`, `rejected`,
  `unflagged`); it then has no `keep`. When the server stores the picture, at the start or at a
  join, it notes the flags its files' rows have then. When none of them says the flag the user saw,
  the photo was decided anew on the way (a large start goes in parts), and that flag stands in.
  Right before the move it compares: a file whose row says another flag answers `decisionChanged`
  and the whole picture stays. A row that is now *rejected* agrees with the delete, and an unflagged
  row that was cleaned up says the same as before, so both go on. So does a first row with the flag
  the user saw, which came from the sidecar. The notes are taken only of files the user reaches and
  are in no answer.
- **A queued picture confirmed again with another flag** takes the later confirm's flag and rows; the
  same flag again is a repeated start and changes nothing. When its chunk was already being checked
  and nothing of it moved, it stays queued and is checked again by the later confirm.
- **A picture may carry `subfolders`**, the two names of the pairing (RAW, rendered), which the
  check of a RAW removal uses as the trash endpoint does.
- **A chunk becomes one trash call per check**: rejected, chosen, and RAWs per pair of subfolder
  names. The files and ETags stay those confirmed at the start.
- **Restore accepts `{files, flag}`** and gives the photo that flag back; without it a restored
  photo is rejected, as before.
- **A delete confirmed while the run stops** moves its own photos only. Before, joining the run
  lifted *Stop* for the old ones too; now those not sent yet answer `skipped` and stay,
  also when *Try again* or a confirmed permanent delete resumes the run.
- **A known limit:** parts of a stopped large start that arrive after another confirm lifted *Stop*
  still move, as nothing tells them from parts of that confirm. The grid's client sends no part
  after *Stop*.
- **Try again, *Stop*, the permanent delete and the lease** are otherwise those of ADR 0108.
- **A step of the page moves pictures for at most 3 s** instead of 10, so the grid and the counts
  follow, and the note *Still working* (10 s without an answer) shows only when a run stalls.

## Consequences

- Every delete of the app runs one way: one run per user, one strip, *Restore* at the end. The
  grid's dialog with *Run in background* and its client requests go.
- A stored run without the new fields reads as before. An older version ignores them in a stored run:
  it checks a chosen photo as a rejected one and a RAW as paired in one folder, so it moves less,
  never more.
- `POST /api/v1/trash` stays: a page from before the update still uses it, and so does the *Undo*
  of an export.
- Considered and rejected: sending a chosen photo without any check, because a photo picked while
  it waits would go; `expect: rejected` with the client rejecting the chosen photos first, because
  *Stop* would leave them rejected; comparing with the flag the client saw instead of the rows,
  because a flag known only from a sidecar has no row yet.

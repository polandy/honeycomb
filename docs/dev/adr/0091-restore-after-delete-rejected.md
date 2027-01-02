# 0091 – Restore after delete rejected

- Status: accepted
- Date: 2026-12-08
- Amended by: [0115](0115-removable-raws-listing-and-raw-run.md) (a restored RAW takes its JPEG's flag),
  [0138](0138-chosen-photos-and-grid-raws-in-the-server-run.md) (a chosen photo gets its flag back)
- Amends: [0086](0086-one-feedback-concept-for-actions-that-take-time.md) (rule 8)
- Extends: [0076](0076-internal-api-statistics-retention-and-trash-bin-dependency.md), [0079](0079-protect-originals-switch.md)

## Context

The owner approved deleting rejected photos across folders from the *Library* screen on
2026-12-08 (design study, variant A, [DELETE-005](../specs/delete/DELETE-005-delete-rejected-across-folders.md)).
Such a run moves thousands of files to the Nextcloud trash bin in one go. ADR 0086 rule 8 gives a
bulk move no Undo, only *Open trash bin*; but Nextcloud's trash app lists every file on its own,
so bringing back one run of pairs and sidecars from there means picking hundreds of rows by hand.
The study asked whether honeycomb can restore the run itself, although `files_trashbin` is not
part of the public API (OCP).

`files_trashbin` registers `OCA\Files_Trashbin\Trash\ITrashManager` in the server container on
every supported Nextcloud. `listTrashRoot(IUser)` lists only that user's trash, each item keeps
the file id the file had before (`getId()`) and its original path (`getOriginalLocation()`), and
`restoreItem()` moves it back through the file system, with versions and events. When the
original place is taken it renames the file to `name (restored).ext`, which would split a pair
from its sidecar; when the original folder is gone it restores into the user's root.

## Decision

- **Endpoint.** `POST /api/v1/trash/restore`, body `{pictures: [[fileId, …], …]}`, the same
  picture grouping as the trash endpoint and its 500-file limit (ADR 0029); the client sends it in
  the same chunks. The answer is `{pictures: [[{fileId, result}]]}` with `result` one of
  `restored`, `notInTrash`, `conflict`, `folderGone`, `notPermitted`, `failed`, `skipped`.
- **Only the user's own trash.** The server lists the calling user's trash root and matches the
  file ids; another user's file id is simply `notInTrash`. When a file id is there twice, the
  newest item wins.
- **Checks first, per picture.** Every file of a picture is checked before any is restored: not
  in the trash (`notInTrash`), its original path taken (`conflict`), its original folder gone
  (`folderGone`), or no right to create files there (`notPermitted`). One failed check restores
  none of the picture and answers `skipped` for the rest, so a pair never comes back half or
  renamed. A restore that fails part-way answers `failed` for that file and `skipped` for the
  rest; what came back stays back.
- **The decision comes back.** Trashing removed the flag rows (DELETE-001); after a restore the
  server writes `rejected` again for the restored members, so the folder counts are what they were.
- **Runtime check.** The trash manager is resolved from the container by its class name. When
  `files_trashbin` is off or the class is missing the endpoint answers 409 `trash-bin-disabled`,
  as the trash endpoint does (ADR 0076). Only that adapter names the class, behind the interface
  `TrashBinItems`, so a change in a later Nextcloud breaks one file and its tests.
- **Protect originals.** With `protect_originals` on the endpoint answers 403 `protected` like
  trash and move: the switch means honeycomb moves no original (ADR 0079).
- **Rule 8 of ADR 0086, amended.** A bulk delete started from the *Library* screen ends with
  **Restore** next to *Close* and in its toast; it restores what that run moved, while it is in the
  trash bin. The other bulk moves keep *Open trash bin*.

## Consequences

- The internal API of `files_trashbin` becomes a dependency of one adapter. The e2e run on the
  pinned Nextcloud and the nightly canary (ADR 0070) catch a change.
- A run restored after the trash bin expired some files reports them as `notInTrash`; the dialog
  names them.
- Considered and rejected: only *Open trash bin* (hundreds of rows by hand), and restoring through
  the WebDAV trash endpoint from the browser (no picture grouping, no conflict check, no decision).

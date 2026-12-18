<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0118 – Delete a folder through one trash endpoint

- Status: accepted
- Date: 2026-12-18
- Extends: [0013](0013-trash-endpoint-and-pair-atomicity.md), [0030](0030-trash-only-where-the-trash-bin-keeps-the-file.md),
  [0079](0079-protect-originals-switch.md)
- Spec: [DELETE-007](../specs/delete/DELETE-007-delete-folder.md)

## Context

The owner asked for *Delete folder…* in a folder's ⋯ menu on *Folders* (2026-12-17). Until now every
delete moved pictures, pair by pair (ADR 0013), and only *Remove empty folder…* of the selection
folders moved a folder, and only an empty one. A whole folder holds photos, sidecars, other files
and subfolders; the confirm must name them, and the server must refuse every folder the trash bin
would not keep or that is not the user's to remove.

The options:

- **Trash every file through `POST /trash`, then the empty folders:** thousands of requests for a
  large folder, other files are no pictures, and a half-done run leaves a scattered state.
- **One `Node::delete()` of the folder through `OCP\Files`:** the trash bin keeps the folder whole
  with its file ids, and *Restore* brings it back in one step.

## Decision

`POST /api/v1/folders/{id}/trash` moves one folder of the user to the trash bin with one
`Node::delete()`. Right before, the server checks, in this order, touching nothing on a refusal:

| Check | Answer |
|---|---|
| `protect_originals` is on (ADR 0079) | `403 {"error": "protected"}` |
| the id is no folder below the user's files, or the user root | `404 {"error": "notFound"}` |
| the folder lies in a share the user received | `409 {"error": "sharedWithYou"}` |
| the folder is a library root or holds one | `409 {"error": "libraryRoot"}` |
| the folder has no delete permission | `403 {"error": "notPermitted"}` |
| the trash bin would not keep it: the app is off for the user, the storage is not wrapped, or the folder is at least as large as the trash bin size (ADR 0030) | `409 {"error": "noTrashBin"}` |

It then answers `200 {"result": "trashed"}`; a locked file answers `409 {"error": "locked"}` with
nothing moved. When the folder is still there after the delete with fewer files than before, it
answers `207 {"result": "partial", "stayed": [paths]}` with the paths of the files that stayed,
relative to the user's files. Nothing is ever deleted for good: a folder the trash bin would not
keep is refused, not deleted after a warning as ADR 0036 allows for single files.

`GET /api/v1/folders/{id}/contents-count` answers what the confirm names: `photos`, `pairs` (a RAW
and a rendered file of one base name, LISTING-002, with the `rawExtensions[]` and
`renderedExtensions[]` sent), `sidecars` (XMP), `others`, `subfolders`, `bytes`, `picked` and
`shares` (the user's shares of the folder and of anything in it, which end with the delete).

`POST /api/v1/folders/{id}/restore` is the toast's *Restore*: it finds the folder in the user's trash
bin by its id, checks that its place is free and its parent writable, restores it and answers
`200 {"result": "restored"}`, else `404 notInTrash`, `409 conflict`, `409 folderGone` or
`403 notPermitted` (the `RestoreResult` values), and `403 protected` while the originals are
protected. It writes no decision: the picture restore (`POST /trash/restore`, ADR 0091) gives
restored files a flag, a folder needs none.

`GET /api/v1/folders` adds `fileId` to each child folder, so a level without photos of its own,
which has no row on *Folders*, finds its id.

## Consequences

- One request trashes a folder of any size; the trash bin shows it as one item.
- The refusals are checked again right before the delete, so a folder shared or protected after
  the menu opened stays where it is.
- A folder too large for the trash bin cannot be deleted from honeycomb; the Files app stays the
  way to delete it for good.
- The new routes are rate-limited like every write and read (`WriteRateLimit`, `ReadRateLimit`).

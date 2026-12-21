# DELETE-007 – Delete folder

- Status: accepted
- Area: delete
- Origin: Owner request 2026-12-17, mockup variant A (menu groups), confirm A (counts in the button);
  ADR 0118
- Depends on: DELETE-001, FOLDERS-007, ADR 0030, ADR 0079

## Purpose

A folder that holds nothing worth keeping (a failed import, a test card, a copy made elsewhere)
goes to the Nextcloud trash bin whole from its ⋯ menu on *Folders*, after a confirm that names
what is in it. Nothing is ever deleted for good, and *Restore* in the toast brings it back.

## Behaviour

- **The entry.** *Delete folder…* is the last entry of a folder's ⋯ menu (FOLDERS-007.12) and of
  the menu of a row with subfolders, below the separator, in red text.
  The pure module `src/folders/folder-delete.ts` says its state: hidden while `protect_originals`
  is on (ADR 0079); disabled for a library root ("A library root stays; remove it in the library
  setup first") and for a folder without the delete permission ("You may not delete this
  folder"); else enabled. A disabled entry keeps its focus (`aria-disabled`) and shows its reason
  on a line below it.
- **The confirm.** *Delete folder…* closes the menu and opens a confirm titled "Move ⟨name⟩ to
  trash?". It reads `GET /api/v1/folders/{id}/contents-count` (ADR 0118); a level without photos
  of its own first finds its id among the children of its parent (`GET /api/v1/folders`). While it
  counts it says "Counting what is in the folder…"; a failed count says "Could not count what is in
  the folder." with *Try again*, and the button stays disabled. The counts read "412 photos in 206
  pairs · 206 XMP sidecars · 3 other files · 4 subfolders" (each part only when not zero, "Nothing
  in it" for none of them) and the size; "18 of them are picked." when any is picked; "You can
  restore it from the Nextcloud trash bin.". A folder the user shares, or that holds a shared
  file, adds "Shared 2 times; the shares end." and the tick "End the shares and move the folder to
  trash". The button names the count: "Move folder to trash" for no photo, "Move folder and 1 photo
  to trash", "Move folder and 412 photos to trash"; while a needed tick is missing it is disabled
  with the reason "Tick the box to end the shares". The focus starts on *Cancel*.
- **The request.** The confirm sends `POST /api/v1/folders/{id}/trash`; the server checks again
  right before (ADR 0118) and answers `trashed`, `partial` or a refusal.
- **Trashed.** The confirm closes, the list is read again so the row leaves, and a level that was
  the folder or below it shows its parent. The toast says "Moved ⟨name⟩ to trash" with *Restore*
  and *Open trash bin*. *Restore* sends `POST /api/v1/folders/{id}/restore`, reads the list again
  and says "Restored ⟨name⟩"; a refused restore says "Could not restore ⟨name⟩; restore it in the
  trash bin" with *Open trash bin*, and for `conflict` "A folder ⟨name⟩ is in its place again;
  restore it in the trash bin".
- **Partial.** An error toast "Moved part of ⟨name⟩ to trash; 3 files stayed" with *Open trash
  bin* and *Details*, which lists the files that stayed; the list is read again.
- **Refused.** The confirm closes, the folder stays, the list is read again for `notFound`, and an
  error toast says why: `protected` "Moving to trash is switched off by your admin", `notPermitted`
  "You may not delete ⟨name⟩", `libraryRoot` "⟨name⟩ is a library root or holds one; it stays",
  `sharedWithYou` "⟨name⟩ is shared with you; only its owner can delete it", `noTrashBin` "The
  trash bin would not keep ⟨name⟩, so it stays", `locked` "⟨name⟩ is in use; try again later",
  `notFound` "⟨name⟩ is no longer there", anything else "Could not move ⟨name⟩ to trash".

## Acceptance criteria

### DELETE-007.1 – The entry's state

- **Given** a rateable folder, a library root, a folder without the delete permission, and any
  folder while `protect_originals` is on
- **Then** *Delete folder…* is enabled for the first, disabled with its reason for the second and
  the third, and hidden for the last

### DELETE-007.2 – The confirm names what goes

- **Given** a folder with 412 photos in 206 pairs, 206 sidecars, 3 other files, 4 subfolders and
  18 picked photos
- **When** *Delete folder…* is chosen
- **Then** the confirm lists them with the size, the button reads "Move folder and 412 photos to
  trash", and the focus is on *Cancel*; with 0 photos it reads "Move folder to trash", with 1
  "Move folder and 1 photo to trash"

### DELETE-007.3 – A shared folder needs the tick

- **Given** a folder with two shares of the user
- **Then** the confirm says "Shared 2 times; the shares end.", the button is disabled with "Tick
  the box to end the shares" until the tick is set

### DELETE-007.4 – Trashed

- **Given** the confirm of a folder
- **When** the button is pressed and the server answers `trashed`
- **Then** the row leaves the list, a level that was the folder shows its parent, and the toast
  says "Moved ⟨name⟩ to trash" with *Restore* and *Open trash bin*

### DELETE-007.5 – Restore brings it back

- **Given** the toast after a trashed folder
- **When** *Restore* is pressed
- **Then** `POST /api/v1/folders/{id}/restore` brings it back, the row is listed again and the toast
  says "Restored ⟨name⟩"

### DELETE-007.6 – Every refusal touches nothing

- **Given** a folder while `protect_originals` is on, without the delete permission, that is a
  library root, in a received share, that the trash bin would not keep, or that is gone
- **When** `POST /api/v1/folders/{id}/trash` is sent
- **Then** it answers `403 protected`, `403 notPermitted`, `409 libraryRoot`, `409 sharedWithYou`,
  `409 noTrashBin` or `404 notFound`, the folder is not deleted, and the toast says the matching text

### DELETE-007.7 – Partial

- **Given** a folder of which some files stay after the delete
- **Then** the server answers `207 partial` with the paths that stayed, and the error toast names
  their count with *Details* listing them

### DELETE-007.8 – The counts

- **Given** an empty folder, a folder with subfolders, and a folder with 1,234 photos
- **When** `GET /api/v1/folders/{id}/contents-count` is read
- **Then** it answers every count 0 for the empty one, counts the subfolders' files and the
  subfolders for the second, and 1234 photos for the third; a video counts as a photo of its own
  (LISTING-002.12), its flag included

### DELETE-007.9 – Never for good

- **Given** any folder
- **Then** the only delete is one `Node::delete()` of the folder after the trash bin check, and no
  path of this feature deletes a file for good

## History

| Date | Change |
|---|---|
| 2026-12-18 | Written from the owner's request of 2026-12-17 and ADR 0118 |

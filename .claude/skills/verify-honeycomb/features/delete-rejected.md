---
name: delete-rejected
paths:
  - "src/trash/**"
  - "src/api/rejects.ts"
  - "src/components/LibraryRejectsDialog.vue"
  - "src/components/Rejects*.vue"
  - "src/components/Delete*.vue"
  - "src/components/FoldersHome.vue"
  - "lib/Controller/LibraryRejectsController.php"
  - "lib/Controller/TrashController.php"
  - "lib/Controller/TrashRestoreController.php"
---
# Delete rejected photos (library-wide)

From the Folders screen the user moves every rejected photo of the library to the Nextcloud trash
bin, each with all of its files (JPEG, RAW, sidecars), after a scope, review and summary step
(spec DELETE-005).

## Sub-features

- The card line "1 rejected photo · about … in 1 folder" with *Delete rejected…*
- Scope (*Library and subfolders*, *Include folders shared by you*), review with rescue, summary
  with the file count, the run, the result and the toast with *Restore*
- Stop mid-run, Restore, a listing that times out and the phone layout: not part of the journey,
  covered by `tests/e2e/delete-rejected.spec.ts`

## How to get to it (user POV)

Reject a photo in the Cull view (it is saved to the database), then open *Folders* in the app
navigation and press *Delete rejected…* on the library card.

## Driving it with Playwright (journey `cull-grid`, steps 6-7)

Preconditions: as `browse`; `IMG_0002` is rejected.

1. Click the `link` "Folders" in the honeycomb navigation; observable: the text "1 rejected photo ·
   about … in 1 folder".
2. Click *Delete rejected…*, then *Continue* in the `dialog` "Delete rejected photos"; observable:
   the review lists `IMG_0002.jpg` (`05-rejects-review.png`).
3. Click *Continue: delete 1*, then *Move 2 files to trash*; observable: heading "Rejected photos
   deleted" (`06-rejects-deleted.png`), after *Close* the toast "Moved 1 photo · … to the Nextcloud
   trash bin".
4. Side effect: WebDAV `PROPFIND` finds neither `IMG_0002.jpg` nor `IMG_0002.jpg.xmp`, and still
   finds `IMG_0001.NEF`.

## Gotchas

- Two files, not one: the reject wrote an XMP sidecar next to the JPEG, and the photo goes with it.
- Rejects saved only in XMP sidecars are not listed; the journey rejects through the app, so the flag
  is in the database.

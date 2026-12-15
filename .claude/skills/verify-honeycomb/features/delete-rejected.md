---
name: delete-rejected
paths:
  - "src/trash/**"
  - "src/api/rejects.ts"
  - "src/api/rejects-run.ts"
  - "src/components/LibraryRejectsDialog.vue"
  - "src/components/Rejects*.vue"
  - "src/components/Delete*.vue"
  - "src/components/FoldersHome.vue"
  - "src/components/Job*.vue"
  - "src/app/app-delete-job.ts"
  - "lib/Controller/LibraryRejectsController.php"
  - "lib/Controller/TrashController.php"
  - "lib/Controller/TrashRestoreController.php"
  - "lib/Controller/RejectsRunController.php"
  - "lib/Service/Trash/RejectsTrash*.php"
  - "lib/BackgroundJob/TrashRejectedPictures.php"
---
# Delete rejected photos (library-wide)

From the Folders screen the user moves every rejected photo of the library to the Nextcloud trash
bin, each with all of its files (JPEG, RAW, sidecars), after a scope, review and summary step.
The dialog closes when the run starts; the run lives on the server and goes on with every page
closed (ADR 0108). The job strip and its panel mirror it (spec DELETE-005).

## Sub-features

- The card line "1 rejected photo · about … in 1 folder" with *Delete rejected…*
- Scope (*Library and subfolders*, *Include folders shared by you*), review with rescue, summary
  with the file count
- The background run: the job strip (a floating card on a desktop, a full-width bar on a phone),
  its panel with per-folder progress, the end text, *Restore* and *Close*
- Stop, Hide, a partial failure with *Try again*, Restore, the queued and moving tile marks in the
  grid, a listing that times out, the phone layout and a reload mid-run (the page takes the server
  run up and the strip ends at its final state): not part of the journey, covered by
  `tests/e2e/delete-rejected.spec.ts`

Not part of this feature: *Remove RAWs…* in the selection bar acts on the selected photos only (not
library-wide; hidden while originals are protected and on search results; DELETE-003.16–.18).

## How to get to it (user POV)

Reject a photo in the Cull view (it is saved to the database), then open *Folders* in the app
navigation and press *Delete rejected…* on the library card.

## Driving it with Playwright (journey `cull-grid`, steps 6-7)

Preconditions: as `browse`; `IMG_0002` is rejected.

1. Click the `link` "Folders" (exact name; "Selection folders" is a separate
   entry) in the honeycomb navigation; observable: the text "1 rejected photo ·
   about … in 1 folder".
2. Click *Delete rejected…*, then *Continue* in the `dialog` "Delete rejected photos"; observable:
   the review lists `IMG_0002.jpg` (`05-rejects-review.png`).
3. Click *Continue: delete 1*, then *Move 2 files to trash*; observable: the dialog closes, and
   the job strip ends at "Moved 1 photo to trash".
4. Click the strip; observable: the panel `dialog` "Moved to trash" with *Restore 1* and *Close*
   (`06-rejects-deleted.png`); *Close* takes strip and panel away.
5. Side effect: WebDAV `PROPFIND` finds neither `IMG_0002.jpg` nor `IMG_0002.jpg.xmp`, and still
   finds `IMG_0001.NEF`.

## Gotchas

- Two files, not one: the reject wrote an XMP sidecar next to the JPEG, and the photo goes with it.
- Rejects saved only in XMP sidecars are not listed; the journey rejects through the app, so the flag
  is in the database.

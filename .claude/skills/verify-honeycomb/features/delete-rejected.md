---
name: delete-rejected
paths:
  - "src/trash/**"
  - "src/api/rejects.ts"
  - "src/api/rejects-run.ts"
  - "src/components/LibraryRejectsDialog.vue"
  - "src/components/LibraryRawsDialog.vue"
  - "src/components/Raws*.vue"
  - "src/components/Rejects*.vue"
  - "src/components/Delete*.vue"
  - "src/components/FoldersHome.vue"
  - "src/components/Job*.vue"
  - "src/app/app-delete-job.ts"
  - "lib/Controller/LibraryRejectsController.php"
  - "lib/Controller/LibraryRawsController.php"
  - "lib/Service/Trash/RawsListing.php"
  - "lib/Service/Trash/RestoreService.php"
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
- Scope (*Only ⟨folder⟩*, *⟨level⟩ and subfolders* and *Whole library*, as far as the entry point
  offers them; the switches *Include folders shared by you* and *Only folders marked done*), review
  with rescue, summary with the file count
- The background run: the job strip (a floating card on a desktop, a full-width bar on a phone),
  its panel with per-folder progress, the end text, *Restore* and *Close*
- The cron job goes on with every user's run, each user's files into that user's own trash bin
  (DELETE-005.56): not part of the journey, covered by `tests/e2e/cron-trash-users.spec.ts`
- Restore, a listing that times out, the phone layout and a reload mid-run (the page takes the
  server run up and the strip ends at its final state): not part of the journey, covered by
  `tests/e2e/delete-rejected.spec.ts`
- Stop, Hide and a partial failure with *Try again*: not part of the journey, covered by
  `tests/js/components/JobStrip.test.ts` and `tests/js/components/JobsIndicator.test.ts`
- The queued and moving tile marks in the grid (DELETE-005.26): not part of the journey, the queued
  mark covered by `tests/e2e/delete-rejected.spec.ts`, both by
  `tests/js/components/PhotoTile.failed.test.ts`

- *RAWs to decide* (DELETE-006): the Folders chip *RAWs to decide N* lists the done folders that
  still hold the RAW of a pair neither rejected nor marked *Keep RAW*; each row shows *RAW n · size*
  and *RAWs…*, which opens the folder's review (*RAW will be removed* / *RAW stays (Keep RAW)*, a
  tap toggles *Keep RAW*, *Keep all RAWs*, *Remove RAWs of N photos*); the card adds *N RAWs · size
  in n folders* with *Remove RAWs…* (scope, folder table, summary, the word `remove` typed for the
  whole library or more than 1,000). The RAWs go in the same server run and job strip as the
  rejects, each RAW with its own sidecars while the JPEG stays; the server checks *Keep RAW* again
  right before each move, and *Restore* gives the RAW its JPEG's flag back. Hidden while the
  originals are protected. Not part of the journey (the journey marks no folder done, so the chip
  never shows): covered by `tests/e2e/library-raws.spec.ts` (chip 1, *RAWs…*, one more *Keep RAW*,
  exactly one RAW in the trash bin, every JPEG, RAW-only and *Keep RAW* file in place, the chip
  gone, *Restore* brings RAW and chip back; no chip with `protect_originals`)

Not part of this feature: *Remove RAWs…* in the selection bar acts on the selected photos only (not
library-wide; hidden while originals are protected and on search results; DELETE-003.16–.18). A RAW
whose JPEG is gone since the folder was read stays (DELETE-001.27): covered by
`tests/e2e/remove-raws.spec.ts`.

- The review thumbnails of edited photos show the edit and the *Edited* mark (EDIT-007.2): not part
  of the journey, which edits no photo, covered by `tests/e2e/edit-thumbs-views.spec.ts`

## How to get to it (user POV)

Reject a photo in the Cull view (it is saved to the database), then open *Folders* in the app
navigation and press *Delete rejected…* on the library card.

Not this dialog: the *Cull finished* card also has a *Delete rejected…*, only in its RAW section
while rejected pairs are still present; it opens the reject review of the open folder (FOLDERS-008,
not part of the journey).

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
- The restore request may carry a picture as `{files, keep}` (a RAW of *Remove RAWs…*); a rejected
  picture is still a plain list and comes back rejected, so step 4's *Restore* is unchanged. A `keep`
  file the user does not reach, or that is gone, gives the restored RAW no flag, and in a run it
  leaves the picture in its folder (DELETE-006.15).
- To see *RAWs to decide* by hand: mark a folder done that holds a picked RAW+JPEG pair; the chip
  then shows on Folders with count 1. Marking done from the *Cull finished* card asks about the RAWs
  first (FOLDERS-008.26): choose *Decide later*, since the primary button stays disabled until a
  choice is made and only *Decide later* leaves the RAWs to decide. Marking done from the folder's
  row asks nothing.
- *Delete folder…* (DELETE-007) moved the check of where a trashed item can go back into
  `lib/Service/Trash/RestorePlace.php`, which `RestoreService` and the folder restore share. The
  answers are unchanged, and `FoldersHome.vue` only passes the folder delete through, so steps 6-7
  and their *Restore* stay true.

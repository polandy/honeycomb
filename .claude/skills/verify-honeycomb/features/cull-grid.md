---
name: cull-grid
paths:
  - "src/grid/**"
  - "src/c*/**"
  - "src/loupe/**"
  - "src/logic/**"
  - "src/shared/**"
  - "src/sidecars/**"
  - "src/download/**"
  - "src/browse/**"
  - "src/edit/**"
  - "src/a*/**"
  - "lib/Controller/**"
  - "lib/D*/**"
  - "lib/Service/**"
  - "lib/Preview/**"
  - "lib/Migration/**"
  - "lib/AppInfo/**"
  - "appinfo/**"
  - "vite.config.*"
  - "package-lock.json"
---
# Cull grid

The user culls a folder: its RAW+JPEG pairs and lone JPEGs show as tiles in a grid with the Picked,
Unflagged and Rejected filters (specs GRID-001, LISTING-003).

## Sub-features

- Folder listing into pairs and singles (`IMG_0001` RAW+JPG pair, `IMG_0002, JPG only`)
- Thumbnails through the preview tiers
- *Choose folders* (navigation *Folder*, the toolbar's "⟨set⟩. Change folders: …" button, *Change
  folders* on an empty cull; LISTING-003): the ticked open set, *Include subfolders*, the count line,
  *Cancel* and *Cull n photos*. Its height while the folders load (`tests/e2e/modal-panel.spec.ts`)
  and *I only use Immich* (IMMICH-001.21, `tests/e2e/immich-only.spec.ts`) are covered there; the
  dialog is not part of the journey
- *No preview* fallback tile for a photo whose preview failed to load (dimmed, file type, label
  *Preview failed to load*, a tap loads it again; GRID-001.23): not part of the journey, as the
  stand-in photos always render, covered by `tests/e2e/failed-preview.spec.ts`
- The loupe's filmstrip shows the same fallback, compact, for a preview that cannot load, a video's
  with the play mark (LOUPE-001.47): not part of the journey, covered by
  `tests/e2e/filmstrip-frame.spec.ts`
- Videos (GRID-001.41, LOUPE-001.45): a video is a single tile with a play mark and a duration
  badge, the loupe plays it with native controls and never by itself, and Pick, stars and colour
  label persist in `clip.<ext>.xmp`: not part of the journey, as the stand-in folder holds no
  video, covered by `tests/e2e/video-grid.spec.ts`
- A photo shared alone and read only (XMP-008.29): flag, stars, label and tags are taken back with a
  toast and no sidecar is written: not part of the journey, whose photos are the user's own, covered
  by `tests/php-db/SidecarWriterFilesTest.php` and `tests/php/Service/Decision/FlagServiceTest.php`
- Decision filters and the "photos decided" counter
- While sidecars or the first folder rows are read, the counter is an empty placeholder and the
  page has no `data-settled` (DECISIONS-002.26, APP-001.27): wait for `data-settled` before reading
  it; the held state is covered by `tests/e2e/recent.spec.ts`. After an update, sidecars read
  again for their edit alone do not hold it back (XMP-006.15, `tests/js/App.decided-count.test.ts`)
- On a narrow window (below 1024 px) the top bar folds away while scrolling down and returns on
  scrolling up (APP-006, `tests/e2e/top-bar-scroll.spec.ts`); at desktop width it stays.
- Search from Cull and Browse, with the results in Browse (field, scope, status strip with Stop,
  *Search the rest*, *Try again*; photo results in the grid, the loupe over the results, *Show in
  folder* and the *← Results* chip; SEARCH-001, SEARCH-002, SEARCH-003): not part of the journey,
  covered by
  `tests/e2e/search-field.spec.ts`, `tests/e2e/search-run.spec.ts` and
  `tests/e2e/search-results.spec.ts`
- The selection row and bar (GRID-003.20, .22): selection mode puts the selection row (count menu
  with *Select all (filtered)* and *None*, *Filters*, *Done*) in the view row's slot at every width,
  so the grid does not move; the action bar is one row (*Pick*, *Unflag*, *Reject*, rating, label,
  *Keep RAW*, *Tags*, *Download*, *Move…*, *Copy…*, *Delete…*,
  *Series…*, *Compare*, *Remove RAWs…*): labels drop, then the stars fold into one rating button,
  then the rarest actions go into *More*: not part of the journey, covered by `tests/e2e/selection-layout.spec.ts`
- *Copy…* in the selection bar (after *Move…*, in *More* when the row is short, key `C`; a two-step
  dialog *Destination* / *What to copy*; under 20 files a busy button and a toast, from 20 files
  the copy job strip and panel with counts, *Stop* and *Hide*; ends done, partial, stopped or
  failed with *Open folder*, *Undo*, the per-photo report and *Try again*; a reloaded page finds
  the job; a rating given just before goes along; the strip stands above the selection bar;
  MOVE-006.26–.37): not part of the journey,
  covered by `tests/e2e/copy.spec.ts` and `tests/e2e/copy-layout.spec.ts`
- A tooltip on every control (label and key; after 400 ms hover, on keyboard focus or a long press;
  a control that cannot run says why, keeps the focus and is `aria-disabled`; APP-002): not part of
  the journey, covered by `tests/e2e/tooltips.spec.ts`
- The photo info overlay in the loupe and Edit (histogram, then details, then off; `Shift+I`, the ⓘ
  button, in the ⋮ menu on a phone, or a two-finger tap; EDIT-009): not part of the journey, covered
  by `tests/e2e/info-overlay.spec.ts`
- Download of the selection (selection bar, loupe *More* menu, `D`; one file as
  itself, several as one ZIP; DOWNLOAD-001): not part of the journey, covered by
  `tests/e2e/download.spec.ts`
- *Remove RAWs…* in the selection bar (the last action, first into *More*; takes the RAWs of
  exactly the selected pairs, skips *Keep RAW*, rejected and RAW-less photos and counts them in
  the summary; hidden while originals are protected and on search results; DELETE-003.16–.18): not
  part of the journey, covered by `tests/e2e/remove-raws.spec.ts`; *Remove RAWs…* across done
  folders on Folders is part of `delete-rejected` (DELETE-006), and the selection bar's entry is
  unchanged by it
- The *Edited* and *Edited elsewhere* chips after the name in the loupe title row (EDIT-004.19, .20;
  Edit's title row shows the second, under the row on a phone; the note also in the info sheet and
  *What is saved*; the name shortens before the path or a button): not part of the journey, covered
  by `tests/e2e/edit-foreign.spec.ts`.
- The copies and similar chip in the loupe title row (LOUPE-001.44): not part of the journey,
  covered by `tests/e2e/loupe-lookalikes.spec.ts`
- The group view the chip, `S` and *More › Copies and similar…* open (copy rows, similar
  cards, scope chips kept per device, 24 then *Show more*, roving focus, `Esc` back;
  LOUPE-005.6–.12), with *n photos not compared yet* and *Compare them* for photos without a hash:
  not part of the journey, covered by `tests/e2e/loupe-lookalike-group.spec.ts`
- Flags in that group (*Pick*, *Reject*, `P`/`X`/`U`, *Pick this, reject the other n* by `Shift+P`,
  one undo step, locked selection photos left out, a failed save put back; LOUPE-005.13–.18): not
  part of the journey, covered by `tests/e2e/loupe-lookalike-flags.spec.ts`
- Moving copies to the trash bin from that group (confirm on *Cancel*, merge into the keeper, the
  run's card with *Restore all*, a file that did not move, `400 locked`, protected originals, the
  loupe moving on, *Open in Selection folders*; LOUPE-005.19–.25): not part of the journey,
  covered by `tests/e2e/loupe-lookalike-remove.spec.ts`
- Rotate left and right (loupe *More* menu, `,` `.`; stored as `tiff:Orientation` in the sidecars,
  shown turned on the tile, in the loupe and in the filmstrip; LOUPE-004): not part of the journey,
  covered by `tests/e2e/rotation.spec.ts`; the stand-in photos stay upright, so the journey's tiles
  and screenshots do not change
- *Edit* of the loupe's photo (`Shift+E`; between *Unflag* and *Reject*, or first in the loupe's
  *More* menu with the reject-first bar; sliders, *Auto*, *What is saved*, *Done*, *Cancel*; the
  loupe then shows the edited photo; EDIT-004): not part of the journey, which edits no photo,
  covered by `tests/e2e/edit-loupe.spec.ts`; its crop tool (EDIT-005) by `tests/e2e/edit-crop.spec.ts`
- *Copy settings*, *Paste settings* and *Copy to next* (`Shift+C`, `Shift+V`; Edit's rail or ⋮
  menu, the loupe's *More* menu on a wide screen) and *Paste settings* in the selection bar's
  *More* menu, which is therefore always there (a paste keeps the settings saved elsewhere, the
  job's *Undo* leaves a photo edited elsewhere since the paste); EDIT-006: not part of the
  journey, which edits no
  photo, covered by `tests/e2e/edit-copy.spec.ts`
- *Export* (`Shift+S`; beside *Info* in the loupe's title row, in its *More* menu on a phone, in
  Edit's rail or ⋮ menu; a dialog that saves a JPEG copy into a Nextcloud folder, with *Stop*,
  *Run in background* and *Undo*, or downloads it; EDIT-008), and *Export* in the selection bar's
  *More* menu (several photos into one folder as a background job; EDIT-008.16): not part of the
  journey, covered by the dialog's two e2e specs, one for each target, and one for the selection
- *Before* (held button, held `Y` or a long press on the photo) and *Split view* with its draggable
  divider in Edit (EDIT-004.15, .16): not part of the journey, which edits no photo, covered by
  `tests/e2e/edit-compare.spec.ts`
- Edited photos in the grid and filmstrip (the edited look, the round *Edited* mark, the filter
  *Edited* in the group *Edit*; EDIT-007, GRID-002.19): not part of the journey, whose photos stay
  unedited and look as before, covered by `tests/e2e/edit-thumbs.spec.ts`; the other small pictures
  (series compare, Duplicates, rejects review) by `tests/e2e/edit-thumbs-views.spec.ts`
- *Compare* in the selection bar (enabled for exactly two selected photos; in *More* when the row is
  short, GRID-003.22) and *Compare 2 photos* in the grid's ⋯ menu (same rule); both open the
  two-photo compare, SERIES-010.13: not part of the journey, covered by `tests/e2e/compare-two.spec.ts`
- *Reject the rest* in the loupe's series slot beside *Pick this, reject the rest* (LOUPE-002.33): not
  part of the journey, covered by `tests/e2e/series-loupe.spec.ts`
- The Cull loupe bar (Undo, Reject, Next and Pick stay in place through a reject-heavy run, by
  tap, mouse and keyboard, on desktop and tablet, mirrored with *Mirror the loupe controls*):
  not part of the journey, covered by `tests/e2e/loupe-bar.spec.ts`
- The loupe's compact header (LOUPE-001.41, .42, .43, LOUPE-002.26): one pinned row above the
  photo, 44 px on touch and 42 px with a mouse; at 520 px or less two lines, a 44 px control row
  over a 28 px status line with the file kind chip, position, flags ("All decided") and save state,
  covered by `tests/e2e/loupe-status-line.spec.ts`. The title row carries the source after the name:
  the folder path from the library root (tappable levels that lead back), the active filter last,
  *Open* / *✓ Done*, `Results “…” ›` over search results; earlier levels leave into a "…" when
  short, and at 520 px or less the name opens the path sheet. No separate context line. The
  status floats as a pill over the photo's top edge and takes no height, so a message moves
  nothing. While the loupe is open, Nextcloud's own navigation toggle is hidden, so nothing
  covers Close or the name. Not part of the journey (its loupe screenshots show the source in
  the title row), covered by `tests/e2e/loupe-context.spec.ts` at 1180 × 820 and 820 × 1180
  touch, 390 × 844 touch and 1440 × 900 mouse
- A tap on an idle loupe decides (LOUPE-002.34): in fullscreen on a touch iPad, with the overlays
  idle, one quick or slow tap on *Reject* or *Pick* decides at once and the overlays show only
  after it: not part of the journey, covered by `tests/e2e/loupe-fullscreen-decide.spec.ts`
  in landscape and portrait

## How to get to it (user POV)

From the Folders screen of a library root press *Cull this folder*; the Cull view opens with the
grid.

## Driving it with Playwright (journey `cull-grid`)

Preconditions: as `library-setup`; the journey continues from its step 3.

1. Click the button *Cull this folder*; observable: the `grid` named "Photos" appears.
2. Wait for `gridcell` "IMG_0001" and `gridcell` "IMG_0002, JPG only"; observable: exactly 2 tiles,
   the first with RAW and JPG badges, the second with a struck-through RAW badge, counter "0 of 2
   photos decided" (`03-grid-two-tiles.png`).
   Resting the mouse on a tile's RAW/JPG badge for 400 ms shows its bubble (title, sentence and
   legend); a tap on it on a phone or tablet only opens the bubble, not the photo.
   By hand, not part of the journey: *Folder* in the navigation opens the `dialog` "Choose folders"
   with "2 photos in 1 folder" and *Cull 2 photos*; *Cancel* keeps the grid.
3. Click *Select*, the tile `IMG_0002, JPG only`, *Reject*; *Got it* in the `dialog` "digiKam needs
   two settings"; *Done*; observable: the toast "Rejected IMG_0002. Rejected photos are hidden; …",
   "1 of 2 photos decided", the tile still there, dimmed; after a reload 1 tile.
4. The journey goes on with `browse` and `delete-rejected`. Check `result.json` has
   `"verdict": "pass"` and no `console error` step.

## Gotchas

- The motion-part question before an Immich removal (IMMICH-009.8) is server code under
  `lib/Service/ImmichCopy/`; this journey removes nothing from Immich, so it stays true.
- The stand-in RAW is a TIFF header around the JPEG, as in `tests/e2e/files.ts`: its tile shows the
  embedded preview, not a real RAW decode.
- Thumbnails may still be loading in the screenshot; the assertion is on the tiles, not the pixels.
- Expected console noise: none from Immich. Expected, from Nextcloud's own Recommendations
  dashboard widget after login: a `404` on `/core/preview?fileId=…` and `could not load
  recommendation preview Event`. Any other `console error` step in `result.json` is a finding.
- The first XMP sidecar write of a user opens the digiKam note once; the journey's user is new, so
  it always shows.
- Both photos are the same JPEG, so they form a similarity series: under the toolbar "Comparing
  photos 1/2" while they are compared, then "Photos compared" for a moment, and a count chip on the
  series' tile; that is expected.
- The *Cull finished* card (FOLDERS-008.26 to .34) gets a RAW section where the open folder holds a
  removable RAW pair: three radios with no preset, and the primary *Mark folder done* is disabled
  until one is chosen. The journey leaves `IMG_0001` undecided, so it never reaches the card and stays
  true.
- The Folders row menu is regrouped, with *Delete folder…* and *Check as selection folder…*
  (FOLDERS-007.12, DELETE-007). The journey starts the cull with *Cull this folder* and never opens
  that menu, so it stays true.

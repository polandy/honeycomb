# GRID-001 – Grid

- Status: implemented
- Area: grid
- Origin: `docs/dev/plan.md` M2.3, Grid, filters and sort, Multiple folders,
  Image delivery & performance; ADR 0010
- Depends on: LISTING-002, LISTING-003, IMAGES-001

## Purpose

The grid shows every picture of the open cull as a tile, so the user sees the whole folder set at
a glance, at any size, without waiting for a sharp image of every tile.

## Behaviour

- The grid is virtual: only the rows near the viewport exist, so 20,000 pictures scroll as
  smoothly as 20. A new cull or a wider filter starts at the top; when photos only leave the
  grid, as a decision the filters refuse or a narrower filter, the focus stays on its photo, or
  the one that takes its place (GRID-001.24).
- A tile shows the image member's 256 px preview once it has arrived, then requests the sharp
  tier (1024 px, when tile size × device pixel ratio exceeds 256) and swaps it in once it has
  decoded; a failed decode keeps the small one.
- The grid loads at most six images at a time: the tiles in the viewport first, then the ones
  around it, each tile's small preview before its sharp one. A tile that leaves the rendered rows
  drops its waiting load.
- Until its small preview has loaded, a tile is a skeleton tile: its empty face pulses (still with
  reduced motion); a preview that fails to load stops the pulse.
- While a folder set from *Recent* is listed, skeleton tiles fill the content area and a status
  tells screen readers *Loading photos…*.
- Every tile carries the file kind chip at its top left: two fixed slots, `RAW` then the rendered
  file's (`JPG`, or `HEIC` for a HEIC, HEIF or HIF file). A present RAW is a dark slot, a present
  rendered file a white one, a missing member a grey struck-out slot, so a pair, a RAW only and a
  JPEG only differ by pattern, all neutral. *Keep RAW* turns the RAW slot honey with a check, in
  Nextcloud's primary element colour; the other slots keep the same colours in the light and the
  dark theme. A JPEG without a RAW counterpart shows no chip while the folder set holds no RAW at
  all (GRID-001.28). The real extensions (`JPG+CR3 pair`, `NEF only`) are the chip's tooltip and
  part of the tile's accessible name. A picture with an ambiguous name shows `!`.
- Rating (once rated), colour label, flag and *Keep RAW* are always visible on a tile; an
  undecided tile shows none of them.
- A tile of an edited photo shows the edited look and the *Edited* mark, a 22 px round badge in the
  top corner at the inline end, below the lock and the ambiguous-name mark where the tile has them;
  its accessible name ends in ", edited" (EDIT-007).
- The tile size is stepless from 90 to 340 px, 160 px by default. Ctrl + wheel, a two-finger
  pinch and the size control in the ⋯ menu change it; the browser keeps it per device.
- *Group by folder* in the ⋯ menu is offered when the cull spans more than one folder (off by
  default): a header names each folder relative to the picked folder with its count and sticks at
  the top while its tiles scroll.
- A click, Enter or Space on a tile outside selection mode opens the loupe on it.
- Above 20,000 pictures the set is cut to the first 20,000 by capture time and a notice
  under the header says how many of how many the grid shows and to pick fewer folders
  (GRID-001.11); the counts elsewhere (decided, filters) cover the photos shown. Of several ticked
  folders the server cuts each by itself, and the client then cuts the combined set the same way, so
  folders that are each under the cap but together over it are cut too; the notice adds up what
  every cut left out.
- The toolbar's count badges (*Filters*, *Select*, *Review rejects*, *Compare series*) are
  neutral; a badge takes the primary colour only while its button is pressed.
- The toolbar stays slim: one filter icon, the one of *Filters*. Below 900 px window width
  *Review rejects* and *Compare series* leave the toolbar; the ⋯ menu shows *Compare series*
  then, and *Review rejects* at every width, with their counts, and the flag chips show their
  icons and counts only, so the toolbar takes at most two rows on a phone and one row on a tablet
  in portrait (GRID-002.13); selection mode adds its own row.
- The toolbar of a single folder that is a row of *Folders* offers *Mark done* or *Reopen* right
  of the progress, with a banner once every photo is decided and a band while the folder is done
  (FOLDERS-008.15 to .22); on a phone the button stays in the progress row, 44 px high.
- The ⋯ menu holds view options (thumbnail size, *Group by folder*, sort) above one separator and
  actions below it. Choosing an action closes the menu; changing a view option keeps it open.
- **Browse (ADR 0092).** A folder with subfolders in *Browse* shows one section per folder, each
  listed when it comes near the viewport, the 20,000 limit per section (BROWSE-005); the last row
  of a folder leads to the next folder (BROWSE-003). A rejected tile keeps its rejected mark, a
  cross, besides the dimming, in both views.

## Acceptance criteria

### GRID-001.1 – Only the rows near the viewport exist

- **Given** a cull with more rows than fit the viewport
- **When** the grid renders or scrolls
- **Then** it renders the rows the viewport crosses and one viewport around them, and a new cull
  starts at the top

### GRID-001.2 – Small preview first, sharp after decoding

- **Given** a tile
- **When** it appears
- **Then** it shows the small preview of its image member once it arrived, requests the sharp
  tier only then, and the sharp tier replaces it only after it decoded; no sharp image is loaded
  while the small one is sharp enough

### GRID-001.3 – A failed sharp image keeps the small one

- **Given** a tile whose sharp image fails to decode
- **When** the decode fails
- **Then** the tile keeps showing the small preview

### GRID-001.4 – File kind chip

- **Given** a pair, a RAW only, a JPEG only, a HEIC pair and a pair marked *Keep RAW*
- **When** their tiles render
- **Then** each shows the chip at its top left with the slots `RAW` and `JPG` (`HEIC` for the HEIC
  pair) in the same width: a present RAW dark, a present rendered file white, a missing member grey
  and struck out; the *Keep RAW* pair's RAW slot is honey with a check (`RAW ✓`); no chip uses a
  warning style; the accessible name gives the real extensions (`JPG+CR3 pair`,
  `NEF only`, `JPG only`) and the tooltip is the bubble of GRID-001.37

### GRID-001.28 – A chip only where it tells something

- **Given** a grid of rendered-only pictures without any RAW, and one with a pair or a RAW beside
  a rendered-only picture
- **When** the tiles render
- **Then** the first shows no chip on any tile, the second shows it on every tile; the accessible
  name keeps saying `JPG only` in both

### GRID-001.29 – The ⋯ menu on a phone

- **Given** the ⋯ menu on a coarse pointer, and on a fine one
- **When** it shows
- **Then** the coarse one leaves the key hints (`Shift+J`, `Ctrl+Backspace`) out and the fine one
  shows them; on both a long label (*Reduce series to the sharpest…*) wraps instead of being cut
  off, and the count stays beside it

### GRID-001.30 – The toolbar fits a phone without sideways scroll

- **Given** an open cull on a touch phone of 360 px or wider, also with *Mark done* or *Resume* shown
- **When** the toolbar shows
- **Then** it takes at most two rows, nothing in it leaves the viewport, and *Filters*, *Select*
  and ⋯ stay reachable; only the first row keeps room for the navigation toggle; *Mark done* is
  an entry of the ⋯ menu (BROWSE-001.13); each row keeps to one line, the counter words the
  progress without "photos" ("4 of 24 decided") and wraps its text before a button or the save
  state leaves the row, and every control keeps its 44 px touch target
- **And** *Resume* shows its icon alone, named *Continue where you left off*; below 390 px the mode
  label is hidden while *Resume* is offered, so the folder button keeps its touch target

### GRID-001.31 – Visible tiles load ahead of the background work

- **Given** an open cull whose visual hashes, quality measures or preview warm-up are still under
  way
- **When** tiles need their images, as after a jump to 30, 60 or 95 % of a grid of 20,000 photos
- **Then** the tiles, the background work and the warm-up share the grid's six image requests;
  the background work holds at most four of them and starts only while no tile load waits, so a
  visible tile's load starts next, before any background work queued earlier; the warm-up, whose
  requests render for seconds, holds at most one of those four, so the tiles get five requests
  once the short ones answer; a cull's hash or measure that waits for a worker (SERIES-004.6)
  behind the cull's own hashes and measures holds no image request, while one that waits behind a
  Similarity run, which shares the workers, may hold one; a tile that leaves the rendered rows
  drops its waiting load; the same holds on a 1440 px desktop, an iPad in landscape and a 390 px
  phone, with the photos
  compared and with every photo hashed; the budget is also measured with two cores, on the 1440 px
  desktop with the photos compared

### GRID-001.5 – Ambiguous name

- **Given** a picture whose base name matches several files ambiguously
- **When** its tile renders
- **Then** it shows `!` and its accessible name says "ambiguous name"

### GRID-001.6 – Decisions always on the tile

- **Given** a picture with a rating, colour label, flag or *Keep RAW*
- **When** its tile renders
- **Then** each is visible on the tile and named in its accessible label; an undecided picture
  shows no overlay

### GRID-001.7 – Stepless tile size

- **Given** the grid
- **When** the user turns the wheel with Ctrl, pinches with two fingers or sets the size in the
  ⋯ menu
- **Then** the tiles take the new size, clamped to 90–340 px; a plain wheel scrolls

### GRID-001.8 – Tile size per device

- **Given** a tile size stored in the browser
- **When** a cull opens
- **Then** the grid uses it and stores every change; without site data it uses 160 px and still
  follows changes

### GRID-001.9 – Group by folder

- **Given** a cull of more than one folder
- **When** the grid groups by folder
- **Then** each folder has a header with its name relative to the picked folder and its count,
  the current folder's header sticks at the top, and a cull of one folder is never grouped

### GRID-001.10 – A tile opens the loupe

- **Given** the grid outside selection mode
- **When** the user clicks a tile or presses Enter or Space on it
- **Then** the loupe opens on that picture

### GRID-001.11 – At most 20,000 pictures

- **Given** a folder set of more than 20,000 pictures
- **When** the cull opens
- **Then** the grid shows the first 20,000 by capture time, the cut made by the server per folder
  (LISTING-001.6) and by the client on the combined set
- **And** a notice under the header reads "Showing the first 20,000 of 20,312 photos by capture
  time – pick fewer folders to see the rest", on desktop and phone; with 20,000 or fewer there is
  no notice

### GRID-001.12 – A tile is a skeleton until its preview loads

- **Given** a tile whose small preview has not loaded yet
- **When** it renders
- **Then** it is a skeleton tile, and it stops being one once the preview loaded or failed to load

### GRID-001.13 – Skeleton tiles while a folder set lists

- **Given** a folder set opened from *Recent*
- **When** its listing has not arrived yet
- **Then** skeleton tiles take the place of the grid and a status says *Loading photos…*, until
  the cull opens or the listing fails

### GRID-001.14 – Count badges are neutral until pressed

- **Given** a toolbar button with a count badge
- **When** the button is not pressed
- **Then** its badge is neutral, and it takes the primary colour while the button is pressed
  (*Filters* while the filter bar is open, *Select* in selection mode)

### GRID-001.15 – A few image loads at a time, visible tiles first

- **Given** a grid whose rendered tiles need more images than the limit of six
- **When** the tiles load their images
- **Then** at most six loads are in flight; the next to start is a tile in the viewport before
  one around it, a small preview before a sharp one, then the oldest request; a tile that scrolls
  into view moves its waiting load forward, and an unmounted tile's waiting load never starts

### GRID-001.20 – A read-only tile carries a lock

- **Given** a folder set in which only the pictures of `Island/Drone` are read only (XMP-008)
- **When** the grid shows them
- **Then** exactly those tiles carry the lock, drawn as the mockup draws it (M8 PR 2), with the
  text *Read only* for assistive technology; the other tiles carry none

### GRID-001.21 – *Write picks/rejects to XMP* shows its count

- **Given** an open folder set with 214 sidecars to write as XMP-003.39 counts them, and one with
  none
- **When** the user opens the ⋯ menu
- **Then** the entry reads *Write picks/rejects to XMP · 214* and writes at once, without asking;
  with nothing to write it reads *Write picks/rejects to XMP* and reports that all are up to date;
  the count also falls to none once the sidecars are written; the entry's tooltip says what XMP is
  for: the picks, rejects and *Keep RAW* are saved in the `.xmp` files next to the photos, so
  digiKam and darktable show them too

### GRID-001.22 – *Clear picks/rejects*

- **Given** an open folder set with 12 flagged or kept pictures, 2 of them read only
- **When** the user chooses *Clear picks/rejects* in the ⋯ menu
- **Then** the 10 rateable ones become *unflagged* without *Keep RAW* as one undo step, their rows
  stay, no sidecar is touched, and the toast says *10 photos reset* with *Undo*

### GRID-001.23 – A tile whose preview failed shows it and loads again on a tap

- **Given** a tile whose small preview failed to load
- **When** it renders
- **Then** it is dimmed and shows a broken-image glyph, the picture's name, its file type (such as
  *JPG*) and *No preview*, and its label says *Preview failed to load*; the user can still flag,
  rate and tag it; a plain click, tap or Enter or Space on it, outside selection mode, loads the
  preview again in place of opening the loupe, a tile that loaded opens the loupe again, and a
  tile whose preview failed again after that reload opens the loupe, as a server that cannot
  render a preview (such as a 10,000 × 14,000 px JPEG) refuses it every time

### GRID-001.32 – A tile shows its place in a running trash run

- **Given** a trash run in progress (DELETE-002.13)
- **When** its photos' tiles render
- **Then** a photo still waiting for its answer is dimmed with a clock badge, one on its way has
  a dashed frame (DELETE-005.26), and a photo whose files were not moved stays with a red *Not
  moved* badge, also in its label; a moved photo has left the grid

### GRID-001.33 – The chip reads the same in both themes

- **Given** a grid with a pair, a RAW only and a JPEG only, in the light and the dark theme
- **When** the tiles render
- **Then** each slot's text has at least 4.5:1 contrast against its slot, and the slots keep the
  same colours in both themes

### GRID-001.37 – The marker explains its state in a bubble with a legend

- **Given** the file kind chip on a grid tile, in the loupe's title row, in a compare caption and
  on a thumbnail of the Remove RAWs summary, in each of the five states: JPEG + RAW pair, *Keep
  RAW*, JPEG only, RAW only and *RAW will be removed*
- **When** its bubble shows
- **Then** the bubble reads the state's title in bold and its sentence under it, then a legend of
  all five states with the current one in bold; the words are exactly: `JPEG + RAW pair` · `Both
  files stay together; delete and move act on the pair.`, `Keep RAW` · `Remove RAWs skips this
  RAW.`, `JPEG only` · `No RAW with this name; Keep RAW does not apply.`, `RAW only` · `No JPEG with
  this name; the preview comes from the RAW.`, `RAW will be removed` · `Remove RAWs moves this RAW
  to the trash bin.`; an ambiguous name and a read only photo keep their own words in the tile's
  accessible name and show no bubble of their own; the Remove RAWs summary shows *RAW will be
  removed* on the thumbnails of the first group and *Keep RAW* on those of the second

### GRID-001.38 – The mouse and the keyboard open the bubble

- **Given** a tile with a chip on a desktop
- **When** the mouse rests on the chip for 400 ms, or moves on from another chip's bubble, or the
  tile gets the keyboard focus with its focus ring showing
- **Then** the bubble shows after the delay, at once, or at once; the bubble itself can be hovered;
  leaving, *Escape*, scrolling and a click close it (APP-002.1, APP-002.2); a click on the chip only
  closes the bubble and does not open the tile; the tile's accessible name keeps the file kind in
  words (GRID-001.4) and the focused tile's bubble is shown, so the title and sentence are read
  from the bubble

### GRID-001.39 – A tap on the marker opens the bubble and does nothing else

- **Given** a tile with a chip, a loupe title row, a compare caption or a Remove RAWs thumbnail on
  a phone or tablet
- **When** the user taps the chip, which has a tap target of 44 × 44 px
- **Then** the bubble opens and the photo is not opened, not selected, not decided and the Keep
  RAW choice does not change; a tap on the chip again, a tap anywhere else (which only closes the
  bubble and does not open the photo under it), scrolling, *Escape* or the bubble's *Got it*
  button closes it; opening another chip closes the first; no timer closes it

### GRID-001.40 – The bubble stays inside the frame

- **Given** a shown marker bubble
- **When** it is placed
- **Then** it sits below the chip, above it where there is no room below, 8 px inside the frame,
  and its arrow points at the chip (APP-002.6)

### GRID-001.34 – The breadcrumb shows the folder's path

- **Given** a cull of one folder, at 900 px and wider
- **When** the toolbar renders
- **Then** the breadcrumb shows the folder's parent folders before its name, and when room runs
  short the middle parents shorten first, then the first, the folder's name last; on a 1440 px
  desktop with the navigation open the name shows whole and the toolbar keeps one row, since
  the progress bar hides and *Mark done* and the save state keep their icons while the toolbar
  is narrower than 1280 px; below 900 px only the name shows; a cull of several folders shows
  their count; the breadcrumb takes free room before the search field, which shrinks to 120 px
  first, and while the toolbar is 760 px wide or less the parents hide, so the name shows whole
  at 1280 to 1920 px, with `+ subfolders` too, never as a clipped sliver of the parents

## Out of scope

Pairing (LISTING-002), the folder picker and its over-the-cap notice (LISTING-003), filters and
sort (GRID-002), selection (GRID-003), the image endpoint (IMAGES-001), keyboard focus moves
(KEYS-001).

### GRID-001.16 – A tile's marks sit on a dark shade

- **Given** a tile of a picture with a rating, a colour label or a flag
- **When** it renders in the light or the dark theme
- **Then** the flag mark, the colour dot and the stars sit together on one dark shade along the
  tile's bottom edge, and the stars are white, the same in both themes; a tile without a mark has
  no shade

### GRID-001.17 – The toolbar takes two rows: the folder and the view

- **Given** an open cull
- **When** the window is narrower than 900 px, such as a phone or an iPad in portrait
- **Then** *Review rejects* and *Compare series* are not in the toolbar but in the ⋯ menu, with
  their counts and held while there is nothing to review or compare, *Compare series* under the
  toolbar button's name ("Compare series: 30"); no filter icon stands before
  the flag chips; and on a phone (390 px) the toolbar outside selection mode takes at most two rows
  and, on a touch tablet in portrait (834 px), the toolbar outside selection mode takes two rows:
  the folder row (breadcrumb, *Resume*, *Select*, ⋯) and the view row (the *Browse* | *Cull*
  switch, the flag chips, *Filters*, the progress or count line, *Mark done*)
- **When** the window is 900 px or wider
- **Then** *Review rejects* and *Compare series* stay in the toolbar and the toolbar outside
  selection mode takes the same two rows, also at 1440 px with a filter active and *Resume* shown, the
  breadcrumb giving way before any control wraps
- **And** below 900 px the progress bar gives way to the counter ("2 of 22 photos decided"), so
  the longer wording fits

### GRID-001.18 – The ⋯ menu groups its entries under headings

- **Given** the open ⋯ menu
- **When** the user looks at it, changes a view option or chooses an action
- **Then** its entries stand in groups, each with a heading and one separator between the groups:
  *View* (thumbnail size, *Group by folder*, *Show file names*, sort), *Cull* (*Resume at*,
  *Review rejects*, *Compare series*, *Reduce series to the sharpest…* (SERIES-008)), *Files*
  (*Remove RAWs…*, *Move picks…*, *Move all…* (MOVE-005)), *Picks and rejects* (*Clear
  picks/rejects* (.22), *Write picks/rejects to XMP* (.21)), and *Settings* last, without a
  heading; a changed view option
  leaves the menu open, and an action closes it, so no menu stays above the dialog or view it
  opens; the menu opens under its button aligned to the button's right edge, and on a short
  viewport it scrolls, so every entry stays reachable and none leaves the window

### GRID-001.19 – Every control is at least 44 × 44 px on an iPad

- **Given** the real app on an iPad mini viewport, portrait or landscape, with a touch pointer
- **When** the grid, filters, folder tree, settings, selection, *Move…*, ⋯ menu, reject review,
  *Delete…*, loupe, series compare and series viewer are open
- **Then** the hit area of every control (found by hit testing, not by its box) is at least
  44 × 44 px, no control is clipped or off screen, and none is covered by another, the series tab on
  a filmstrip thumbnail included (LOUPE-001.19)

### GRID-001.24 – The focus stays when photos only leave the grid

- **Given** a grid with a focused tile further down
- **When** a decision or a narrower filter takes other photos out, and later a wider filter brings
  them back
- **Then** the focused photo keeps the focus and the scroll position, or the photo that takes its
  place does; the wider listing starts at the top again

### GRID-001.25 – A grid of 2,000 photos scrolls through the rendered rows only

- **Given** a folder of 2,000 photos
- **When** the grid scrolls from the top to the end
- **Then** the rendered tiles stay below a tenth of the folder, the last photo shows and the first
  is gone, and at most six image loads are in flight at any time

### GRID-001.26 – A rejected photo is dimmed

- **Given** a picture flagged rejected in the grid
- **When** its tile shows
- **Then** the tile is dimmed, besides the red rejected mark; no other tile is

### GRID-001.27 – The progress says it counts the shown photos of a cut set

- **Given** a folder set the cap cut (GRID-001.11)
- **When** the pointer rests on the toolbar's progress
- **Then** the tooltip says "⟨decided⟩ of ⟨shown⟩ shown photos decided"; a set the cap did not cut
  has no such tooltip

### GRID-001.35 – A Browse subtree lists its sections near the viewport

- **Given** *Browse* on a subtree of 60 folders and 48,000 photos
- **When** it opens and the user scrolls to the 30th section
- **Then** the scroll height covers every photo from the start, and only the sections near the viewport
  were listed (BROWSE-005.1, .2)

### GRID-001.36 – The grid ends with the next folder

- **Given** the grid of a folder with a next folder
- **When** the user scrolls to the end
- **Then** a row below the last reads "End of ⟨folder⟩" with *Next folder: ⟨next folder⟩ ›*
  (BROWSE-003.4)

### GRID-001.41 – A video's tile shows its frame and its duration

- **Given** a folder with a video, one whose preview cannot be rendered, and a photo
- **When** the grid shows them
- **Then** the video's tile shows core's preview frame with a play mark and a duration badge
  (`0:07`, `1:02:03` from an hour) once the browser has read the file's metadata, the badge is
  absent while it has not or when it cannot; a video whose preview fails shows the tile's
  no-preview state with the play mark and its name, and stays selectable and decidable; no tile
  plays; a video is counted by the progress and by Mark done like any picture, and is never
  part of a series or hashed; a source's tile (Immich) is no Nextcloud file, so it reads no
  duration from WebDAV and keeps its own badges instead of the play mark

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M2.3 (#41) |
| 2026-12-06 | GRID-001.11: the combined set is cut at the cap too, not only each folder (#207) |
| 2026-11-11 | GRID-001.14: neutral toolbar count badges, primary only while pressed (UX review L7) |
| 2026-11-11 | GRID-001.15: at most six image loads, visible tiles first; sharp tier 1024 after the small one (owner, nc-test analysis) |
| 2026-11-12 | GRID-001.16: marks on one dark bottom shade, white stars in both themes (UX review H2) |
| 2026-11-13 | GRID-001.17: slim toolbar, *Review rejects* and *Compare series* in the ⋯ menu below 900 px (UX review M1) |
| 2026-11-13 | GRID-001.4: no badge on a complete pair, singles and *Keep RAW* keep theirs (UX review M3) |
| 2026-11-15 | GRID-001.17: *Review rejects* stays in the ⋯ menu from 900 px too (owner, DELETE-002.19) |
| 2026-12-04 | GRID-001.17: a tablet in portrait keeps *Review rejects* and *Compare series* in one toolbar row; they leave below 600 px (review 2026-12-02 D6) |
| 2026-12-08 | GRID-001.17: *Compare series* in the ⋯ menu carries the toolbar button's name, so it is found on a phone and a tablet (0.7.0 acceptance) |
| 2026-12-05 | GRID-001.27: the progress tooltip names the shown photos of a cut set (arch review H10a) |
| 2026-12-05 | GRID-001.18: the ⋯ menu aligns to its button's right edge (review 2026-12-02 D3) |
| 2026-11-13 | GRID-001.18: a separator between view options and actions in the ⋯ menu; an action closes it (UX review M7) |
| 2026-11-18 | GRID-001.19: an e2e check of the 44 px touch targets in the real app on iPad viewports |
| 2026-11-19 | ADR 0040: the lock on read-only tiles, *Write picks/rejects to XMP* with its count, *Clear picks/rejects* (.20–.22 gaps) |
| 2026-11-19 | M8 PR 6: the lock and *Clear picks/rejects* (.20, .22 implemented) |
| 2026-11-19 | M8 PR 7: *Write picks/rejects to XMP* with its count (.21 implemented) |
| 2026-11-21 | GRID-001.23: a failed preview shows a dimmed tile with a broken-image glyph and loads again on a tap (E8/U4, owner 2026-11-19) |
| 2026-11-21 | GRID-001.18: *Reduce series to the sharpest…* among the actions (SERIES-008) |
| 2026-11-26 | GRID-001.24: the focus stays when photos only leave the grid (PR 10c) |
| 2026-11-28 | GRID-001.18: *Move all…* in the *Files* group (MOVE-005) |
| 2026-11-30 | GRID-001.25: an e2e measure of the scroll at 2,000 photos (plan.md Image delivery budgets) |
| 2026-12-04 | A rejected photo is dimmed (.26; review 2026-12-02 U5) |
| 2026-12-04 | A pair's accessible name leaves its extensions out (.4; review 2026-12-02 U8) |
| 2026-12-05 | GRID-001.17: the toolbar folds *Review rejects* and *Compare series* into the ⋯ menu below 900 px, not 600 px, so a touch tablet in portrait keeps one row (#128) |
| 2026-12-06 | GRID-001.28 and .29: `JPG only` only where it tells something; the ⋯ menu without key hints on touch |
| 2026-12-06 | GRID-001.17: from 900 px the toolbar stays on one row with a filter active and *Resume* shown; the breadcrumb gives way |
| 2026-12-06 | GRID-001.30: the phone toolbar holds two rows and no overflow at 412 px, with an e2e measure (#201) |
| 2026-12-06 | GRID-001.31: visible tiles load ahead of hashing, measures and the warm-up (#213) |
| 2026-12-07 | GRID-001.32: a tile shows its place in a running trash run |
| 2026-12-07 | The toolbar's *Mark done* and *Reopen* of the open folder (FOLDERS-008.15 to .22, #224) |
| 2026-12-08 | GRID-001.17: two rows from 900 px and on a tablet, the folder row and the view row with the *Browse* \| *Cull* switch (ADR 0092, BROWSE-002.1) |
| 2026-12-08 | GRID-001.4, .28, .33: the file kind chip replaces the pair badge on every tile (owner sign-off of `docs/dev/mockup/file-kind/`, variant B) |
| 2026-12-08 | Owner-confirmed: no chip for a JPEG without a RAW counterpart in a folder set without any RAW; *Keep RAW* in the primary element colour |
| 2026-12-08 | GRID-001.31: the warm-up holds one of the background requests, so the tiles load after a deep jump on desktop |
| 2026-12-14 | GRID-001.31: the jump measure also runs on an iPad landscape and a 390 px phone, with and without the comparison (0.11.0 finding F5) |
| 2026-12-08 | GRID-001.34: the breadcrumb shows the folder's path, the middle parents shortening first (#259) |
| 2026-12-08 | GRID-001.30: two rows on a 390 px touch phone with *Mark done* shown; only the first row keeps the toggle's room (#259) |
| 2026-12-10 | GRID-001.37 to .40: the file marker's bubble with a legend, on every surface (owner sign-off of `docs/dev/mockup/file-kind/marker-tooltips.html`, variant B, 2026-12-09) |
| 2026-12-08 | Sections near the viewport and the next folder row of *Browse* (GRID-001.35–.36, ADR 0092) |
| 2026-12-08 | GRID-001.30: *Mark done* moves into the ⋯ menu on a phone (BROWSE-001.13, #273) |
| 2026-12-08 | GRID-001.30: the phone counter reads "4 of 24 decided", so the one-line view row keeps it on one line whatever the font (#292) |
| 2026-12-08 | GRID-001.35 implemented: a subtree over 20,000 photos lists its sections near the viewport (BROWSE-005) |
| 2026-12-08 | GRID-001.36 shipped (B3) |
| 2026-12-15 | The breadcrumb's name shows whole at 1280 to 1920 px; the search field gives way, narrow parents hide (GRID-001.34, 0.12.0 acceptance) |
| 2026-12-21 | A video's tile: frame, play mark, duration (.41, ADR 0125) |
| 2026-12-23 | GRID-001.31: a cull's hash or measure waiting behind the cull's own jobs holds no image request; the budget is also measured with two cores |
| 2026-12-24 | A tile shows its photo's edit and the *Edited* mark (EDIT-007, task T18) |
| 2026-12-25 | GRID-001.30: from 360 px, also while *Resume* is offered: its icon alone, and below 390 px without the mode label (honeycomb-717) |
| 2026-12-29 | GRID-001.32: the queue's badges in place of the spinner (ADR 0138) |

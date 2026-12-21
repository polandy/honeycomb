# FOLDERS-008 – *Mark done*, *Reopen* and *Cull new* in the list

- Status: implemented
- Area: folders
- Origin: ADR 0049 The done status, New photos (N1); `docs/dev/mockup/folders/index.html`,
  `docs/dev/mockup/folders/grid-done.html`, `docs/dev/mockup/folders/mark-done-row.html` (variant A,
  owner sign-off 2026-12-08)
- Depends on: FOLDERS-002, FOLDERS-006, FOLDERS-007, GRID-001, APP-001, STATS-001

## Purpose

The user marks a folder done where they see it, in the list, in the grid or on the *Cull finished*
card, without a dialog; a toast offers *Undo* for a while. A done folder with new photos offers to
cull just those.

## Behaviour

- **Where.** A rateable folder with photos that is not done offers *Mark done* in its ⋯ menu and in
  its row. With photos undecided the row's *Mark done* is a quiet (tertiary) button left of *Cull*,
  never filled (FOLDERS-007.24), and names the undecided photos in its accessible description; a
  complete one (photos, none undecided) shows it alone, in place of *Cull*, filled when the row
  holds the lead. The order is always *Mark done* · *Cull* · ⋯. A done rateable folder offers
  *Reopen* in its ⋯ menu only. A read-only folder, a done one and one without photos show no
  *Mark done* in the row: hidden, not disabled. A row with subfolders offers *Mark all done* the
  same way (FOLDERS-009.29).
- **Mark done** sends `PUT …/library/folders/{fileId}/done` with the row's photos (FOLDERS-006),
  closes the menu and, once the server answers, shows the row done with the answer's `done`. No
  dialog asks first. A toast says *Marked ⟨folder⟩ done*, or *Marked ⟨folder⟩ done with n photos
  undecided*, with *Undo* for 8 s; *Undo* sends `DELETE …/done` and shows the row open again.
  While the write runs the row's *Mark done* is busy (spinner, *Marking…*, `aria-busy`), *Cull*
  stays usable, and a second *Mark done* of that folder sends nothing.
- **Reopen** sends `DELETE …/done`, closes the menu, shows the row open and says *Reopened
  ⟨folder⟩* in a toast without *Undo*. No dialog asks first.
- **Focus.** After *Mark done*, *Reopen* and *Undo* the focus is on the row's *More for ⟨name⟩*
  when the list still shows the row, else on the list.
- **A failed write** leaves the row as it was and shows an error toast: *Could not mark ⟨folder⟩
  done.* or *Could not reopen ⟨folder⟩.*; the server's text is only logged.
- **Mark all done and Reopen all.** A row with subfolders offers both in its ⋯ menu (FOLDERS-009);
  *Reopen all* is disabled when no rateable folder below is done. *Undo* after *Mark all done*
  reopens the folders just marked; *Undo* after *Reopen all* marks the folders again, each with the
  photos of its earlier status, so *n new* stays. A failed *Undo* leaves the rows as they are and
  shows the error toast of its write. More than 500 folders go in calls of 500 each.
- **New photos.** A done folder with *n new* > 0 shows the badge *n new* (n: photos now − photos at
  *Mark done*) and *Cull new* in its row; *Cull new* opens the folder as *Cull* does, with the flag
  filter set to *Unflagged* only.
- **At a folder's end.** The loupe's end card and the grid's end row offer the grid's *Mark done*
  and *Reopen* with the same write, toast and *Undo*, plus *Mark done and open next*
  (BROWSE-003.9 to .14).
- **Not in Browse.** While the page shows Browse, only viewing the photos, none of these offers
  shows: no *Mark done* in the grid's toolbar, banner or More menu, no *Mark done*, *Mark done and
  open next ›* or *Reopen* on the end card or the end row, and Alt+Shift+Down does nothing; the
  end card and row still offer *Next folder ›* and *Previous folder ‹*. Cull keeps all of them
  unchanged. The list's own *Mark done* is not part of the page and stays (FOLDERS-008.35).
- **Cull finished.** The card offers *Mark folder done* when the open folder set is exactly one
  folder without subfolders, that folder is a row of the list (below a library root), rateable and
  not done. It marks the folder as *Mark done* does, closes the card, shows the toast and, for a
  cull opened from *Folders*, shows the list again. Where the open folder holds RAWs to remove and
  the originals are not protected, the card first asks what to do with them: a **RAW section**
  under the numbers with the count and size of the RAWs, what stays (pairs marked *Keep RAW*, RAW
  only photos), the rejected photos still present with *Delete rejected…* (the reject review), three
  radios without a preset, *Remove RAWs*, *Keep all RAWs* and *Decide later*, and *Review
  photos…*, which opens the summary of DELETE-003 and returns to the card. The primary button is
  disabled until a radio is chosen and reads *Mark done and remove RAWs*, *Mark done and keep RAWs*
  or *Mark folder done* after the choice. The counts come from the open cull (the removable pairs
  of its folder set), not from a request. With protected originals the section is one line,
  *Originals are protected: RAWs stay.*, and the button needs no choice.
- **In the grid.** The grid of a folder set that is exactly one folder without subfolders, whose
  folder is a rateable row of the list, not cut by the picture cap (GRID-001.11) and with photos,
  offers *Mark done* in the toolbar right of the cull progress, or *Reopen* once the folder is done.
  No other folder set offers either. While photos are undecided *Mark done* is a quiet button whose
  tooltip names how many; it still marks, and the toast says *Marked ⟨folder⟩ done with n photos undecided*.
  With every photo decided it is a primary button in Nextcloud's primary colour, and a banner
  under the toolbar says *All n photos decided*, n being the cull's progress total, and asks
  *Mark this folder done?* with *Not yet* and *Mark done*; *Not yet* hides the banner until a
  folder set is opened again. *Mark done* sends `PUT …/done` with the photos of
  the cull, keeps the grid and shows the toast with *Undo* for 8 s, as in the list. A done folder
  shows the badge *Done · ⟨date⟩* next to its name, *Reopen* (no dialog, a toast without *Undo*)
  and a band with its done line (FOLDERS-006.14), how many photos stay undecided and the next
  folder of the *Suggested* order (FOLDERS-002) with *Open next folder*, which culls that folder
  as *Cull* in the list does. A failed write leaves the grid as it was and shows the error toast of
  the list. On a phone the button is 44 px high in the progress row, the banner is a card at the
  bottom with 48 px buttons and the band is a card with a 44 px *Open next folder*.
- **Browse (ADR 0092).** *Mark done* and *Reopen* stand at the right of the cull page's second
  toolbar row in both views for a folder without subfolders; on a phone they are in the ⋯ menu.

## Acceptance criteria

### FOLDERS-008.1 – Mark done in the row of a complete folder

- **Given** a rateable complete folder with 412 photos that is not done
- **When** the user presses *Mark done* in its row
- **Then** `PUT …/done` carries `{"photos": 412}`, no dialog opens, the row shows the done line of
  the answer and a toast says *Marked ⟨folder⟩ done* with *Undo*

### FOLDERS-008.2 – Mark done in the row while photos are undecided

- **Given** a rateable open folder with 412 photos, 98 of them undecided
- **When** its row shows and the user presses *Mark done* there, or in *More for ⟨name⟩*
- **Then** the row shows a quiet *Mark done* left of *Cull* and ⋯, never filled; the press closes
  any menu, `PUT …/done` carries `{"photos": 412}` and a toast says *Marked ⟨folder⟩ done with 98
  photos undecided* with *Undo*

### FOLDERS-008.3 – Undo within 8 s

- **Given** the toast after *Mark done*
- **When** the user presses *Undo* before 8 s have passed
- **Then** `DELETE …/done` is sent, the row is open again and the focus is on its *More for
  ⟨name⟩*; without *Undo* the toast goes after 8 s

### FOLDERS-008.4 – Reopen in the menu

- **Given** a rateable done folder
- **When** the user opens its menu and presses *Reopen*
- **Then** `DELETE …/done` is sent without a dialog, the row is open and a toast says *Reopened
  ⟨folder⟩* without *Undo*

### FOLDERS-008.5 – Read-only folders offer neither

- **Given** a read-only folder, open or done
- **When** its row and its menu show
- **Then** neither *Mark done* nor *Reopen* is offered

### FOLDERS-008.6 – A failed write

- **Given** a server that refuses the `PUT` or the `DELETE`
- **When** the user marks the folder done, reopens it or presses *Undo*
- **Then** the row stays as it was and an error toast says *Could not mark ⟨folder⟩ done.* or
  *Could not reopen ⟨folder⟩.*, never the server's text

### FOLDERS-008.7 – Cull new

- **Given** a done folder marked with 400 photos that now has 412
- **When** the list shows it and the user presses *Cull new*
- **Then** the row shows *12 new* and *Cull new*, and the folder opens in the grid with the flag
  filter *Unflagged* only

### FOLDERS-008.8 – Mark folder done on the Cull finished card

- **Given** *Cull finished* for the folder set `{paths: [path], subfolders: false}` of a rateable
  row that is not done
- **When** the user presses *Mark folder done*
- **Then** the folder is marked with the row's photos, the card closes and the toast shows

### FOLDERS-008.9 – No Mark folder done elsewhere

- **Given** *Cull finished* for two folders, for a folder with subfolders, for a folder outside the
  library roots, for a read-only folder or for a done one
- **When** the card shows
- **Then** it offers no *Mark folder done*

### FOLDERS-008.10 – The menu on a phone

- **Given** a phone, light and dark
- **When** a row's menu is open
- **Then** it is a bottom sheet, axe finds no serious fault and every control is at least 44 px

### FOLDERS-008.11 – Undo of Reopen all

- **Given** three done folders below a row, marked with 400, 20 and 7 photos
- **When** the user presses *Reopen all* in the row's menu and *Undo* in its toast
- **Then** one `PUT /library/done` carries the three with 400, 20 and 7 photos, and the rows are
  done again

### FOLDERS-008.12 – A failed Undo of a batch

- **Given** a server that refuses the write of *Undo* after *Mark all done* or *Reopen all*
- **When** the user presses *Undo*
- **Then** the rows stay as they are and the error toast *Could not reopen the folders.* or *Could
  not mark the folders done.* shows

### FOLDERS-008.13 – The menu of a row with subfolders

- **Given** a row with subfolders whose rateable folders are all open, and one with a done folder
- **When** the user opens their ⋯ menus
- **Then** both offer *Mark all done*; *Reopen all* is disabled in the first and enabled in the
  second

### FOLDERS-008.14 – No mark-done while the set is cut

- **Given** a folder of more than 20,000 pictures, culled from the list, the cap cutting it (GRID-001.11)
- **When** every shown picture is decided and the card shows
- **Then** it offers no *Mark folder done*, as the pictures not shown are not decided

### FOLDERS-008.15 – Mark done in the grid while photos are undecided

- **Given** the grid of a rateable folder with 412 photos, 98 of them undecided
- **When** the user presses *Mark done* in the toolbar
- **Then** `PUT …/done` carries `{"photos": 412}`, the grid stays and a toast says *Marked ⟨folder⟩
  done with 98 photos undecided* with *Undo*; before, the button was quiet and its tooltip named
  the 98

### FOLDERS-008.16 – The banner once every photo is decided

- **Given** the grid of a rateable folder that is not done, with one photo undecided
- **When** the user decides it
- **Then** *Mark done* turns primary and a banner says *All 412 photos decided* with *Not yet* and
  *Mark done*; *Not yet* hides the banner until a folder set opens again

### FOLDERS-008.17 – A done folder in the grid

- **Given** the grid of a folder just marked done
- **When** the toast shows
- **Then** the grid stays, the badge *Done · ⟨date⟩* stands next to the folder's name, the toolbar
  offers *Reopen* and a band shows the done line and the next *Suggested* folder with *Open next
  folder*; *Undo* removes badge and band again

### FOLDERS-008.18 – Reopen in the grid

- **Given** the grid of a done folder
- **When** the user presses *Reopen*
- **Then** `DELETE …/done` is sent without a dialog, badge and band go, and a toast says *Reopened
  ⟨folder⟩* without *Undo*

### FOLDERS-008.19 – No Mark done in the grid elsewhere

- **Given** the grid of two folders, of a folder with subfolders, of a folder outside the library
  roots, of a read-only folder, of a folder without photos, or of a folder cut by the picture cap
- **When** the toolbar shows
- **Then** it offers neither *Mark done* nor *Reopen*, and no banner shows
  (the end card and end row of one folder with its subfolders still offer *Mark done*, BROWSE-003.16)

### FOLDERS-008.20 – A failed write in the grid

- **Given** a server that refuses the `PUT` or the `DELETE`
- **When** the user presses *Mark done* or *Reopen* in the grid
- **Then** the toolbar, badge and band stay as they were and the error toast of FOLDERS-008.6 shows

### FOLDERS-008.21 – Open next folder

- **Given** a done folder in the grid, whose next folder that is not done, in tree order
  (BROWSE-003.27), is *Skitag* with 19 undecided photos
- **When** the band shows and the user presses *Open next folder*
- **Then** the band reads *Next open folder*, names *Skitag · 19 undecided* and the grid opens
  *Skitag*; without such a folder the band names none and offers no *Open next folder*

### FOLDERS-008.22 – The grid's done controls on a phone

- **Given** a phone of 390 px, light and dark
- **When** the toolbar offers *Mark done*, the banner shows, and the band shows
- **Then** *Mark done* and *Reopen* are at least 44 px high, the banner is a card at the bottom
  whose buttons are at least 48 px high, *Open next folder* is at least 44 px and axe finds no
  serious fault

### FOLDERS-008.23 – The row's Mark done while the write runs

- **Given** a server that has not answered the `PUT` yet
- **When** the user has pressed *Mark done* in a row
- **Then** the button shows *Marking…* with a spinner and `aria-busy`, stays focusable, a second
  press sends nothing, and *Cull* still works; the answer or the error toast ends it

### FOLDERS-008.24 – No Mark done in a row with nothing to mark

- **Given** a read-only folder, a done folder and a folder without photos
- **When** their rows show
- **Then** none shows *Mark done*, not even disabled

### FOLDERS-008.25 – Mark done in both views (gap)

- **Given** a folder without subfolders open in *Browse*
- **When** the user presses *Mark done* in the second toolbar row
- **Then** the folder is done as from the list, and on a 390 px phone the same entry is in the ⋯ menu

### FOLDERS-008.26 – The card's RAW section counts what the removal takes

- **Given** *Cull finished* of a rateable open folder of 3 pairs, one marked *Keep RAW*, one RAW-only
  photo and 2 rejected pairs, the originals not protected
- **When** the card shows
- **Then** a section says *2 RAWs · ⟨size⟩* with *1 Keep RAW and 1 RAW only stay*, *2 rejected photos
  still present* with *Delete rejected…*, and three radios in the order *Remove RAWs*, *Keep all
  RAWs*, *Decide later*, none chosen

### FOLDERS-008.27 – The primary button waits for a choice

- **Given** the RAW section is shown
- **When** no radio is chosen, and when one is
- **Then** the primary button is disabled and sends nothing while none is chosen; afterwards it reads
  *Mark done and remove RAWs*, *Mark done and keep RAWs* or *Mark folder done* for *Decide later* and
  marks the folder done with that choice

### FOLDERS-008.28 – Remove: mark done and queue the run

- **Given** the user chose *Remove RAWs* on the card
- **When** the folder is marked done (toast with *Undo* as in .8)
- **Then** the RAW of every pair of the folder set that is neither marked *Keep RAW* nor rejected, with
  its own sidecars, is appended to the background delete job (DELETE-005, DELETE-006.11), the pending
  decisions written and the JPEGs checked afresh first; photos that changed meanwhile keep their RAW
  and a toast counts them; the JPEGs, the decisions and every other file stay

### FOLDERS-008.29 – Keep: mark done with the RAWs kept

- **Given** the user chose *Keep all RAWs*
- **When** the folder is marked done
- **Then** the done mark keeps its RAWs (FOLDERS-006.21, DELETE-006.10) and the folder is not under
  *RAWs to decide*; a failed keep leaves the folder under *RAWs to decide* and says so in a toast

### FOLDERS-008.30 – Decide later marks as before

- **Given** the user chose *Decide later*
- **When** the folder is marked done
- **Then** nothing else is sent and the folder shows under *RAWs to decide* (FOLDERS-007.34)

### FOLDERS-008.31 – No section without a RAW to remove

- **Given** a JPEG-only folder, a folder whose pairs are all marked *Keep RAW*, a RAW-only folder, or
  a card where *Mark folder done* is not offered
- **When** the card shows
- **Then** it has no RAW section and no lock line; *Mark folder done* marks as before, without a choice

### FOLDERS-008.32 – Protected originals

- **Given** protected originals and a folder with removable RAWs
- **When** the card shows
- **Then** one line says *Originals are protected: RAWs stay.*, there are no radios and *Mark folder
  done* is enabled and queues nothing

### FOLDERS-008.33 – Review photos returns to the card

- **Given** the RAW section is shown
- **When** the user presses *Review photos…*, looks and closes the summary
- **Then** the summary of DELETE-003 shows the pairs that lose their RAW (it counts as the summary,
  so the run needs none of its own), and the card is shown again, with counts that follow what the
  summary changed

### FOLDERS-008.34 – A picture marked Keep RAW never loses its RAW

- **Given** *Remove RAWs* chosen on the card, from the per-folder summary or the bulk run
- **When** the selection is made, listed and run
- **Then** the client selection excludes every pair marked *Keep RAW*, the server listing excludes it,
  and the server checks *Keep RAW* on each file right before it moves it to the trash bin
  (DELETE-003.11, ADR 0115): a *Keep RAW* set after the listing or the review, by this or another
  session, still wins and the photo is skipped and reported as kept

### FOLDERS-008.35 – No Mark done while only viewing

- **Given** an open folder that is not done, on a phone and on a desktop or tablet
- **When** the page shows Browse
- **Then** the grid, its end row and the loupe's end card offer no *Mark done*, *Mark done and open
  next ›* or *Reopen*, Alt+Shift+Down sends nothing, and the end card still offers *Next folder ›*;
  after the switch to Cull all of them are offered again

## Out of scope

The done endpoints: FOLDERS-006. The list, its filters and texts: FOLDERS-002, FOLDERS-003,
FOLDERS-007. The toast's timing, close button and swipe: APP-001.

## History

| Date | Change |
|---|---|
| 2026-12-21 | No *Mark done* offer in Browse (FOLDERS-008.35, honeycomb-597) |
| 2026-12-17 | The card asks about the RAWs before a folder counts as done (FOLDERS-008.26 to .34, honeycomb-504) |
| 2026-12-08 | The grid's banner counts the cull's progress total; the primary button takes Nextcloud's colour (#664) |
| 2026-12-08 | A quiet *Mark done* left of *Cull* in every open row, busy while it writes, the toast names the folder and the undecided photos (FOLDERS-008.1, .2, .15, .23, .24) |
| 2026-12-07 | *Mark done* and *Reopen* in the grid, its banner, badge and band (FOLDERS-008.15 to .22, #224) |
| 2026-12-05 | FOLDERS-008.14: no *Mark folder done* for a cut folder set (arch review H10a) |
| 2026-11-25 | *Mark all done*, *Reopen all* and their *Undo* (FOLDERS-008.11 to .13, ADR 0060, PR 4) |
| 2026-11-22 | Written with M12 PR 6 |
| 2026-12-08 | *Mark done* in both views of the cull page (FOLDERS-008.25, ADR 0092) |
| 2026-12-08 | The end card and the end row offer the grid's *Mark done* and *Reopen* (BROWSE-003.9 to .14, honeycomb-301) |

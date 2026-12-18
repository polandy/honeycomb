# FOLDERS-007 – The *Folders* screen and the library setup

- Status: accepted
- Area: folders
- Origin: ADR 0049 Library roots, Navigation (V1), `docs/dev/mockup/folders/index.html`
- Depends on: FOLDERS-002, FOLDERS-003, FOLDERS-004, FOLDERS-005, DECISIONS-002, LISTING-003

## Purpose

*Folders* is the start screen of the Nextcloud source: it lists the folders below the library
roots worth culling and the library's progress, and opens a folder's cull and returns to the list.

## Behaviour

- **Start.** Once the settings are read, the app shows *Folders*; the folder picker does not open
  by itself. While the user has no library root, *Folders* shows the library setup instead of the
  list. A stored *I only use Immich* with a working connection opens Immich instead
  (IMMICH-001.23).
- **Library setup** (*Where is your library?*): the sentence of the folder picker (decisions save
  as you go and can be undone; deleting only moves files to the trash bin; decisions go to XMP
  sidecars next to the photos), an example path and a link to *Your files and privacy*; a folder
  tree that chooses one folder, *Add as root*, the chosen roots each with *Remove*, and *Show
  folders*, disabled without a root. A root is added only when FOLDERS-004 accepts it and `GET
  /library/folders` accepts it as `root` (the home storage, FOLDERS-005); a refusal is said in a
  line of its own. *Show folders* saves the roots as the setting `libraryRoots` and shows the
  list.
- **The list's data.** For each root the screen reads every page of `GET /library/folders`. While
  a root answers `scanning`, it calls `POST /library/scan` for that root until every folder is
  fresh or a call brings no progress, shows *Updating n folders* (n: the folders not yet fresh)
  with a bar of the fresh share, and then reads the root's pages again. A failed read says *Could
  not load the folders.* with *Try again*; a failed scan keeps the rows and says so in an error
  toast.
- **The title row:** the shown level's name, at the start level the chosen root's name or
  *Library*, and the folders the list shows with their
  total size, `8 folders · 29.4 GB` (FOLDERS-002.13, FOLDERS-003.6).
- **The progress card:** the headline share with its bar, the folders done, done this month and
  the decided share; with the *Library* level and several roots, one bar per root.
- **Chips and sort.** The levels of FOLDERS-009 choose the root of the list and the progress. The
  filter chips *All*, *Suggested* and *New photos* carry their counts; the *Sort* menu offers the
  sorts of FOLDERS-002, and a direction button beside it shows and flips the direction (*A–Z*,
  *Largest*, *Least done* …; disabled for a sort without one). From 720 px a header row above the
  rows has *Name*, *Progress* and *Size* as buttons: the active one flips the direction, another
  one chooses its sort with the default direction, and `aria-sort` says the state. Narrower
  screens have no header row. The sort, its direction and the header row apply to the flat filters
  *Suggested* and *New photos*; the size column and the title row totals show on every filter.
  Year and root headings as FOLDERS-002; *All* lists a level (FOLDERS-009).
- **RAWs to decide.** A fourth chip *RAWs to decide N* counts the done, rateable folders with a RAW
  to remove whose RAWs are not kept (FOLDERS-005.29); it is hidden at 0 and while the admin
  protects the originals, and once it keeps no folder any more the list falls back to *All*. Under
  it each row shows a badge *RAW n · size* and, where its files may be deleted, a *RAWs…* button
  that opens the folder's review (DELETE-006.2); the card adds the line *N RAWs · size in n
  folders* with *Remove RAWs…* (DELETE-006.1). *Hide done* is off and locked under it.
- **A row's cover:** left of the name, the folder's `previews` (FOLDERS-005) as thumbnails, one
  square for one, a large and a small one side by side for two, a large one and two stacked for
  three, each the small preview tier loaded lazily; a done folder keeps a check mark over the
  cover. A folder without previews, or whose previews all fail to load, shows the folder icon (the
  check icon when done) instead.
- **Size column:** every row shows its size, bold and right-aligned, over a thin bar of its share
  of the largest row the list shows (FOLDERS-002.13); on a phone the size stands beside the name.
- **A row:** the folder's name and its parent path, its photos and undecided photos on one line
  below them, a bar split into picked, undecided and rejected, which a legend above the rows names,
  and one state line: the reason (FOLDERS-001), *Complete ·
  not marked done*, the done line with the badge *n new*, or *Read-only* before the reason. An open
  rateable folder with undecided photos offers *Cull*; every row has *More for ⟨name⟩*, a dialog
  (a bottom sheet on a phone) with *Cull* as its button and its entries in groups: **Cull** (*Cull
  with subfolders*, *Mark done* or *Reopen*), **Look** (*Browse*, *Open in Files*), **Organise**
  (*Move folder…* (MOVE-005.12) and the entry the selection-folders module adds, SELFOLDERS-001.13),
  a separator, then *Delete n rejected…* (DELETE-005.2) and *Delete folder…* (DELETE-007) in red
  text. Each group has a small heading. *Cull*, *Cull with subfolders* and *Move folder…* are
  disabled for a read-only folder; a disabled entry keeps its focus (`aria-disabled`) and shows its
  reason on a line below it ("Read-only folder"). The menu of a row with subfolders has the same
  groups: **Cull** (*Mark all done*, *Reopen all*, disabled with "No folder here is marked done"
  while none is), **Look** (*Open in Files*), **Organise** (the selection-folders entry), the
  separator and *Delete folder…*.
- **Cull and Back.** *Cull* opens the folder set `{paths: [path], subfolders: false}`, *Cull with
  subfolders* the same with subfolders, at its stored resume position as *Recent* does
  (DECISIONS-002.8), else at its start. The grid's toolbar then shows *Back to folders* in place of
  *Change folders*; it shows the list again with its level, filter, sort and scroll as they were and
  reads the rows again. A cull opened from the folder picker or *Recent* shows the house icon
  *Home*, which shows *Folders*; the folder set's name beside it keeps *Change folders*.
- **Navigation.** The navigation lists *Folders* first (the list, from any screen of the Nextcloud
  source), then *Browse* (BROWSE-004) and the action *Folder* (the folder picker, drawn with a
  border), and the pages; *Recent* stays (ADR 0092).
- **Browse.** A row's ⋯ menu also offers *Browse*, which opens the folder in the *Browse* view
  (BROWSE-001). `/` on *Folders* opens *Browse* with the search field focused (KEYS-001).
- **Continue.** At its start level *Folders* shows a card *Continue* for the most recent stored
  position that still has undecided photos: the folder set's name, its progress and *Continue*,
  which opens the folder set and the loupe at its first undecided photo (FOLDERS-007.26).
- **Main button.** Only one row of the list has a filled button: the folder visited last, else the
  first with an action; the other buttons are outlined. A click anywhere on an open row culls it,
  a done row with new photos culls the new ones, except where the row opens a level.

## Acceptance criteria

### FOLDERS-007.1 – Folders is the start screen

- **Given** a user with library roots
- **When** the app page opens
- **Then** it shows *Folders* with the rows of every root, and the folder picker stays closed

### FOLDERS-007.2 – The first run shows the library setup

- **Given** a user without a library root
- **When** the app page opens
- **Then** it shows *Where is your library?* with the sentence about undo, the trash bin and
  sidecars, an example path, a link to *Your files and privacy*, and the folder tree with *Show
  folders* disabled; the list is not read

### FOLDERS-007.3 – Adding and removing roots

- **Given** the library setup
- **When** the user chooses a folder and presses *Add as root*, then *Remove* on it
- **Then** the root is listed with *Remove* and *Show folders* is enabled; after *Remove* it is gone
  and *Show folders* is disabled again

### FOLDERS-007.4 – A refused root

- **Given** the root `/Photos` in the setup
- **When** `/Photos/2019` is added, or a folder the server refuses as `root` (a share)
- **Then** it is not added and a line says why: inside `/Photos`, or not on the user's own storage

### FOLDERS-007.5 – Show folders saves the roots

- **Given** the setup with two roots
- **When** the user presses *Show folders*
- **Then** the setting `libraryRoots` holds both in their order and the list of both is read

### FOLDERS-007.6 – Every page is read

- **Given** a root whose folders come in two pages
- **When** the list is read
- **Then** the second page is asked with `cursor` set to the first page's `nextCursor`, and the rows
  of both show

### FOLDERS-007.7 – Updating folders

- **Given** a root answering `scanning {done: 7, total: 12}`
- **When** the list is read
- **Then** *Updating 5 folders* shows over the rows, `POST /library/scan` runs until `done` reaches
  `total`, the root's pages are read again and the strip goes; a scan that brings no progress
  ends it too

### FOLDERS-007.8 – A failed read or scan

- **Given** a read of the list that fails, or a scan that fails
- **When** the list is read
- **Then** the read says *Could not load the folders.* with *Try again*, which reads again; the
  failed scan keeps the rows, ends the strip and shows a notice *Could not update the folders.* with
  *Try again* in the screen, never a toast that outlives the list (FOLDERS-007.25)

### FOLDERS-007.9 – The progress card

- **Given** rows below two roots
- **When** the *Library* level shows, then a root's level
- **Then** the page's title row (APP-001.22) shows *Library* with the listed folders and their
  size, and the card one bar per root; for the root its own title, numbers and no root bars

### FOLDERS-007.10 – Filter chips and sort

- **Given** rows below two roots
- **When** a filter chip *Suggested* or *New photos* and a sort are chosen at the *Library* level
- **Then** the list shows the rows FOLDERS-002 keeps, in its order and headings, and each filter
  chip shows its count; there are no root chips

### FOLDERS-007.11 – The row states

- **Given** an open folder with undecided photos, a complete one, a done one with new photos and a
  read-only one
- **When** the list shows them
- **Then** the first shows its reason and *Cull*, the second *Complete · not marked done*, the third
  `Done ⟨date⟩ · by ⟨user⟩` and *n new*, the fourth *Read-only*; only the first offers *Cull* in
  the row

### FOLDERS-007.12 – The row's menu

- **Given** a row
- **When** *More for ⟨name⟩* is pressed
- **Then** a dialog named after the folder offers *Cull* and its entries in the order *Cull with
  subfolders*, *Mark done*, *Browse*, *Open in Files*, *Move folder…*, the selection-folders entry,
  a separator, *Delete n rejected…*, *Delete folder…* (red), under the headings *Cull*, *Look*,
  *Organise*, and closes by *Cancel*; on a phone it is a bottom sheet; for a read-only folder both
  *Cull* entries and *Move folder…* are disabled, keep their focus and show "Read-only folder";
  on a coarse pointer every entry is at least 44 px high, and a 120-character folder name
  scrolls nothing sideways

### FOLDERS-007.13 – Cull opens at the resume position

- **Given** a folder whose folder set has a stored resume position, and one without
- **When** *Cull* is pressed on each
- **Then** the first opens in the loupe at its position as from *Recent*, the second opens the grid
  of `{paths: [path], subfolders: false}`

### FOLDERS-007.14 – Back to the list

- **Given** a cull opened from *Folders* with a filter, a sort and the list scrolled
- **When** *Back to folders* is pressed
- **Then** *Folders* shows with the same level, filter, sort and scroll and its rows read again

### FOLDERS-007.15 – Home elsewhere

- **Given** a cull opened from the folder picker or *Recent*
- **When** the grid's toolbar shows
- **Then** it offers the house icon *Home*, not *Back to folders*, and the folder set's name still
  opens the folder picker as *Change folders*
- **When** *Home* is pressed
- **Then** *Folders* shows and the folder picker stays closed

### FOLDERS-007.16 – The navigation

- **Given** the Nextcloud source
- **When** the navigation shows
- **Then** *Folders* is its first entry, *Browse* the second, *Folder* opens the folder picker
  and *Recent* lists the folder sets; *Folders* shows the list from the grid

### FOLDERS-007.17 – Accessible and touch-sized

- **Given** the setup, the list and the row's menu, light and dark, on an iPad
- **When** they are scanned and measured
- **Then** axe finds no serious fault and every control is at least 44 px on a coarse pointer

### FOLDERS-007.18 – The row's cover

- **Given** rows with three previews, one, none, and one whose previews fail to load
- **When** the list shows them
- **Then** the first shows three lazily loaded thumbnails of the small tier, the second one, the
  third and fourth the folder icon; no cover image has a text alternative (the row's name is the
  label)

### FOLDERS-007.19 – A row's layout

- **Given** rows with *Cull*, with *Mark done* and without a primary action, on a phone, a tablet
  and a desktop, light and dark
- **When** the list shows them
- **Then** the counts stand on one line below the name, the actions beside *More* share their
  right edge (a quiet *Mark done* left of *Cull* aside), *More* stands at the same x in every row,
  and *Complete · not marked done* is plain text, not a badge, as *Mark done* beside it carries
  the emphasis

### FOLDERS-007.20 – The bar's legend

- **Given** the list with rows
- **When** it shows them
- **Then** a legend above the rows names the bar's colours *Picked*, *Undecided* and *Rejected*,
  each swatch in its part's colour

### FOLDERS-007.21 – The title row stays

- **Given** a level on a phone, a tablet and a desktop
- **When** the list scrolls
- **Then** the sticky header (FOLDERS-009.25) stays at the top above the content, and the
  navigation toggle never covers *Up* or a visible crumb of the breadcrumb

### FOLDERS-007.23 – Folders without photos

- **Given** a level with folders that hold no photos
- **When** the list shows
- **Then** they get no card, and a note below the list says "2 folders without photos" (singular
  for one); the title row counts only the listed folders; no note without such folders

### FOLDERS-007.24 – One main button, the whole card clickable

- **Given** open folders of which one was visited last, and one without a main action
- **When** the list shows them and the user clicks an open card beside its buttons, *More* or
  *Mark done*
- **Then** only the last visited folder's *Cull* is filled, the others are outlined, with none
  visited the first folder with an action; the click culls that folder once, *More* only opens its
  menu, and a card without a cull (complete, read-only, done without new photos) does nothing

### FOLDERS-007.22 – Colours that stand out

- **Given** the list, light and dark
- **When** it shows a row's bar and a done row's cover
- **Then** each part of the bar has at least 3:1 contrast against the row, and the done mark's
  check at least 3:1 against the mark

### FOLDERS-007.25 – No failure that reads like an empty list

- **Given** a read of the list that is loading or failed, or a scan that still runs
- **When** the screen shows
- **Then** the progress card shows dashes instead of counters while the read loads or failed and
  *Counting…* while the scan runs (not the quiet read after a delete, DELETE-005.43), so totals
  never change under the eye; the title row's totals and the filter chips' counts show dashes or
  *Counting…* alike, the title row's *Cull this folder* is disabled until the read is ready, and a
  failed read shows *Try again* as the filled button

### FOLDERS-007.26 – The Continue card

- **Given** *Folders* at its start level and a stored position whose folder set has undecided photos
  (`decided` below `total`, counted as *Recent* counts them, DECISIONS-002.24), and one with none,
  and no position
- **When** the screen shows
- **Then** a card *Continue* above the progress names the folder set of the most recent position
  and its progress ("12 of 40 photos decided") and has one filled button *Continue*; with no
  position, or when everything is decided, there is no card, and below the start level there is none
- **When** *Continue* is pressed
- **Then** the folder set opens in the grid as from the list, *Back to folders* shows, and the
  loupe opens at the first undecided photo of the view

## Out of scope

*Mark done*, *Reopen*, *Cull new* and the toast with *Undo*: FOLDERS-008. The roots in *Settings* and
the statistics headline: M12 PR 7. Filters, sorts and texts: FOLDERS-002, FOLDERS-003.

### FOLDERS-007.27 – The root picker is easy to read

- **Given** the setup's folder tree on a phone, with folders that hold sidecars, pictures and none
- **When** it lists them
- **Then** it shows no orphaned sidecar note; a folder known to hold no photos shows "no photos"
  where its count would stand; the folder name wraps over lines and the count drops below it,
  so the name is never cut to a few letters

### FOLDERS-007.28 – The new root comes into view

- **Given** the setup on a phone, whose tree fills the screen
- **When** the user presses *Add as root* and the root is added
- **Then** the page scrolls so that the new root in the list and *Show folders* are in view; a
  refused folder or a *Remove* does not scroll

### FOLDERS-007.29 – The privacy link has a chevron

- **Given** the setup
- **When** it shows *Your files and privacy*
- **Then** the link ends in a chevron, so it reads as one that leads on

### FOLDERS-007.30 – A large library stays responsive

- **Given** *Folders* on a library of thousands of folders
- **When** the filter *All* or *Suggested* is chosen, or the sort or the level changes
- **Then** the first 40 rows show at once and more rows are added 40 at a time while the end of
  the shown rows comes within one screen of the view, so the page answers input meanwhile; every
  folder is reached by scrolling, the filter counts and the section counts stay those of every
  row, and a list of 40 rows or fewer shows whole

### FOLDERS-007.31 – Sort, direction and size column

- **Given** the list with *Suggested* at 1280 px and at 390 px
- **When** the sort changes to *Size*, *Name* and *Progress* and the direction flips, by the menu and
  its button and, at 1280 px, by the header row
- **Then** the rows reorder as FOLDERS-002.11 says, the header button of the active sort has
  `aria-sort` ascending or descending and the others none, every row shows its size and size bar,
  the title row shows the folders and their size, and at 390 px there is no header row and no
  horizontal scroll

### FOLDERS-007.32 – A row opens its folder in Browse

- **Given** the row `2026-10-12 Dolomites`
- **When** the user chooses *Browse* in its ⋯ menu
- **Then** the cull page opens that folder in the *Browse* view with every photo shown

### FOLDERS-007.33 – `/` on Folders opens the search

- **Given** *Folders* shown
- **When** the user presses `/`
- **Then** *Browse* opens with the search field focused

### FOLDERS-007.34 – *RAWs to decide* keeps the done folders with RAWs to remove

- **Given** a done folder with 2 RAWs to remove, a done folder whose RAWs are kept and a folder
  that is not done
- **When** *Folders* shows, the user chooses *RAWs to decide*, and later the last RAW goes
- **Then** the chip reads *RAWs to decide 1* and lists the first folder only; when no folder is
  left it is hidden and the list shows *All*; with `protect_originals` on, or without a folder to
  decide, there is no chip

### FOLDERS-007.35 – A row under *RAWs to decide* shows its RAWs and *RAWs…*

- **Given** a done folder with 334 RAWs to remove of 8 GB
- **When** it is listed under *RAWs to decide*
- **Then** its row shows the badge `RAW 334 · 8 GB` and a *RAWs…* button labelled `RAWs of
  <folder>…`, which opens its review; a row whose files may not be deleted has no button, and
  under every other filter neither shows

## History

| Date | Change |
|---|---|
| 2026-11-22 | Written with M12 PR 5 |
| 2026-11-22 | The row's menu and actions for the done status moved to FOLDERS-008 |
| 2026-11-25 | The row's cover of preview thumbnails (FOLDERS-007.18) |
| 2026-11-25 | The root chips gave way to the levels of FOLDERS-009; *All* lists a level |
| 2026-11-25 | The chip counts follow FOLDERS-009.23 |
| 2026-11-25 | Owner's phone review: aligned row actions, counts on one line, the bar's legend, a title row that stays, colours that stand out (FOLDERS-007.19–.22) |
| 2026-11-29 | *Move folder…* in the row's menu (MOVE-005.12) |
| 2026-11-30 | The grid toolbar's house icon is *Home* and shows *Folders* (FOLDERS-007.15) |
| 2026-12-05 | *Library* and *Open folders…* in the navigation, one filled main button, the whole card culls (.16, .24; review 2026-12-02 D2, U3) |
| 2026-12-03 | The note of folders without photos (FOLDERS-007.23, review 2026-12-02 U2) |
| 2026-12-06 | .27 the root picker without sidecar counts, with "no photos" and room for the name, .28 the new root in view, .29 a chevron on the privacy link (owner, #120) |
| 2026-12-06 | Failure and counting states of the progress card, chips and level card (FOLDERS-007.25) |
| 2026-12-06 | The *Continue* card (.26) |
| 2026-12-07 | Rows added as the list scrolls, so a large library stays responsive (.30, #220) |
| 2026-12-07 | Size column, title row totals, direction button and header row (.31, .23 counts the listed folders, #222) |
| 2026-12-07 | The title row names the shown level and holds *Cull this folder* in place of the level card (.21 the sticky header stays, .25, #225) |
| 2026-12-08 | Sort, direction and header row apply to the flat filters; size column and totals on every filter (#663) |
| 2026-12-08 | Navigation *Folders*, *Browse*, *Folder*; *Browse* in the row menu; `/` (FOLDERS-007.32–.33, ADR 0092) |
| 2026-12-17 | *RAWs to decide*, the RAW badge and *RAWs…* (FOLDERS-007.34, .35, ADR 0114) |
| 2026-12-18 | The ⋯ menus in the groups *Cull*, *Look*, *Organise*, a separator and *Delete folder…* (FOLDERS-007.12, DELETE-007, SELFOLDERS-001.13) |
| 2026-12-18 | *Continue* counts the folder set as *Recent* does (FOLDERS-007.26, DECISIONS-002.24) |

# BROWSE-001 – Browse page and folder tree

- Status: accepted
- Area: browse
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (tree, drawer, bottom sheet, phone
  toolbar); owner approval 2026-12-08
- Depends on: APP-001, FOLDERS-005, FOLDERS-009, GRID-001, BROWSE-002, XMP-008

## Purpose

A person who wants to look through the library, not cull it, walks a folder tree and sees each
folder's photos on the same page, with the same grid and loupe, as the cull.

## Behaviour

- **One page.** *Browse* is the cull page (APP-001) in the *Browse* view (BROWSE-002): one grid,
  one loupe, one key map and one sidecar write path. The navigation entry *Browse* opens it
  (APP-001, BROWSE-004).
- **The tree.** The folder tree is built in the browser from the folder summaries (FOLDERS-005)
  through the folder hierarchy module (FOLDERS-009), with no request of its own. Its head reads
  *Library* with *Hide folder tree* (`«`), clear of the navigation toggle, and the switch
  *Include subfolders*. Each row shows the folder's name, its photo count and either the badge
  *n new*, the done mark ✓ (read as *All done*) or a small bar split into picked, undecided and
  rejected, summed over its subtree (FOLDERS-009). Rows of the
  selected folder's subtree are tinted while *Include subfolders* is on. Its foot reads "↑ ↓ move
  · → ← open/close · Enter shows the folder". With one library root without photos of its own,
  the tree's top rows are that root's folders; else each root is a top row. The rows open down to
  the selected folder. The switch shows whether the open folder set takes in its subfolders;
  turning it opens the selected folder again with or without them.
- **Selecting.** Selecting a folder shows its photos in the grid, with the photos of its
  subfolders when *Include subfolders* is on; a folder with subfolders shows one section per
  folder (BROWSE-005). Selecting leaves the open folder like any folder switch (XMP-008).
- **The tree stays.** The tree is part of the page in both views, *Browse* and *Cull*, for every
  folder set of the Nextcloud source; a folder set the tree does not hold selects no row. Selecting
  a folder keeps the view the page is in.
- **Width.** At 1,000 px and wider the tree stands left of the grid, the toolbar shows the
  folder's path as breadcrumbs, and the toolbar button *Folder tree* shows and hides it. Below
  1,000 px the toolbar shows the folder button (folder icon, folder name, ▾, labelled "Folders,
  current: ⟨name⟩") in place of the breadcrumbs' path, after *Home* or *Back to folders*; it opens
  the tree as a drawer from the left (600–999 px) or as a bottom sheet (below 600 px) over a
  scrim. The drawer or sheet is a modal dialog labelled "Folders": the focus moves to the tree's
  row and returns to the folder button when it closes, and the page behind it does not scroll.
  Choosing a folder there closes the drawer or sheet; Esc, the scrim or *Hide folder tree*
  closes it without a change. A page that grows to 1,000 px, for example a turned tablet, closes
  it and moves the focus to the sidebar tree's row. On a touch screen its rows are at least 44 px
  high.
- **Keyboard.** The tree follows the WAI-ARIA tree pattern: `role="tree"` labelled "Folders",
  rows `role="treeitem"` with `aria-level`, `aria-expanded` on rows with subfolders and
  `aria-selected` on the selected folder. The tree is one tab stop (roving `tabindex`). Down and
  Up move between visible rows, Home and End to the first and last; Right opens a closed row,
  else moves to its first subfolder; Left closes an open row, else moves to its parent; Enter or
  Space selects the folder. Keys in the tree never reach the page's key map.
- **Announcements.** One polite status region of the page announces the selected folder
  ("⟨name⟩, ⟨n⟩ photos") and nothing else from the tree.
- **Phone toolbar.** Below 600 px the toolbar keeps at most two rows: the first holds *Home* or
  *Back to folders*, the folder button, the magnifier (SEARCH-001), *Select* and the ⋯ menu; the
  second holds the flag chips, *Filters* and the count line or progress. The first row also
  holds the mode label (BROWSE-002) and, while it is offered, *Resume* as its icon, for which the
  mode label gives way below 390 px (GRID-001.30). *Mark done* and *Reopen* move into the ⋯ menu.
  Neither row scrolls sideways.
- **Rejected photos.** A rejected photo's tile is dimmed and keeps its rejected mark, a cross, so
  the state never depends on colour or dimming alone (GRID-001.26).

## Acceptance criteria

### BROWSE-001.1 – The tree comes from the folder summaries

- **Given** folder summaries for `Photos/2025/A`, `Photos/2026/A` and `Photos/2026/B`
- **When** *Browse* opens
- **Then** the tree shows *Library* with `2025` and `2026`, `2026` holds `A` and `B`, and no
  request other than the summaries' is sent for it

### BROWSE-001.2 – A row shows count and state of its subtree

- **Given** `Photos/2026` with 120 photos in `A` (done, 3 new) and 80 in `B` (open)
- **When** the tree renders
- **Then** `2026` shows 200 and the badge *3 new*, `A` shows 120 and *3 new*, and `B` shows 80
  with its bar of picked, undecided and rejected

### BROWSE-001.3 – Selecting a folder shows its photos

- **Given** the tree with *Include subfolders* off
- **When** the user selects `Photos/2026/B`
- **Then** the grid shows the 80 photos of `B` and the tree marks `B` selected

### BROWSE-001.4 – Include subfolders shows the subtree in sections

- **Given** *Include subfolders* on
- **When** the user selects `Photos/2026`
- **Then** the grid shows one section for `A` and one for `B`, and their rows in the tree are
  tinted

### BROWSE-001.5 – The tree stays in the Cull view

- **Given** *Browse* on a desktop with the tree shown
- **When** the user switches to *Cull*
- **Then** the tree is still shown with the same folder selected

### BROWSE-001.6 – Below 1,000 px the folder button opens a drawer

- **Given** the page 820 px wide
- **When** the user presses the folder button labelled "Folders, current: B"
- **Then** the tree opens as a drawer from the left over a scrim, with the focus on the row `B`;
  choosing `A` closes it, shows `A` and returns the focus to the folder button; Esc closes it
  without a change; a page widened to 1,000 px closes it, frees the page and focuses the row `B`
  of the tree beside the grid

### BROWSE-001.7 – Below 600 px the tree is a bottom sheet

- **Given** the page 390 px wide
- **When** the user presses the folder button
- **Then** the tree opens as a bottom sheet over a scrim, its rows at least 44 px high on a touch
  screen; pressing the scrim closes it without a change

### BROWSE-001.8 – Arrow keys walk the tree

- **Given** the focus on the closed row `2026`, which holds `A` and `B`
- **When** the user presses Right, Right, Down, Left, Left
- **Then** `2026` opens, the focus moves to `A`, then `B`, then to `2026`, which then closes

### BROWSE-001.9 – Home, End and Enter

- **Given** the focus in the tree
- **When** the user presses End and then Enter
- **Then** the focus is on the last visible row and that folder is selected

### BROWSE-001.10 – The tree is one tab stop

- **Given** the focus on the control before the tree
- **When** the user presses Tab twice
- **Then** the first Tab focuses the selected row and the second leaves the tree

### BROWSE-001.11 – Keys in the tree do not decide

- **Given** the focus in the tree and a photo focused in the grid
- **When** the user presses `X`
- **Then** no photo is rejected

### BROWSE-001.12 – Selecting is announced once

- **Given** the status region of the page
- **When** the user selects `B` with 80 photos
- **Then** the region announces "B, 80 photos" once

### BROWSE-001.13 – A phone toolbar has two rows

- **Given** the page 390 px wide in *Browse*, on a folder that offers *Mark done*
- **When** it renders
- **Then** the toolbar has two rows and nothing in it leaves the viewport; the first starts with the
  mode label and *Mark done* is not in them but in the ⋯ menu

### BROWSE-001.14 – A rejected photo carries its cross

- **Given** a rejected photo in *Browse*
- **When** its tile shows
- **Then** it is dimmed and shows the rejected mark, a cross

### BROWSE-001.15 – The switch waits for the open folder

- **Given** the Browse page while the stored Browse position has not opened a folder yet
- **When** the tree shows
- **Then** *Include subfolders* is disabled, so it never shows a state the open folder set does
  not have, and it enables once the folder opens with that set's state

### BROWSE-001.16 – The panel names an open folder set the tree does not hold

- **Given** a folder set is open that the tree does not hold, such as a folder culled from the
  picker while no library root is set
- **When** the Library panel shows
- **Then** it says *Open:* and the set's name (such as *2025 + subfolders*) in place of *No
  folders here.*, and *Include subfolders* shows the set's state while it stays disabled

## Out of scope

- Which preset each view uses: BROWSE-002. Large subtrees: BROWSE-005.
- Editing the tree (rename, create, move folders): *Move folder…* stays on *Folders* (MOVE-005).

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | The tree's top rows, the switch and the view a selection keeps (Browse B2, #271). |
| 2026-12-08 | The drawer and bottom sheet below 1,000 px and the two-row phone toolbar: focus, scroll lock, touch rows, *Home* or *Back* before the folder button, *Select* and *Reopen*; the rows' pixel heights dropped (B2 rest, #273). |
| 2026-12-12 | The switch is disabled until a folder is open, so it never shows a stale state (BROWSE-001.15). |
| 2026-12-15 | The panel names an open folder set the tree does not hold (BROWSE-001.16, 0.12.0 acceptance). |
| 2026-12-22 | The view switch leaves the toolbar; the mode label starts its first row (BROWSE-001.13, honeycomb-603). |
| 2026-12-25 | *Resume* on the phone toolbar is its icon; below 390 px the mode label gives way (GRID-001.30, honeycomb-717). |

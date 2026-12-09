# SEARCH-005 – Deciding from results

- Status: implemented
- Area: search
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (loupe over results, ⋯ menu in
  results); owner approval 2026-12-08
- Depends on: SEARCH-003, KEYS-001, LOUPE-002, XMP-003, XMP-008, DELETE-002, MOVE-004

## Purpose

A photo found by a search can be picked, rejected, rated, labelled and tagged where it was
found, with the same keys, undo and sidecars as in its folder. Deleting and moving stay in a
folder, where their summaries cover one folder set.

## Behaviour

- **Same decisions.** In the results grid and the loupe over the results every decision key and
  button of KEYS-001 and LOUPE-002 works as in the *Browse* view: no auto-advance, Shift or Caps
  Lock decides and advances. Each decision is one undo step; Ctrl+Z undoes it from the results.
- **Same sidecars.** A decision on a result writes its sidecars through the same path as in its
  folder (XMP-003): the waiting picture, the 2 s idle write, the ring, and the rules of rateable
  and read only (XMP-008) all apply.
- **Results stay.** A decided result does not disappear and does not move; a rejected one is
  dimmed with its cross mark (GRID-001), as in *Browse*.
- **No file actions.** In the results *Review rejects*, *Delete*, *Move…* and *Remove RAWs* are
  disabled, each with the reason "Open the folder to delete or move. Search results only take
  decisions."; selection mode offers no
  delete or move. Opening the folder (*Show in folder* or a folder result) makes them available
  again. What acts on the whole open folder, *Compare series*, *Reduce series to the sharpest*,
  *Clear picks/rejects* and *Write picks/rejects to XMP*, is not in the results' ⋯ menu.
- **Decisions outlive the results.** A result is decided as its folder would be: the search
  answers each file's flag row and its folder's permissions (SEARCH-004.14). A decision made in
  the results stays when a folder opens. The results have no resume position: deciding there
  changes neither the open cull's progress nor its saved position (DECISIONS-002.23).

## Acceptance criteria

### SEARCH-005.1 – A key decides a result

- **Given** the results with the 3rd photo focused
- **When** the user presses `X`
- **Then** the photo is rejected, stays in place dimmed with its cross mark, and the focus stays
  on it

### SEARCH-005.2 – Undo takes back a decision made in the results

- **Given** a photo the user picked in the results
- **When** the user presses Ctrl+Z
- **Then** the photo is unflagged again and its sidecar holds its earlier flag after the write

### SEARCH-005.3 – A decision in the results writes the sidecar like in the folder

- **Given** a rateable photo `IMG_0042.CR3` with `IMG_0042.CR3.xmp`, opened from the results
- **When** the user rates it 3 and leaves it
- **Then** the sidecar holds `xmp:Rating` 3, as after the same decision in its folder

### SEARCH-005.4 – A read-only result cannot be decided

- **Given** a result in a folder without UPDATE permission
- **When** the user opens it in the loupe
- **Then** it shows the lock and its decision buttons are disabled (XMP-008)

### SEARCH-005.5 – Shift decides and advances in the results

- **Given** the loupe over the results on the 4th of 10 results
- **When** the user presses Shift+X
- **Then** the 4th is rejected and the loupe shows the 5th

### SEARCH-005.6 – File actions are off in the results

- **Given** the results of a search
- **When** the user opens the ⋯ menu
- **Then** *Review rejects*, *Delete*, *Move…* and *Remove RAWs* are disabled and the menu
  reads "Open the folder to delete or move. Search results only take decisions."

### SEARCH-005.7 – Opening the folder brings the file actions back

- **Given** the loupe over the results
- **When** the user presses *Show in folder* and opens the ⋯ menu
- **Then** the file actions are enabled as in any folder (and disabled by `protect_originals` as
  there)

### SEARCH-005.8 – A decision made in the results stays when a folder opens

- **Given** a result the user rated 4 in the results
- **When** the user opens a folder and comes back to the results
- **Then** the result still shows 4 stars, and its sidecars are written as in its folder

## Out of scope

- Deleting or moving across folders from the results: not in this version (ADR 0092).
- The keys themselves: KEYS-001.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-09 | Implemented: decisions, undo and sidecars in the results, the file actions off (SEARCH-005.1–.8, #282). |

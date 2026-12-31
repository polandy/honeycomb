# SEARCH-003 – Results view, opening a result and going back

- Status: accepted
- Area: search
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (results, loupe over results,
  *← Results* chip); owner approval 2026-12-08
- Depends on: SEARCH-001, SEARCH-002, GRID-001, GRID-002, LOUPE-001, BROWSE-006, KEYS-001

## Purpose

The results show what a search found without ever moving what the person is looking at, and
every result opens and comes back to the same place.

## Behaviour

- **Layout.** While a search is open its results replace the grid; the folder tree stays. First
  the heading *Folders (n)* with up to 5 folder rows (name with the match marked, parent path,
  photo count of its whole subtree, *Open*; a library root's parent reads *Library*), then
  *Show all {n} folders* when there are more; with no matching folder the heading reads
  *Folders (0)*; then, once a photo is found or while the run is active, the heading
  *Photos (n)* with the photo tiles grouped under one header per folder, which shows the folder's
  path. Folder rows and photos scroll as one list. A folder row ends with its photo count and
  *Open*; on a phone the parent path takes a line of its own below the name.
- **Append only.** While the run is active new results are only appended: photo groups arrive in
  the folder order the endpoint walks, and nothing is re-sorted or inserted above the viewport.
  Sorting the results is offered only after the run has ended.
- **Virtual.** The results use the grid's virtual rows (GRID-001): only rows near the viewport
  are in the DOM.
- **Filtering.** The flag chips and the filter bar narrow the photo results like a folder's grid
  (GRID-002), without the *Hints* group, which needs EXIF the search does not read; the chip counts
  count every found photo, *Photos (n)* the shown ones. The results have
  filters of their own: no chip is pressed when a search opens, a refined query keeps them, closing
  the search drops them, and the folder's filters stay as they were. The toolbar's count line reads
  "52 found photos", and "3 of 52 found photos shown" while a filter is on. The loupe pages only
  through the results that pass; a decision that filters the shown one out leaves it on screen until
  the user goes on. A result that passes only once its values are read joins at its place in the
  walk's order, and the grid holds its scroll position and focus.
- **Opening a photo.** Enter or a click on a tile opens the loupe over the results: the position
  reads "7 / 52 results", the subtitle names the photo's folder path, and *Show in folder* opens
  that folder in *Browse* with the photo focused and the chip *← Results*. Esc returns to the same
  tile. While the run is active the list grows at its end, the position's total with it, and the
  position reads "7 / 52 found so far". Until
  deciding from the results ships (SEARCH-005) the loupe shows a result read-only and offers no
  file action.
- **Opening a folder.** A folder row opens that folder in *Browse*, with or without its
  subfolders as the folder tree has it. The toolbar then shows the
  chip *← Results “⟨query⟩”*; the run, if active, continues and the chip shows it with "…".
  While the folder shows, the results and the search strip are hidden and the field keeps its
  text; the chip stays until the search closes. The chip returns to the results at the same
  scroll position, and browser Back does the same (BROWSE-006.6).
- **Keys.** Down in the field moves the focus to the first result; Down and Up step between the
  folder rows, and Up on the first result returns it to the field. Esc stops a running search
  first (SEARCH-002); outside the field an open filter bar and selection mode close before that
  (KEYS-001.16). A second Esc closes the search and restores the folder, scroll position
  and focused photo from before the search.
- **Tail rows.** Below the last result one row says how the list ends: "Still searching. You can
  scroll, open and decide meanwhile." while the run is active, "End of the results" when it is
  done, "End of the results · some folders could not be read" when partial, "The search is not
  complete" when stopped or failed, and "Only the first 2,000 photos are shown. Type more letters
  to narrow the search." when capped.
- **Empty states.** A run that ends with no match shows "No photo or folder matches “⟨query⟩”"
  and "Search looks at folder names and file names. Check the spelling or use fewer letters."
  (with the scope *This folder*: "… file names inside “⟨folder⟩”. …") with *Search the whole
  library* (scope *This folder* only) and *Clear search*. When the flag chips or the filter bar
  hide every photo found it shows "No found photo passes the filter." with *Show all found
  photos*, which clears them, also while the run is active; after the run no tail row stands
  below it.
- **Loupe end.** Past the last result the loupe shows an end card: "Last match so far. The search
  is still running; new matches are added here." while the run is active, else "End of the
  results. ⟨n⟩ photos for “⟨query⟩”.", both with *Back to the results*. The loupe's close button
  reads "Back to the results (Esc)".
- **Closing.** Clearing the field (✕ or deleting every character) closes the search the same
  way.

## Acceptance criteria

### SEARCH-003.1 – Folders first, then photos grouped by folder

- **Given** a search that found 7 folders and photos in 3 folders
- **When** the results render
- **Then** *Folders (7)* shows 5 rows and *Show all*, followed by *Photos (n)* with one header
  per folder above its tiles; *Show all* shows the other 2 rows

### SEARCH-003.2 – Results only append while the run is active

- **Given** a running search whose results fill the viewport and the user has scrolled to a tile
- **When** further pages answer
- **Then** their results appear after the last result, the tile under the user's eye does not
  move, and no sort control is offered until the run has ended

### SEARCH-003.3 – The tree stays beside the results

- **Given** a desktop with the folder tree open
- **When** a search shows its results
- **Then** the tree is still shown and the results take the grid's place

### SEARCH-003.4 – A large result keeps the DOM small

- **Given** a search with 1,100 photo results
- **When** the results render
- **Then** fewer than 600 elements are below the results container

### SEARCH-003.5 – Flag chips narrow the photo results

- **Given** photo results with 3 rejected photos
- **When** the user presses the chip *Rejected* alone
- **Then** only the 3 rejected photos show, the chips still count every photo found, the folder
  rows stay, and closing the search shows the folder with the flags it had before

### SEARCH-003.6 – A photo opens the loupe over the results

- **Given** the results of a finished search with 52 photos
- **When** the user opens the 7th photo
- **Then** the loupe shows "7 / 52 results", the photo's folder path in its context line
  (LOUPE-001.41) and *Show in folder*, in a narrow row as an entry of More (LOUPE-001.51), and
  Right Arrow goes to the 8th result even when it lies in another folder

### SEARCH-003.7 – Esc returns to the same tile

- **Given** the loupe opened from the 7th result
- **When** the user steps to the 9th and presses Esc
- **Then** the results show with the 9th tile focused and in view

### SEARCH-003.8 – Show in folder opens the folder at the photo

- **Given** the loupe over the results on photo `IMG_0042` of `Photos/2026/Dolomites`
- **When** the user presses *Show in folder*
- **Then** *Browse* opens `Photos/2026/Dolomites` with `IMG_0042` focused and the chip
  *← Results “⟨query⟩”* in the toolbar

### SEARCH-003.9 – A folder result opens the folder and the way back

- **Given** a running search for "dolo"
- **When** the user opens the folder row `2026-10-12 Dolomites`
- **Then** *Browse* shows that folder, the toolbar shows *← Results “dolo” …*, and the run
  continues; pressing the chip shows the results at the scroll position the user left

### SEARCH-003.10 – Down and Up move between field and results

- **Given** the focus in the search field and results on screen
- **When** the user presses Down, then Up
- **Then** the first result has the focus after Down, and the field after Up

### SEARCH-003.11 – Esc stops first, then closes and restores

- **Given** the user had `IMG_0100` focused in `Photos/A`, scrolled down, then started a search
  that is still running
- **When** the user presses Esc twice
- **Then** the first Esc stops the run and keeps the results; the second closes the search and
  shows `Photos/A` at the same scroll position with `IMG_0100` focused

### SEARCH-003.12 – An empty field closes the search

- **Given** an open search
- **When** the user clears the field with ✕
- **Then** the search closes as by the second Esc

### SEARCH-003.13 – The tail row says how the list ends

- **Given** the results of a run
- **When** the run is active, then done, then a second run is stopped
- **Then** the row below the last result reads "Still searching. You can scroll, open and decide
  meanwhile.", then "End of the results", then "The search is not complete"

### SEARCH-003.14 – No match shows the empty state

- **Given** a run for "xyzzy" with the scope *This folder* on `Photos/2026`
- **When** it ends with no match
- **Then** the results read "No photo or folder matches “xyzzy”" and "Search looks at folder names
  and file names inside “2026”. Check the spelling or use fewer letters." with *Search the whole
  library* and *Clear search*

### SEARCH-003.15 – A filter that hides every result says so

- **Given** photo results none of which is rejected
- **When** the user presses the chip *Rejected* alone
- **Then** the results read "No found photo passes the filter." and *Show all found photos*
  shows every photo result again and releases the chip; until then no tail row follows a
  finished run

### SEARCH-003.16 – The loupe ends with an end card

- **Given** the loupe over the results of a finished run for "dolo" with 52 photos, on the 52nd
- **When** the user presses Right Arrow
- **Then** the end card reads "End of the results. 52 photos for “dolo”." with *Back to the
  results*; while the run is active it reads "Last match so far. The search is still running; new
  matches are added here."

### SEARCH-003.17 – A folder row ends with *Open* on every screen

- **Given** a search for "day" with the folder results `Day 1` and `Day 2`, on a phone or a tablet
- **When** the results render
- **Then** each folder row shows the photo count and *Open* at its end, and on a phone the parent
  path on a line below the name

### SEARCH-003.18 – The count line counts the found photos

- **Given** a finished search with 52 photo results, 3 of them rejected
- **When** the results render, then the user presses the chip *Rejected* alone
- **Then** the toolbar reads "52 found photos", then "3 of 52 found photos shown"

### SEARCH-003.19 – The loupe pages the results that pass the filter

- **Given** the results narrowed to 3 of 52 photos
- **When** the user opens the 2nd and rejects it so that it no longer passes
- **Then** the position counts 3 results, the photo stays on screen until the user goes on, and
  going on skips the photos that do not pass

### SEARCH-003.20 – Photos that join late do not move the results

- **Given** results narrowed by a rating while ratings are still read, scrolled to a tile
- **When** a photo above that tile turns out to pass
- **Then** it joins at its place, and the tile stays under the user's eye with its focus; while the
  folder rows are in view and no tile has the focus, nothing scrolls, and a focused folder row
  keeps its focus

### SEARCH-003.21 – The results offer no filter that needs EXIF

- **Given** photo results, for which the search reads no EXIF (SEARCH-004)
- **When** the user opens the filter bar
- **Then** it has no group *Hints*, as *Shake risk* would hide every photo; over the folder again
  the group is back

## Out of scope

- Deciding from the results and the disabled file actions: SEARCH-005.
- The address of the results: BROWSE-006.
- Rating or labelling a multi-selection of results, and an info panel in the grid: later.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | The *Folders (n)* rows are implemented in the browser; the photo count is the subtree's, a root's parent reads *Library*, and an opened folder keeps the tree's subfolder choice. |
| 2026-12-09 | The keys between field and folder rows, and Esc or an empty field closing the search with the folder, scroll position and focused photo restored, are implemented; closing the search from an opened folder result restores nothing. |
| 2026-12-09 | Photo results, the tail rows, the loupe over the results with its end card, *Show in folder* and the *← Results* chip are implemented (.1, .2, .4, .6–.9, .13, .16); the group header shows the folder's path, a result is read-only in the loupe until SEARCH-005, the position reads "found so far" while the run is active, and the chip's browser Back waits for BROWSE-006. |
| 2026-12-09 | On a phone a folder row keeps its count and *Open* at its end, with the parent path on a line below the name (.17), checked on the reference devices. |
| 2026-12-13 | .6 the folder path moves from the subtitle into the loupe's context line (LOUPE-001.41). |
| 2026-12-29 | The flag chips and the filter bar over the photo results are implemented (.5, .15); new: the count line (.18), the loupe over filtered results (.19), the held place (.20) and no *Hints* group (.21). |
| 2026-12-29 | Browser Back returns from a found folder to the results where they were left (BROWSE-006.6); the place is kept however fast the folder opens (.9). |

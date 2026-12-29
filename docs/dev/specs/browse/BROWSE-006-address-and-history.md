# BROWSE-006 – Address and browser history

- Status: accepted
- Area: browse
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (address line, *← Results*);
  owner approval 2026-12-08
- Depends on: BROWSE-001, BROWSE-002, SEARCH-003, DECISIONS-002, XMP-008

## Purpose

A folder, a photo and a search can be reloaded, bookmarked and shared as a link, and the browser's
Back and Forward walk the folders and searches the person went through.

## Behaviour

- **Folder address.** The address of *Browse* is the hash
  `#/browse/<path>?v=1[&sub=1][&view=cull][&photo=<fileId>]`: the folder's path in the user's
  files with each segment percent-encoded (it names its library root, so no root parameter is
  needed), `sub=1` while *Include subfolders* is on, `view=cull` in the *Cull* view and `photo`
  while the loupe is open. The format version `v` follows DECISIONS-002.17: an address without
  it or with another one is ignored, never an error. Every open folder set of one folder without
  excluded subfolders has this address, also one opened from *Folders* or *Recent*; any other
  folder set keeps the cull's address `#cull=…`.
- **Search address.** While the results are shown the hash is
  `#/browse/search?v=1&q=<query>[&in=<path>]`, `in` naming the folder of the scope *This folder*.
  A folder named `search` at the top keeps its folder address, which has no `q`. A query too short
  to run, or an empty `in`, makes the address one that cannot be read.
- **History entries.** A new history entry (`pushState`) is added when another folder opens (tree,
  breadcrumbs, folder stepping, a folder result, *Show in folder*) and when a search shows its
  first results, or shows them again by the *← Results* chip while they are not the entry before. A
  folder opened while the address names no folder of *Browse* (from *Folders*, or after a cull of
  several folders) replaces the entry instead. Everything else replaces the current entry
  (`replaceState`): typing a refined query, the view switch, *Include subfolders*, opening,
  stepping and closing the loupe. Closing the search replaces its entry with the folder's. A folder
  opened while the results show, from a result or in the tree, adds its entry once it is open and
  keeps the results behind the *← Results* chip; one that does not open (its listing fails, or the
  user cancels the dialog of XMP-008.26) adds none, and the folder still open takes the results'
  entry. While the entry added last is one a search gave up in one of these ways and only repeats
  the folder before it, the next results to show take it instead of adding one, those of a new
  search as well as those the chip shows again.
- **Back and Forward.** Browser Back and Forward open the entry's folder, view and photo, or its
  search, also with *Folders* on top; the entry of the folder that is already open switches the
  view without listing it again (DECISIONS-002.28). The results still held behind the chip show
  again where they were left, without a new run; any other search runs again. An entry without a
  photo focuses the photo last focused in that folder during this visit, else the first. The *←
  Results* chip is the same step as Back while the entry before is the one that showed the results
  last, else it shows them with an entry of their own (SEARCH-003). Back to a folder from before
  the search closes the search, also while a folder opened from its results is still on its way,
  which then does not open. Leaving a folder this way flushes its waiting sidecars like any folder
  switch (XMP-008). Until the entry's place is open, the address stays the entry's: nothing on the
  way there, such as the loupe closing, writes it or adds an entry. If another folder is open at
  the end (the entry's folder could not be listed or is gone, or the user stayed), the entry is
  replaced by the address of that folder. A Forward or Back pressed meanwhile takes over. A folder
  the user chooses meanwhile keeps the entry and adds its own after it; the entry of a search is
  kept only while its results stay behind the chip.
- **Reload and paste.** A reload, or an address pasted into the open page, opens what the address
  names as above, once the server has finished summarising the library roots, so a folder of a
  library still being counted is not taken for gone (the same holds for a quiet re-read and for
  Back and Forward, BROWSE-004.10); a pending save asks first as XMP-008.23
  does. A folder that does not exist
  opens the first folder of the tree with the toast "This folder is no longer there"; a malformed
  address opens *Browse* as the navigation entry does (BROWSE-004).
- **Reload of a search.** The search runs with the field filled and the scope set; filters start
  empty. The open folder stays under the results; without one, the folder `in` names, else the
  Browse position, opens there. If that one cannot be listed, no search runs and the address stays,
  so a reload tries again. As for a typed search, the waiting sidecars are written first
  (XMP-008.25), so no dialog asks unless the folder is gone. When the folder `in` names is gone,
  the first folder opens with the toast above, no search runs and an open one closes.
- **Culls.** The cull's own address `#cull=…` (DECISIONS-002.17) keeps working and opens the
  folder set in the *Cull* view. A folder outside the library roots, or any folder while no root
  is set, keeps the cull address, since the tree that a Browse address opens through lacks it.

## Acceptance criteria

### BROWSE-006.1 – The address names folder, view and photo

- **Given** *Browse* on `Photos/2026/Autumn Zurich` with one library root
- **When** the user switches to *Cull* and opens the loupe on the photo with file id 4711
- **Then** the hash reads `#/browse/Photos/2026/Autumn%20Zurich?v=1&view=cull&photo=4711`

### BROWSE-006.2 – A search has its own address

- **Given** *Browse* on `Photos/2026` with the scope *This folder*
- **When** a search for "dolo" shows its results
- **Then** the hash reads `#/browse/search?v=1&q=dolo&in=Photos/2026`; with the scope *Library* it
  has no `in`

### BROWSE-006.3 – Opening a folder adds a history entry

- **Given** *Browse* on `A`
- **When** the user selects `B` in the tree and presses browser Back
- **Then** `A` shows again, with the photo that was focused there

### BROWSE-006.4 – Stepping photos adds no history entry

- **Given** the loupe on the 1st photo of `A`, opened from the grid of `A`, which was opened after
  `B`
- **When** the user steps to the 10th photo and presses browser Back
- **Then** `B` shows, not an earlier photo of `A`

### BROWSE-006.5 – Typing adds one entry per search

- **Given** *Browse* on `A`
- **When** the user types "d", "o", "l", "o" with runs for "do", "dol" and "dolo", then presses
  browser Back
- **Then** `A` shows without the search and without the *← Results* chip; Forward shows the
  results for "dolo" again

### BROWSE-006.6 – Back returns from a result folder to the results

- **Given** the results for "dolo" and the user opened the folder result `2026-10-12 Dolomites`
- **When** the user presses browser Back, or the *← Results* chip
- **Then** the results for "dolo" show at the scroll position the user left, without a new run;
  Forward opens the folder again

### BROWSE-006.7 – A reload opens the same place

- **Given** the hash `#/browse/Photos/2026/B?v=1&photo=4711`
- **When** the user reloads the page
- **Then** *Browse* opens `B` with the loupe on file 4711

### BROWSE-006.8 – An address without its version is ignored

- **Given** the hash `#/browse/Photos/2026/B?photo=4711`
- **When** the page loads
- **Then** *Browse* opens as from the navigation entry and no error shows

### BROWSE-006.9 – A pasted address asks before leaving unsaved decisions

- **Given** *Browse* on `A` with a sidecar write waiting that fails
- **When** the user pastes the address of `B`, or presses browser Back to it
- **Then** the dialog *Leave with unsaved decisions?* of XMP-008.23 shows; *Cancel* puts the
  address of `A` back and adds no history entry

### BROWSE-006.10 – A missing folder falls back

- **Given** the hash `#/browse/Photos/gone?v=1`
- **When** the page loads
- **Then** the first folder of the tree opens, once no running scan can still add the folder
  (BROWSE-004.10), and the toast reads "This folder is no longer there"

### BROWSE-006.11 – A cull address still opens

- **Given** a `#cull=` address of DECISIONS-002.17 naming `Photos/2026/B`
- **When** the page loads
- **Then** `B` opens in the *Cull* view

### BROWSE-006.12 – A folder outside the library keeps the cull address

- **Given** the library root `Photos`
- **When** the user culls `Elsewhere`, a folder outside it, and reloads with the loupe open
- **Then** the hash is the `#cull=` address, and the reload opens `Elsewhere` and the loupe again

### BROWSE-006.13 – A navigation entry leaves the address alone

- **Given** the Browse position `Photos/Trip` with its subfolders, a subtree that opens at once (BROWSE-005)
- **When** the user chooses *Browse* in the navigation
- **Then** the subtree stays open: the entry writes no `#` of its own that would read as leaving it

### BROWSE-006.14 – Back and Forward add no entry after a loupe

- **Given** `Start`, `A` and `B` opened one after the other, and a photo of `B` opened in the loupe
- **When** the user presses browser Back, Forward and Back twice, with the loupe closed before the
  first Back or still open, however long the listings take and also when Back asks first
  (BROWSE-006.9)
- **Then** `A`, `B`, `A` and `Start` show in turn, each under its own address, `B` with its loupe
  when it was still open; no step adds a history entry

### BROWSE-006.15 – A Back that cannot open its folder keeps the address true

- **Given** *Browse* on `B`, opened after `A`, and a listing of `A` that fails
- **When** the user presses browser Back
- **Then** `B` stays open and its address replaces the entry of `A`; no entry is added

### BROWSE-006.16 – A folder chosen during a Back keeps the entry

- **Given** `Start`, `A` and `B` opened one after the other, browser Back pressed, and the listing
  of `A` still on its way
- **When** the user chooses `C`, `B` again, or a large subtree that opens at once (BROWSE-005) in the
  tree
- **Then** the entries are `Start`, `A` and the chosen folder; if that folder cannot be listed
  either, `B` stays open as in BROWSE-006.15. A folder chosen while the address still waits for a
  scan (BROWSE-004.10) stays open the same way

### BROWSE-006.17 – A search address runs its search

- **Given** the hash `#/browse/search?v=1&q=dolo&in=Photos/2026`, no results of that search held
  behind the chip or shown, and a sidecar write that waits
- **When** the page loads, or the user pastes the address into the open page
- **Then** the sidecar is written, then the search for "dolo" runs in `Photos/2026`, with the field
  and the scope showing it, under the same address; if `Photos/2026` is gone, the first folder
  opens with the toast "This folder is no longer there" and no search runs; without `q`, with a
  query too short to run, an empty `in` or another version the search is ignored

### BROWSE-006.18 – A folder chosen in the tree keeps the results

- **Given** the results for "dolo"
- **When** the user selects `B` in the folder tree
- **Then** `B` shows with the *← Results* chip under its own history entry, and browser Back shows
  the results again

## Out of scope

- Which position the navigation entry reopens: BROWSE-004.
- Sharing a link with another user: the address only works for its own user.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | The path is the full path, without a `root` parameter; one-folder culls take this address; Back focuses the folder's last focused photo of the visit. |
| 2026-12-08 | A folder outside the library roots keeps the cull address (BROWSE-006.12). |
| 2026-12-08 | A navigation entry leaves the address alone (BROWSE-006.13). |
| 2026-12-21 | Back and Forward close the open loupe when they open another folder (.4). Back, Forward, a reload and the cull address are proven on phone and tablet by e2e (.3, .4, .7, .8, .11); the search address (.2, .5, .6) waits for Search S4. |
| 2026-12-25 | #717: Back and Forward add no entry while they open theirs, also with the loupe open (.14); an entry that cannot be opened takes the address of the folder still open (.15); a folder chosen meanwhile keeps the entry (.16); Cancel after a Back that asks adds none (.9). |
| 2026-12-28 | An addressed folder is not reported gone while any scan runs (honeycomb-829). |
| 2026-12-29 | The search has its address and its history entries (.2, .5, .6 are implemented); the chip steps back like Back (.6); new: a reloaded or pasted search (.17) and a folder chosen in the tree over the results (.18). |

# SEARCH-001 – Search field, scope and query rules

- Status: accepted
- Area: search
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (search field, scope segment);
  owner approval 2026-12-08
- Depends on: BROWSE-001, BROWSE-002, FOLDERS-005, FOLDERS-009, LISTING-002, KEYS-001

## Purpose

One field finds folders and photos by name, across the library or below one folder, so a person
who does not know where a shoot lies still gets to it.

## Behaviour

- **Place.** The field *Search folders and photos* stands in the first toolbar row of the cull
  page, in both views, always visible on desktop and tablet. On a phone a magnifier button takes
  its place; pressing it turns the first toolbar row into the field until the search closes.
  Ctrl+K stays Nextcloud's unified search.
- **Scope.** A segment *Library* | *This folder* in the search strip (SEARCH-002). *Library* is
  every library root; *This folder* is the folder selected in the folder tree with its
  subfolders. *Library* is pressed by default. Changing the scope restarts the run. The scope
  stays as chosen when the search closes. The search strip shows while the field holds text or
  the phone's field is open; with fewer than 2 characters it says "Type at least 2 characters".
- **Query.** The trimmed field text, split at white space into words. Case does not matter. A
  word matches anywhere in a name (substring). All words must occur in the same name.
- **Minimum.** A run starts once the trimmed text has at least 2 characters. With 1 character
  left the previous results stay, dimmed (SEARCH-002); an empty field closes the search and
  returns to the folder that was open before it (SEARCH-003).
- **Folders.** A folder matches by its own name. Folder matches are found in the browser over
  the folder summaries already loaded, at once and complete, with no request. Every level of the
  folder tree below the scope can match, the library roots under *Library*; the folder *This
  folder* names is not a match of itself.
- **Photos.** A photo matches by its base name (the file name up to the last `.`). A RAW+JPEG
  pair is one photo and counts once (LISTING-002). Photo matches come from the search endpoint
  (SEARCH-004).
- **Not searched.** Rating, colour label, flag, tags, camera, date and any other XMP or EXIF
  field. The flag chips and the filter bar narrow the found photos instead (SEARCH-003).
- **Start.** Typing starts a run 250 ms after the last keystroke; Enter starts it at once. A new
  query aborts the run in flight (SEARCH-002).

## Acceptance criteria

### SEARCH-001.1 – The field stands in the toolbar in both views

- **Given** the cull page on a screen at least 600 px wide, in the *Browse* or the *Cull* view
- **When** it renders
- **Then** the first toolbar row shows a text field labelled *Search folders and photos* with
  the hint key `/`, and no other search control

### SEARCH-001.2 – On a phone a magnifier opens the field

- **Given** the cull page on a screen narrower than 600 px
- **When** the user presses the magnifier button *Search*
- **Then** the first toolbar row shows only the field, focused, and the toolbar keeps at most two
  rows

### SEARCH-001.3 – The scope is the library by default

- **Given** a user starts a search for the first time on the page
- **When** the search strip shows
- **Then** the segment *Library* | *This folder* has *Library* pressed and the run covers every
  library root

### SEARCH-001.4 – *This folder* searches the selected subtree

- **Given** the folder `Photos/2026` is selected in the folder tree and a run for "dolo" is shown
- **When** the user presses *This folder*
- **Then** the run restarts and every folder and photo result lies in `Photos/2026` or below it

### SEARCH-001.5 – Words match case-insensitively, all of them

- **Given** photos with the base names `IMG_1200`, `img_1201 dolomites` and `DSC_1200`
- **When** the user searches for "img 120"
- **Then** `IMG_1200` and `img_1201 dolomites` are results and `DSC_1200` is not

### SEARCH-001.6 – Fewer than 2 characters start no run

- **Given** an empty search field
- **When** the user types one character
- **Then** no request goes to the search endpoint and no result shows

### SEARCH-001.7 – Folder names match in the browser

- **Given** the library with the folder `2026-10-12 Dolomites`
- **When** the user searches for "dolo"
- **Then** the folder shows under *Folders* without a request to the search endpoint

### SEARCH-001.8 – A pair is one photo

- **Given** a folder with `IMG_0001.CR3` and `IMG_0001.JPG`
- **When** the user searches for "0001"
- **Then** *Photos (1)* shows one tile for the pair with its file kind chip `RAW` `JPG`

### SEARCH-001.9 – The extension is not part of the name

- **Given** a photo `IMG_0001.JPG`
- **When** the user searches for "jpg"
- **Then** the photo is not a result

### SEARCH-001.10 – Metadata is not searched

- **Given** a photo `IMG_0002` tagged `Places/Italy` with 5 stars
- **When** the user searches for "italy"
- **Then** the photo is not a result

### SEARCH-001.11 – Typing waits 250 ms, Enter starts at once

- **Given** the field holds "do"
- **When** the user types "l" and then nothing for 250 ms, or types "l" and presses Enter
- **Then** one run for "dol" starts after the 250 ms of quiet, or at once on Enter, and no run
  starts for "do" after the "l"

## Out of scope

- Run states and feedback: SEARCH-002. The results view: SEARCH-003. The endpoint: SEARCH-004.
- Keys `/`, Esc, Down and Up: KEYS-001 and SEARCH-003.
- Searching metadata (rating, tags, camera, date) and saved searches: later, with an own index
  (ADR 0092).
- A provider for the Nextcloud unified search.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | The field, the magnifier, the scope and folder-name matching are implemented; the scope stays after a close, the strip's hint text, and which folders match, decided by the mockup. |

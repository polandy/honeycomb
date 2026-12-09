# SEARCH-002 – Search run states and feedback

- Status: implemented
- Area: search
- Origin: ADR 0092, ADR 0086; mockup `docs/dev/mockup/browse/index.html` (search strip, error
  simulation); owner approval 2026-12-08
- Depends on: SEARCH-001, SEARCH-004, APP-005

## Purpose

A search over a large library takes seconds. The person sees at every moment that it runs, how
far it got, what it found, and how it ended, and can stop it, continue it or try it again, on
the search's own surface (APP-005).

## Behaviour

- **The search strip.** While a search is open a strip stands below the toolbar: the scope
  segment (SEARCH-001), a first line with the state, a determinate bar (`role=progressbar`), a
  second line in a small mono face, and the buttons of the state. It has a fixed height in every
  state (58 px on desktop and tablet, 98 px on a phone, where the text takes its own row), so
  the results never move when the state changes. On a phone the scope segment fills the row
  beside the buttons, and each scope label reads in full on one line. Never a toast. Before a
  run, and while the field holds fewer than 2 characters, the strip shows its hint (SEARCH-001)
  instead of the lines and the bar. The bar is green once done, honey once stopped or partial,
  red once failed.
- **The run.** A run starts 250 ms after the last keystroke, or at once on Enter (SEARCH-001).
  The client asks the search endpoint (SEARCH-004) for one page at a time, starting without a
  cursor and passing each answer's `nextCursor`, until it is `null`. *Library* searches every
  root; *This folder* searches the selected folder within its root, the whole root when the root
  itself is selected. The scanned count is the sum of the pages' `scanned`; the total is the
  photo count of the folder summaries in the scope. The time is the time spent asking, in
  seconds with one decimal. The bar's `aria-valuenow` is the percent searched (of 100) and its
  `aria-valuetext` the first line.
- **States and words** (the numbers grouped by the locale; `~` before the total while a library
  root is still being scanned, ADR 0072; "found" counts photos and folders; a running line with
  nothing found yet ends in "no matches yet"):

  | State | First line | Second line | Buttons | Bar |
  |---|---|---|---|---|
  | running | "Searching 12,400 of ~48,000 photos… · 37 photos and 2 folders found" | "in ⟨folder path⟩" | *Stop* | scanned / total, moving |
  | done | "Search finished · 52 photos and 3 folders · 1.8 s" | – | – | full, at rest |
  | done, empty | "Search finished · nothing matches “⟨query⟩”" | – | – | full, at rest |
  | stopped | "Stopped · searched 12,400 of ~48,000 photos · 37 found" | – | *Search the rest* | at rest where it stopped |
  | partial | "Search finished · 791 photos · 2 folders could not be read" | the unreadable folders' paths | *Details*, *Try again* | full, at rest |
  | failed | "Could not search: the server did not answer" | – | *Try again* | at rest where it failed |
  | capped | "Showing the first 2,000 photos · type more letters to narrow the search" | – | – | full, at rest |

- **Stop.** *Stop* (or Esc while a run is active) aborts the request in flight and asks for no
  further page; the results so far stay. *Search the rest* continues from the last cursor.
- **Partial.** Folders the endpoint reports as unreadable are collected. *Details* opens a panel
  headed "2 folders could not be read" with each path and its reason ("Storage not available",
  "No permission to read it"), a note that every other folder was searched, *Try again* and
  *Close*; a second press of *Details* closes it too. *Try again* searches exactly those folders
  again and merges their results at their folder's place once the run has ended.
- **Failed.** A request that fails (no answer, 5xx, malformed body) ends the run as failed; the
  results so far stay. *Try again* asks for the same cursor again.
- **Capped.** At 2,000 photo results the run stops asking for pages; folder results are not
  capped.
- **Refining.** A new query, or a changed scope, aborts the run in flight when the new run
  starts. The previous results stay on screen, dimmed, until the first page of the new run
  answers; the view never flashes empty. A text cut to one character aborts the run and starts
  none; emptying the field or *Clear search* drops the run and its results.
- **Nothing found.** A run that ends with no photo and no folder shows the empty state in the
  results: "No photo or folder matches “⟨query⟩”", "Search looks at folder names and file names
  inside “⟨folder⟩”. Check the spelling or use fewer letters." (without the folder part when
  unscoped), *Search the whole library* (scoped only) and *Clear search*.
- **Announcements.** One polite status region announces the start ("Searching", again on *Search
  the rest* and *Try again*), every 25 % of the bar once per query ("50 % searched · 3 photos
  found") and the end state's first line. With reduced motion the bar does not animate; the
  field shows no spinner.

## Acceptance criteria

### SEARCH-002.1 – A running search shows numbers, the folder and Stop

- **Given** a library of 48,000 photos and a run for "img" that has scanned 12,400
- **When** the strip renders
- **Then** it reads "Searching 12,400 of 48,000 photos… · ⟨n⟩ photos and ⟨m⟩ folders found",
  the bar's `aria-valuenow` is 26, the second line names the folder of the last page, and *Stop*
  shows

### SEARCH-002.2 – The total carries "~" while a root is scanning

- **Given** a library root whose folder summaries are still being built (ADR 0072)
- **When** a run shows its running line
- **Then** the total reads "~48,000"; once every root is scanned it reads without "~"

### SEARCH-002.3 – A finished search says so, with its time

- **Given** a run whose last page answers `done` after 1.8 s with 52 photos and 3 folders
- **When** the strip renders
- **Then** it reads "Search finished · 52 photos and 3 folders · 1.8 s", the bar is full and at
  rest, and no button shows

### SEARCH-002.4 – A search with no match says so and offers a way on

- **Given** a run for "xyzzy" scoped to *This folder* that ends with no match
- **When** the strip and the results render
- **Then** the strip reads "Search finished · nothing matches “xyzzy”" and the results show an
  empty state with *Search the whole library* and *Clear search*; unscoped, only *Clear search*

### SEARCH-002.5 – Stop keeps the results and offers the rest

- **Given** a running search with 37 results after 12,400 of 48,000 photos
- **When** the user presses *Stop*
- **Then** no further request goes out, the 37 results stay, the strip reads "Stopped · searched
  12,400 of 48,000 photos · 37 found" and *Search the rest* shows

### SEARCH-002.6 – Search the rest continues from the cursor

- **Given** a stopped search
- **When** the user presses *Search the rest*
- **Then** the next request carries the cursor of the last answered page and the results grow
  from where they stopped

### SEARCH-002.7 – Unreadable folders make the end partial

- **Given** a run whose pages report two unreadable folders
- **When** the run ends
- **Then** the strip reads "Search finished · ⟨n⟩ photos · 2 folders could not be read", *Details*
  lists both paths with their reasons, and *Try again* searches only those two folders

### SEARCH-002.8 – A failed request keeps the results and resumes

- **Given** a running search whose request fails without an answer
- **When** the run ends
- **Then** the strip reads "Could not search: the server did not answer", the results so far
  stay, and *Try again* sends the same cursor again

### SEARCH-002.9 – Photo results stop at 2,000

- **Given** a query that matches 5,000 photos
- **When** the 2,000th photo result arrives
- **Then** no further page is requested and the strip reads "Showing the first 2,000 photos ·
  type more letters to narrow the search"

### SEARCH-002.10 – A new query keeps the old results dimmed until it answers

- **Given** a run for "dol" with results on screen
- **When** the user types "o" and the new run's first page has not answered
- **Then** the request for "dol" is aborted, the old results stay dimmed, and they are replaced
  when the first page for "dolo" answers

### SEARCH-002.11 – One remaining character keeps the dimmed results

- **Given** results for "do"
- **When** the user deletes one character
- **Then** no run starts and the results for "do" stay, dimmed

### SEARCH-002.12 – The strip keeps its height

- **Given** a search open on a desktop
- **When** it goes from running to done, stopped, partial, failed or capped
- **Then** the strip's height stays the same and the first result does not move

### SEARCH-002.13 – Start, quarters and end are announced once

- **Given** a run that goes from 0 to the end
- **When** it crosses 25 %, 50 % and 75 % and ends
- **Then** the status region announced "Searching", each quarter once and the end state's first
  line, and nothing else

### SEARCH-002.14 – Reduced motion stills the bar

- **Given** the browser asks for reduced motion
- **When** a run is active
- **Then** the bar does not animate; the numbers still change

### SEARCH-002.15 – The scope reads in full on every screen

- **Given** a search open on a phone 390 px wide, in the partial state with *Details* and *Try
  again*
- **When** the strip renders
- **Then** *Library* and *This folder* each stand on one line, neither cut off, and the strip
  keeps its 98 px

## Out of scope

- Which folders and photos match: SEARCH-001. The endpoint and its cursor: SEARCH-004.
- Showing and opening the results, the photo tiles and the second Esc: SEARCH-003.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | Implemented: the scope of a run, the time, the empty state, the Details panel and the announcement words; the field has no spinner. |
| 2026-12-09 | The scope labels stay on one line on a phone (.15), checked on the reference devices. |

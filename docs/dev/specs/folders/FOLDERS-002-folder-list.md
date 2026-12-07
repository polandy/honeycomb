# FOLDERS-002 – Filters, sorts and groups of the folder list

- Status: accepted
- Area: folders
- Origin: ADR 0049 Ranking (A), The done status, `docs/dev/mockup/folders/index.html`
- Depends on: FOLDERS-001

## Purpose

Decides which folders the list shows, in which order and under which headings.

## Behaviour

A row is one folder as `GET /api/v1/library/folders` answers. A row is *rateable* when its
permissions include UPDATE, *complete* when it has photos and none is undecided, and has *n new*
photos when it is done and has more photos than at *Mark done*: `n = max(0, photos − done.photos)`.

| Filter | Shows |
|---|---|
| *Suggested* | rateable folders that are not done and have undecided photos or are complete; complete ones first, then by score descending, then by undecided photos, then by path |
| *New photos* | done folders with *n new* above 0, sorted as the chosen sort |
| *All* | every folder |

| Sort | Order |
|---|---|
| *Suggested* | as the filter *Suggested*; done folders score 0 and come last |
| *Name* | folder path in natural order (2 before 10), case-insensitive; *A–Z* or *Z–A* |
| *Size* | bytes; *Largest* (descending) or *Smallest* first |
| *Progress* | decided photos ÷ photos; *Least done* (ascending) or *Most done* first; folders without photos last |
| *Most undecided* | undecided photos descending |
| *Oldest* | oldest capture time ascending; folders without one last |
| *Newest* | newest capture time descending; folders without one last |

The grid of a done folder names the next folder in this order: the first folder the filter and sort
*Suggested* keep other than its own (FOLDERS-008.21).

*Name*, *Size* and *Progress* have a direction, ascending or descending; choosing one of them sets
its default direction (*A–Z*, *Largest*, *Least done*), and the direction button flips it. The
other sorts have one fixed order. Every sort breaks ties by path in natural order, ascending in
both directions. *Oldest* and *Newest* group the rows under sticky year headings,
the year of the sorted capture time (UTC), and a heading *Unknown year* for folders without one.

The rows are grouped by library root, in the order of the roots, when all roots are shown and there
are several; one root chosen shows its rows ungrouped. A root without a row shows no group.

**Hide done.** A toggle chip *Hide done* stands next to the filter chips and acts on *All* only:
on, *All* leaves out every row that reads done. A folder row reads done when the folder is done; a
row with subfolders when every rateable folder with photos in its scope is done (*Done · all n
folders*, FOLDERS-009), so with *Include subfolders* on, when every folder inside it is done. Under
*Suggested* the chip shows on and locked, as *Suggested* already leaves done folders out; under
*New photos* it shows off and locked, as that filter lists exactly the done folders with new
photos. The toggle is saved per user as the setting `foldersHideDone`, off by default, and holds on
every level; opening a level still shows *All* (FOLDERS-009.22).

While it hides rows, a line under the filters reads *n done folders hidden · Show*; when it hides
every row of the level, the line reads *Every folder here is done.* with *Show done folders* in
place of the empty list. *Show* and *Show done folders* turn the toggle off. A done row keeps its
*Done* badge and its *n new* badge (FOLDERS-002.9) wherever it shows.

## Acceptance criteria

### FOLDERS-002.1 – Suggested

- **Given** rows: open with undecided photos, complete not done, done, read-only open, open with
  no undecided photos and no photos
- **When** the filter *Suggested* applies
- **Then** only the first two remain, the complete one first

### FOLDERS-002.2 – Suggested order

- **Given** three suggested folders with different scores and two with equal scores
- **When** they are sorted by *Suggested*
- **Then** the order is complete first, then score descending, then undecided photos descending,
  then path

### FOLDERS-002.3 – New photos

- **Given** a done folder with 140 photos that had 138 at *Mark done*, one with the same count, one
  with fewer, and an open folder
- **When** the filter *New photos* applies
- **Then** only the first remains with *n new* = 2; the others have 0 new

### FOLDERS-002.4 – All

- **Given** any rows
- **When** the filter *All* applies
- **Then** every row remains, read-only and done ones too

### FOLDERS-002.5 – The explicit sorts

- **Given** rows with different undecided photos, bytes, capture times and names
- **When** each sort applies
- **Then** the order is as the table says, with ties broken by path and missing capture times last

### FOLDERS-002.6 – Year headings

- **Given** rows from three years and one without a capture time
- **When** sorted by *Oldest* and by *Newest*
- **Then** the groups follow the sort, each headed by its year, the last headed *Unknown year*; other
  sorts have no year headings

### FOLDERS-002.7 – Root groups

- **Given** rows below two roots and a chosen root of *All roots*, then of one root
- **When** the list is built
- **Then** all roots show one group per root with rows, in the roots' order; one root shows its
  rows alone, and with a single root there are no root groups

### FOLDERS-002.8 – Filter counts

- **Given** the rows of the chosen root
- **When** the filter chips are built
- **Then** each shows how many rows its filter keeps

### FOLDERS-002.9 – The badge

- **Given** a done folder with 12 new photos
- **When** its badge is built
- **Then** it reads `12 new`; a folder without new photos has none

### FOLDERS-002.10 – The next suggested folder

- **Given** rows: the open folder, now done, a complete one, one with undecided photos and a
  read-only one
- **When** the grid asks for the folder after the open one
- **Then** it is the complete one, the first of *Suggested* other than the open folder; with no
  other suggested folder there is none

### FOLDERS-002.11 – Direction

- **Given** rows with different names, bytes and decided shares, two of them tied
- **When** *Name*, *Size* and *Progress* apply ascending and descending
- **Then** each direction reverses the order of the sort key, the tied rows stay in natural path
  order (2 before 10) in both; the defaults are *A–Z*, *Largest* and *Least done*, and the other
  sorts have no direction

### FOLDERS-002.12 – Progress without photos

- **Given** rows with 0 %, 50 % and 100 % decided photos and one without photos
- **When** *Progress* applies in either direction
- **Then** the folder without photos comes last both times

### FOLDERS-002.13 – Size share and totals

- **Given** the rows the list shows, the largest of 8 GB, one of 2 GB and one of 0 bytes
- **When** the size bars and the totals are built
- **Then** each bar is the row's share of the largest row (100 %, 25 %, 0 %), all bars are 0 when
  every row is empty, and the totals count the rows and add their bytes

### FOLDERS-002.14 – Hide done on All

- **Given** the rows of a level: an open folder, a done folder, a done folder with new photos, a
  row with subfolders all done, and a row with subfolders one of which is open
- **When** *All* applies with *Hide done* off, then on
- **Then** off shows all five; on shows the open folder and the row with one open subfolder, and
  counts 3 rows hidden

### FOLDERS-002.15 – Locked under Suggested and New photos

- **Given** *Hide done* saved off, then on
- **When** the filter is *Suggested*, then *New photos*
- **Then** the chip shows on and locked under *Suggested* and off and locked under *New photos*
  either way, and the rows are those of the filter; under *All* it shows the saved state and can
  be pressed

### FOLDERS-002.16 – The hidden line

- **Given** *All* with *Hide done* on and 2 of 5 rows done, then all 5 done, then none done
- **When** the line under the filters shows
- **Then** it reads *2 done folders hidden · Show*, then *Every folder here is done.* with *Show
  done folders* and no list, then nothing; *Show* and *Show done folders* turn the toggle off

### FOLDERS-002.17 – Saved per user and on every level

- **Given** a user without the setting `foldersHideDone`
- **When** *Folders* shows, the user turns *Hide done* on, opens another level and reloads the app
- **Then** it was off the first time, the opened level shows *All* with the done rows hidden, and
  it is still on after the reload

### FOLDERS-002.18 – The Done badge

- **Given** a done folder with 12 new photos and a row whose subfolders are all done
- **When** the rows show
- **Then** the first carries the badges *12 new* and *Done …*, the second the badge *Done · all n
  folders*

## Out of scope

The score: FOLDERS-001. Marking done and the endpoints: the folder summary and done status
specs. Rendering: the *Folders* screen.

## History

| Date | Change |
|---|---|
| 2026-11-22 | Written with M12 PR 4 |
| 2026-12-07 | FOLDERS-002.10: the next suggested folder of the grid (#224) |
| 2026-12-07 | *Largest* became *Size*; *Progress*; a direction for *Name*, *Size*, *Progress*; size share and totals (.11–.13, #222) |
| 2026-12-07 | *Hide done* on *All*, its hidden line and the setting `foldersHideDone` (.14–.18, #225) |

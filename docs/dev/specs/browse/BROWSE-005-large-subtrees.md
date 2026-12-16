# BROWSE-005 – Large subtrees

- Status: accepted
- Area: browse
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (subtree over 20,000 photos,
  sections that list when scrolled to); owner approval 2026-12-08
- Depends on: BROWSE-001, FOLDERS-005, FOLDERS-009, GRID-001, GRID-002, LISTING-001

## Purpose

A library root with *Include subfolders* holds far more photos than one listing may. *Browse*
shows such a subtree at once, lists each folder only when the person gets near it, and keeps its
numbers still while it does.

## Behaviour

- **Sections.** A folder selected in the tree with *Include subfolders* on whose subtree holds
  more than 20,000 photos shows one section per folder with photos, in the grid's folder order.
  Each section's header reads "⟨folder name⟩ ⟨n⟩". A smaller subtree lists at once and groups by
  folder as before (GRID-001), and so does every subtree while RAW and JPEG are paired from
  separate subfolders (SETTINGS-001).
- **Height first.** Every section takes its full height at once, from its photo count in the
  folder summaries (FOLDERS-005), so the scroll bar is right from the start and nothing below
  jumps when a section is listed. While only the flag filter narrows the grid, a section not yet
  listed is as high as its summary's photos of the pressed flags.
- **Listing near the viewport.** A section is listed (LISTING-001) when it comes within one
  viewport height of the visible area; until then it shows placeholder tiles and its header adds
  "listing this folder…". At most two sections are listed at a time; the nearest first. Each
  section lists its folder alone, without its subfolders.
- **The limit per folder.** The 20,000 picture limit (LISTING-001.6, GRID-001.11) applies to each
  section, not to the subtree. When the subtree holds more than 20,000 photos a notice above the
  grid reads "⟨n⟩ photos in this subtree: each folder lists when you scroll to it.". A single
  folder over the limit shows the notice of GRID-001.11 above the grid, summed over such folders,
  and its section is as high as the 20,000 photos it lists.
- **Counts at once.** The flag chips, the count line and the progress of a subtree count a section
  not yet listed from its folder summary's `picked`, `rejected` and `undecided`, and a listed one
  from its photos, so they are final when the subtree opens and do not grow while sections list;
  a decision changes them at once by one. With any filter other than the flag filter the shown
  count covers only the listed sections and reads "⟨s⟩+ shown" until every section is listed.
- **Keys.** End scrolls to the last section, lists it and then focuses its last photo; the grid is
  busy (APP-005) until then. The arrows and the loupe step over a section not yet listed to the
  next listed photo; listing it first is open work (`TODO.md`).
- **Errors.** A section whose listing fails shows its own error row with *Try again*; the other
  sections stay usable.

## Acceptance criteria

### BROWSE-005.1 – A large subtree opens at once with its full height

- **Given** `Photos` with 60 folders and 48,000 photos, *Include subfolders* on
- **When** the user selects `Photos`
- **Then** the grid's scroll height covers 48,000 tiles, the notice reads "48,000 photos in this
  subtree: each folder lists when you scroll to it.", and only sections near the viewport are
  listed

### BROWSE-005.2 – A section lists when scrolled near

- **Given** the subtree of BROWSE-005.1 at the top
- **When** the user scrolls to the 30th section
- **Then** that section lists, its placeholders turn into tiles, and the sections between were not
  listed

### BROWSE-005.3 – Listing does not move what is on screen

- **Given** a section in view whose neighbour above is not listed yet
- **When** the neighbour lists
- **Then** the tiles in view do not move

### BROWSE-005.4 – The limit applies per folder

- **Given** a subtree of 3 folders with 15,000 photos each
- **When** every section is listed
- **Then** all 45,000 photos show and no section shows the 20,000 notice of GRID-001.11

### BROWSE-005.5 – Chip counts are final at once

- **Given** a subtree whose summaries count 12,000 picked, 30,000 undecided and 6,000 rejected
- **When** it opens and sections list
- **Then** the chips read 12,000, 30,000 and 6,000 from the first render and do not change while
  sections list

### BROWSE-005.6 – A decision moves the counts by one

- **Given** the subtree of BROWSE-005.5
- **When** the user rejects an undecided photo
- **Then** the chips read 12,000, 29,999 and 6,001

### BROWSE-005.7 – A rating filter marks a partial count

- **Given** the subtree with 2 of 60 sections listed and the filter *Rating at least 3★*
- **When** the count line renders
- **Then** it reads "48,000 photos · ⟨d⟩ decided · ⟨s⟩+ shown"

### BROWSE-005.8 – A failed section fails alone

- **Given** a subtree whose 3rd section's listing answers 500
- **When** it is scrolled to
- **Then** the section shows an error row with *Try again* and the other sections list and stay
  usable

### BROWSE-005.9 – End lists the last section

- **Given** a large subtree at the top
- **When** the user presses End
- **Then** the last section lists and its last photo is focused

### BROWSE-005.10 – Only a subtree over the limit lists by section

- **Given** `Photos` with `A` of 15,000 and `B` of 5,001 photos, RAW and JPEG in the same folder
- **When** the user selects `A`, turns *Include subfolders* on, then selects `Photos`
- **Then** `A` opens whole both times, `Photos` opens by section, and the view stays *Browse*

### BROWSE-005.11 – The decided count is the folder row's

- **Given** a section not listed with 10 photos, 1 picked, 1 rejected, 5 undecided, and 3 unflagged
  in a done series
- **When** the count line renders
- **Then** the section adds 5 decided, the photos less its `undecided` as *Folders* and *Recent*
  count them, never only its picked and rejected

## Out of scope

- The folder tree itself: BROWSE-001.
- Raising the 20,000 limit for one folder: LISTING-001.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | Implemented: sections only above 20,000 photos, a folder's cap notice above the grid, counts of listed sections from their photos, arrows and loupe into unlisted sections left open. |
| 2026-12-16 | The decided count of a section not listed is its photos less its undecided, so pictures in done series count as in *Folders* (BROWSE-005.11). |

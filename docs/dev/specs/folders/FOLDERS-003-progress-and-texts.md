# FOLDERS-003 – Library progress and texts

- Status: accepted
- Area: folders
- Origin: ADR 0049 Library progress (P1), `docs/dev/mockup/folders/index.html`
- Depends on: FOLDERS-002

## Purpose

Counts how far the library has come, in total and per root, and words what the *Folders* screen says.

## Behaviour

Only rows below a library root count. The *progress* of a set of rows has: the photos in done
folders as a share of all photos (the headline, rounded to whole percent), the folders done of all
folders, the folders marked done in the current calendar month (UTC, from an injected clock), and
the share of decided photos (all but the undecided, FOLDERS-006.19) of all photos, and the folders
without photos, which the list shows no card for. With no photos every share is 0. *Decided* is
one definition everywhere: picked, rejected, or unflagged in a done series or a done folder but
its *n new*, over all photos of the folder.

## Acceptance criteria

### FOLDERS-003.1 – The headline

- **Given** rows of which two are done, with 600 of 1,000 photos
- **When** the progress is built
- **Then** the headline is 60 % and the folders done count the two

### FOLDERS-003.2 – Per root

- **Given** rows below two roots and a row below none
- **When** the progress is built
- **Then** the total covers the rows below the roots, and each root has its own progress, in the
  order of the roots

### FOLDERS-003.3 – Done this month

- **Given** a clock at the end of November and folders marked done in October, at the start of
  November and at the end of November
- **When** the progress is built
- **Then** the two of November count

### FOLDERS-003.4 – Decided share

- **Given** rows with picked and rejected photos, and a done folder with unflagged photos
- **When** the progress is built
- **Then** the decided share is the photos less the undecided ones of all photos, the done
  folder's unflagged photos decided

### FOLDERS-003.5 – An empty library

- **Given** no rows, or rows without photos
- **When** the progress is built
- **Then** every share is 0 % and nothing divides by zero

### FOLDERS-003.7 – Folders without photos

- **Given** rows and, per root, the server's count of folders without photos (FOLDERS-005.25)
- **When** the progress is built, in total and per root
- **Then** it takes that count as `withoutPhotos` and adds it to `folders`, so the summary line
  and the note of FOLDERS-007.23 agree

### FOLDERS-003.6 – The texts

- **Given** the filters, sorts, a progress and rows
- **When** the texts are built
- **Then** they read as the mockup: the chip and sort labels, `590 of 1,000 photos open, 1 of 18
  folders done`, `2 this month`, `41 % of all photos decided`, `Complete · not marked
  done`, `Done 2026-11-02 · by Andy`, `Read-only`, `Updating 12 folders`, `No folders here.`,
  `2 roots · 18 folders · 14,120 photos` (singular for one), `8 folders · 29.4 GB` (singular for
  one) and the direction labels `A–Z`, `Z–A`, `Largest`, `Smallest`, `Least done`, `Most done`

## Out of scope

Rendering and the statistics page: the *Folders* screen and STATS-001.

## History

| Date | Change |
|---|---|
| 2026-11-22 | Written with M12 PR 4 |
| 2026-12-03 | Folders without photos are counted (review 2026-12-02 U2) |
| 2026-12-05 | The headline is one sentence of open photos and done folders (.6; review 2026-12-02 D2) |
| 2026-12-07 | The listed folders' totals and the direction labels (.6, #222) |
| 2026-12-12 | The decided share counts all but the undecided photos, a done folder's unflagged ones decided (.4, FOLDERS-006.19) |

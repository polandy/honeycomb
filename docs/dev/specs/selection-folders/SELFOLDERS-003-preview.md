# SELFOLDERS-003 – The preview: the folder list, the folder detail and the trip tag

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (variant A on phone, desktop and
  iPad; screens 3 and 4; the tag-name decision); ADR 0104; the owner's decision of 2026-12-18
  (slideshow folders and their tag)
- Depends on: SELFOLDERS-001, SELFOLDERS-002, SERIES-010, TAGS-001

## Purpose

After the scan the user checks, one trip at a time, what will happen before anything is written.
The preview is the list of selection folders (variant A), because the owner thinks in trips: each
row shows at a glance which classes a trip holds, a folder can be left out with one tick, and a
folder opens its pairs.

## Behaviour

- **Totals.** Above the list: "23 folders · 2,010 photos", "Scanned <date>" with *Scan again*, one
  stacked bar of the five classes over every ticked folder and its legend ("701 identical, 268
  re-encoded, 216 edited, 240 DNG only, 585 no original"). The bar's segments take colours from
  Nextcloud variables, each with 3:1 against its neighbours; the legend names every class with its
  count, so colour is never the only carrier.
- **Folder row.** Per scanned folder: a checkbox (ticked, as the scan covers only the
  folders ticked in SELFOLDERS-001; unticked leaves the folder out of every step), the folder name,
  its photo count, its own stacked bar and legend, and the folder state of SELFOLDERS-006. A folder
  with *No original* photos says so in its legend; the bar shows it in the same segment order as
  the totals. Pressing the row (not the checkbox) opens the folder detail.
- **Folder detail.** Title: the trip (`trip-asia-2009`); then the folder's bar, the kind switch, the
  trip tag and the trip folder ("Trip folder: 01-city-a … 06-city-f": the folders holding its
  originals, by path, the first and the last when there are more than two), class chips *All 367*,
  *Identical 148*, … to filter the pairs (one chip at a time; *All* by default), then the pairs.
- **A pair** shows the copy's thumbnail, an arrow, the original's thumbnail (or "none" for *No
  original*), the class chip, both names (`016-IMG_3107 ↔ 01-city-a/IMG_3107`) and a note: the rule
  that matched (*DocumentID*, *hash*, *EXIF*), *resaved* for *Re-encoded*, the reason for *Edited* or
  *No original* (*pixels differ*, *could not compare the pixels*, *the RAW differs*, *no match*,
  *ambiguous match*, *could not be read*), "2 copies" or "2 originals" where SELFOLDERS-002 says
  so.
- **Looking at a pair.** A pair's thumbnails are one button. It opens the copy (A) and its original
  (B) in the two-photo compare (SERIES-010), named "From Selection folders"; a *No original* pair,
  *Not a copy* included, opens the copy in the loupe. Both lie over the page, which keeps its open
  folder, chip and scroll place; closing gives the pressed button the focus again. Both only look:
  no *Pick*, *Unflag*, *Reject*, rating, label, winner mode or *Undo*, no swipe, tag, rotation or move,
  no first-use guide, and nothing
  is written. The pair's files are asked by file id (`POST …/selection-folders/photos`, at most
  100), and the server answers only those the user can read (ADR 0104). A shown photo missing from
  the answer (gone, not readable or somebody else's) opens nothing: "\<name> is gone, or you cannot
  read it. Scan again to update the list.", and a failed request "The photos could not be opened.
  Try again.". A missing sidecar or second member is left out. While the files are read the pair's
  button is busy and a further press asks nothing; opening another folder, the scope screen or a
  confirm, or changing a pair, drops the answer.
- **Per pair, under *More*:** *Exclude* leaves the pair out of steps 1 to 3; the pair stays dimmed
  with "Excluded" and *Include* takes it back. *Not a copy* turns a matched pair into *No original*
  ("marked not a copy"): it gets the tag itself and is never trashed; *Undo not a copy* takes it back.
  Both are kept on the server with the scan (ADR 0104) and change the counts at once (F0).
- **The folder's kind.** Every scanned folder is a *selection* or a *slideshow* folder: the kind
  its name gives as a candidate (SELFOLDERS-001), *selection* when its name gives none, until the
  user switches it. The detail shows the group *Kind* with the two buttons *Selection* and
  *Slideshow*, the folder's kind pressed; pressing the other switches the kind, its tag prefix at
  once, and the server keeps it with the scan (`PUT …/folders/{folder id}` with `kind`, stored in
  `honeycomb_selfolders_folders.kind`, null for the kind of the name). A trip the user edited
  stays. Once the folder's tags are written the switch is disabled with the reason of *Edit tag*.
- **The trip tag.** A selection folder's tag is `Selektion/<trip>`, a slideshow folder's
  `Diashow/<trip>`. `<trip>` is the folder name without a leading `selektion`, `selection`,
  `auswahl`, `diashow` or `slideshow` (any case; `dia-show`, `slide_show` and `slide show` too)
  and the separators after it (`-`, `_`, space), then without a leading running number and its
  separator (`01-`). The detail shows "Tag: Selektion/trip-asia-2009" with *Edit tag*; the edit
  takes text that is a valid single tag name (XMP-004: no `/`, no `|`, not empty after trimming) and
  says why otherwise. The edit is possible until the folder's tags are written (SELFOLDERS-004).
- **Layouts.** Phone (below 520 px): the list, and the detail as its own view with *Back to
  Selection folders*; the step footer stays at the bottom of both (SELFOLDERS-004). Tablet landscape
  and desktop (from 900 px): the list left (38 %), the open folder's detail right, the open row
  outlined with the primary colour and `aria-current`; the pairs in a grid of four columns from
  1280 px, three below. Targets are at least 44 px on touch; nothing scrolls sideways.
- **States.** Before any scan: the scope screen (SELFOLDERS-001). A folder without copies: "No photos
  in this folder". A chip filter with no pair: "No <class> photos in this folder" with *Show all*. A
  failed load of the scan: `ListFailedState` with *Try again*.

## Acceptance criteria

### SELFOLDERS-003.1 – The totals bar and legend

- **Given** a scan of 23 folders with 701 identical, 268 re-encoded, 216 edited, 240 DNG only and
  585 no original copies
- **Then** the top reads "23 folders · 2,010 photos", the bar has five segments in that order, and
  the legend names each class with its count

### SELFOLDERS-003.2 – One row per folder

- **Given** that scan
- **Then** every folder has a row with a checkbox, its name, its count, its bar and its legend; a
  class with no copy in the folder has no segment and no legend entry

### SELFOLDERS-003.3 – Unticking leaves a folder out

- **Given** a ticked folder with 148 identical copies
- **When** the user unticks it
- **Then** the totals bar and the step counts drop by its copies at once, and none of its files is
  written, trashed or moved by a later step

### SELFOLDERS-003.4 – The folder detail and its chips

- **Given** the folder `selektion-trip-asia-2009` with 367 copies
- **When** the user opens its row and presses the chip *Edited 31*
- **Then** the detail shows the trip, the tag, the trip folder and only the 31 edited pairs; *All*
  shows the 367 again; a chip with no pair shows "No edited photos in this folder" with *Show all*

### SELFOLDERS-003.5 – A pair names its class, names and reason

- **Given** pairs of every class
- **Then** each shows both thumbnails (or "none"), the class chip, both names and its note: the
  matching rule, *resaved*, the reason, "2 copies" or "2 originals" as applies

### SELFOLDERS-003.6 – A pair opens the compare

- **Given** an *Edited* pair
- **When** the user presses it
- **Then** the copy and its original open in the two-photo compare; a *No original* pair opens the
  copy in the loupe

### SELFOLDERS-003.14 – A file that cannot be opened

- **Given** a pair whose original was deleted since the scan, is not readable for the user, or whose
  id belongs to somebody else
- **When** the user presses it
- **Then** the server answers no entry for that file, nothing opens, and the page says which photo
  is missing

### SELFOLDERS-003.15 – Looking decides nothing

- **Given** the compare or the loupe opened from a pair
- **When** the user presses `P`, `X`, `U`, `W`, `N` or `Ctrl Z`, or swipes
- **Then** no flag, tag or file changes; no flag button, winner mode or *Undo* is offered

### SELFOLDERS-003.16 – One press, and no late opening

- **Given** a pressed pair whose files are not answered yet
- **Then** its button is busy and pressing it again asks nothing
- **When** the user goes back to the folder list
- **Then** the later answer opens nothing

### SELFOLDERS-003.7 – Exclude and include a pair

- **Given** an *Identical* pair
- **When** the user chooses *Exclude* under its *More*
- **Then** the pair is dimmed with "Excluded", the step counts drop by one, and after a reload it is
  still excluded; *Include* takes it back

### SELFOLDERS-003.8 – Not a copy

- **Given** a *Re-encoded* pair
- **When** the user chooses *Not a copy*
- **Then** the pair becomes *No original* "marked not a copy", the trash count drops by one and the
  tag count stays; *Undo not a copy* restores its class

### SELFOLDERS-003.9 – The trip tag from the folder name

- **Given** folders `selektion-trip-a-2010`, `Selektion_03_Rom 2015` and `Auswahl Norwegen`
- **Then** their tags are `Selektion/trip-a-2010`, `Selektion/Rom 2015` and `Selektion/Norwegen`
- **And** the slideshow folders `Diashow Rom 2015`, `diashow-trip-a`, `Slide_Show 02 Kreta` and
  `Slideshow` take `Diashow/Rom 2015`, `Diashow/trip-a`, `Diashow/Kreta` and `Diashow/Slideshow`

### SELFOLDERS-003.10 – Editing the trip tag

- **Given** a folder not yet tagged
- **When** the user edits its tag to `Asia 2009`
- **Then** the tag reads `Selektion/Asia 2009`; text with `/`, `|` or only spaces is refused with
  the reason; a folder whose tags are written offers no edit (SELFOLDERS-004.8)

### SELFOLDERS-003.13 – Switching a folder between selection and slideshow

- **Given** the scanned slideshow folder `Diashow Rom 2015` and the selection folder `Auswahl 2011`,
  neither tagged
- **Then** the detail of the first shows *Slideshow* pressed and "Tag: Diashow/Rom 2015", the second
  *Selection* pressed and "Tag: Selektion/2011"
- **When** the user presses *Selection* in the first
- **Then** its tag reads `Selektion/Rom 2015` at once and after a reload, step 1 writes that tag,
  and the switch fits a phone (427 px) and a desktop (1440 px) without scrolling sideways; once the
  folder's tags are written the switch is disabled

### SELFOLDERS-003.11 – Phone layout

- **Given** a phone width of 427 px
- **Then** the list fills the width, a row opens the detail as its own view with *Back to Selection
  folders*, every target is at least 44 px and nothing scrolls sideways

### SELFOLDERS-003.12 – Tablet and desktop layout

- **Given** a width of 1180 px or 1440 px
- **Then** the list and the open folder's detail stand side by side, the open row is outlined and
  carries `aria-current`, and the pairs form three (1180 px) or four (1440 px) columns

## Out of scope

- A view grouped by class across all folders (variant B, not approved).
- Changing a pair's original by hand.

## History

| Date | Change |
|---|---|
| 2026-12-14 | Written from the approved mockup and the owner decisions of 2026-12-14 |
| 2026-12-14 | P1 merged without SELFOLDERS-003.6: until the compare takes file ids, each thumbnail opens its file in Files in a new tab; `PUT …/pairs/{copy id}` keeps *Exclude* and *Not a copy*, `PUT …/folders/{folder id}` the tick and the trip |
| 2026-12-18 | Slideshow folders (owner decision 2026-12-18): the kind of a folder, its tag `Diashow/<trip>` (SELFOLDERS-003.9) and the switch (SELFOLDERS-003.13) |
| 2026-12-29 | SELFOLDERS-003.6 is no gap: the thumbnails open the compare or the loupe, view only (.14, .15), and no longer a file in Files |

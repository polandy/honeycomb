# GRID-002 – Filters, flag filter, progress and sort

- Status: implemented
- Area: grid
- Origin: `docs/dev/plan.md` M2.5, Culling workflow items 6–7, Grid, filters and sort,
  Sort order; Q8, Q9, Q18
- Depends on: GRID-001, DECISIONS-001

## Purpose

The flag filter and the filter bar narrow the grid to the pictures a pass is about; the progress shows
how far the cull is; the sort orders the pictures by file name or capture time.

## Behaviour

- **Flag filter:** three toggle chips in the toolbar, *Picked*, *Unflagged* and *Rejected*, each
  with its flag icon. They combine; none pressed shows every picture.
  *Picked* and *Unflagged* are pressed by default. A pressed chip is outlined with a thick accent
  border and a light accent fill, never a filled primary button. The filter bar has no flag group:
  the toolbar chips are the only flag filter.
- **Filter bar:** collapsible, toggled from the toolbar, which counts the active filter groups.
  Groups: rating (*Any*, 0–5 and a comparison button cycling *at least → at most → exactly*),
  colour label (nine swatches), pairing (*Pairs*, *JPEG only*, *RAW only*), *Keep RAW*
  (*Marked*, *Not marked*), edit (*Edited*: the photos with an edit, EDIT-007), tags
  ([TAGS-004](../tags/TAGS-004-tag-filter-and-tile.md): a picture needs every chosen tag) and, for
  a cull of several folders, folder. OR within a group, AND across groups. *Clear filters* resets
  every group, the flag filter to its default.
- **Progress:** "x of y photos decided" as text and as a bar, over all pictures of the cull;
  "· n photos shown" follows it while the filters hide pictures.
- **Sort:** *File name* or *Capture time* in the ⋯ menu. One folder starts by file name, several
  by capture time. A picture without a capture time sorts by modification time; ties by file
  name, compared numerically on the user's locale. Opening a folder set resets filters and sort.
- **Empty view:** "No photos left to cull" (only the default flag filter) offers *Show all*; no
  match offers *Clear filters*; empty folders say so, offer *Change folders* and point at the
  *File types* setting.
- **Views (ADR 0092).** The flag filter's default and the toolbar count depend on the view
  (BROWSE-002): *Browse* opens with no chip pressed and shows the count line "⟨n⟩ photos · ⟨d⟩
  decided" (plus " · ⟨s⟩ shown" while filtered) in place of the progress; *Cull* keeps the
  default and the progress above. *Filters* and `\` work in both. The chip counts of a subtree
  come from the folder summaries and are final at once (BROWSE-005).

## Acceptance criteria

### GRID-002.1 – Flag filter default

- **Given** pictures picked, rejected and unflagged
- **When** a cull opens
- **Then** *Picked* and *Unflagged* are pressed and the grid shows all but the rejected

### GRID-002.2 – Flag chips combine

- **Given** the flag filter
- **When** the user presses any combination of *Picked*, *Unflagged* and *Rejected*, or none
- **Then** the grid shows the pictures with one of the pressed flags, or every picture when none is
  pressed, and the filter bar shows no flag chips

### GRID-002.3 – Rating filter

- **Given** the rating group
- **When** the user picks N stars and cycles the comparison
- **Then** pictures with at least, at most or exactly N stars pass; *Any* is selected while no
  rating is chosen, disables the comparison, and *Any* or the pressed star chip turns the filter
  off

### GRID-002.4 – Chip groups

- **Given** the colour label, flag, pairing, *Keep RAW* and folder groups
- **When** the user switches chips in one group
- **Then** a picture passes when it matches any chosen chip of that group; a cull of one folder
  has no folder group

### GRID-002.5 – Groups combine

- **Given** filters in several groups
- **When** the grid filters
- **Then** a picture passes only when it matches every active group, and the bar says so and how
  many photos pass

### GRID-002.6 – Clear filters and the count

- **Given** active filters
- **When** the user clears them
- **Then** every group resets, the flag filter to its default; the toolbar counts each group that
  has a choice, each chosen tag as one, the flag filter when it differs from its default, and
  *Clear filters* is disabled while none is active

### GRID-002.7 – Progress

- **Given** a cull
- **When** the toolbar renders
- **Then** it shows "x of y photos decided" over all pictures of the cull (decided = picked or rejected)
  as text and a bar, empty when none exists; the same number the recent folder set saves; while the
  filters hide pictures of the cull the text goes on with "· n photos shown" (n: the pictures the grid
  shows), so the filter never changes the progress

### GRID-002.8 – Default sort and the sort menu

- **Given** a folder set
- **When** it opens
- **Then** one folder sorts by file name and several by capture time, and the ⋯ menu switches the
  order

### GRID-002.9 – Capture time and ties

- **Given** pictures with and without a capture time
- **When** they sort by capture time
- **Then** the RAW member's capture time counts, else the rendered member's, else the
  modification time, and ties go by file name in numeric order (`IMG_2` before `IMG_10`)

### GRID-002.10 – A new folder set starts unfiltered

- **Given** active filters and a chosen sort
- **When** the user opens another folder set
- **Then** the filters and the sort reset to their defaults

### GRID-002.11 – Empty views

- **Given** a view that shows nothing
- **When** the folders hold no photos, the default flag filter leaves nothing, or no picture matches
- **Then** the grid says which, offers *Show all* (no flag pressed) for the flag filter and
  *Clear filters* for filters, and, when the folders hold no photos, *Change folders* opens the
  folder picker and a hint names the *File types* setting

### GRID-002.12 – One icon per flag

- **Given** the flags *picked*, *rejected* and *unflagged*
- **When** the action bar, the flag filter or a thumbnail shows them
- **Then** each uses the same icon everywhere: a filled flag, a flag with an X and an outline flag;
  each button keeps its label

### GRID-002.13 – The chips show icon and count below 1024 px, and the name from it

- **Given** an open cull
- **When** the window is narrower than 1024 px
- **Then** each flag chip shows its icon and the number of pictures of that flag in the cull,
  whatever the filters hide; its name stays in its label and tooltip
- **When** the window is 1024 px or wider
- **Then** the chips show icon, name and count ("Picked 4")

## Out of scope

The filter toggle key (KEYS-001), the decisions themselves (DECISIONS-001).

### GRID-002.14 – A photo the user rejects stays in place

- **Given** the default flag filter and a shown picture
- **When** the user rejects it
- **Then** it stays in its place, dimmed (GRID-001.26), until another folder set opens or the page
  reloads; after that the default filter hides it, and the first reject's toast says "Rejected
  photos are hidden; show them with the Rejected filter." (LOUPE-003.9)

### GRID-002.15 – A pressed chip keeps its width

- **Given** a flag chip
- **When** the user presses it or releases it
- **Then** its width does not change, so the chips next to it stay put

### GRID-002.16 – Browse opens with every photo shown

- **Given** a folder of 10 photos, 3 of them rejected
- **When** it opens in *Browse*
- **Then** no flag chip is pressed and 10 tiles show

### GRID-002.17 – Browse shows a count line instead of the progress

- **Given** *Browse* on a folder of 10 photos with 7 decided and the chip *Picked* pressed over 4 picked
- **When** the second toolbar row renders
- **Then** it reads "10 photos · 7 decided · 4 shown" and shows no progress bar

### GRID-002.18 – A subtree's chip counts are final at once

- **Given** a subtree whose summaries count 12,000 picked, 30,000 undecided and 6,000 rejected
- **When** it opens and its sections list
- **Then** the chips read 12,000, 30,000 and 6,000 from the first render on (BROWSE-005.5)

### GRID-002.19 – The group *Edit*

- **Given** a folder with three edited photos of four
- **When** the user presses *Edited* in the group *Edit* of the filter bar
- **Then** exactly those three show, the toolbar counts one more active filter, and *Clear filters*
  releases the chip

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M2.5 (#43) |
| 2026-11-11 | The scope control becomes a combinable flag filter (owner) |
| 2026-11-24 | Empty folders offer *Change folders* and a *File types* hint (#380, owner) |
| 2026-12-04 | Outlined flag chips with counts, no flag group in the filter bar (review 2026-12-02 D1, D4) |
| 2026-12-04 | GRID-002.13: icon and count chips below 1024 px (review 2026-12-02 D6) |
| 2026-12-03 | The toolbar keeps the cull's progress and suffixes "· n photos shown" (review 2026-12-02 U2) |
| 2026-12-04 | A rejected photo stays dimmed in place until the folder set changes (.14; review 2026-12-02 U5) |
| 2026-12-05 | A pressed chip keeps its width (.15) |
| 2026-12-08 | The view sets the flag filter's default and the count line (GRID-002.16–.18, ADR 0092) |
| 2026-12-08 | GRID-002.18 implemented: the chips count a subtree's sections not listed from their summaries (BROWSE-005) |
| 2026-12-24 | The group *Edit* with the chip *Edited* (.19, EDIT-007.4, task T18) |

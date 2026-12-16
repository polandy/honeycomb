# DUPLICATES-004 – The Duplicates page: run status, group list and tier tabs

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`,
  *Where it sits in the UX concept*; mockup `docs/dev/mockup/duplicates.html`), build slice X3
- Depends on: DUPLICATES-002, DUPLICATES-003, APP-001, APP-005

## Purpose

*Duplicates* is a page of its own beside *Similarity*. It runs and shows the library hashing and
lists the duplicate groups with their suggested keeper. Opening a group is DUPLICATES-005; the batch
and the cleanup (X5, X6) are not part of it: the page removes nothing.

## Behaviour

- The navigation has an entry *Duplicates*; it opens the page inside the app. The old address
  `/apps/honeycomb/duplicates` leads to it (`#open=duplicates`).
- **Run card.** It shows the run of DUPLICATES-003: idle with *Scan library* (*Scan again* once
  the run has hashed photos); running as a progress line "Hashing 12,480 of 48,200 photos", a bar, the
  count of each phase and *Stop*. A running run is a background job *Duplicates* in the navigation's job
  list. The run is asked for when the page opens and every 10 s while it runs, also while the page is
  closed; the groups are listed again whenever the run's `done` or state changed.
  Without library roots the card says so and
  offers no scan.
- **Loading the list.** The page asks for the groups in pages of 500 (DUPLICATES-002.14), shows
  the first page at once and appends each next page as it arrives, dropping a group it already
  shows; tabs, counts, sort, the filter and *Select all suggested* work on what has arrived. A new
  listing (the run changed, a cleanup ended) drops the pages still coming of the older one. A
  page that fails keeps the groups shown and says the list could not be loaded.
- **Group list.** One row per group: the lead's thumbnail of the keeper (else the first copy), the
  tier chip (icon and word), the copy count, "saves 18.4 MB" and one line: the keeper's file name
  with the reason ("Keeps IMG_2041.jpg: has a RAW"), or *Needs a decision* or *Check this one*.
  Reason words by rule: `folder` is in your preferred folder, `pair` has a RAW, `original` is the
  original, `pixels` has the most pixels, `metadata` has the most metadata, `oldest` is the oldest.
- **Tier tabs:** *All*, *Exact copies*, *Same image*, each with its count, and a fourth, disabled
  link *Near-duplicates and bursts: see the series in the cull* beside them, not a tab: it is a real
  link to the cull and closes the page to it, where the series are (owner task U4, 2026-12-15).
- **Intro.** The sentence under the title says that Duplicates finds copies of the same shot saved
  more than once, and that shots of one scene to choose among are series, in the cull.
- **Sort** *Most saved* (the server's order, the default) or *Tier*; the filter *Needs a decision*
  keeps the groups that have no keeper or are marked *Check this one*.
- Desktop: the list below the run card; phone: the same in one column with 44 px targets.
- Nothing is removed, moved or written without the confirmation of DUPLICATES-006.

## Acceptance criteria

### DUPLICATES-004.1 – The page opens from the navigation

- **Given** the app
- **When** the user chooses *Duplicates* in the navigation or opens the old address
- **Then** the page shows in place of the cull and loads the run and the groups

### DUPLICATES-004.2 – The run status

- **Given** a running run of 48,200 photos of which 12,480 are done
- **Then** the card reads "Hashing 12,480 of 48,200 photos", shows each phase's count and *Stop*,
  and *Stop* asks the server to stop the run

### DUPLICATES-004.3 – Scan

- **Given** an idle run and library roots
- **When** the user presses *Scan library*
- **Then** the server run is started and the card shows its progress; without roots no scan is offered

### DUPLICATES-004.4 – The group rows

- **Given** a group with a keeper, the rule `pair` and a saving of 18.4 MB
- **Then** its row shows the thumbnail, the tier chip, "2 copies", "saves 18.4 MB" and
  "Keeps IMG_2041.jpg: has a RAW"; a group without keeper reads *Needs a decision*, one with status
  `check` reads *Check this one*

### DUPLICATES-004.5 – The tier tabs

- **Given** two exact groups and one same-image group
- **When** the user presses *Same image*
- **Then** only that group is listed, the tabs carry the counts 3, 2 and 1, and *Near-duplicates and
  bursts: see the series in the cull* is a link, not a tab; pressing it closes the page to the cull

### DUPLICATES-004.6 – Sort and filter

- **Given** groups of both tiers and one that needs a decision
- **When** the user sorts by *Tier* or ticks *Needs a decision*
- **Then** the exact groups come first, each in the server's order; the filter lists only the groups
  that need a decision or a check

### DUPLICATES-004.7 – The job in the navigation

- **Given** a running run
- **Then** the navigation's job list shows the job *Duplicates* with its counts and *Stop*, and the
  job ends when the run is idle

### DUPLICATES-004.8 – The intro tells copies from series

- **Given** the Duplicates page
- **Then** its intro says it finds copies of the same shot and that shots of one scene to choose
  among are series, in the cull

### DUPLICATES-004.9 – Loading, and the scan button's label

- **Given** the page is open and the first page of groups has not arrived
- **Then** it reads "Loading groups…" in place of the tabs and rows, never "No copies found" and
  not the load error; once the first page arrived, an empty list reads "No copies found", and a
  failed first load reads the load error
- **And** the scan button reads *Scan again* when the run's `done` is above 0 and *Scan library*
  otherwise, whatever number of groups is listed

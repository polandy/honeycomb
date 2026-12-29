# DUPLICATES-004 – The Duplicates page: run status, group list and tier tabs

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`,
  *Where it sits in the UX concept*; mockup `docs/dev/mockup/duplicates.html`), build slice X3
- Depends on: DUPLICATES-002, DUPLICATES-003, APP-001, APP-005, DUPLICATES-008

## Purpose

*Duplicates* is a page of its own beside *Similarity*. It runs and shows the library hashing and
lists the duplicate groups with their suggested keeper. Opening a group is DUPLICATES-005, moving
copies to the trash bin DUPLICATES-006 and the batch DUPLICATES-007.

## Behaviour

- **Two views.** Under the run card two tabs, *By folder* and *By group*. The page opens on *By
  folder*, the folder pairs of DUPLICATES-008; *By group* is the group list below, unchanged. *By
  folder* shows no group list, and *By group* no pair list. Without folder pairs the page is the
  group list alone (the view's `folderPairs` is optional). The link to the series in the cull
  shows in both views.
- **Folder pairs (By folder).** One row per pair, the largest saving first ("Sorted by space to
  free"): both full paths, each with its kind as a word badge (*Trip*, *Other*, *Import*, *Export*,
  *Backup*, *Selection folder*, *Slideshow folder*; never colour alone), "412 copies" and the size,
  "98 % of this folder are copies" (the higher coverage of the two sides), "also in 1 more folder"
  when a group of the pair lies in a third folder, and the state: *No rule yet*, or *Handled in
  Selection folders* for a selection or slideshow folder, plus *Needs a decision (3)* when groups
  need one. A row is a button named by both full paths, the copies, the size and the state. It
  opens the pair: *By group* with only the groups that have a copy in both folders, a line "Groups
  in A and B" and *Show all groups*; *By folder* drops that filter. The kind badge is a read-only
  word; changing a folder's kind from the badge comes with the pair rule. The pairs load in pages
  of 500 like the groups.
- **Paths.** A path longer than the width's budget keeps its last segment and as many leading
  segments as fit the budget, and loses the rest of the middle (`Photos/2023/…/Camera`), so paths
  that differ in an early segment stay apart: 44 characters on a desktop (window wider than
  1199 px), 34 on a tablet (768 to 1199 px), 26 on a phone (up to 767 px). A path of fewer than three
  segments is never cut. The full path is the element's tooltip and the text a screen reader
  reads, and a long last segment wraps instead of widening the page.
  Rows of the shown list that would read alike in both folders keep the segments in which their
  paths differ and drop the others first, the first segment too if that makes them fit; a text
  still over the budget wraps. A line breaks after a `/` rather than inside a word.
- **Pair filters.** The library root (only with more than one root; a pair passes when either folder
  lies in the root), the kind (a pair passes when either folder has it), a folder search (both paths,
  without case) and *Needs a decision* (pairs with groups to decide). A filter that leaves no pair
  reads "No pair matches."; no filter is offered while there is no pair.
- **Loading, empty, failed.** Until the first page arrives a skeleton of rows (with "Loading folder
  pairs…" for a screen reader) stands in; a library without a pair reads "No folders share copies"
  as an empty state; a first page that fails reads "Could not load the folder pairs." with *Try
  again*. A later page that fails keeps the pairs shown. Pairs load again when a scan ends and after
  a cleanup.

- The navigation has an entry *Duplicates*; it opens the page inside the app. The old address
  `/apps/honeycomb/duplicates` leads to it (`#open=duplicates`).
- **Run card.** It shows the run of DUPLICATES-003: idle with *Scan library* (*Scan again* once
  the run has hashed photos); running as a progress line "Hashing 12,480 of 48,200 photos", a
  bar, the count of each phase and *Stop*. A running run is a background job *Duplicates* in the
  navigation's job list. The run is asked for when the page opens and every 10 s while it runs,
  also while the page is closed; the groups are listed again whenever the run's `done` or state
  changed. Without library roots the card says so and offers no scan.
- **Loading the list.** The page asks for the groups in pages of 500 (DUPLICATES-002.14), shows
  the first page at once and appends each next page as it arrives, dropping a group it already
  shows; tabs, counts, sort, the filter and *Select all suggested* work on what has arrived. A new
  listing (the run changed, a cleanup ended) drops the pages still coming of the older one. A
  page that fails keeps the groups shown and says the list could not be loaded.
- **Group list.** One row per group: the lead's thumbnail of the keeper (else the first copy), the
  tier chip (icon and word), the copy count, "saves 18.4 MB" (not while nothing
  would be freed) and one line: the keeper's file name
  with the reason ("Keeps IMG_2041.jpg: has a RAW"), or *Needs a decision* or *Check this one*.
  Reason words by rule: `folder` is in the folder your rule keeps, `pair` has a RAW, `original` is the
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
- **And** with a folder pair open, the tabs carry the pair's own totals from the server (its
  groups and tiers, the numbers its row shows), not the groups loaded so far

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

### DUPLICATES-004.10 – A path is cut in the middle by the width's budget

- **Given** the path `Photos/Handy-Backup/DCIM/Camera` (31 characters)
- **Then** it reads whole at the desktop (44) and tablet (34) budget and as
  `Photos/…/DCIM/Camera` at the phone budget (26); leading and trailing segments take turns
  while they fit, so paths that differ in a middle segment stay apart (`Photos/2023/…/170_FUJI`
  and `Photos/2024/…/170_FUJI`; `Photos/…/64G/170_CAM` and `Photos/…/128G/170_CAM`); a path of
  two segments is never cut however long; the full path is the tooltip and the text a screen
  reader reads

### DUPLICATES-004.16 – Rows of the pair list never read alike

- **Given** pairs whose paths shorten to the same two texts at the desktop, tablet or phone budget
- **Then** each such row also shows the shortest segment in which a path differs, more of them
  until no two different pairs read the same (`Photos/…/64G/…/170_CAM` and
  `Photos/…/128G/…/170_CAM`); the first segment goes before the text passes the budget
  (`…/Nikon-Body-12/…/170_CAM`); a path that only repeats a folder deeper shows the repeat
  (`…/Camera-card-backup/Camera-card-backup`); a differing segment longer than the budget stays
  whole and wraps, breaking after a `/` where one is near, without sideways scroll at 390 px;
  rows that already read differently, and two-segment paths, stay as they are

### DUPLICATES-004.11 – The pair filters

- **Given** pairs in `/Photos` and `/Pictures`, of several kinds, one with groups to decide
- **Then** the root, the kind, the search (without case, blanks around it ignored) and *Needs a
  decision* each keep only the pairs they match, together they all apply, the list is ordered by
  saving and "No pair matches." reads when none is left

### DUPLICATES-004.12 – The folder pairs are asked for in pages

- **When** the page asks for the pairs from offset 500, at most 250
- **Then** it calls `GET /api/v1/duplicates/folders?offset=500&limit=250`, and an answer that is no
  page of pairs (a missing array or total, an unknown kind or state) is refused

### DUPLICATES-004.13 – By folder and By group

- **Given** folder pairs and groups
- **Then** the page opens on *By folder* with a row per pair (both paths, both kind words, copies,
  size, coverage, state; named by both full paths); *By group* shows the groups; pressing a row
  opens *By group* with the groups that lie in both its folders and a way to clear that filter;
  without folder pairs there are no such tabs

### DUPLICATES-004.14 – Loading, empty and failure of the pairs

- **Given** the page is open
- **Then** until the first page arrives a skeleton shows, never the empty state or the failure; an
  empty list reads "No folders share copies"; a failed first page reads "Could not load the folder
  pairs." with *Try again*, which loads again; a failed later page keeps the pairs shown

### DUPLICATES-004.15 – The pair list at every width

- **Given** the folder pairs at 1440 × 900, 1194 × 834 and 390 × 844, in light and dark
- **Then** the page does not scroll sideways, every control is at least 44 px high and the
  keyboard alone reaches the filters and every row in order, and Enter on a row opens the pair

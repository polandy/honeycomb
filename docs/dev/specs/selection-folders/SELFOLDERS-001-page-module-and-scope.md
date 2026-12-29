# SELFOLDERS-001 – The *Selection folders* page, the module, the scope, the build plan and the removal

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (variant A, the folder list,
  and every recommendation of its *Owner decisions*; `docs/dev/mockup/selection-folders/index.html`);
  temporary feature (owner 2026-12-14); ADR 0104, 0105, 0106, 0107; the owner's task of 2026-12-16
  (same-named selection folders could not be told apart); the owner's decision of 2026-12-18
  (slideshow folders)
- Depends on: APP-001, APP-003, APP-005, FOLDERS-004, LISTING-003

## Purpose

The owner once copied favourite photos into per-trip *selection folders* (`selektion-trip-a-2010`).
The tool records each selection as the tag `Selektion/<trip>` on the original, then moves only the
copies that are verified unedited to the Nextcloud trash bin, after a separate confirmation. Nothing
is lost: a photo that exists only in a selection folder is never trashed, edited exports and copies
of RAW-only originals stay, and every trashed copy can be restored from the trash bin.

The owner also copied photos into *slideshow folders* (`Diashow Rom 2015`). They are the second
kind of selection folder: found, scanned and resolved the same way, tagged `Diashow/<trip>`.

The tool is **temporary**: it is removed once the owner's selection folders are resolved. It is one
isolated module that can be deleted cleanly (ADR 0104).

This spec covers the page, the module boundary, the scope screen, the build plan and the removal.
The scan and match are SELFOLDERS-002, the preview SELFOLDERS-003, the tag step SELFOLDERS-004, the
trash step SELFOLDERS-005, the move step and the folder states SELFOLDERS-006.

## The flow

1. **Start:** the candidate selection folders, found by name; the user ticks which to scan
   (this spec).
2. **Scan** (F3 job): every copy is matched to its original and put in one class (SELFOLDERS-002).
3. **Preview** (variant A): one row per selection folder with a stacked bar of its classes; a folder
   opens its pairs (SELFOLDERS-003).
4. **Step 1, tag:** after a confirm, `Selektion/<trip>` is written to the originals, the edited
   exports, the RAW-only originals and the selection-only photos; *Remove these tags* takes exactly
   these tags off again (SELFOLDERS-004).
5. **Step 2, trash:** unlocks only when step 1 finished; after a separate confirm the identical and
   re-encoded copies go to the trash bin, each original checked again right before (SELFOLDERS-005).
6. **Step 3, move (optional):** the selection-only photos and the ticked *Edited* and *DNG only*
   copies move into the trip folder; never on by default. A folder left empty offers *Remove
   empty folder* (SELFOLDERS-006).

## Owner decisions (2026-12-14, two rows amended 2026-12-26, binding)

| Question | Decision |
|---|---|
| Where the tool lives | Its own navigation page *Selection folders*, beside *Orphaned sidecars*; not in Settings |
| Preview layout | Variant A, one row per selection folder |
| Tag | `Selektion/<trip>`, `<trip>` taken from the folder name, editable per folder before step 1 |
| Copies whose original exists only as a RAW (DNG) | The RAW gets the tag in its sidecar; the copy is never trashed and step 3 can move it (2026-12-26) |
| Edited exports | Never trashed; the original and the export get the tag, the export also `Derivative`; step 3 can move the export (2026-12-26) |
| Selection-only photos | Never trashed; tagged; an optional move into the trip folder as step 3, never on by default |
| Empty selection folders afterwards | Stay; *Remove empty folder* only when the folder is really empty |
| Re-encoded copies | Go to the trash bin with the identical ones (pixels equal after decode, ADR 0106) |
| Order of the steps | Tag first, trash second, separate confirmations; trash locked until the tags are written |
| Safety re-check | Each original is checked again right before its copy moves |
| Deleting | The app never deletes; it moves to the trash bin, only after the user's confirm |
| Slideshow folders (2026-12-18) | Found by name as the second kind of candidate, *Slideshow*; tag `Diashow/<trip>`; switchable between *Selection* and *Slideshow* in the preview before step 1; every step works the same for both kinds |

Choices taken by recommendation in the mockup (*Decided by recommendation*) are binding too: scan
as an F3 job with *Pause* and *Resume*, candidates by folder name with any folder addable, a run log
for *Remove these tags*, bottom sheets and steps in the footer on a phone.

## Behaviour

- **Navigation.** The navigation lists *Selection folders* after *Orphaned sidecars*. It opens the
  page in the app shell (`PageLayout`, `PageTitleRow` *Selection folders*); `GET
  /apps/honeycomb/selection-folders` redirects to it. The entry and the page exist only while the
  module is registered (ADR 0104).
- **Hand-off from Duplicates.** *Duplicates* locks the copies of selection and slideshow folders
  and offers *Open in Selection folders* on such a pair (DUPLICATES-006 *Locked copies*). It opens
  this page on that folder: the folder's detail when the latest scan lists it as scanned and
  ticked, else the scope screen with only that folder ticked, as *Check as selection folder…* does
  (SELFOLDERS-001.13). A folder step 2 moved a copy out of releases the lock once no matched copy in
  it waits and none is in doubt (SELFOLDERS-001.14): the module answers the core interface
  `ReleasedFolders` through one service alias, so *Duplicates* never reads the module's tables.
- **Intro.** The page starts with one sentence: "Finds copies of photos you once collected in
  selection folders, tags the originals and moves only verified copies to the trash bin. Nothing
  moves until you confirm."
- **Candidates.** Below the library roots (FOLDERS-004), every folder whose name contains `selekt`,
  `auswahl`, `selection` or `best of` / `best-of` / `best_of` (case-insensitive) is a candidate. A
  folder whose name contains `diashow` or `slideshow`, with or without one `-`, `_` or space between
  its two parts (`dia-show`, `Slide Show`, case-insensitive), is a candidate of the kind
  *slideshow*; a name holding both a selection word and a slideshow word is a slideshow. The words
  live in `SelectionFolderWords` alone, shared with the folder kinds of DUPLICATES-008;
  `CandidateName` applies them. The list reads "Found by name in your library · 24 folders", one row
  per folder with a checkbox, its name, its photo count (image files only), all unticked by default
  so the user goes through the folders one at a time; a folder of the last scan starts ticked again
  (*Remembered*). A candidate whose name contains only `best of` is shown with "not a selection?", a
  slideshow candidate with "Slideshow" (a selection candidate names no kind). Above the list,
  *Select all* and *Select none* tick or untick every row the filter shows. *Add a folder…* opens
  the folder tree (LISTING-003) below the list and adds any folder of the user's files, ticked, of
  the kind its name gives (*selection* when its name gives none); `GET
  …/selection-folders/candidates` answers the candidates and `GET …/selection-folders/folder?path=`
  the added folder. Below a Team folder with advanced permissions, a folder the user may not read is
  neither scanned nor counted, with everything below it (.15).
- **Where a folder lies.** Wherever a selection folder is shown to choose it or as a row or header
  (the candidate list, the folder list of the preview, the folder's detail, the move confirm), it
  reads as its parent path from the user root, a slash, and its name: "2019/2019-07 Sardinien /
  Selektion", the parent in the muted text colour. A parent path too long for the row is shortened in
  the middle: its start ends in "…", its last 14 characters (or the longer half) always show, and the
  name is never cut while the row has room for it. The full path shows as the tooltip on hover and
  on a long-press. The empty-folder confirm names the folder by its full path ("Move the empty
  folder 2019/2019-07 Sardinien/Selektion to trash?").
- **Order and filter.** The candidate list and the folder list are ordered by the full path, folder
  by folder from the top, letters alphabetically whatever their case, numbers by their value, so
  same-named folders group under their trips; a folder added through *Add a folder…* takes its place
  in that order. Above the candidate list, *Filter by path* keeps the rows whose full path holds every
  word typed, ignoring case; the ticks of hidden rows stay and the scan button counts and scans
  them. No row left reads "No folder matches the filter" with *Clear filter*.
- **Start from the folder menu.** The module adds one entry to the *Organise* group of a folder's
  ⋯ menu on *Folders* (FOLDERS-007.12) through `folderMenu` of `register.ts`; without the module
  the entry is gone. Its state comes from the pure module `src/selection-folders/folder-menu-state.ts`
  and the candidates, read once from `GET …/selection-folders/candidates` when a folder menu first
  opens (the entry shows once they are read): a folder without photos and without a candidate
  below it shows no entry; a read-only folder shows the entry disabled with "Read-only folder";
  a folder with a candidate below it whose own name is no candidate shows *Selection folders inside
  (n)…*; any other folder with photos shows *Check as selection folder…*, with the badge "Looks
  like one" when its own name is a candidate of either kind. *Check as selection folder…* opens the
  page on the scope screen with only this folder ticked (added as *Add a folder…* does when it is no
  candidate, of the kind its name gives), every other candidate unticked and the focus on *Scan 1
  folder*, which shows a 2 px focus ring until it loses the focus (the focus is set by the
  screen, so `:focus-visible` would not show it). *Selection folders inside (n)…* opens it with
  every candidate unticked and *Filter by path* set to the folder's path, so the n candidates
  inside show.
- **Scan button.** *Scan 23 folders* (the ticked count, plural forms) starts the scan
  (SELFOLDERS-002); with nothing ticked it is disabled with the reason "Tick at least one folder".
- **States of the page** (design concept §4.7): loading shows the skeleton of the list; no
  candidate shows `NcEmptyContent` "No selection folders found by name" with *Add a folder…*; a
  failed load shows `ListFailedState` with *Try again*.
- **Leaving honeycomb** does not stop a scan: it runs on the server and goes on with the page closed
  (SELFOLDERS-002, ADR 0133). Opening the page during a scan shows the scan, not an old result.
- **Remembered.** The page remembers the ticked folders, the last scan and the folder states of
  SELFOLDERS-006 on the server (ADR 0104); opening it again shows the preview of the last scan with
  "Scanned 2026-12-14 · 23 folders" and *Scan again*.
- **`protect_originals`** (ADR 0079): the scan, the preview and step 1 stay; steps 2 and 3 and
  *Remove empty folder* show "Moving and removing is switched off by your admin" in place of their
  buttons, and their endpoints answer `403 protected` touching nothing.
- **Phone, tablet, desktop.** Phone (below 520 px): one column, the step footer in the lower half,
  every confirm a bottom sheet. iPad landscape and desktop: the folder list left (38 %), the pairs
  right, the footer across the right pane (SELFOLDERS-003).

## Acceptance criteria

### SELFOLDERS-001.1 – The navigation entry opens the page

- **Given** the module is registered
- **When** the user presses *Selection folders* in the navigation, or opens
  `/apps/honeycomb/selection-folders`
- **Then** the page opens with the title *Selection folders*, the entry carries `aria-current`, and
  the entry is listed right after *Orphaned sidecars*

### SELFOLDERS-001.2 – Candidates are found by name below the library roots

- **Given** library roots holding `selektion-trip-a-2010`, `Auswahl 2011`, `best-of-2014`,
  `Diashow Rom 2015` and `trip-c`
- **When** the page loads
- **Then** all four are listed unticked, `best-of-2014` with "not a selection?", `Diashow Rom 2015`
  with "Slideshow", `trip-c` is not listed, and each row shows its photo count,
  the image files at and below the folder (a video is not counted)
- **And** `diashow-trip-a`, `Slideshow 2012`, `slide_show x` and `DIA SHOW y` are slideshow
  candidates, `Auswahl Diashow` is a slideshow, and `dias 2012` or `show` is no candidate

### SELFOLDERS-001.3 – Any folder can be added

- **Given** the candidate list
- **When** the user chooses `Trips/favourites` through *Add a folder…*
- **Then** it is listed ticked, and the scan button counts it

### SELFOLDERS-001.4 – The scan button names the ticked count

- **Given** 23 ticked folders
- **Then** the button reads *Scan 23 folders*; with none ticked it is disabled with the reason
  "Tick at least one folder"

### SELFOLDERS-001.5 – Empty, loading and error

- **Given** no candidate below the library roots
- **Then** the page shows "No selection folders found by name" with *Add a folder…*; while the list
  loads it shows the skeleton of the list; a failed load shows what could not be loaded and *Try
  again*

### SELFOLDERS-001.6 – The page remembers the last scan

- **Given** a finished scan of 23 folders
- **When** the user leaves honeycomb and opens the page again
- **Then** it shows the preview of that scan with "Scanned <date> · 23 folders" and *Scan again*,
  without scanning
- **Given** a scan that is running or paused
- **Then** the page shows that scan with its count, *Pause* or *Resume* and *Stop*, not the result
  before it

### SELFOLDERS-001.7 – Protected originals

- **Given** `protect_originals` on
- **Then** the scan, the preview and step 1 work, steps 2 and 3 and *Remove empty folder* show
  "Moving and removing is switched off by your admin" in place of their buttons, and their endpoints
  answer `403 protected` and touch nothing

### SELFOLDERS-001.8 – The module is one deletable unit

- **Given** the merged module
- **Then** its frontend lives under `src/selection-folders/`, its backend under
  `lib/SelectionFolders/` and `lib/Controller/SelectionFoldersController.php`, its tables are its
  own (ADR 0104), it calls the tag, trash, move and folder-picker code only through their public
  functions and endpoints without changing them, and every touch point outside these folders is one
  of the lines listed under *Removal*

### SELFOLDERS-001.9 – The whole stepper on an iPad in landscape

- **Given** an iPad in landscape (1180 × 820, touch) and a scanned selection folder
- **When** the user opens the folder, tags its originals and trashes its copies from the footer
- **Then** the folder list stands left at 38 % with the pairs right in three columns, the rows are
  at least 44 px tall, nothing scrolls sideways, and step 1 and step 2 end as on a desktop

### SELFOLDERS-001.10 – Same-named folders are told apart

- **Given** two selection folders both named `Selektion`, in `2019/2019-07 Sardinien` and in
  `2019/2019-10 Rom`
- **When** the scope screen and, after the scan, the folder list show them
- **Then** each row reads its parent path, a slash and the name, the full path is its tooltip, a long
  parent path is shortened in the middle and shows an ellipsis where it is cut, a long name ends in
  an ellipsis inside its row, and nothing scrolls sideways at 390, 820 and 1440 px wide

### SELFOLDERS-001.11 – Order and filter by the full path

- **Given** candidates `2019/2019-10 Rom/Selektion`, `2019/2019-07 Sardinien/Selektion`, `trip 10`
  and `trip 2`
- **Then** they are listed `2019-07 Sardinien` before `2019-10 Rom` and `trip 2` before `trip 10`;
  typing `rom` keeps only the Rom folder, a word no path holds shows "No folder matches the filter"
  with *Clear filter*, and *Scan* still scans the ticked folders the filter hides

### SELFOLDERS-001.12 – Select all and Select none

- **Given** the candidate list with nothing ticked, the scan button disabled with the reason
- **When** the user presses *Select all*
- **Then** every listed row is ticked and the scan button counts them; *Select none* unticks them
  again, and with a filter set both act on the shown rows only

### SELFOLDERS-001.13 – Start from the folder menu

- **Given** a folder named `Selektion` with photos, a folder named `Diashow Rom` with photos, a
  folder with two candidates below it, a
  read-only folder with photos, a folder without photos or candidates, and the app without the
  module
- **Then** the first two offer *Check as selection folder…* with "Looks like one", the third
  *Selection folders inside (2)…*, the fourth the entry disabled with "Read-only folder", the fifth
  and the app without the module no entry
- **Then** while the candidates are unread, a folder with photos shows a blank placeholder of the
  entry's size (no text, hidden from assistive technology) and the entry text never changes once
  shown; a folder without photos shows its entry only when candidates are inside; when the read
  fails the entry is as if no candidates exist
- **When** *Check as selection folder…* is pressed
- **Then** the page shows the scope screen with only that folder ticked, every other candidate
  unticked and the focus on *Scan 1 folder*; *Selection folders inside (2)…* shows it with nothing
  ticked and the filter set to the folder's path; the page takes the focus to its heading first,
  which screen readers announce, and *Check as selection folder…* then moves it on to *Scan 1
  folder*
- **Then** the page's root carries `data-settled` once the last scan is read, before that it does
  not; the browser tests wait for it, like the statistics page's own (APP-001.27)

### SELFOLDERS-001.14 – The hand-off from Duplicates

- **Given** a selection folder the latest scan lists, and another one it does not list
- **When** *Open in Selection folders* is pressed on a Duplicates pair with the first
- **Then** the page shows the first folder's detail; for the second it shows the scope screen with
  only that folder ticked; either way the page takes the focus to its heading (the scope screen then
  moves it to *Scan 1 folder*) and sets `data-settled` only once that focus has landed, so never
  while the hand-off still reads which of the two it opens and the focus is on the body; when
  there is no focus to wait for, because the last scan or the candidates cannot be read or the
  folder cannot be added, it settles then; again for every later start on the open page, also one
  that arrives after the candidates were read, like in SELFOLDERS-001.13; the loupe's group view
  hands a locked copy over the same way (LOUPE-005.25)
- **Given** a tag run, the latest or an earlier one, that logged a `trashed` copy for a folder of the
  last scan, and no photo in it that waits or is in doubt (DUPLICATES-006.14)
- **Then** `ReleasedFolders` answers that folder's id, and no other
- **Given** a copy in it that waits: the scan lists it, matched it to an original of any class or
  has not matched it yet, and it is neither excluded nor marked *Not a copy*
- **Then** the folder is not answered until every such copy is in the trash bin, whatever the run
  log says: whether step 1 did not run for it, stopped before it logged anything, sent no row for an
  original it handled before, or skipped the original
- **Given** a folder the last scan left out, so its copies are not known
- **Then** it is not answered until a scan covers it again
- **Given** a photo in it that the scan does not list, or a copy in it without an original the user
  can be shown (DUPLICATES-006.14)
- **Then** it is not answered

### SELFOLDERS-001.15 – A folder advanced permissions deny stays unknown

- **Given** a Team folder the user may read, with a subfolder its advanced permissions deny them,
  also one with a folder below it that they allow again
- **When** the user adds the Team folder and scans it
- **Then** neither the photo count nor the scan holds a photo or sidecar of the denied subfolder or
  of any folder below it; the other subfolders are counted and scanned

## Build plan

One pull request per phase, in this order; each phase merges green on its own and leaves the app
usable. Every phase writes its tests first (CLAUDE.md rule 4), marks them `// spec: SELFOLDERS-…`,
and proves its UI with real-render e2e at phone width (Pixel 9 Pro, 427 × 952) and desktop width
(1440 × 900), light and dark screenshots in the PR. The full stepper (scan, step 1, step 2) is also
proven on an iPad in landscape (1180 × 820, touch, SELFOLDERS-001.9). Every phase that writes
files proves the written XMP or the trash bin state in an e2e against the Nextcloud container.

| Phase | Scope | Tests | Model | Why that model |
|---|---|---|---|---|
| P1 Scan, match and read-only preview | Migration of the module's tables (ADR 0104); the registration point and navigation entry; the scope screen (SELFOLDERS-001); the scan endpoints, the reader of DocumentID and EXIF, the content and pixel hashes, the match and the classes (SELFOLDERS-002); the preview with folder list, totals bar, folder detail, class chips, *Exclude* and *Not a copy*, trip tag edit (SELFOLDERS-003). No file is written; the step footer comes with P2 | PHPUnit for the readers (fixtures with Lightroom, digiKam and camera JPEGs, a DNG), the hashes, the endpoints and `SchemaUpgradeTest`; Vitest for the pure match and class module (every class, ambiguity, two copies of one original, missing EXIF fields) at 95/90 % coverage; e2e: scope, scan with *Pause* and *Resume*, preview and detail at phone and desktop width | Opus | The match and class rules decide what may later leave; they need the most careful reasoning and fixtures |
| P2 Tag step and tag removal | The step 1 confirm, the tag job through the existing tag writer, the run log, the result line and *Remove these tags* (SELFOLDERS-004); the footer and stepper with step 2 locked | Vitest for the tag plan (which files get which tag, tags already present not logged) and the job ends; PHPUnit for the log endpoints; e2e: tag a scanned folder, read the sidecars' `digiKam:TagsList`, `lr:hierarchicalSubject` and `dc:subject`, *Remove these tags* restores them, a failed write ends partial, at phone and desktop width | Sonnet | It composes existing pieces (tag writer, job, confirm sheet) along a precise spec |
| P3 Trash step with re-check | The step 2 confirm, the trash endpoint with the server re-check, the trash job, the result toast with *Open trash bin*, the report of kept copies (SELFOLDERS-005) | PHPUnit for every re-check path (original changed, gone, untagged, copy changed, pixel hash recomputed, `protect_originals`, malformed body) and that a failed check touches nothing; Vitest for the job and its four ends; e2e: trash a scanned and tagged folder, the copies are in the trash bin and restorable, an original changed after the scan keeps its copy, at phone and desktop width | Opus | It moves files; the re-check is the last guard and must be exact |
| P4 Move step and folder states | The optional move of the selection-only photos, *Remove empty folder*, *Resolved* and *Scan again* (SELFOLDERS-006) | PHPUnit for the empty-folder endpoint (really empty, trash bin keeps it, `protect_originals`); Vitest for the trip folder rule and the move plan; e2e: move into the trip folder with Undo, remove an empty folder, a folder with a hidden file is not empty, at phone and desktop width | Sonnet | Small, self-contained UI on existing endpoints |
| P5 Removal | Everything under *Removal* below, after the owner says the selection folders are resolved | `scripts/verify.sh --full` green; `SchemaUpgradeTest` proves the drop migration; a check that no file under `src/` or `lib/` names `selection-folders`, `SelectionFolders` or `selfolders` | Sonnet | A mechanical sweep against a complete list |

The user manual (`docs/user/`) gets a *Selection folders* section and design concept §4.8 the
navigation entry in P1; each later phase extends the manual; P5 removes both.

## Removal

When the owner says the selection folders are resolved, phase P5 removes the tool in one pull
request. The spec then moves to status `removed` with a *History* line; criteria keep their numbers.

| Kind | What to delete or change |
|---|---|
| Frontend folder | `src/selection-folders/` whole: views, components, the pure match and class module, the jobs, `selection-folders-text.ts`, `selection-folders-scan-text.ts`, `selection-folders-tag-run-text.ts`, `selection-folders-move-text.ts`, `selection-folders-kind-text.ts`, `selection-folders-viewer-text.ts`, `read-ahead-text.ts`, `register.ts` |
| Frontend tests | `tests/js/selection-folders/`, `tests/e2e/selection-folders*.spec.ts`, their entries in `tests/e2e/shards.txt` |
| Frontend touch points | The `'selection-folders'` member of `Page` and its item in `src/folders/navigation-items.ts`; the member in `IN_APP_PAGES` (`src/app/app-pages.ts`); the `'selection-folders'` member of `NavigationTarget` and `TARGETS` (`src/logic/cull-location.ts`); the `selectionFolders` seam in `src/app/app-seams-cull.ts` with its scan and tag run and `NO_SCAN_RUN` in `tests/js/app-cull.ts`; the one import and use of `register.ts` in `src/app/App.vue` (view, `useAppPages`, `choose`, `folderMenu` passed to `FoldersHome`, `openSelectionFolder` in the context of `useAppDuplicates`, which then stays absent so Duplicates reads "keep or remove it in Files"); the `organise` prop of `FoldersHome.vue`, `FoldersScreen.vue` and `FolderLevelList.vue` stays, empty, as a slot for any module; the job kinds `selection-folders-scan`, `selection-folders-tag`, `selection-folders-trash`, `selection-folders-move` in `JobKind` (`src/shared/jobs.ts`) and `JOB_PAGES` (`src/components/AppNavigation.vue`); the two `src/selection-folders/` lines of `vitest.config.ts`; the *Selection folders* expectations in `tests/js/navigation-items.test.ts`, `tests/js/components/AppNavigation.test.ts` and `tests/js/App.similarity.test.ts`; no icon was added (*folders*); the view-only mode (`viewOnly`) and the origin `folders` of `CompareTwo`, its `CompareDecide`, `CompareToolbar` and `CompareHelp`, and `decides` in `src/logic/compare-keys.ts`, the `viewOnly` prop of `PhotoLoupe` (and the nullable `flagButtonsShown` of its title row and *More* menu), which go unless another page uses them; the `selectionFolders.viewer` condition of the key handling in `App.vue` |
| Backend | `lib/SelectionFolders/` whole (services, readers, mappers, value classes, the tag writer in `Xmp/`), `lib/Controller/SelectionFoldersController.php`, `lib/Controller/SelectionFolderTagsController.php` and `lib/Controller/SelectionFolderPhotosController.php`; the `selectionFolders()` redirect route in `lib/Controller/PageController.php`; `lib/BackgroundJob/ReadSelectionFoldersAhead.php`, `lib/BackgroundJob/ScanSelectionFolders.php` and `lib/BackgroundJob/TagSelectionFolders.php`, their `<job>` lines in `appinfo/info.xml` and their entries in `AppRemovalMapper::JOBS`; the eleven service aliases in `lib/AppInfo/Application.php`, and the twelfth, `ReleasedFolders`, which then points at `NoReleasedFolders` so the duplicates lock holds (DUPLICATES-006); the `ScanStore`, `TagQueue`, `ServerRunStore` and `ReadAheadStore` parameters of `lib/Service/Lifecycle/UserRowStores.php` |
| Backend tests | `tests/php/SelectionFolders/`, `tests/php-db/SelectionFolders/`, the three controller tests, `tests/php/BackgroundJob/ReadSelectionFoldersAheadTest.php`, `tests/php/BackgroundJob/ScanSelectionFoldersTest.php`, `tests/php/BackgroundJob/TagSelectionFoldersTest.php`, fixtures under `tests/fixtures/selection-folders/` and `tests/fixtures/tag-writer/`; the module's lines in `ApplicationTest`, `PageControllerTest`, `UserRowStoresTest`, `ForgetDeletedUserTest`, `WriteRateLimitTest`, `PackageDependencyTest`, `FileMutationSitesTest`, `AppDataMapperTest` (table count) and the `TABLES` of `tests/php-db/DbTestCase.php` |
| Routes | `GET /selection-folders` (page redirect) and every `/api/v1/selection-folders/…` route (SELFOLDERS-002 to 006) |
| Database | A new migration that drops `honeycomb_selfolders_folders`, `honeycomb_selfolders_files`, `honeycomb_selfolders_pairs`, `honeycomb_selfolders_log`, `honeycomb_selfolders_ahead`, `honeycomb_selfolders_runs` and `honeycomb_selfolders_queue` when they exist (the creating migrations stay, migrations are append-only, ADR 0055); a frozen schema fixture; the seven names leave `AppDataMapper::TABLES` and the user-deletion list |
| Settings and app config | The user values `selection_read_ahead` (how far the reading ahead is) go in the same migration; the module stores no setting and no app config value |
| l10n | Every string in `src/selection-folders/selection-folders-text.ts`, `selection-folders-scan-text.ts`, `selection-folders-tag-run-text.ts`, `selection-folders-move-text.ts`, `selection-folders-kind-text.ts`, `selection-folders-viewer-text.ts`, `selection-folders-step-text.ts` and `read-ahead-text.ts` (the module's only text files) and the navigation name *Selection folders*; no string lives elsewhere |
| Docs | `docs/dev/specs/selection-folders/` keeps its files with status `removed`; the index row in `docs/dev/specs/README.md` says *(removed)*; the user manual section and the *Selection folders* entry of design concept §4.8 go; glossary entries *selection folder*, *slideshow folder*, *copy class*, *selection-only photo* go; the *Selection folders* paragraph in `docs/user/choosing-folders.md`, the paragraphs in `docs/user/admin/updating.md` and `docs/user/admin/apps-and-commands.md` and the row in `docs/dev/state-matrix.md` go; ADR 0104 to 0107, 0113, 0117, 0130, 0131, 0133 and 0134 get a *Superseded* line naming the removal; the mockup stays as history |
| Tags in users' files | Stay: `Selektion/<trip>`, `Diashow/<trip>` and `Derivative` are ordinary tags once written |

## Out of scope

- Detecting selection folders by content rather than by name.
- Trashing the copies of RAW-only originals once a DNG preview exists (a later, separate decision).
- Matching photos outside the library roots as originals.
- Videos: only photo files take part.

## History

| Date | Change |
|---|---|
| 2026-12-14 | Written from the approved mockup and the owner decisions of 2026-12-14 |
| 2026-12-14 | P1 merged: the module, the scope screen, the scan and the preview; SELFOLDERS-001.7 comes with the step endpoints of P3 and P4, SELFOLDERS-003.6 with a later phase; the Removal table lists every touch point P1 added |
| 2026-12-14 | P3: SELFOLDERS-001.7 for step 2 (the trash endpoint and the footer); the fifth service alias `OriginalReader` |
| 2026-12-14 | P4: SELFOLDERS-001.7 for *Remove empty folder…* and the move; the sixth service alias `FolderTrasher`; the move calls `movePictures` of `src/api/files.ts` as it is, which is no touch point |
| 2026-12-16 | SELFOLDERS-001.7 is no gap: P3 and P4 proved it. SELFOLDERS-001.9 added: the owner's task of 2026-12-15 asks the tool proven on desktop, phone and iPad, so the full stepper runs on an iPad in landscape too |
| 2026-12-17 | The owner's task of 2026-12-16: every selection folder shows where it lies (SELFOLDERS-001.10), the lists are ordered by the full path and the scope screen filters by it (SELFOLDERS-001.11) |
| 2026-12-18 | Nothing is ticked by default; *Select all* / *Select none* above the list (SELFOLDERS-001.12); the preview keeps its folder ticks, its rows being the folders ticked here |
| 2026-12-19 | The folder menu shows a blank placeholder until the candidates are read, so the entry never changes its text (SELFOLDERS-001.13) |
| 2026-12-19 | The page focuses its heading from the folder menu and marks `data-settled` once the last scan is read (SELFOLDERS-001.13) |
| 2026-12-19 | The hand-off from Duplicates focuses the heading and settles like the folder menu (SELFOLDERS-001.14) |
| 2026-12-20 | `data-settled` waits for the scan button's focus on the scope screen (SELFOLDERS-001.14) |
| 2026-12-18 | Start from a folder's ⋯ menu on *Folders*: *Check as selection folder…* and *Selection folders inside (n)…* (SELFOLDERS-001.13) |
| 2026-12-18 | Slideshow folders (owner decision 2026-12-18): candidates of the kind *slideshow* (SELFOLDERS-001.2), "Looks like one" for them too (SELFOLDERS-001.13); their tag and the switch are SELFOLDERS-003 |
| 2026-12-18 | The selection and slideshow words move to `SelectionFolderWords`, shared with the folder kinds of DUPLICATES-008; it stays when this tool is removed |
| 2026-12-18 | The hand-off from Duplicates and the lock release through `ReleasedFolders` (SELFOLDERS-001.14, duplicates overhaul step D7) |
| 2026-12-19 | *Scan 1 folder* focused by the screen shows a class-styled 2 px ring in `--color-main-text` until it blurs, not `focus({focusVisible:true})` (SELFOLDERS-001.13) |
| 2026-12-23 | A candidate's photo count is its image files, no videos (SELFOLDERS-001.2) |
| 2026-12-25 | The hand-off does not settle while it still reads, and settles without focus where there is none (SELFOLDERS-001.14) |
| 2026-12-26 | The scan goes on with the page closed, and the page opened during one shows it (SELFOLDERS-001.6, ADR 0133); the Removal table lists the background job, the eighth alias and the table `honeycomb_selfolders_runs` |
| 2026-12-26 | The scope screen says how far the reading ahead is (SELFOLDERS-002.34); the Removal table lists its job, table, text file and user value |
| 2026-12-26 | A folder a Team folder's advanced permissions deny is neither scanned nor counted (.15) |
| 2026-12-26 | Step 3 also moves the ticked *Edited* and *DNG only* copies (SELFOLDERS-006.12) |
| 2026-12-29 | A pair opens the compare or the loupe (SELFOLDERS-003.6); the Removal table lists its controller, text file and the compare's view-only mode |
| 2026-12-28 | The Removal table lists the tag run: its controller, background job, aliases, tag writer, text file, fixtures and the table `honeycomb_selfolders_queue` (ADR 0134) |

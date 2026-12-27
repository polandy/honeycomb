# Specifications

The binding description of honeycomb's observable behaviour, one feature per file (ADR 0015).
`docs/dev/plan.md`, the mockup and the ADRs say what we plan and why; a spec says exactly what the
merged code does. Spec, tests and code change in the same pull request.

## Index

| Area | Specs |
|---|---|
| `app/` | [APP-001](app/APP-001-app-page.md) app page and navigation, [APP-002](app/APP-002-tooltip.md) tooltip, [APP-003](app/APP-003-job-status.md) background job status, [APP-004](app/APP-004-api-conventions.md) API error body and cursor, [APP-005](app/APP-005-feedback-for-actions-that-take-time.md) feedback for actions that take time, [APP-006](app/APP-006-top-bar-hides-on-scroll.md) top bar hides on scroll, [APP-007](app/APP-007-whats-new.md) what's new: the release text |
| `listing/` | [LISTING-001](listing/LISTING-001-entries.md) entries of a folder set, [LISTING-002](listing/LISTING-002-pairing.md) pairing, [LISTING-003](listing/LISTING-003-folder-picker.md) folder picker, [LISTING-004](listing/LISTING-004-raw-header-values.md) RAW header values |
| `images/` | [IMAGES-001](images/IMAGES-001-preview-tiers.md) preview tiers and background previews |
| `grid/` | [GRID-001](grid/GRID-001-grid.md) grid, [GRID-002](grid/GRID-002-filters-and-sort.md) flag filter, filters, progress and sort, [GRID-003](grid/GRID-003-selection.md) selection mode, [GRID-004](grid/GRID-004-file-names-and-tile-info.md) file names and tile info |
| `decisions/` | [DECISIONS-001](decisions/DECISIONS-001-decision-storage.md) flag storage, [DECISIONS-002](decisions/DECISIONS-002-resume-position.md) resume position |
| `loupe/` | [LOUPE-001](loupe/LOUPE-001-loupe.md) loupe, [LOUPE-002](loupe/LOUPE-002-decisions-in-the-loupe.md) decisions in the loupe, [LOUPE-003](loupe/LOUPE-003-view-state.md) view state, [LOUPE-004](loupe/LOUPE-004-rotation.md) rotation, [LOUPE-005](loupe/LOUPE-005-copies-and-similar-lookup.md) copies and similar look-up |
| `move/` | [MOVE-001](move/MOVE-001-name-templates.md) name templates, [MOVE-002](move/MOVE-002-move-endpoints.md) move endpoints, [MOVE-003](move/MOVE-003-move-plan-and-report.md) move plan, conflicts, report and undo, [MOVE-004](move/MOVE-004-move-dialog.md) move dialog and move summary, [MOVE-005](move/MOVE-005-folder-move-and-job-code.md) folder move and the job code, [MOVE-006](move/MOVE-006-copy.md) *Copy…* as a server job |
| `keys/` | [KEYS-001](keys/KEYS-001-key-map.md) key map, undo, redo and the shortcut sheet |
| `delete/` | [DELETE-001](delete/DELETE-001-trash.md) trash endpoint, [DELETE-002](delete/DELETE-002-reject-review.md) reject review and delete, [DELETE-003](delete/DELETE-003-remove-raws.md) Remove RAWs, [DELETE-004](delete/DELETE-004-half-finished-delete-state.md) half-finished delete state, [DELETE-005](delete/DELETE-005-delete-rejected-across-folders.md) delete rejected across folders and restore, [DELETE-006](delete/DELETE-006-remove-raws-across-folders.md) remove RAWs across folders, [DELETE-007](delete/DELETE-007-delete-folder.md) delete folder |
| `download/` | [DOWNLOAD-001](download/DOWNLOAD-001-download-the-selected-photos.md) download the selected photos, one file or a streamed ZIP |
| `series/` | [SERIES-001](series/SERIES-001-series-compare.md) series compare, [SERIES-002](series/SERIES-002-series-viewer.md) series viewer, series bracket and series badge, [SERIES-003](series/SERIES-003-visual-hash-storage.md) visual hash storage, [SERIES-004](series/SERIES-004-similarity-page.md) similarity page, [SERIES-005](series/SERIES-005-stored-series.md) stored series, [SERIES-006](series/SERIES-006-quality-values.md) quality values, [SERIES-007](series/SERIES-007-sharpest-mark.md) *Sharpest* mark and focus zoom, [SERIES-008](series/SERIES-008-series-reduction.md) series reduction, [SERIES-009](series/SERIES-009-shake-risk.md) shake risk hint, [SERIES-010](series/SERIES-010-compare-two-photos.md) compare two photos, [SERIES-011](series/SERIES-011-server-hash-run.md) server hash run |
| `tags/` | [TAGS-001](tags/TAGS-001-tag-storage.md) tag storage and tag list, [TAGS-002](tags/TAGS-002-tags-in-the-cull.md) tags in the cull, [TAGS-003](tags/TAGS-003-tag-entry.md) tag entry, [TAGS-004](tags/TAGS-004-tag-filter-and-tile.md) tag filter, the tile's tags and the info panel, [TAGS-005](tags/TAGS-005-quick-tags.md) quick tags on Alt+1 to Alt+9 (draft) |
| `settings/` | [SETTINGS-001](settings/SETTINGS-001-settings.md) per-user settings |
| `stats/` | [STATS-001](stats/STATS-001-statistics.md) statistics |
| `xmp/` | [XMP-001](xmp/XMP-001-sidecar-model-and-mapping.md) sidecar model and decision mapping, [XMP-002](xmp/XMP-002-sidecar-endpoints.md) sidecar endpoints, [XMP-003](xmp/XMP-003-sidecars-in-the-cull.md) sidecars in the cull, [XMP-004](xmp/XMP-004-tags-in-sidecars.md) tags in sidecars, [XMP-005](xmp/XMP-005-embedded-xmp-endpoint.md) embedded XMP endpoint, [XMP-006](xmp/XMP-006-xmp-cache.md) XMP cache, [XMP-007](xmp/XMP-007-legacy-migration.md) migration of the old rows (removed), [XMP-008](xmp/XMP-008-deciding-needs-writing.md) rateable and read only, [XMP-009](xmp/XMP-009-orphaned-sidecars.md) orphaned sidecars |
| `browse/` | [BROWSE-001](browse/BROWSE-001-page-and-folder-tree.md) Browse page and folder tree, [BROWSE-002](browse/BROWSE-002-view-switch-and-presets.md) view switch and the two presets, [BROWSE-003](browse/BROWSE-003-folder-stepping.md) folder stepping, [BROWSE-004](browse/BROWSE-004-browse-position.md) Browse position, [BROWSE-005](browse/BROWSE-005-large-subtrees.md) large subtrees, [BROWSE-006](browse/BROWSE-006-address-and-history.md) address and browser history |
| `search/` | [SEARCH-001](search/SEARCH-001-field-scope-and-query.md) search field, scope and query rules, [SEARCH-002](search/SEARCH-002-run-states-and-feedback.md) search run states and feedback, [SEARCH-003](search/SEARCH-003-results-view.md) results view, [SEARCH-004](search/SEARCH-004-search-endpoint.md) search endpoint, [SEARCH-005](search/SEARCH-005-deciding-from-results.md) deciding from results |
| `folders/` | [FOLDERS-001](folders/FOLDERS-001-score-and-reason.md) score and reason line, [FOLDERS-002](folders/FOLDERS-002-folder-list.md) filters, sorts and groups, [FOLDERS-003](folders/FOLDERS-003-progress-and-texts.md) library progress and texts, [FOLDERS-004](folders/FOLDERS-004-library-roots.md) library roots, [FOLDERS-005](folders/FOLDERS-005-folder-summaries.md) folder summaries and the library endpoints, [FOLDERS-006](folders/FOLDERS-006-done-status.md) mark done and reopen, [FOLDERS-007](folders/FOLDERS-007-folders-screen.md) the *Folders* screen and the library setup, [FOLDERS-008](folders/FOLDERS-008-mark-done-in-the-list.md) *Mark done*, *Reopen* and *Cull new* in the list, [FOLDERS-009](folders/FOLDERS-009-folder-hierarchy.md) folder hierarchy, scope and the derived done |
| `immich/` | [IMMICH-001](immich/IMMICH-001-connections.md) connections, [IMMICH-002](immich/IMMICH-002-listing-and-filters.md) listing, filters and counts, [IMMICH-003](immich/IMMICH-003-decisions-per-connection.md) decisions per connection, [IMMICH-004](immich/IMMICH-004-write-to-immich.md) *Write to Immich*, [IMMICH-005](immich/IMMICH-005-immich-albums.md) albums, [IMMICH-006](immich/IMMICH-006-immich-kinds.md) kinds, [IMMICH-007](immich/IMMICH-007-time-jump-and-filter-panel.md) time jump and filter panel, [IMMICH-008](immich/IMMICH-008-move-to-nextcloud.md) *Move to Nextcloud*, phase 1, [IMMICH-009](immich/IMMICH-009-remove-from-immich.md) phase 2: remove from Immich |
| `duplicates/` | [DUPLICATES-001](duplicates/DUPLICATES-001-library-hashing.md) library hashing, [DUPLICATES-002](duplicates/DUPLICATES-002-grouping-and-keeper.md) duplicate groups and the keeper suggestion, [DUPLICATES-003](duplicates/DUPLICATES-003-library-run.md) the hashing run, [DUPLICATES-004](duplicates/DUPLICATES-004-page.md) the page, [DUPLICATES-005](duplicates/DUPLICATES-005-group-detail.md) the group detail, the keeper override and *Not duplicates*, [DUPLICATES-006](duplicates/DUPLICATES-006-cleanup.md) the cleanup: merge, confirmation, trash job, report and *Restore*, [DUPLICATES-007](duplicates/DUPLICATES-007-batch.md) the batch *Keep suggested* and *Select all suggested*, and the pair rule with its preview, [DUPLICATES-008](duplicates/DUPLICATES-008-folder-kinds.md) folder kinds, the override per user and the folder pairs, [DUPLICATES-009](duplicates/DUPLICATES-009-lookalikes.md) the look-up of the copies and similar photos of one photo |
| `edit/` | [EDIT-001](edit/EDIT-001-settings-and-sidecar.md) edit settings and the sidecar, [EDIT-002](edit/EDIT-002-render-and-look.md) rendering and the look, [EDIT-003](edit/EDIT-003-auto.md) Auto, [EDIT-004](edit/EDIT-004-edit-in-the-loupe.md) edit in the loupe, [EDIT-005](edit/EDIT-005-crop.md) crop, straighten, turn and flip, [EDIT-006](edit/EDIT-006-copy-and-paste.md) Copy settings, Paste settings and Copy to next, [EDIT-007](edit/EDIT-007-edited-previews.md) edited thumbnails and the *Edited* mark, [EDIT-008](edit/EDIT-008-export.md) export an edited copy, [EDIT-009](edit/EDIT-009-info-overlay.md) info overlay, [EDIT-010](edit/EDIT-010-raw-develop.md) RAW develop: source, proxy and wait, [EDIT-011](edit/EDIT-011-raw-white-balance-profile-highlights.md) RAW white balance, profile, highlights and lens corrections, [EDIT-012](edit/EDIT-012-raw-previews-paste-export.md) RAW previews, paste and export |
| `selection-folders/` | [SELFOLDERS-001](selection-folders/SELFOLDERS-001-page-module-and-scope.md) the page, the module, the scope, the build plan and the removal, [SELFOLDERS-002](selection-folders/SELFOLDERS-002-scan-and-match.md) the scan, the match and the copy classes, [SELFOLDERS-003](selection-folders/SELFOLDERS-003-preview.md) the preview and the trip tag, [SELFOLDERS-004](selection-folders/SELFOLDERS-004-tag-step.md) step 1: tag and *Remove these tags*, [SELFOLDERS-005](selection-folders/SELFOLDERS-005-trash-step.md) step 2: the verified copies to the trash bin, [SELFOLDERS-006](selection-folders/SELFOLDERS-006-move-step-and-folder-states.md) step 3: the move and the folder states (temporary tool) |

## IDs and status

- File: `docs/dev/specs/<area>/<ID>-<short-name>.md`. ID: the area's prefix and a three-digit number,
  never reused. Criterion: `<ID>.<n>`, never renumbered.
- `draft`: not binding yet. `accepted`: binding, not yet implemented. `implemented`: the merged
  code does it and every criterion has a test. `removed`: the feature is gone; *History* says why.
- A criterion heading ends in `(removed)` when the rule was dropped; it keeps its number.
- A criterion heading ends in `(gap)` when the merged code does not do it yet, or no test proves
  it. Each gap has a `TODO.md` item that names its ID; the pull request that closes it drops the
  suffix and marks the test.

## Rules

1. Describe what a user, the API or the files can observe; not how the code does it.
2. Every criterion is checkable, written as Given / When / Then. Error and edge cases are their
   own criteria.
3. Use the glossary's words (`docs/dev/04-glossary.md`).
4. A test that proves a criterion carries a marker line right above it: `// spec: GRID-001.3`
   (several IDs comma-separated). One test may prove several criteria. A marker is earned by a
   test that asserts what the criterion's *Then* says a user, the API or the files observe, not by
   one that only checks the props, mocks or wiring on the way; such a test carries no marker.
   A marker counts only inside, or right above, a test that runs and asserts: an `it(`/`test(`
   block holding `expect(`, not `.skip`, `.todo` or `.fixme` nor inside a skipped `describe`; in
   PHP a `public function test…` or a `#[Test]` method that calls an `assert…`/`expect…` and is
   not marked skipped or incomplete. A marker above a `describe`, a helper or a data provider
   counts for nothing.
   A marker a pull request adds names a criterion that the same pull request adds or changes
   (its heading or body), or the description says `Spec-Unchanged: <reason>`; a marker moved
   within its file does not count as added. `scripts/spec-trailers.sh` prints the marker, its
   `file:line` and the fix, and skips the check where `origin/main` is not fetched.
5. A pull request that changes behaviour under `lib/`, `src/`, `appinfo/`, `templates/` or `css/`
   changes the spec too, or says `Spec-Unchanged: <reason>` on a line of its description (a
   refactor, a fix that makes the code do what the spec already says). A pull request that changes
   an `implemented` spec changes code or tests too, or says `Spec-Only: <reason>` (rewording).

## Checks

- `scripts/specs.sh`: every spec file is in the index above and the index names no missing file,
  required fields, unique IDs and criteria, every marker names a criterion of
  an `accepted` or `implemented` spec, every open criterion of an `implemented` spec has a test,
  every gap has its `TODO.md` item, and every marker sits in a test that runs and asserts
  (rule 4; `scripts/spec-markers.mjs` reports file and line). The violations of 2026-12-07 are
  listed in `markers-allowed.txt`; that list may only shrink against `origin/main`.
- `scripts/spec-trailers.sh`: rule 5, on the pull request's changed files and its description
  (the squash commit). The `Pull request message` workflow runs it and reruns it when the
  description is edited; `scripts/verify.sh` runs it against `origin/main` with the branch's
  commit messages.
- `scripts/doc-duty.sh`: a path in `docs/dev/doc-duty.map` changes with its document or a
  `Docs-Unchanged: <document> <reason>` line; it runs beside `spec-trailers.sh`.
- `/pr-review` reads the diff against the spec: a trailer only passes the check, the reviewer
  judges whether the reason is true, and spot-checks that a marker's test proves the visible
  behaviour (rule 4).

## Template

```markdown
# <ID> – <Title>

- Status: draft | accepted | implemented | removed
- Area: <area>
- Origin: <plan.md section, ADR, requirement or mockup screen>
- Depends on: <spec IDs, or –>

## Purpose

<One to three sentences: what the feature is for.>

## Behaviour

<Prose, tables where they help.>

## Acceptance criteria

### <ID>.1 – <short title>

- **Given** …
- **When** …
- **Then** …

## Out of scope

<What belongs elsewhere, and where.>

## History

| Date | Change |
|---|---|
```

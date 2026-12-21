<!-- markdownlint-disable MD013 -- one line per item, as the /todo skill writes them -->

# Open work

One line per item. A finished item is deleted in the pull request that finishes it; Git keeps
the history. `## Milestones` is ordered — take the first open item that is not in progress and
has no open `needs-owner` issue and no `needs-owner` tag. Details and open questions: [`docs/dev/plan.md`](docs/dev/plan.md).
Add items with `/todo`.

## Milestones

- [ ] Selection folders, a pair opens the compare (ADR 0104): the compare takes file ids so a pair's thumbnails open it instead of Files; the gap SELFOLDERS-003.6; with phase P2 (tag step)
- [ ] Duplicates X5 checks (DUPLICATES-002 Out of scope): digiKam versions shown *Version, kept* and never offered for removal (verify `digiKam:ImageHistory` and the unique id against digiKam's source first), and copies the user cannot delete or the trash bin would not keep leave every batch; with the removal
- [ ] Reject-first R3 rest: the empty view keeps the bar and the edges (LOUPE-002.31) once a loupe can open on one
- [ ] End card summary (concept `docs/dev/plans/end-card-summary-concept.md`, awaiting owner approval): once approved, the attention line, *Details*, the equal-width buttons and the long-name rule on the end card, with real-render e2e on phone and desktop; after R6; mockup `docs/dev/mockup/end-card-summary.html`
- [ ] Immich filters (concept `docs/dev/plans/immich-filters-concept.md`, awaiting owner approval): build the approved options of IMMICH-007 (draft) once approved, each with real-render e2e on phone and desktop; mockup `docs/dev/mockup/immich-filters.html`
- [ ] Move to Nextcloud, rest (concept `docs/dev/plans/immich-to-nextcloud-concept.md`; the copy is IMMICH-008, the removal IMMICH-009, ADR 0102, 0103): two parallel downloads, the *Copied before* row state of step 2 (a copy record of the asset at another path), and *Restore in Immich* on the end panel, with real-render e2e on phone and desktop; mockup `docs/dev/mockup/immich-to-nextcloud/index.html`
- [ ] Immich growth 4 (M10, ADR 0077 item 4): the classification job, the classifier table and the kinds *Screenshots* and *Messenger images* in the *Kind* facet, replacing the old *Immich kinds* line; spec IMMICH-006.1-14; mockup `docs/dev/mockup/immich/index.html`; after growth 3
- [ ] Browse B1 rest (ADR 0092): a Browse proof of Caps Lock and Shift+P (BROWSE-002.9, .10), viewing writes nothing and the entry decides the view (BROWSE-002.13, .14), with the gaps DECISIONS-002.21, DECISIONS-002.22, FOLDERS-008.25 and KEYS-001.18; the switch and the presets are done (#270); mockup `docs/dev/mockup/browse/index.html`
- [ ] Browse B2, rest (ADR 0092): protected originals in *Browse*; the gap APP-001.39; the sidebar tree and the navigation came with #271, the folder tree below 1,000 px with #273
- [ ] Browse B4 (ADR 0092): the Browse position in the view state, reopened by the navigation entry; spec BROWSE-004.1-7; after B2
- [ ] Browse B3 (ADR 0092): folder stepping, the end card and `Alt+Up`/`Alt+Down`; spec BROWSE-003.1-7 and the gaps LOUPE-001.37 (rewrites the last-picture half of LOUPE-001.3), GRID-001.36, KEYS-001.17; after B2
- [ ] Browse B5 follow-up (ADR 0092): the arrows and the loupe list a section of a large subtree not listed yet before they step into it, instead of stepping over it (BROWSE-005 Keys); a reload of the address of a large subtree opens it by section too
- [ ] Browse B7 (ADR 0092): a folder switch writes waiting sidecars at once and asks only when the write fails; statistics count decisions in both views and active time from the first decision of a visit; the gaps XMP-008.24, XMP-008.26 and spec STATS-001.93-95; after B1
- [ ] Browse B6 (ADR 0092): the address `#/browse/…` with real history entries (`pushState`; `src/shared/browser-location.ts` only replaces today); spec BROWSE-006.1-11; after B2
- [ ] Browse B7 (ADR 0092): statistics count decisions in both views and active time from the first decision of a visit; spec STATS-001.93-95 (the folder switch's writes are done, #276); after B1
- [ ] Search S3 (ADR 0092), rest: opening the search writes waiting sidecars; the gap XMP-008.25; the run and its strip are done
- [ ] Search S4 (ADR 0092), rest: the flag chips and filter bar over the results, the keys between field and results, Esc's restore and the search address; spec SEARCH-003.5, .10, .11, .12, .15, BROWSE-006.2, BROWSE-006.5, BROWSE-006.6 and the gap KEYS-001.16; the photo results, the loupe over them, *Show in folder* and the *← Results* chip are done
- [ ] Search S4 (ADR 0092): the results view (the *Folders (n)* shell is done), the loupe over results, *Show in folder*, the *← Results* chip and the search address; spec SEARCH-003.1-16, BROWSE-006.2, BROWSE-006.5, BROWSE-006.6 and the gap LOUPE-001.38; after S3
- [ ] Search S5 (ADR 0092): deciding from the results with the file actions disabled; spec SEARCH-005.1-7 and the gap GRID-003.21; after S4
- [ ] Background delete D2 (ADR 0093): the grid delete joins the queue, `TrashRunDialog` and *Run in background* go, queued and rescued photos in the grid; gaps DELETE-002.8, DELETE-002.9, DELETE-002.11, DELETE-002.13, DELETE-002.14, DELETE-002.16, DELETE-002.21, DELETE-002.29, DELETE-002.33, DELETE-002.34, DELETE-002.40, DELETE-002.41, DELETE-002.42, DELETE-002.43, DELETE-002.44, DELETE-002.45, DELETE-002.46, DELETE-002.47, DELETE-002.49, DELETE-005.27; after D1
- [ ] Photo editing E1 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E1): Settings schema and registry; spec EDIT-001.1; can start now; model sonnet
- [ ] Photo editing E2 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E2): Crs serialisation; spec EDIT-001.1 to .5, .10, .13; after E1, E4; model opus
- [ ] Photo editing E3 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E3): Edit in the sidecar write path; spec EDIT-001.6 to .8, .11, .14, .15; after E2; model opus
- [ ] Photo editing E4 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E4): Geometry; spec EDIT-005.1 to .5 (the maths); after E1; model sonnet
- [ ] Photo editing E5 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E5): Reference renderer, Exposure, Contrast; spec EDIT-002.1, .3; after E1; model opus
- [ ] Photo editing E6 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E6): Highlights, Shadows, Whites, Blacks; spec EDIT-002.3, .4; after E5; model sonnet
- [ ] Photo editing E7 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E7): White balance, Vibrance, Saturation, Black and white; spec EDIT-002.5; after E5; model sonnet
- [ ] Photo editing E8 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E8): Effects and Detail; spec EDIT-002.6; after E6; model opus
- [ ] Photo editing E9 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E9): WebGL renderer from the registry; spec EDIT-002.2, .7, .11, .12; after E8; model opus
- [ ] Photo editing E10 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E10): Auto; spec EDIT-003.2 to .6; after E1, E5; model sonnet
- [ ] Photo editing E11 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E11): History, clipboard, session; spec EDIT-004.8; EDIT-006.4, .8, .9 (the logic); after E1; model sonnet
- [ ] Photo editing E12 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E12): Panel components; spec EDIT-004.3 to .7; after E1; model opus
- [ ] Photo editing E13 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E13): Edit in the loupe; spec EDIT-004.1, .2, .9 to .14, .17, .21; EDIT-003.1; after E3, E9, E11, E12; model opus
- [ ] Photo editing E14 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E14): Crop; spec EDIT-005.1 to .8; EDIT-001.12; after E4, E13; model opus
- [ ] Photo editing E15 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E15): Before and after; spec EDIT-004.15, .16; after E13; model sonnet
- [ ] Photo editing E16 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E16): Copy settings dialog, Paste, Copy to next; spec EDIT-006.1 to .13; after E11, E13; model opus
- [ ] Photo editing E17 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E17): Edit in the XMP cache; spec EDIT-001.16; after E2; model opus
- [ ] Photo editing E18 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E18): Edited thumbnails in grid and filmstrip, the mark; spec EDIT-007.1, .3 to .14; after E9, E17; model opus
- [ ] Photo editing E19 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E19): Settings from other programs; spec EDIT-001.9, .10; EDIT-004.18 to .20; after E13; model sonnet
- [ ] Photo editing E20 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E20): Reference fixtures and the comparison; spec EDIT-002.8, .9; after E8, owner's exports; model opus; the references need the owner's one export (runbook `docs/dev/edit-look.md`, written in this step)
- [ ] Photo editing E21 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E21): Fit the look; spec EDIT-002.10; EDIT-003.7, .8; after E10, E20; model fable or opus
- [ ] Photo editing E22 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E22): Documentation; specs EDIT-001 to EDIT-009 set to implemented; after E1 to E21; model sonnet
- [ ] Photo editing E23 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E23): Edited thumbnails in every other view; spec EDIT-007.2; after E18; model sonnet
- [ ] Photo editing E24 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E24): Export logic: name, size, JPEG metadata; spec EDIT-008.4 to .6, .8, .9; after E1, E4; model opus
- [ ] Photo editing E25 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E25): Export dialog, full-size render, download; spec EDIT-008.1 to .4, .10, .13, .17; after E9, E13, E24; model opus
- [ ] Photo editing E26 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E26): Export into a Nextcloud folder; spec EDIT-008.5, .7, .11, .12, .14, .15; after E25; model opus
- [ ] Photo editing E27 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E27): Export of a selection; spec EDIT-008.16; after E16, E26; model opus
- [ ] Photo editing E28 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E28): A tooltip on every control; the gaps APP-002.12, APP-002.13, APP-002.14, APP-002.15, APP-002.16; can start now; model opus
- [ ] Photo editing E29 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E29): Info overlay logic: RGB histogram, two-finger tap, state; spec EDIT-009.1, .3, .5, .6 (the logic); can start now; model sonnet
- [ ] Photo editing E30 (ADR 0124, plan `docs/dev/specs/minimal-edit.md` step E30): Info overlay in the loupe and in Edit; spec EDIT-009.1 to .8; EDIT-005.9; after E13, E29; model opus

## Later

- [ ] User job lock left held (ADR 0099): on SQLite a job-status read at app start (`GET …/sidecars/orphaned/job` beside the copy-jobs and rejects-run reads) can fail `database is locked`, after which `honeycomb/orphaned-trash-job/<user>` stays locked and every start and status answers 500 `LockedException`; found in the e2e of PR for task 502, make `UserJobLock` release (or core's lock expire) after a failed query (2026-12-16)
- [ ] Delete runs on cron (ADR 0108): `TrashRejectedPictures` walks the users in the same order with one shared time budget, so one user's long run keeps the later users waiting; rotate the start or share the budget per user (DELETE-005.44) (2026-12-15)
- [ ] Orphaned-sidecar re-check (XMP-009.24, ADR 0099): read the folder's child names and MIME types with one file cache query instead of `getDirectoryListing()` per sidecar (9.9 ms of 59.6 ms a sidecar at 1,500 files a folder, linear in its size), still fresh for every sidecar (2026-12-12)

- [ ] Once PR #707 is merged, state the owner-confirmed delete-rejected decisions as spec text in DELETE-005 and ADR 0091: the restore goes through Nextcloud's `ITrashManager`; *shared* means folders the user shares out to others; under `protect_originals` the listing and the restore both answer 403 (link ADR 0079, 0090, 0091); the result says *Close*, not *Done* (ADR 0091 still says *Done*) (2026-12-08)
- [ ] Rejects listing, share check (DELETE-005.5, ADR 0090): with a reject in each of 1,000 folders the listing takes 2.9 s (SQLite), 65 % of it one `IShareManager::getSharesInFolder` per folder; find the user's shares once per call (Nextcloud 35 refuses the non-shallow variant), or page the listing with progress if a culled library still passes 30 s (2026-12-08)
- [ ] Series analysis in the cull (SERIES-004 out of scope): analyse one series on demand from the cull and let the run go on inside the cull page, instead of a second tab on the similarity page (2026-12-06)
- [ ] Protect the originals (ADR 0079, APP-001.29): render `protectOriginals` on the app element and hide or disable Delete, Move and an Immich trash while the switch is on, instead of answering `protected` after the click (2026-12-05)
- [ ] Review rejects: a tile for a picture rejected with its series shows the reason *Series* (mockup `ui-polish.html` section 2); the review holds no series data yet, so the pairs need it first (DELETE-002.30, PR #552)
- [ ] XMP-003.52 (gap): in a folder with shared sidecars (`IMG.xmp`) a new sidecar is not seeded from the JPEG's embedded XMP, because `created` no longer holds `IMG.jpg.xmp`; seed the shared sidecar from it (2026-12-04)
- [ ] Red e2e on #433 (CI run 45878288778, newest Nextcloud 35.0.3, desktop Chromium; the test's `@webkit` tag misled the first reading): `tests/e2e/move.spec.ts:10` saw the `POST /api/v1/move` unanswered after 5 s with no server log line; the trace shows it issued with no send or wait timing and nothing else in flight, and a move emits no write or metadata event; find why the request stalls (2026-11-26). Not reproduced in 55 local runs (move.spec alone and in CI order, on 35.0.3, also with the container at 0.4 CPU; the move takes 97-278 ms). The next red run names where it stalled through the `[request-start]`, `[request]` and `[slow-request]` lines (`docs/dev/02-workflow.md` §2.3) (2026-11-29)
- [ ] Folders phase 2 (M12, ADR 0049): shares, group folders and external storage as library roots, with a done status that survives the owner's permissions; the walker of ADR 0025 and the roots check of FOLDERS-005 list only the home storage today (2026-11-22)
- [ ] Add a `main` ruleset (pull requests only, CI required), with a bypass for `nextcloud-bot` if issue #17 says so, and the `RELEASE_PLEASE_TOKEN` secret; Dependabot auto-merge stays off until then — owner (2026-11-09)
- [ ] Publish to the Nextcloud App Store: request the certificate, register the app and add the secrets `APP_SIGNING_KEY`, `APP_SIGNING_CERT` and `APPSTORE_TOKEN` ([`docs/dev/releasing.md`](docs/dev/releasing.md)) — owner (2026-11-09)
- [ ] Immich albums: *Mark done* / *Reopen* and the albums-done count in the Immich source list (IMMICH-005.12, .14, .19); the Folders rows that offered them are gone (#941).

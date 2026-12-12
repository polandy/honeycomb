# Documentation

Open only the file, or the section, a change touches. `docs/` has two folders: [`user/`](user/) for
users and Nextcloud admins, [`dev/`](dev/README.md) for everyone who builds honeycomb.

| File | Contents |
|---|---|
| [`dev/01-requirements.md`](dev/01-requirements.md) | What we build: the owner's brief in English, incl. the 2026-11-09 update |
| [`dev/02-workflow.md`](dev/02-workflow.md) | Branch, test, pull request, review, screenshots, owner decisions |
| [`dev/03-coding-standards.md`](dev/03-coding-standards.md) | PHP, TypeScript and Vue idioms, tools, formatting, which package may use which |
| [`dev/release-acceptance.md`](dev/release-acceptance.md) | The release acceptance script: fixed scenarios, write rules, report, run after every release install |
| [`dev/conventions.md`](dev/conventions.md) | Rules for every language: design, names, constants, comments, errors, logging, tests, and the gate that checks each |
| [`dev/04-glossary.md`](dev/04-glossary.md) | The words we use for pairs, flags, labels and actions, and the UI conventions |
| [`dev/05-name-templates.md`](dev/05-name-templates.md) | Name templates for moved pictures: syntax, tokens, sanitising, collisions |
| [`dev/06-xmp-interop.md`](dev/06-xmp-interop.md) | XMP sidecars: digiKam, darktable and Lightroom fields, precedence, write rules, test vectors |
| [`dev/xmp-server-catch-up.md`](dev/xmp-server-catch-up.md) | Evaluation: a server-side sidecar catch-up, PHP port or Node (not built) |
| [`dev/ci-red-2026-12-08.md`](dev/ci-red-2026-12-08.md) | Note: the red e2e shard 4/5 on main, what was tried, what is open |
| [`dev/state-matrix.md`](dev/state-matrix.md) | Where each value lives (truth, copy, who repairs it) and the file delete and rename listeners, evaluated |
| [`dev/07-tags.md`](dev/07-tags.md) | Tags like digiKam's (concept): XMP fields, tag entry, bulk tagging, tag filter, decisions |
| [`user/`](user/) | Documentation for users, e.g. [culling a shoot](user/culling.md), [sidecars](user/sidecars.md), [shared folders](user/shared-folders.md), [ratings, flags and colours in other programs](user/ratings-flags-colours.md), [tags](user/tags.md), [keyboard shortcuts](user/keyboard-shortcuts.md), [settings](user/settings.md), [similarity](user/similarity.md) |
| [`user/admin/`](user/admin/) | Documentation for Nextcloud admins: [apps and commands](user/admin/apps-and-commands.md), [troubleshooting](user/admin/troubleshooting.md), [smoke test](user/admin/smoke-test.md), [updating](user/admin/updating.md), the one-time reinstall for early installs, [release notes](user/admin/release-notes.md), file locking, [removing](user/admin/removing.md) |
| [`dev/specs/`](dev/specs/) | What the merged code does, one spec per feature, coupled to the tests (ADR 0015) |
| [`dev/performance.md`](dev/performance.md) | Database measurements of the XMP cache, the statistics and the Immich listing at 60,000 and 50,000 rows, on three engines, and what they decided |
| [`dev/calibration.md`](dev/calibration.md) | Checking the sharpness measure on series copied out of the Photos library |
| [`dev/releasing.md`](dev/releasing.md) | The release tarball, its signatures and the App Store upload, with the owner's one-time steps |
| [`dev/plan.md`](dev/plan.md) | Milestones, project structure, target versions, open questions |
| [`dev/mockup/index.html`](dev/mockup/index.html) | The interactive mockup (milestone M0), with the tag entry (`T`) and the tag filter; open it in a browser |
| [`dev/plans/`](dev/plans/) | Concepts awaiting the owner's sign-off, e.g. [series in the loupe](dev/plans/loupe-series-concept.md) with its [mockup](dev/mockup/loupe-series/index.html), and manual test guides; the mockup of [editing series](dev/mockup/series-edit/index.html) (SERIES-005), the mockup of the [tile info button on touch](dev/mockup/tile-info-button.html) (GRID-004.12), the mockup of the [statistics](dev/mockup/statistics/index.html) (STATS-001), the mockup of the [Immich source](dev/mockup/immich/index.html) (IMMICH-001 to IMMICH-004), the mockup of the [quality values](dev/mockup/quality/index.html) (ADR 0046), the mockup of [Folders](dev/mockup/folders/index.html) (ADR 0049), the mockup of [quick tags](dev/mockup/quick-tags/index.html) (TAGS-005, draft), the mockup of the [folder hierarchy](dev/mockup/folders/hierarchy.html) (ADR 0060, FOLDERS-009), the mockup of [Mark done in the grid](dev/mockup/folders/grid-done.html) (FOLDERS-008.15 to .22), the mockup of [Mark done left of Cull](dev/mockup/folders/mark-done-row.html) (FOLDERS-008.2, .23, .24), the mockup of [Immich albums in Folders](dev/mockup/folders/immich-albums.html) (IMMICH-005.6, .35, .39, .43; owner approved 2026-12-09 if consistent with the Folders rows), the mockup of the [phone layout round](dev/mockup/phone-layout.html) (first-run coach mark, compact loupe, filter chips, A/B series compare), the mockup of [comparing two photos](dev/mockup/compare/index.html) (extends the series compare, awaiting owner approval), the mockup of the [file kind chip](dev/mockup/file-kind/index.html) (GRID-001.4, LOUPE-001.36; variant B signed off 2026-12-08), the mockup of [deleting rejected photos across folders](dev/mockup/delete-rejected/index.html) (DELETE-005, owner approved 2026-12-08, variant A), the concept of [reject-first culling](dev/plans/reject-first-concept.md) with its [mockup](dev/mockup/reject-first.html) (owner approved option A 2026-12-12), the concept of [finding and cleaning up duplicate photos](dev/plans/duplicates-concept.md) with its [mockup](dev/mockup/duplicates.html) (owner approved 2026-12-12; slice X1 built, ADR 0097), the concept of [where the folder stands on the end card](dev/plans/end-card-summary-concept.md) with its [mockup](dev/mockup/end-card-summary.html) (awaiting owner approval), the concept of the [Immich filters](dev/plans/immich-filters-concept.md) (jump in time, disclosure, phone sheet) with its [mockup](dev/mockup/immich-filters.html) and the [patterns](dev/ux/disclosure-and-time-jump.md) (awaiting owner approval) |
| [`dev/ux-review.md`](dev/ux-review.md) | UX review of the mockup: findings, fixes, design direction; screenshots in [`dev/ux/`](dev/ux/) |
| [`dev/ux/feedback-concept.md`](dev/ux/feedback-concept.md) | Feedback for actions that take time: levels, ends, Stop, status region and words; binding (ADR 0086) |
| [`dev/ux-review-2026-11.md`](dev/ux-review-2026-11.md) | UX review of the running app (2026-11): prioritised findings and fixes, each a `TODO.md` item |
| [`dev/adr/`](dev/adr/README.md) | Architecture decision records, one file each; the README lists the governing ADR per topic |
| [`dev/decisions.md`](dev/decisions.md) | Frozen log of the smaller decisions made until 2026-12-04; history, not rules |

Only the current version of each document is kept; Git holds the history.

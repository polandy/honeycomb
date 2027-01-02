# Architecture decision records

One line per topic with the ADR that governs it today; read that one first, it names the ADRs it
extends or amends. Numbers are never reused (the next free one is 0138). An accepted ADR is not
rewritten (ADR 0001): a later ADR amends or supersedes it, and the header of both says so.

**Numbers are unique**, `superseded/` included; `scripts/adr-numbers.sh` fails CI on a clash and
names both files. Parallel branches pick the same next number: on a merge conflict or a red check,
the PR that merges second takes the next free number, renames its file and updates every reference.

**Status line:** `proposed, awaiting owner approval` until the owner approves, then `accepted`, or
`superseded by [NNNN]`; nothing else. The detail lives in the
headers `Supersedes`, `Superseded in part by`, `Amends`, `Amended by`, `Extends`. A fully superseded
ADR moves to [`superseded/`](superseded/) and stays there for the history.

| Topic | Governing ADR |
|---|---|
| How decisions are recorded | [0001](0001-record-architecture-decisions.md) |
| Development by AI agents, mockup first | [0002](0002-development-by-ai-agents.md), [0003](0003-mockup-before-production-code.md) |
| Spec and implementation in sync | [0015](0015-specification-and-implementation-in-sync.md) |
| Backend and frontend split, packages, dependencies | [0006](0006-thin-php-backend-logic-in-typescript.md), [0059](0059-packages-and-domain-folders.md), [0074](0074-cohesion-rule-instead-of-a-300-line-limit.md), [0066](0066-one-dependency-rule.md), [0075](0075-weekly-ungrouped-dependabot-and-a-pinned-ocp.md) |
| Translations | [0007](0007-english-source-strings-translated-on-transifex.md) |
| Name templates | [0004](0004-name-templates-use-framehive-language.md), [0064](0064-name-template-per-move-and-sequence.md) |
| Where decisions live (sidecar vs database) | [0032](0032-sidecar-is-the-source-of-truth.md), [0040](0040-flags-per-picture-in-the-database.md), [0056](0056-flags-written-to-xmp-by-default.md) |
| Decision table for files and Immich assets | [0054](0054-one-decision-table-for-files-and-immich-assets.md) |
| Baseline migration, append-only migrations | [0055](0055-one-baseline-migration-before-the-first-deployment.md) |
| Keep RAW marker | [0008](0008-keep-raw-marker-in-honeycomb-xmp-namespace.md) |
| XMP parsing | [0016](0016-xmp-parsed-with-xmldom.md), [0023](0023-embedded-xmp-endpoint.md), [0061](0061-raw-capture-time-and-camera-read-by-honeycomb.md), [0089](0089-patch-existing-sidecars-in-place.md) |
| digiKam compatibility notes | [0067](0067-digikam-strict-first-sidecar-notes.md) |
| Tags | [0022](0022-tag-storage.md) |
| Quality values | [0046](0046-quality-values-per-file-version.md) |
| Statistics, internal API, trash bin dependency | [0039](0039-statistics-as-daily-counters.md), [0076](0076-internal-api-statistics-retention-and-trash-bin-dependency.md) |
| Listing, folders, folder sets | [0009](0009-listing-endpoint.md), [0011](0011-folder-endpoint.md), [0034](0034-folder-set-key-leaves-out-covered-folders.md), [0035](0035-folder-set-excludes-subfolders.md), [0038](0038-look-file-ids-up-in-batches.md), [0082](0082-the-entries-endpoint-caps-pictures.md) (picture cap), [0083](0083-list-entries-from-the-file-cache.md) (file cache rows) |
| Folder hierarchy, done status, progress | [0060](0060-folder-hierarchy-scope-and-derived-done.md), [0049](0049-folders-to-cull-done-status-and-library-progress.md), [0068](0068-folders-without-photos-count.md), [0062](0062-photos-added-from-the-folder-summaries-shot-days.md) |
| Library scan job | [0072](0072-library-scan-as-a-background-job.md) |
| Images and previews | [0010](0010-image-endpoint-and-background-previews.md), [0084](0084-one-fixed-image-path.md), [0045](0045-render-written-photos-in-the-background.md), [0050](0050-preview-lock-through-core-locking.md) |
| Series and visual hashes | [0024](0024-visual-hashes-stored-on-the-server.md), [0025](0025-missing-visual-hashes-by-path-cursor.md), [0026](0026-rate-limit-of-the-visual-hash-saves.md), [0027](0027-series-stored-on-the-server.md) |
| Sidecar endpoints | [0017](0017-sidecar-endpoints.md) |
| Trash, delete for good | [0013](0013-trash-endpoint-and-pair-atomicity.md), [0030](0030-trash-only-where-the-trash-bin-keeps-the-file.md), [0036](0036-delete-for-good-after-an-explicit-warning.md), [0037](0037-trash-files-of-one-name-in-different-seconds.md) |
| Delete a whole folder: one trash endpoint, its counts and restore | [0118](0118-delete-a-folder-through-one-trash-endpoint.md) |
| Move | [0018](0018-move-endpoint-and-pair-atomicity.md), [0048](0048-replace-for-good-on-a-move-after-an-explicit-warning.md), [0063](0063-folder-move-and-job-code.md), [0065](0065-create-folder-in-the-target-picker.md), [0081](0081-stranded-replacing-move-restored-by-admin.md) (stranded replace) |
| Chunked move and trash requests | [0029](0029-move-and-trash-requests-in-chunks.md), [0093](0093-delete-runs-as-a-client-background-job.md) (one trash request at a time) |
| Orphaned sidecars | [0047](0047-orphaned-sidecars-found-and-rechecked-on-the-server.md) |
| Write access check, rate limit | [0031](0031-access-check-and-rate-limit-on-every-write.md) |
| Errors and cursors of the API | [0052](0052-one-error-body-and-one-cursor-convention.md), [0057](0057-a-malformed-request-names-its-reason.md) |
| Settings, view state | [0014](0014-settings-endpoint.md), [0051](0051-settings-lists-in-their-own-keys.md), [0019](0019-view-state-endpoint.md) |
| Frontend navigation and screen context | [0020](0020-close-the-navigation-through-the-event-bus.md), [0028](0028-screens-read-the-cull-from-a-provided-context.md), [0033](0033-content-hashed-entry-scripts.md) |
| App data on removal | [0053](0053-app-data-on-removal.md) |
| Immich: scope and integration | [0041](0041-immich-as-an-external-picture-source.md), [0071](0071-immich-stays-integrated.md), [0077](0077-immich-as-a-growing-data-source.md) (albums, kinds, order) |
| Immich: connections file | [0042](0042-declarative-immich-connections.md) |
| Immich: decisions and API | [0043](0043-immich-decisions-per-connection-and-asset.md), [0044](0044-immich-source-api.md), [0085](0085-immich-decisions-outlive-a-removed-connection.md) (removed connections) |
| Picture source adapter | [0058](0058-picture-source-adapter.md) |
| Immich contract run | [0069](0069-immich-contract-run-and-stateful-stub.md) |
| Accessibility scan in e2e | [0073](0073-axe-core-accessibility-scan-in-e2e.md) |
| Nextcloud support window, nightly canary | [0070](0070-next-major-nightly-and-support-window.md) |
| Nightly mutation-testing report, floor for the file-safety code | [0078](0078-nightly-mutation-testing-report.md), [0088](0088-mutation-floor-for-file-safety-code.md) |
| A switch that protects the originals from trash and move | [0079](0079-protect-originals-switch.md) |
| What a sidecar save guarantees and what it does not | [0080](0080-sidecar-write-guarantees.md) |
| Feedback for actions that take time | [0086](0086-one-feedback-concept-for-actions-that-take-time.md) |
| What's new after an update | [0132](0132-release-text-in-whatsnew-md.md) |
| Browser errors in the server log | [0087](0087-report-browser-errors-to-the-server-log.md) |
| Delete rejected across folders: rejects listing, restore from the trash bin | [0090](0090-rejects-listing-across-library-folders.md), [0091](0091-restore-after-delete-rejected.md), [0135](0135-the-users-shares-read-once-per-listing.md) |
| Delete runs in the background | [0093](0093-delete-runs-as-a-client-background-job.md), [0108](0108-delete-rejected-as-a-server-run.md) (on the server, past a closed tab), [0138](0138-chosen-photos-and-grid-raws-in-the-server-run.md) (the grid's deletes too) |
| RAWs of done folders: the RAW decision per done folder, the removable-RAWs listing and RAW pictures in the run | [0114](0114-raw-decision-per-done-folder.md), [0115](0115-removable-raws-listing-and-raw-run.md) |
| A late flag save of a page never overwrites its newer one: the save order | [0116](0116-save-order-of-a-page.md) |
| Copy the selection to any folder, as a server job with a job table | [0112](0112-copy-runs-as-a-server-job-with-a-table.md) |
| The orphaned-sidecar trash as a server job | [0099](0099-orphaned-sidecar-trash-as-a-server-job.md) |
| Browse (viewing without a cull) and search | [0092](0092-browse-as-a-preset-and-a-stateless-search.md), [0127](0127-view-switch-in-the-navigation.md) (view switch) |
| Download the selected photos, one file or a streamed ZIP, through a ticket the page opens | [0094](0094-download-as-a-streamed-zip.md), [0109](0109-download-through-a-ticket-the-page-opens.md) |
| Compare phase 2: focus peaking and the sharper hint, face regions for the jump | [0095](0095-focus-peaking-and-sharper-hint-in-a-worker.md), [0096](0096-face-regions-from-xmp-for-the-compare-jump.md) |
| Duplicates: content hashes, the server visual hash, grouping thresholds and bands, the paged list | [0097](0097-duplicates-content-hashes-and-server-visual-hash.md), [0110](0110-duplicate-list-pages-without-a-cache.md) |
| Duplicates by folder: folder pairs, folder kinds, the pair rule that replaces `duplicateFolders`, locked selection copies; the folder-kind override table and its routes; the pair-rule table, routes and migration; the cleanup run log | [0119](0119-duplicates-folder-pairs-and-folder-kinds.md), [0120](0120-folder-kind-overrides-table-and-routes.md), [0121](0121-pair-rules-table-routes-and-migration.md), [0122](0122-duplicates-cleanup-run-log.md) |
| Copies and similar photos of one photo, from the loupe: one look-up route, no table | [0123](0123-lookalikes-lookup-for-one-photo.md) |
| Photo edits: crs settings in the sidecar, a registry of adjustments rendered in the browser | [0124](0124-edit-pipeline-crs-settings-and-adjustment-registry.md), [0126](0126-raw-develop-in-the-browser.md) (RAW develop in the browser) |
| Videos in the grid and the loupe: single pictures, sidecar named after the file | [0125](0125-videos-as-single-pictures-with-member-named-sidecars.md) |
| Visual hashes computed in a server job | [0098](0098-visual-hashes-computed-in-a-server-job.md) |
| Files that cannot be hashed are recorded per file version | [0111](0111-record-files-that-cannot-be-hashed.md) |
| The UI: one binding design concept | [0100](0100-one-binding-design-concept.md) |
| The duplicates cleanup: keeper re-check endpoint and client job; copies that stay, checked per page; digiKam versions | [0101](0101-duplicates-cleanup-keeper-recheck-and-client-job.md), [0136](0136-duplicate-copies-that-stay-checked-per-page.md), [0137](0137-digikam-versions-read-from-the-files.md) |
| Move to Nextcloud: copy endpoint and verified hidden parts; copy record and the rechecked removal from Immich | [0102](0102-immich-copy-endpoint-and-part-verify.md), [0103](0103-immich-copy-record-and-removal.md) |
| Selection folders (temporary): the removable module, the match order, re-encoded as equal pixels, the run log, the search outward by level, the match without the DocumentID, the log across runs and photos by file id, the reading ahead | [0104](0104-selection-folders-as-a-removable-module.md), [0105](0105-selection-folders-match-order.md), [0106](0106-selection-folders-re-encoded-means-equal-decoded-pixels.md), [0107](0107-selection-folders-run-log-for-tag-removal.md), [0113](0113-selection-folders-search-outward-by-level.md), [0117](0117-selection-folders-match-without-the-document-id.md), [0130](0130-selection-folders-log-across-runs.md), [0131](0131-selection-folders-read-ahead-in-a-background-job.md) |
| The selection-folder scan as a server run: the stored run, its lease, pause and end; shared parts of the server runs | [0133](0133-selection-folder-scan-as-a-server-run.md) |
| Selection-folder tags written by a server run, the tag writer in PHP and its limits | [0134](0134-selection-folder-tags-written-by-a-server-run.md) |
| Edited thumbnails outside the open folder: sidecar ids in the answers | [0128](0128-small-pictures-read-edits-by-sidecar-id.md) |

Superseded: [0005](superseded/0005-decisions-in-database-and-xmp-sidecars.md),
[0012](superseded/0012-decision-storage.md),
[0021](superseded/0021-series-by-capture-time-and-visual-hash.md).

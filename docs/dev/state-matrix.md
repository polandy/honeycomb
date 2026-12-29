# State matrix: where each value lives

Review 2026-12-02 A5, owner decision 4. Which store is the truth for each value, where copies
exist, and what repairs them when they drift. The specs hold the details; this page is the map.

| Value | Truth | Copy | Who repairs |
|---|---|---|---|
| Rating, colour label, keywords (tags) | The member's XMP sidecar (ADR 0032) | XMP cache row per sidecar file id and ETag (XMP-006); the browser's loaded rows | The cull's read: a changed ETag is read again (XMP-006.7); a failed write is taken back (XMP-003.13) |
| Edit | The picture's XMP sidecars, `crs:` and `honeycomb:` properties (EDIT-001, ADR 0124) | `honeycomb_xmp_cache.edit` per sidecar file id and ETag, as short JSON; null when over 2,000 bytes (XMP-006.14) | The cull's next read: a changed ETag or an older reader version is read again (XMP-006.7) |
| Flag and *Keep RAW* | The `honeycomb_decisions` file row per file id, shared by every user (ADR 0040, 0054) | The sidecar fields, written by default (ADR 0056); `sidecar_etag` records which sidecar version honeycomb knew, set by the sidecar save itself (XMP-002.21) | A visit: a sidecar whose ETag differs from the recorded one is taken over into the row as far as it states a flag or *Keep RAW*, with the setting on or off (XMP-003.47, .49, .63); an *unflagged* row holds against an unchanged one (DECISIONS-001.47); with it on, honeycomb's row is written to a sidecar that did not change (.48) |
| Immich decisions | `honeycomb_decisions` asset rows per user and asset (ADR 0043, 0054) | None | Nothing needs to: the Immich server is no sidecar owner; a vanished asset is dropped on the next read |
| Kinds of the Immich assets, with the matched rule | The asset's name and camera data in Immich (IMMICH-006, ADR 0077) | `honeycomb_immich_assets` per user, connection and asset: `kind`, `kind_rule`, `seen_at`; the place of the open pass in user config (`immich_kinds_*`) | The classification job: a changed asset is classified again; when Immich counts other assets, the library is read again, at most once a day, and assets not found are dropped; a connection gone from the file loses them with the daily sweep, or 30 days later when decisions or other rows are stored under it (ADR 0085) |
| Series, their files | `honeycomb_series`, `honeycomb_series_files` per user (SERIES-005) | Visual hashes (`honeycomb_hashes`) the series are computed from | The user edits; the daily sweep drops rows of files deleted for good |
| Immich album done marks | `honeycomb_album_done` per user, connection and album, with the assets seen when marked (IMMICH-005, ADR 0055) | None | The user reopens; a vanished album's row is ignored by the tally; the rows of a connection gone from the file go after 30 days, also when it has nothing else stored |
| Resume positions | `honeycomb_positions` per user, 20 newest (DECISIONS-002) | None | Pruned on write |
| XMP cache | The sidecar files themselves | `honeycomb_xmp_cache` per user-independent file id and ETag | Re-read by ETag; the daily sweep drops rows of vanished files |
| A delete run of rejected or chosen photos or RAWs (pictures fixed at the start, each file's answer) | The server (ADR 0108) | App data per user (`rejects-trash-runs/<sha256 of the user>.json`, version 1, `lib/Service/Trash/RejectsTrashRun.php`): run id, per picture its folder, size, file ids and ETags, each answer, the queue, Stop, the end and a worker's lease; no names (DELETE-005.44) | The server's check before each chunk: `decisionChanged`, `changed` or `notFound` keep a changed picture in place (DELETE-005.13); one worker at a time by its lease (.47); an unreadable run is forgotten (.44) |
| Content hashes, server visual hashes | The file bytes and their 256 px preview (DUPLICATES-001, ADR 0097) | `honeycomb_content_hashes` per file id with etag and size; `honeycomb_hashes`; the job's place per root in user config | `HashLibraryFiles` rehashes a file whose etag changed; the daily sweep and `clear-cache` drop rows, a move carries them over |
| Save order of a flag save | The server (DECISIONS-001.51, ADR 0116) | `honeycomb_save_order` per file id: the page's session and save number that wrote it last, and when | Each ordered save removes the rows older than an hour; a missing row only lets the next save write as before |
| Hash failures | The file version a hash run could not read or render (DUPLICATES-001.10, ADR 0111) | `honeycomb_hash_failures` per file id and kind (`content`, `visual`) with the failed etag | A new etag makes the file due again; the daily sweep and `clear-cache` drop rows, a move carries them over |
| Dismissed duplicate groups | The user's *Not duplicates* on a duplicate group (DUPLICATES-005) | `honeycomb_duplicate_dismissals` per user and group fingerprint; the override and *Keep all* are not stored | A changed file changes the fingerprint, so the group returns; deleting the user removes the rows |
| Folder-kind overrides | The user's choice of a folder's kind for *Duplicates* (DUPLICATES-008, ADR 0120) | `honeycomb_folder_kinds` per user and folder file id; the detected kind is never stored | A renamed or moved folder keeps its row; a vanished folder's row is skipped on read; deleting the user removes the rows |
| Pair rules | The user's rule per folder pair for *Duplicates*, and the migrated folder priority (DUPLICATES-007, ADR 0121) | `honeycomb_pair_rules` per user and folder file ids | A renamed or moved folder keeps its rule; a rule whose folder is gone takes no part; the old `duplicate_folders` setting is turned into rules on the first read and removed; deleting the user removes the rows |
| Duplicates cleanup log | The files a duplicates cleanup run moved to the trash bin (DUPLICATES-006.17, ADR 0122) | `honeycomb_cleanup_log` per user and run key: the copy's lead, file id, folder id and path, size, when, state (`trashed`, `restored`, `gone`) | Written by the trash endpoint from what the trash bin got; a restore marks each copy; entries older than 30 days are dropped on the user's next cleanup; deleting the user removes the rows |
| Immich copy records | The Nextcloud copy of an Immich asset that *Move to Nextcloud* verified (IMMICH-009, ADR 0103) | `honeycomb_immich_copies` per user, connection and asset: picture, members, file id, size, SHA-1, etag, `removed_at`; the run's removal in `localStorage` (`honeycomb.immichCopy.<user>`, version 2) | A record with the member count 0 awaits the sidecar of its photo and is no verified copy; the next copy that finds the sidecar completes it (IMMICH-008.29). The removal's recheck right before the trash request: a changed or missing copy keeps the picture in Immich; a later copy replaces the row; *Restore in Immich* clears `removed_at` (IMMICH-009.22); the user's deletion and a connection gone from the file for 30 days drop the rows, also when it has nothing else stored |
| Selection folders, their scan and pair flags | The files of the library and the selection folders, the user's tag and kind (selection or slideshow), *Exclude* and *Not a copy*, the tag run's log (SELFOLDERS-002 to 006, ADR 0104, 0107, 0130, 0131, 0133, 0134) | `honeycomb_selfolders_folders`, `_files` (read values per file id and etag), `_ahead` (values the background job read ahead per file id and etag; how far it is lies in the user value `selection_read_ahead`), `_pairs` (the match per scan), `_log` per user (run header, one entry per tagged picture, one per copy trashed), `_runs` (the server run per user and kind, ADR 0133), `_queue` (the photos of the user's one tag run and how each ended, ADR 0134) | *Dismiss* or the next start drops an ended `_runs` row; the next tag run replaces the `_queue` rows; *Remove these tags* marks the entries removed; step 2 drops a trashed copy's `_files` and `_pairs` rows; *Remove empty folder…* drops the folder's rows (the log stays); *Scan again*: a file whose etag changed is read again, a vanished one is dropped, as the background job does with `_ahead`; the module's removal drops the tables |
| A copy job (target, mode, rule, each photo's files, result and copies) | The server (MOVE-006, ADR 0112) | `honeycomb_copy_jobs` per user and job: target path and id, mode, rule, state, lease; `honeycomb_copy_items` per photo: files with the ETags of the start, the XMP to write, result, outcomes and the copies made so far | The job runner: an expired lease lets the next run go on; a photo left `copying` loses its copies to the trash bin and is copied again, or is `pending` again when the job is stopped or its target is gone; a copy that could not be removed stays noted and goes with *Undo*; the user's deletion drops the rows |
| Quality values, folder summaries, done marks (with *Keep all RAWs*, ADR 0114), statistics | Derived from the files or the user's own acts (ADR 0046, 0049) | The tables of those names | Recomputed by their jobs; the sweep and `occ honeycomb:cleanup` drop orphans |

Three rules follow:

1. **A sidecar and a row never both win silently.** When they differ, the ETag decides who
   changed: a changed sidecar wins (digiKam first), an unchanged one is overwritten by the row
   (ADR 0056).
2. **Per-user state is the user's.** Positions, series and Immich decisions are never shared; the
   flag row is shared by design (ADR 0040).
3. **Rows keyed by file id outlive the file until swept.** The file id is stable across a rename
   or move inside a storage, so those need no repair; a deletion leaves rows until the sweep.

## File delete and rename listeners: evaluated, not built

`lib/AppInfo/Application.php` registers `NodeWrittenEvent`, `UserDeletedEvent` and the metadata
events, and none for `NodeDeletedEvent` or `NodeRenamedEvent`.

- **Rename and move:** the file id survives, so every row stays valid. Honeycomb's own move
  carries rows to a new id when the target storage changes (MOVE-002). A listener would have
  nothing to repair. A renamed sidecar changes the member-to-sidecar link, which the next listing
  and read already resolve by name.
- **Delete:** a listener would fire once for a deleted folder, not for each file below it, and
  not at all for changes made outside Nextcloud until `files:scan` runs. It would still need the
  daily sweep as a backstop, and it adds a database write to every delete in every request.
  Rows of a deleted file are harmless meanwhile: nothing lists a file id that the file cache no
  longer has (DECISIONS-001 *Clean-up*).
- **Decision:** build none. The sweep (`SweepVanishedRows`, `occ honeycomb:cleanup`) stays the
  only repair for deletions. Revisit if a feature reads rows of a file id without listing the
  file first.

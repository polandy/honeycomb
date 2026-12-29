# 0055 – One baseline migration before the first deployment

- Status: accepted
- Date: 2026-11-23
- Amends: [0022](0022-tag-storage.md), [0040](0040-flags-per-picture-in-the-database.md), [0054](0054-one-decision-table-for-files-and-immich-assets.md)

## Context

Thirteen migrations (0 to 12) build the schema one feature at a time. Several of them only undo
an earlier one: migrations 0 and 1 create `honeycomb_decisions` and `honeycomb_file_tags`, which
migration 5 drops after writing the preference `pictures_decided_before` that nothing reads
(ADR 0039); migration 8 rebuilds `honeycomb_hashes` without `user_id`; migration 11 recreates
`honeycomb_decisions` and drops `honeycomb_flags`; migration 12 drops the decision columns of
`honeycomb_immich_assets`. Index names drifted (`honeycomb_sfiles_user_file`,
`honeycomb_xmp_user_file`, `honeycomb_stats_day`), `honeycomb_tag_list` lets a tag appear twice
per user, and the empty-series sweep (`SeriesMapper::deleteEmptySeries`) looks members up by
`series_id` alone, which no index leads with. honeycomb runs in no production yet, so the chain
can still be replaced (architecture report 2026-11-22, A1).

## Decision

- **One migration, `Version000200Date20261123200000`,** creates every table as the chain left it,
  and the chain is deleted. Every later schema change is a new migration on top of it, one per
  feature, as before.
- **Every index is named after its table and its columns**, `<table>_<column>_<column>`, so a name
  never needs a choice. Nextcloud 35 allows 63 characters; the longest name has 46.
- **`honeycomb_tag_list` is unique on `(user_id, tag)`**, which also serves every read of a user's
  list. `TagMapper::addToTagList` inserts only the tags missing from the list; when two saves add
  the same tag at once, the second hits the key and `RetryOnConflict`, which already wraps it,
  repeats it without that tag. ADR 0022 kept the key off because MySQL's default collation folds
  case and accents, but Nextcloud creates its MySQL tables as `utf8mb4_bin` (`utf8_bin`), so
  `Anna`, `anna` and `café`, `cafe` stay four tags, which `TagMapperTest` proves on every database.
  An instance that sets `mysql.collation` to a folding collation would reject such a second tag.
- **`honeycomb_series_files` gains an index on `series_id`** for the sweep's `NOT EXISTS` lookup.
- **The table names stay.** Each is `honeycomb_` and a glossary word (*tag list*, *XMP cache*,
  *folder summary*); renaming them would touch every mapper and the admin guides for no reader.
- **No `hasTable` guard, but a check up front.** Before it creates a table, the migration stops
  with one sentence that names the existing `honeycomb_*` tables and points to
  [updating](../../user/admin/updating.md) when any exists, instead of failing on the first one
  with a database error or keeping a schema the code no longer expects (amended 2026-11-24).
- `tests/php-db/SchemaTest.php` compares the live schema on SQLite, MariaDB and PostgreSQL with
  `tests/fixtures/schema/honeycomb.json`, taken from the old chain and changed only as listed here,
  and checks the index name rule.

## Amendment 2026-11-24: the baseline before 0.2.0

Superseded on 2026-12-03 (below): the migrations and the test this amendment names are deleted,
the baseline creates everything they added, and the fixture is now `honeycomb-0.2.0.json`.

The architecture and data model review of 2026-11-24 found gaps the baseline can still close
before 0.2.0 is released; the owner approved them. Until that release the baseline may change;
an instance that already ran it (a test server) reinstalls as above. Amended 2026-11-25: nc-test
ran the first form on PostgreSQL and lost every flag and visual hash save, so
`Version000200Date20261125120000` adds what this amendment lists to that form, each change only
where it is missing, and a schema from the baseline today stays as it is. Making
`honeycomb_positions.file_id` nullable and widening `asset_id` are in-place changes, which every
supported database makes without losing a value. `SchemaRepairTest` built the first form from
`tests/fixtures/schema/honeycomb-first-baseline.json` (since renamed `honeycomb-0.2.0.json`) and
checked the migrations bring it to the fixture on SQLite, MariaDB and PostgreSQL.
`Version000200Date20261125150000` then drops the folder summaries with photos the first form wrote
without `previews`, so the next scan rewrites them.
`Version000200Date20261127120000` adds `shot_days` and drops the summaries without it (ADR 0062).
`Version000200Date20261128120000` drops the summaries with photos and no previews, so RAW-only
folders are scanned again (FOLDERS-005.24).
`Version000200Date20261127180000` adds the written state to `honeycomb_immich_assets` (ADR 0044).

Amended 2026-12-04: the first migration after the baseline, `Version000201Date20261204120000`,
adds `updated_by` to `honeycomb_hashes` and `honeycomb_quality` where it is missing (ADR 0046).
`SchemaUpgradeTest` brings the 0.2.0 schema to the fixture with it; release-please bumps `info.xml`
at the release that ships it.

- **`honeycomb_decisions.updated_by`** (`string(64)`, null) notes who saved or took a row over
  last, for information like `honeycomb_folder_done.user_id`: nothing reads it to decide, and
  deleting the user empties it and keeps the row.
- **`honeycomb_decisions.sidecar_etag`** (`string(40)`, null): the sidecar's etag when the row
  and the XMP sidecar last agreed, so a later sync can tell which side changed (digiKam first,
  owner decision 2026-11-24). This change adds the column only; it stays null until the sync
  writes it. ADR 0056 widens it to the ETag as honeycomb last knew the sidecar.
- **`honeycomb_hashes.method`** (`smallint`, not null, default 1): the version of the visual
  hash, as `honeycomb_quality.method` is of the sharpness (ADR 0046). The listing delivers it
  with the hash, a save sends it, the missing-hash walk asks for one method, and the browser
  treats a hash of another method as missing.
- **`asset_id` is `string(255)`** in `honeycomb_decisions`, `honeycomb_immich_assets` and
  `honeycomb_positions`: Immich's UUID today, room for a source whose ids are longer.
- **Indexes** `honeycomb_decisions(user_id)` for forgetting a user, `honeycomb_decisions(source,
  connection_id)` for the connection sweep, and `honeycomb_immich_assets(user_id)`.
- **`honeycomb_positions` opens for Immich:** `file_id` becomes null, `asset_id` and `taken_at`
  (`bigint`) are added, both null. A position of a folder set keeps `file_id`; the Immich
  position (IMMICH-003, a later task) writes the other two.

## From 0.2.0: migrations are append-only

Once 0.2.0 is released the baseline is frozen, and every schema or data change follows these
rules (CLAUDE.md names them in one line).

- **A published migration is never changed or deleted.** Every change is a new migration class
  (the release pull request bumps `info.xml`, `scripts/release-version.sh` forbids a hand bump,
  and Nextcloud runs the step at that version change); the schema fixture and `SchemaTest`
  change with it.
- **Idempotent:** a migration checks `hasTable`, `hasColumn` and `hasIndex` before it adds, so a
  run that stopped half way can run again.
- **Data moves with the `QueryBuilder`** in `preSchemaChange` or `postSchemaChange`, never with
  entities or mappers: those describe today's schema, not the one the migration meets.
- **Large data** is moved by an `IRepairStep` or a background job in portions (a row-id cursor in
  the app config, as `SweepVanishedRows` does), never in one migration request.
- **Limits of every supported database** (SQLite, MariaDB, PostgreSQL, Oracle): a table name
  including the `oc_` prefix has at most 27 characters; a column or index name at most 30; a
  boolean column is never `NOT NULL`; a `string` has at most 4000 characters, more is `TEXT`; every
  table has a primary key.
- **Changing a column** means adding the new one, copying the data in a later step and dropping
  the old one in a later release, never an in-place `ALTER` that Oracle or SQLite cannot do.

## Options considered

- **Keep the chain**: no reinstall, but every fresh install replays dropped tables and a data
  rewrite, and the drifted names stay for good.
- **A baseline with `hasTable` guards**: an old instance updates without an error, but keeps the
  old index names and misses the new indexes, so its schema differs from a fresh one unnoticed.

## Amendment 2026-11-25: folder previews

- **`honeycomb_folder_summary.previews`** (`string(100)`, null): up to three `fileId:mtime`
  pairs, comma separated, of the pictures that stand for the folder on *Folders* (FOLDERS-005.18).
  The scan fills it from the files it reads anyway, so the list needs no further read; null is
  none. Added to the baseline because 0.2.0 is not released.

## Amendment 2026-12-03: the repair migrations are squashed

The five migrations the amendments above added (`Version000200Date20261125120000`, `…125150000`,
`…127120000`, `…127180000` and `…128120000`) repaired the first forms of the baseline; three
added only what the baseline already creates, `…127120000` and `…127180000` also added the four
columns 0.2.0 shipped with (`honeycomb_folder_summary.shot_days` and the three `written_*` columns
of `honeycomb_immich_assets`). The owner decided to squash them although 0.2.0 is released: they
are deleted and the baseline `Version000200Date20261123200000` keeps its class name and gains
those four columns, so a fresh install has the schema of 0.2.0. An instance of 0.2.0 has the
columns and the baseline recorded as run, so it runs nothing; its `oc_migrations` rows of the
deleted classes are never read. A Git checkout that ran only the first form of the baseline is not
repaired any more and reinstalls with `occ honeycomb:cleanup`.
`SchemaUpgradeTest` replaces `SchemaRepairTest`: it builds the schema of 0.2.0 from the frozen
`tests/fixtures/schema/honeycomb-0.2.0.json`, records the six migrations 0.2.0 ran, runs the
migrations and checks the schema equals that of a fresh install, on every database. This is the
last squash; from now on a published migration is never changed or deleted, and each release that
changes the schema adds its fixture beside this one.

## Amendment 2026-12-04: the Immich hidden mark, the second migration after 0.2.0

`Version000202Date20261204130000` adds `honeycomb_immich_assets.hidden` (`boolean`, null, default
false): true while Immich holds the asset in its trash bin or archive, set by *Write to Immich* and
by a listing that finds the asset held but not visible. The counts leave hidden rows out of the
flag, rating and label groups (IMMICH-002.13). `info.xml` keeps release-please's version; the
fixture `honeycomb.json` gains the column and `honeycomb-0.2.0.json` stays frozen.

## Amendment 2026-12-06: the missing mark of Immich decisions

`Version000203Date20261206120000` adds `honeycomb_decisions.missing_since` (`bigint`, null): the
time the daily sweep first found the row's Immich asset missing. A later run that finds the asset
clears it; a run that finds it still missing a week after removes the row (IMMICH-003.30). File
rows leave it null. The fixture `honeycomb.json` gains the column and `honeycomb-0.2.0.json` stays
frozen.

## Amendment 2026-12-06: the retired Immich connections

`Version000204Date20261206130000` creates `honeycomb_immich_retired` (`connection_id`,
`user_id`, `retired_at`, unique per user and connection): when the daily sweep first found a
connection gone from the connections file (ADR 0085). The fixture `honeycomb.json` gains the
table and `honeycomb-0.2.0.json` stays frozen.

## Amendment 2026-12-09: the Done status of Immich albums

`Version000205Date20261209120000` creates `honeycomb_album_done` (`user_id`, `connection_id`,
`album_id`, `done_at`, `assets`, unique per user, connection and album): the user's own Done status
of an Immich album, never written to Immich (IMMICH-005.12). The fixture `honeycomb.json` gains the
table and the frozen fixtures stay.

## Amendment 2026-12-12: the orientation in the XMP cache

`Version000206Date20261212120000` adds `honeycomb_xmp_cache.orientation` (`smallint`, null): the EXIF
orientation 1 to 8 a sidecar states in `tiff:Orientation`, null where it states none (LOUPE-004.3).
It is idempotent (`hasColumn`), and the cache rows read by the earlier reader are read again
(`XMP_READER` 3). The fixture `honeycomb.json` gains the column and the frozen fixtures stay.

## Amendment 2026-12-12: the content hashes

`Version000207Date20261212140000` creates `honeycomb_content_hashes` (`file_id` unique, `etag`,
`size`, `sha256`, an index on `sha256`): the SHA-256 of each photo file whose size another photo
shares, for finding exact copies (DUPLICATES-001, ADR 0097). The fixture `honeycomb.json` gains the
table and the frozen fixtures stay.

## Amendment 2026-12-14: the selection-folders tables

`Version000210Date20261214120000` creates the four tables of the removable selection-folders module
(ADR 0104): `honeycomb_selfolders_folders`, `_files`, `_pairs` and `_log`, each with `user_id` and a
unique or plain index per user. The table names keep the names the spec gave them and, like
`honeycomb_duplicate_dismissals`, pass the 27 characters with the `oc_` prefix; the index names
follow the enforced `<table>_<columns>` rule (`SchemaTest`) and so pass 30 as well. Each
`createTable` is guarded by `hasTable`, the fixture `honeycomb.json` gains the tables, and the
frozen fixtures stay. The module's removal adds a migration that drops them (SELFOLDERS-001
*Removal*).

## Amendment 2026-12-15: the hash failures

`Version000211Date20261215120000` creates `honeycomb_hash_failures` (`file_id`, `kind`
`string(16)`, `etag` `string(40)`, unique on `file_id, kind`): the file versions a hash run could
not hash, so no run reads them again until they change (ADR 0111). The table name has 26
characters with the `oc_` prefix; the `createTable` is guarded by `hasTable`, the fixture
`honeycomb.json` gains the table and the frozen fixtures stay.

## Amendment 2026-12-17: the save order

`Version000214Date20261217140000` creates `honeycomb_save_order` (`file_id` unique, `session`
`string(32)`, `seq` and `seen_at` `bigint`, an index on `seen_at`): the last save order that wrote
each file (ADR 0116). The table name has 23 characters with the `oc_` prefix; the `createTable` is
guarded by `hasTable`, the fixture `honeycomb.json` gains the table and the frozen fixtures stay.

## Amendment 2026-12-18: the kind of a selection folder

`Version000215Date20261218120000` adds the nullable column `kind` `string(16)` to
`honeycomb_selfolders_folders`: the kind the user switched a selection folder to, `selection` or
`slideshow`, null for the kind its name gives (SELFOLDERS-003.13). The `addColumn` is guarded by
`hasColumn`, the fixture `honeycomb.json` gains the column and the frozen fixtures stay.

## Amendment 2026-12-24: the edit in the XMP cache

`Version000219Date20261224120000` adds the nullable column `edit` `string(2000)` to
`honeycomb_xmp_cache`: the edit properties of a sidecar as short JSON, null without an edit
(EDIT-001.16, ADR 0124). The `addColumn` is guarded by `hasColumn`, the rows read by the earlier
reader are read again (`XMP_READER` 4), the fixture `honeycomb.json` gains the column and the frozen
fixtures stay.

## Amendment 2026-12-26: the reading ahead of the selection folders

`Version000222Date20261226130000` creates `honeycomb_selfolders_ahead` (`user_id`, `file_id`, `etag`
and the values read of that etag, unique on `user_id, file_id`) and adds the nullable column
`worked_at` `bigint` to `honeycomb_selfolders_folders`: when a scan last worked (ADR 0131). The table
name has 29 characters with the `oc_` prefix; `createTable` and `addColumn` are guarded, the fixture
`honeycomb.json` gains both and the frozen fixtures stay.

## Amendment 2026-12-29: the classified kinds of Immich assets

`Version000224Date20261229120000` adds the nullable columns `kind_rule` `string(32)` (the matched
rule) and `seen_at` `bigint` (the last classification pass that saw the asset) to
`honeycomb_immich_assets` and the index `(connection_id, kind, taken_at)` (ADR 0077). Each step is
guarded, the fixture `honeycomb.json` gains all three and the frozen fixtures stay.

## Amendment 2026-12-07: a fixture for every release

`tests/fixtures/schema/honeycomb-<version>.json` is frozen for every release since 0.2.0, made by
`scripts/schema-fixture.sh` from the release's tag, and `SchemaUpgradeTest` upgrades from each with
a row per table (`release-<version>.php`) on all three databases. The release pull request adds the
fixtures of its version (`docs/dev/releasing.md`); `scripts/release-fixture.sh` fails without them.

## Consequences

- A fresh install runs one migration.
- Every instance installed before this change, the test servers included, removes honeycomb, drops
  its tables and `oc_migrations` rows and installs it again; its data is lost. The release
  0.1.0 cannot update to the next release.
- The fixture is the schema's one written record: a schema change updates the fixture with its
  migration.

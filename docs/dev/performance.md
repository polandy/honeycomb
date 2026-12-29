# Database performance, measured 2026-11-24

Source: the architecture review of 2026-11-24, which asked to measure the indexes and transactions of
the baseline migration (ADR 0055) instead of guessing. Nothing here changes the schema: no
measurement showed an index or a smaller transaction paying off.

## Method

`tests/php-db/DatabaseBenchTest.php` fills the real tables with synthetic rows through the real
mappers and times them. It runs on SQLite, MariaDB 11.4 and PostgreSQL 17 inside the newest e2e
Nextcloud image, on one developer machine, in Docker:

```sh
HONEYCOMB_DB=sqlite|mariadb|postgres scripts/php-db-tests.sh --group bench --filter DatabaseBenchTest
```

Queries are the median of 15 runs after `ANALYZE`; saves are one run. Rows: 60,000 `xmp_cache` rows
(80 % read, the rest `none`), 12,000 for each of five users sharing the same files, and 50,000 Immich
decisions of one user plus 50,000 of a second and 10,000 of a third (three connections), three
assets per second so the asset id breaks ties. The numbers compare options on one machine; they
are not a promise for a production host.

## Results

| Measure | SQLite | MariaDB | PostgreSQL |
|---|---|---|---|
| `readCounts`, 60,000 rows | 9.6 ms | 30 ms | 7.7 ms |
| `readCounts`, 12,000 rows | 1.8 ms | 8.2 ms | 1.7 ms |
| `readCounts` with index `(user_id, state)` | 9.4 ms | 28.5 ms | 5.6 ms |
| `readCounts` with index `(user_id, state, flag, rating)` | 17 ms | 27 ms | 5.6 ms |
| Save 60,000 `xmp_cache` rows, one transaction | 0.38 s | 0.66 s | 1.04 s |
| The same in 12 transactions of 5,000 | 0.38 s | 0.62 s | 1.03 s |
| The same again over existing rows | 0.46 s | 0.99 s | 1.10 s |
| `xmp_cache` find of 500 ids, 60,000 rows of one user | 1.0 ms | 1.8 ms | 1.2 ms |
| The same, 12,000 rows of five users sharing files | 1.0 ms | 1.7 ms | 1.1 ms |
| Save five users × 12,000 rows against one shared copy | 0.34 s / 0.09 s | 0.60 s / 0.12 s | 0.99 s / 0.20 s |
| Save 50,000 Immich decisions, one transaction | 0.53 s | 1.36 s | 1.76 s |
| The same in 10 transactions of 5,000 | 0.79 s | 1.24 s | 1.85 s |
| Immich page (200 rows), first | 53 ms | 145 ms | 150 ms |
| Immich page after the middle of 50,000 | 38 ms | 73 ms | 144 ms |
| Immich page with flag and device filter | 19 ms | 70 ms | 52 ms |
| Immich page of the last ten minutes | 0.4 ms | 4.9 ms | 135 ms |
| Immich decision groups of a connection | 31 ms | 67 ms | 140 ms |
| The same pages with index `(connection_id, taken_at, asset_id)` | within 1 ms | within 8 ms | within 1 ms |

## Findings and decisions

- **`readCounts` needs no index.** The unique key `(user_id, file_id)` already narrows to the user's
  rows; the statistics call costs 6–30 ms at 60,000 rows. A narrower index saves at most 2 ms, and
  the covering one makes SQLite slower.
- **One transaction for a save is fine.** 60,000 cache rows take 0.4–1.0 s and 50,000 Immich
  decisions 0.5–1.8 s in one transaction; chunks of 5,000 are no faster. No change.
- **The Immich page gains nothing from a `(connection_id, taken_at, asset_id)` index.** The times
  stay the same with it, so the join and its sort are the cost (the query plan was not read). A
  page costs 19–150 ms at 50,000 decisions, which stays. If a library grows past several hundred
  thousand decisions, first keep the sort key in the decisions table (a migration, so an ADR),
  once a measurement says so.
- **`xmp_cache` per user, not shared.** A shared table would hold 1/5 of the rows for five users
  who share files and save about 4× faster, but lookups are equal (1–2 ms either way), and the
  per-user row keeps each user's own ETag and read state. Sharing is a data-model change for no
  measured gain on reads: not done. Reconsider if the table size, not speed, becomes the issue.
- **Why no migration.** The baseline of 0.2.0 stays as it is.

## Scale budgets

A cull over a folder set of about 46,000 files once answered HTTP 500 in production. The nightly
job `scale` (`.github/workflows/nightly.yml`) runs `tests/php-db/ListingScaleTest.php` on SQLite,
MariaDB 11.4 and PostgreSQL 17 in the newest e2e Nextcloud image, blocking:

```sh
HONEYCOMB_DB=sqlite|mariadb|postgres HONEYCOMB_DB_GROUP=scale scripts/php-db-tests.sh
```

The fixture is 50,000 zero-byte files in 500 folders (25,000 JPEG+RAW pairs), registered with one
scan of the fixture folder; no preview is rendered. Each measure calls the service its controller
calls, for the folder set of all 500 folders, twice, and checks the second run, so caches warmed by
another test in the random order count for none. It counts the database queries through
Nextcloud's `query_log_file` (`tests/php-db/QueryCounter.php`, itself tested in the default run)
and the peak of the memory PHP allocated (`memory_get_peak_usage()` after
`memory_reset_peak_usage()`). The real memory (`true`) is not used: it depends on the chunks the
tests before left in the allocator, so it changed with the test order. No wall-clock time is
measured.

Measured 2026-12-05 on Nextcloud 35.0.3; the values were the same on all three databases (memory
within 2 MiB; the table shows the highest). Each limit is a named constant in the test: the
measured value plus 25 %, rounded up.

| Measure | Request | Queries | Limit | Peak memory | Limit |
|---|---|---|---|---|---|
| Entries listing (`FolderPictureSource::listing`) | the 500 folders with subfolders; cut to 20,000 pictures | 344 | 430 | 83 MiB | 104 MiB |
| Entries listing of four fifths (LISTING-001.22) | the same, 100 folders excluded; 20,000 pictures, not cut | 294 | 430 | 69 MiB | 104 MiB |
| Picker count below the root (`FolderService::children`, `FileCachePictures`) | `/` | 6 | 8 | 44 MiB | 55 MiB |
| Flag save (`FolderPictureSource::decide`) | 60,000 items (`Limits::ENTRIES`), 50,000 reached | 660 | 825 | 129 MiB | 162 MiB |
| XMP cache save (`XmpCacheService::save`) | 60,000 rows (`XmpCacheService::LIMIT`), 25,000 JPEGs reached | 25,061 | 31,327 | 88 MiB | 110 MiB |
| XMP cache lookup (`XmpCacheService::lookup`) | 60,000 file ids, 25,000 rows found | 60 | 75 | 39 MiB | 49 MiB |
| Search first page (`SearchService::page`, 2026-12-08) | "img" below `/`; 1,000 rows, 500 photos | 4 | 5 | 2 MiB | 3 MiB |
| Search walk (`SearchService::page`, 2026-12-08) | "zzzz" below `/`, every page; 50 pages, 25,000 photos | 200 | 250 | 1 MiB | 2 MiB |

- The entries API of this date is not paged: one request answers at most 20,000 pictures
  (`Limits::PICTURES`) and refuses only above 120,000 listed files, so the 50,000 files are cut,
  not refused, and the test asserts that. When the API pages, the first page and the walk over
  every page become their own measures.
- The entries listing reads file cache rows, not nodes (ADR 0083), measured 2026-12-06 on all
  three databases: down from 792 queries and 179 MiB. Both listings share one limit, so a listing
  that grows with the folder set, not the page, fails it.
- The XMP cache save runs about one query per stored row; making it faster is the follow-up, not
  this budget.
- **Search (SEARCH-004, ADR 0092).** Every page costs the same 4 queries (the folder walk, the
  counts, the rows of the whole folders, the rows of the folder it stops in), so the walk over
  50,000 files is 50 pages of 4. Measured 2026-12-08 on all three databases, the same values on
  each. The target is the first results in under 0.5 s on this fixture; it is timed by hand on the
  development container and written here, never asserted by a test, since nothing here measures
  wall-clock time. Timed 2026-12-08 with a local `hrtime` around the second run: the first page
  took 21 ms on SQLite, 21 ms on PostgreSQL and 13 ms on MariaDB; the whole walk 1.1 s, 0.9 s and
  0.6 s, about 12 to 22 ms a page.
- **A limit is only raised in a pull request that says why**, with the new measured value in this
  table. A limit that is far above its measure after a speed-up is lowered the same way.

## Sidecar lookups

Measured 2026-12-29 on the newest e2e Nextcloud image (SQLite, file locks in the database, data on
disk) with generated files: 40,000 empty JPEGs in 400 folders and 39,000 sidecars of 2.6 KB. Chromium
opened the whole tree as one folder set with an empty XMP cache; previews were blocked. A listing
holds 20,000 pictures, so that many sidecars are read. Before is `main` without the change of
XMP-002.25, .26 and XMP-003.66.

| Measure | Before | After |
|---|---|---|
| Queries of a lookup of 1,000 sidecars | 22,000 | 2,002, of them 2,000 by the `files_lock` app |
| One request of 1,000 sidecars, alone (6 requests) | 2.7 to 4.7 s | 0.32 to 0.62 s |
| The slowest lookup of the opening, three at once (2 runs) | 15.9 and 24.0 s | 0.42 and 0.45 s |
| Until the last sidecar is read and its row stored (2 runs) | 88.9 and 101.7 s | 13.9 and 13.1 s |
| A later opening, from the cache (5 in a row) | 5.7 to 6.5 s | 5.9 to 7.6 s |

- The opening asks for 1,000 sidecars at a time before and 500 after.
- No request timed out here, unlike on the real library that showed the fault, whose server took
  10 s for 1,000 sidecars. At that old speed a pack of 500 takes 5 s, a sixth of its time-out.
- `tests/php-db/SidecarLookupFilesTest.php` keeps the query count from growing with the sidecars.

## Visual hashes in the browser

The cull hashes every picture of the folder set that has no hash yet, so the first open of a
folder set of 20,000 pictures computes 20,000 hashes (SERIES-003.32, architecture review H15).

- **A pool runs them side by side.** `runPool` (`src/logic/work-pool.ts`) keeps at most a limit of
  computations in flight and hands out the next picture, in tile order, as one settles; it uses no
  timers. The limit is `hashConcurrency` (`src/logic/hash-workers.ts`): the browser's
  `navigator.hardwareConcurrency`, at most four (`MAX_HASH_CONCURRENCY`), so tile loads keep their
  share of the hash workers and the network. A failed hash is skipped; once the folder set is
  closed, nothing more is handed out and late results are dropped.
- **Hashes are shown in steps.** New hashes are collected and added to the series' map in place
  once per 200 (`PUBLISH_EVERY` in `src/hashes/visual-hashes.ts`) and once at the end, with one
  trigger each, instead of a copy of the growing map per hash. The series are recomputed about
  100 times for 20,000 hashes, not 20,000 times.
- Quality values still compute one at a time (`concurrency` unset); they may take the pool's limit
  later.

## Browser scale guards

The cull in the browser must not do work proportional to the whole folder set for each decision.
`tests/js/scale/` guards that at the picture cap (`PICTURE_CAP`, 20,000 pictures of a RAW, a JPEG
and a sidecar each, `scale-fixture.ts`), in the default Vitest run. It counts element reads
through a `Proxy` around the listing and its file-id index (`counted.ts`), never time.

| Test (`decide-at-scale.test.ts`) | Limit |
|---|---|
| One decision through the write path (`useCullSteps`, `useCullWrites`) | `READS_PER_DECISION` = 4 picture reads, whatever the listing size |
| A select-all decision of all 20,000 pictures | `READS_PER_PICTURE` = 4 reads per picture; one flag save of 40,000 rows and one sidecar write of 20,000 photos |
| One decision and its undo after a select-all, through the write path and the view | No `Map` or `Set` of 20,000 entries or more built (counted by stubbing both constructors) |
| One decision under a filter that looks at decisions (the default flags among them) | At most one decision read per picture, no name comparison (no sort) |
| One decision under filters that look at no decision (every flag or none, no rating, colour label or Keep RAW) | The view is not recomputed: no decision read, no name comparison |

- The write path finds a row's picture through `pictureIndex` (`src/logic/picture-index.ts`),
  built once per listing in `useCull` and offered as `pictureOf`; a linear `pictures.find` by
  file id on that path fails the first test.
- The decisions by file id and the stepped file ids are `shallowRef`s changed in place
  (`applyRows` in `src/logic/decision-change.ts`) and triggered once per step; `withRows` stays
  the copying form for small inputs and is the oracle of `applyRows` and of undo across 5,000
  rows (`undo-at-scale.test.ts`). Undo keeps working because a step stores its rows, not map
  snapshots. A write gets the decisions before and after only for its rows' file ids
  (`decisionsAt`).
- The view (`src/cull/cull-view.ts`) sorts once per listing and sort order and filters the sorted
  pictures in one pass; under filters that look at no decision it reads none, so a decision
  leaves it alone.
- Not guarded yet: the other per-decision passes over the pictures (progress, series), the
  Immich cull's decisions by asset, and rendering.

## Large subtrees in Browse, measured 2026-12-08

A Browse subtree with more than `PICTURE_CAP` photos and RAW and JPEG in the same folder lists
section by section (BROWSE-005): the grid's height and the flag-chip counts come from the folder
summaries, and each folder lists alone when the grid comes near it, at most two at a time.
`tests/e2e/browse-large-subtree.spec.ts` measures it on a stubbed subtree of 60 folders of 800
photos (48,000 in all), on the desktop (1280×800) and the phone (393×700).

| Measure | Result | Limit in the test |
|---|---|---|
| Longest main-thread task from the click on the subtree until its first section is listed | No task over 50 ms (the Long Tasks threshold) on either device | 500 ms |
| Folders listed after the open | `Day 01` and `Day 02`, nothing else | Only the first two |
| Grid height before any section is listed | Every section's rows from its summary | Over 60 × 50 rows of tiles |
| Flag-chip counts while sections list | `Unflagged 48,000` throughout, after scrolling and a failed section | Unchanged |

- The 20,000 limit now applies to each folder, not to the subtree: a section lists its folder
  alone, so a subtree of any size opens, and each folder keeps the limit.
- A subtree listed whole would have answered the picture cap's notice for these 48,000 photos;
  section by section, the first photos show after one folder's listing.
- Not measured: a real library of this size (the listings are stubbed clones of one photo), and
  the series and visual-hash work on a listed section, which `tests/js/scale/` does not cover.

## Copies and similar photos of one photo, measured 2026-12-26

`scripts/measure-lookalikes.sh <port> <admin user> seed` builds a library of 50,000 photos in 100
folders (10 years of 10 folders, 500 photos and 50 sidecars each) in a running `scripts/e2e-server.sh`
and times the look-up of DUPLICATES-009 in a fresh PHP process, on SQLite. The scope of the shown photo
is 11 folders with 5,000 photos. Peak memory is above what Nextcloud holds before the look-up.

| Shown photo | Before: time, memory, queries | After: time, memory, queries |
|---|---|---|
| Without a copy | 954 ms, 107 MB, 116 | 188 ms, 14 MB, 24 |
| With an exact copy | 926 ms, 107 MB, 121 | 201 ms, 14 MB, 37 |
| With a near copy | 1,035 ms, 107 MB, 123 | 192 ms, 14 MB, 33 |

- The answers are the same, compared by the hash of their JSON.
- Before, finding the copies took nine tenths of the time and nearly all of the memory: reading and
  pairing the names of every library folder. The scope took about 70 ms and 14 MB, and still does; it
  is now the larger part.
- 23 look-ups of one user sent at once to the same server: 2 to 4 computed one after another, the
  others were turned away.
- Not measured: MariaDB and PostgreSQL, and a production host.

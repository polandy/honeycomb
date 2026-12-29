# 0077 – Immich as a growing data source and its roadmap

- Status: accepted
- Date: 2026-12-05, amended 2026-12-29 (how the classification job reads the library)
- Extends: [0041](0041-immich-as-an-external-picture-source.md),
  [0044](0044-immich-source-api.md), [0071](0071-immich-stays-integrated.md)
- Builds on: [0043](0043-immich-decisions-per-connection-and-asset.md),
  [0049](0049-folders-to-cull-done-status-and-library-progress.md),
  [0054](0054-one-decision-table-for-files-and-immich-assets.md),
  [0055](0055-one-baseline-migration-before-the-first-deployment.md),
  [0058](0058-picture-source-adapter.md), [0060](0060-folder-hierarchy-scope-and-derived-done.md),
  [0072](0072-library-scan-as-a-background-job.md)

## Context

ADR 0041 scoped Immich as a second source in two phases, and listed what it leaves out: albums
(ADR 0049, 0041) and the kinds *Screenshots* and *Messenger images* (ADR 0044). ADR 0071 settled
that Immich stays inside honeycomb. On 2026-12-02 the owner decided the rest of the direction:
**Immich is an additional, growing data source, not a frozen Phase 1.** Each gap that the earlier
ADRs deferred is now planned work, in an order, and needs a decision before code.

This ADR does not reopen ADR 0041's option A, the one exception to rule 1, the connections file
(ADR 0042) or the Immich API pin. It answers five questions and fixes the order. The issue
honeycomb-63 has no text in the repository (`docs/` and `TODO.md` do not mention it), so nothing
here relies on it; if its text names a requirement, this ADR is amended.

## Decision

### 1. Albums on the source list and in *Folders* (ADR 0049)

- **An album is a scope of an Immich connection, not a third source.** `ImmichSource` gains an
  optional `albumId`; `OpenedSource` stays `FolderSource | ImmichSource`. This closes ADR 0058's
  worry that an album would need a third cull: the cull core, the adapter and the capabilities are
  those of the library (ADR 0071, rule 3).
- **The source list** (the picker that opens a cull) lists per connection *Library* first and
  then its albums, one level deep: Immich albums do not nest, so ADR 0060's hierarchy needs no new
  level type. Albums come from `GET /albums` of Immich and are listed by the server page by page,
  sorted by Immich's last modified, with the asset count.
- **In *Folders*** (ADR 0049) each connection is one more root, named after the connection's
  label, holding its albums as rows. The row shows the album's name, its asset count, undecided
  count, the newest asset date and *Done*, in the language of folder rows; suggested ranking uses
  the same score without the burst term (Immich does not expose bursts). A shared album that
  the user does not own is listed with *Read-only for decisions in Immich* only where Phase 2
  would refuse to write (ADR 0041); honeycomb decisions stay possible.
- **Album summaries** are computed per request from Immich's search with the `albumIds` filter
  and its statistics call, joined with `honeycomb_decisions`; no summary table in the first step.
  A connection with hundreds of albums pages and caches client side for the session. A stored
  summary like `honeycomb_folder_summary` follows only if measured slow (ADR 0072 is the pattern).
- **Not a folder in the file sense.** An album has no path, no move, no create-folder and no
  *Cull with subfolders*; its capabilities say so (ADR 0041).

### 2. An album's done status and the decision key (ADR 0043, 0054, 0055)

- **The decision key does not change.** A decision stays one row per `(connection_id, asset_id)`
  in `honeycomb_decisions` (ADR 0054). An asset in two albums has one decision, so culling the
  album *Iceland* and the album *Best of 2024* never disagree. Rejected: a key with the album, see
  *Options considered*.
- **The done status is the user's statement about an album, per user.** ADR 0049's folder status
  is shared because a file row is shared (ADR 0040); an Immich row is per user (ADR 0054), so an
  album's status is per user too. *Complete* stays derived (no undecided asset), *done* is marked,
  asks nothing, never writes to Immich, and *n new* is `max(0, assets now − assets at Mark done)`.
- **One new table, `honeycomb_album_done`:** `id` (bigint, autoincrement), `connection_id`
  (string 64), `album_id` (string 255), `user_id` (string 64), `done_at` (bigint, injected
  clock), `assets` (integer, the count at that moment). Unique index on
  `(connection_id, album_id)`; the connection already belongs to one user (ADR 0043), so `user_id`
  is kept for the user-deletion and connection sweeps as in ADR 0054, not as part of the key.
  Adding the table is an architectural choice, hence this ADR (rule 6).
- **Migration under ADR 0055:** one new, append-only migration after the baseline
  (`Version…Date…`, idempotent, through the `QueryBuilder`, within the database limits of ADR
  0055), a new frozen schema fixture proved by `SchemaUpgradeTest`, and the `info.xml` bump in
  the release PR. `honeycomb_decisions` itself gets no migration. A removed connection or
  deleted album leaves the row until the connection sweep or a daily pass drops it, like the
  other Immich tables.
- **The progress headline** (ADR 0049) counts Immich albums as a separate line, *Immich albums
  done*, not in the folder share: assets of an album overlap with the library and with other
  albums, so adding them would count an asset twice.
- **App data removal (ADR 0053).** `honeycomb_album_done` is added to `AppDataMapper::TABLES`
  (`lib/Db/AppDataMapper.php`) and to `docs/user/admin/removing.md` in the same PR as the table.
- **Endpoints** mirror ADR 0049 under the Immich namespace:
  `PUT|DELETE /apps/honeycomb/api/v1/immich/{connection}/albums/{albumId}/done`, the list
  `GET …/albums`; errors and cursors follow ADR 0052 and 0057.

### 3. The `PictureSource` of ADR 0058 for albums and kinds

- **Album: a query field, not a new adapter.** `ImmichQuery` (the `Q` of
  `PictureSource<S>`) gains `albumId?: string`; the adapter adds `albumIds` to the search filter
  and to the statistics calls. The PHP `ImmichPictureSource` takes it in its one query value; the
  routes of ADR 0044 gain one optional parameter, so the API shape stays additive. The signed
  cursor (ADR 0044) covers the album, so changing album starts over.
- **Kinds: the facet widens, not the interface.** Today `kind` is `photo`, `live` or `video`.
  `screenshot` and `messenger` are two more values of the same facet and branch of the same
  search (item 4). `SourceCapabilities` gets no new flag: a connection whose classification is
  not ready answers the two options as *not available yet* in the counts, never as `0`.
- **`decide` is unchanged** (the decision key is the asset, item 2); *Write to Immich* (IMMICH-004)
  keeps working per asset inside an album, and an asset in a shared album keeps the dialog
  choice of ADR 0041.
- **Staging**, each PR behaviour-neutral for the library: (1) `albumId` through TypeScript and
  PHP with the stub serving albums; (2) the album list and the picker; (3) the album rows in
  *Folders* and the done table; (4) the kinds.

### 4. Server-side classification of Screenshots and Messenger images (ADR 0044)

- **Why server side.** ADR 0044 left them out because Immich cannot filter them, so the server
  could not count them without paging the library. Counts are the blocker, not the grid.
- **Rules, in one PHP classifier with one table of patterns, tested by data:** *Screenshot*: the
  original file name starts with `Screenshot`, `Screen Shot` or `Bildschirmfoto`, or the asset is
  a PNG with no camera make or model; *Messenger image*: the file name matches a messenger
  scheme (`IMG-YYYYMMDD-WA…` for WhatsApp, `signal-…`, `FB_IMG_…`, `photo_…@…` for Telegram,
  `received_…` for Messenger) and the asset has no camera make or model. The pattern table is
  the one extension point; adding a messenger is a data row and a test row. The user can see
  which rule matched in the info panel, so a wrong guess is explainable. A classification is a
  hint for filtering, never a decision.
- **How it is applied.** A background job (the pattern of ADR 0072) pages Immich's metadata search
  once per connection, 1000 assets a page, and writes the classification to
  `honeycomb_immich_assets.kind` for each asset it sees, ordered by `updatedAt` so a later run
  asks only for assets changed since the last one. A new asset that the grid lists before the job
  reaches it is classified when its page is joined, so the grid never shows an unclassified
  asset as a kind of its own. The counts then come from the database, joined with the user's
  decisions, with no Immich call per facet option.
- **What it costs.** (a) Time: the first run pages the whole library, about one request per 1000
  assets, so 100 000 assets are 100 requests in a background job, not in a user request; later
  runs ask for the changes only. (b) Space: one row of about 100 bytes per asset, so about 10 MB
  at 100 000 assets, and the table is per connection and per user like the other Immich tables.
  (c) Staleness: a rename or an edit in Immich shows after the next run, at most one run late.
  (d) A new setting, the run interval, is the admin's, in the connections file (ADR 0042), never
  in the database. (e) Rule 1's exception does not grow: the job reads only through the Immich API.
- **Rejected.** See *Options considered*.

### 5. Order against the open items

1. **The open Immich UI work** (the "PR 10c UI" of the owner's request; `TODO.md` lists its
   open parts: the loupe's written state line and the Phase 1 hand test). It stays
   first: nothing below changes its screens, and the albums and kinds add rows and chips to
   screens it ships.
2. **Phase 2 write, IMMICH-004.** Stays second. It works per asset and its dialog already
   knows shared albums; writing before albums means less to test twice. The one exception: if
   the owner asks, album *scope* (item 3, step 1) may come first because it changes only the
   query.
3. **Albums** (items 1 to 3), after IMMICH-004: they add a table and a migration, which should
   not land in the middle of an unfinished write path.
4. **Classification and kinds** (item 4) last: the most expensive in running cost and the
   only one that needs the job; it also benefits from the album scope (a screenshot-only album
   view).

`docs/dev/plan.md` M10 carries the same order. The owner approved this ADR on
2026-12-05; the specs IMMICH-005 (albums) and IMMICH-006 (kinds) are written in the first PR of
each (ADR 0015). The owner accepted both specs, the mockup and the amendment of ADR 0044 (the two
kinds, a count that may be `null`) on 2026-12-07; shared albums are listed, partner shares are not
now.

### Amendment 2026-12-29: how the job reads the library

- Immich's search cannot order by `updatedAt`, only filter by it. A pass is ordered by capture time,
  over the uploads received before it started; a later pass filters by `updatedAt`. Immich's cursor
  is an offset, which a deletion shifts, so each page asks from the capture time the last one
  reached; the cursor serves only a second with more than a page of uploads.
- A deletion is in no answer, so the job compares its count with Immich's and reads the whole library
  again when they differ, at most once a day.
- `honeycomb_immich_assets` gains `kind_rule` and `seen_at` and an index on
  `(connection_id, kind, taken_at)` (ADR 0055); no new table. The place of the open pass is a value
  of the user's app config, removed with the user.

## Options considered

- **Freeze Immich at Phase 1.** Smallest code, but the owner decided the opposite on 2026-12-02,
  and the family's albums are how they find their pictures.
- **An album as a third source kind** (`OpenedSource = Folder | Immich | ImmichAlbum`).
  A cull per kind is what ADR 0058 removed. Rejected.
- **A decision per album** (key `(connection_id, album_id, asset_id)`). One asset decided twice
  and a larger table for the same fact; the count in *Library* and in an album would disagree.
  Rejected; the album is a scope.
- **A shared album done status** (as ADR 0049's folders). An album belongs to one user's
  account, so *shared* has no owner to name. Rejected.
- **Store the album's done status in Immich** (a tag or a description). Writes into Immich
  without the explicit *Write to Immich* step, against ADR 0041. Rejected.
- **Classify by Immich search filters at request time** (`originalFileName` as a branch of
  the search). No storage and no job, but no count for a pattern without paging, which is why
  ADR 0044 refused it. Taken only if Immich offers a counted filter in a later pinned version;
  then the job is dropped by a new ADR.
- **Classify in the browser.** Needs the whole library in the browser first. Rejected by ADR 0006
  and ADR 0044.
- **Classification by Immich's machine learning** (smart search, "screenshot"). Depends on the
  admin's ML setup, is not deterministic and not testable by data. Rejected.

## Consequences

- The Immich source grows by albums and two kinds without a second cull, a new source kind or a
  change to the decision key.
- One new table, one migration and one frozen schema fixture (ADR 0055) arrive with albums; none
  with the kinds, which reuse `honeycomb_immich_assets.kind`.
- A background job and a table of up to one row per library asset arrive with the kinds; the
  admin sees one new interval in the connections file.
- Screenshot and messenger classification is a heuristic and can be wrong; the matched rule is
  shown and a data row corrects it.
- The progress headline gets a separate *Immich albums done* line, not a share of the library.
- Immich's own albums stay the authority for membership: honeycomb never edits an album.
- Open: the album list's performance on a large connection. Partner shares (a partner's whole
  library) stay out, a possible later source (owner, 2026-12-07).

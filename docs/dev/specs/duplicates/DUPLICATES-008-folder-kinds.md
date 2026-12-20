# DUPLICATES-008 – Folder kinds and folder pairs: detection by name, the override per user, the pairs

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates overhaul 2026-12-18, variant A
  (`docs/dev/plans/duplicates-folders-concept.md`, *2 · Folder kinds*; mockup
  `docs/dev/mockup/duplicates.html`), build steps D2 (kinds) and D3 (pairs); ADR 0119, ADR 0120,
  ADR 0110
- Depends on: DUPLICATES-002, FOLDERS-004, SELFOLDERS-001, APP-004

## Purpose

The folder pairs of the overhaul say what each folder is for: a trip, an import, an export, a
backup, a selection or a slideshow. The kind pre-selects which copy a pair keeps and locks the
copies that belong to *Selection folders*. This spec covers how a kind is found from a folder's
name, the override a user sets on one folder, the two routes that read and write the overrides, and
the **folder pairs**: every two folders that share a duplicate group, with their counts, sizes,
coverage and state. The pair rule and the page that shows the pairs are later steps of the overhaul.

## Behaviour

- **The kinds and their keeper rank.** `trip` 1 (kept first), `other` 2, `import` 3, `export` 4,
  `backup` 5 (removed first); `selection` and `slideshow` have no rank: their copies are never
  removed by *Duplicates* (ADR 0119).
- **Detection by the folder's own name.** A folder's kind comes from its own name, the last segment
  of its path; the folders above it do not count, except for the year folder of a trip. The name is
  split into words at every character that is neither a letter nor a digit and compared without
  case, word by word:
  - `slideshow`: the slideshow words of SELFOLDERS-001 (`diashow`, `slideshow`, with or without one
    `-`, `_` or space between the parts);
  - `selection`: the selection words of SELFOLDERS-001 (`selekt`, `auswahl`, `selection`) and `best
    of` / `best-of` / `best_of`, as parts of the name, the same rule as the candidates of
    *Selection folders*; a name that holds a slideshow word as well is a slideshow, as there;
  - `trip`: a name that starts with `YYYY-MM` or `YYYY-MM-DD` (a real month and day), alone or
    followed by a space, `_` or a `-` not
    followed by a digit, and more, in a folder whose name is a four-digit year, or in a
    month folder (`MM` from 01 to 12, alone or followed by a space, `-` or `_` and more, such as
    `08_August`) that sits in a year folder;
  - `backup`: one of the words `backup`, `sicherung`, `dcim`, `camera`, `whatsapp`, `instantupload`,
    or a camera card dump folder: three digits, optional `_`, then an upper-case maker code
    (`100_FUJI`, `100CANON`, `100MSDCF`); a card dump is a copy of the camera, so it ranks as a backup;
  - `export`: `export` or `web`;
  - `import`: `import`, `unsortiert` or `inbox`;
  - `other`: any other name.
- **Order.** When a name matches several kinds, the first of slideshow, selection, trip, backup,
  export, import wins.
- **The selection words live in one place.** `SelectionFolderWords` holds them for both the
  candidates of SELFOLDERS-001 and the folder kinds, so the two never disagree.
- **Override.** A user may set any kind on any folder below the library roots. The override is
  stored per user against the folder's file id, so it survives a rename or move, and it beats the
  detected kind. Setting the kind `null` removes the override and the folder is detected again.
  Another user, even one who sees the same shared folder, never sees it. Deleting a user removes
  their overrides (ADR 0040).
- **`GET /api/v1/duplicates/folder-kinds`** answers `{"overrides": [{"folderId", "path", "kind",
  "detected"}]}`, one entry per override of the user whose folder still exists, wherever it lies
  now (also outside the library roots, which guard only `PUT`), ordered by path; `path` is
  relative to the user's files, without a leading slash.
- **`PUT /api/v1/duplicates/folder-kinds`** with `{"path": "Fotos/2020/x", "kind": "backup"}` (or
  `"kind": null`) answers `{"folderId", "path", "kind", "detected", "overridden"}`: `kind` the kind
  now in force, `detected` the kind of the name, `overridden` whether an override is stored.
- **Errors** (APP-004): a path that lies outside the library roots, or is empty or malformed, is
  `400 {"error": "request", "reason": "bad-path"}`; a kind that is not one of the seven and not
  `null` is `400 … "bad-value"`; a path that is no folder is `404 folder-not-found`. Nothing is
  written on any error.
- **Folder pairs.** `GET /api/v1/duplicates/folders?path=<folder>&offset=<n>&limit=<n>` derives
  the pairs from the groups of DUPLICATES-002 for the same `path`, so the same copies take part
  (a hash of another etag or method none, a dismissed group none) and nothing is stored (ADR 0119).
  Every two folders that hold copies of one group form a pair; a group in three folders counts
  toward each of its three pairs, a group whose copies all lie in one folder toward none. A pair:

  ```json
  {"id": "501-502", "groups": 412, "copies": 824, "bytes": 8000, "savedBytes": 3900,
   "tiers": {"exact": 400, "same": 12}, "decide": 3, "check": 1, "moreFolders": 1,
   "state": "no-rule", "keep": null,
   "a": {"folderId": 501, "path": "Photos/2020/2020-08 Gardasee", "kind": "trip",
         "overridden": false, "pictures": 420, "copies": 412, "bytes": 4100, "coverage": 98},
   "b": {"folderId": 502, "path": "Photos/Handy-Backup 2020/DCIM/Camera", "kind": "backup",
         "overridden": false, "pictures": 412, "copies": 412, "bytes": 3900, "coverage": 100}}
  ```

  - `a` is the side whose kind has the lower keeper rank, a kind without rank (`selection`,
    `slideshow`) last, then the lower path; `id` is the folder ids of `a` and `b`, joined by `-`.
  - Per side: `kind` the kind in force (override, else detected), `overridden` whether the user set
    it; `copies` the side's copies in the pair's groups, `bytes` the sizes of all their files,
    sidecars included; `pictures` all pictures of the folder that the duplicate scan sees, hashed or
    not; `coverage` the side's copies in percent of its pictures, rounded down, so only a folder
    whose every picture has a copy in the other folder shows 100.
  - `groups` the number of shared groups; `copies` and `bytes` the sums of both sides; `savedBytes`
    the space to free: per group the bytes of the side with fewer bytes, summed, since a pair rule
    keeps one whole side; `tiers` the groups of tier `exact` and `same`; `decide` and `check` the
    groups with that status; `moreFolders` the groups that also have a copy in a third folder (the
    page names it "also in n more folders").
  - `state`: `selection` when either side is a `selection` or `slideshow` folder that *Selection
    folders* has not resolved (*Handled in Selection folders*, the lock of DUPLICATES-006), else
    `rule` (*Rule: keep {folder}*) when a folder rule keeps one side (DUPLICATES-007, a pair rule
    or a migrated rule), else `no-rule` (*No rule yet*). `keep` is that side, `"a"` or `"b"`, else
    null. `decide` is shown next to the state, not instead of it.
  - **Order and paging:** by `savedBytes`, the largest first, then by the paths of `a` and `b`.
    `offset` and `limit` page as the groups do (DUPLICATES-002, ADR 0110): `{"pairs": [...],
    "total": n}`, an `offset` past `total` answers no pair, an `offset` below 0 or a `limit` outside
    1 to 500 answers `400 bad-value` before anything is read, a `path` outside the library roots
    `400 bad-path`. Without library roots it answers no pair. Every page computes the grouping
    afresh and reads the overrides once; at 50,000 hashed photos it stays within the time of the
    group listing (`scripts/measure-duplicates.sh`, action `pairs`).

## Acceptance criteria

### DUPLICATES-008.1 – Backup, export and import by their words

- **Given** the folders `Handy-Backup 2020`, `Sicherung`, `DCIM`, `Handy/Camera`, `WhatsApp Images`,
  `InstantUpload`, `Exporte/export`, `web`, `Import`, `unsortiert` and `INBOX 2021`
- **Then** the first six are `backup`, `export` and `web` are `export`, the last three `import`

### DUPLICATES-008.2 – Whole words of the folder's own name only

- **Given** the folders `Webcam`, `Cameraman`, `Backups`, `Exporter`, `Gardasee` and
  `Backup/Gardasee`
- **Then** each is `other`, and `web/2020/2020-08 Gardasee` is `trip`

### DUPLICATES-008.3 – A trip is a dated name under a year folder

- **Given** `Fotos/2020/2020-08 Gardasee`, `2019/2019-07-14 Sardinien` and `2021/2021-03`
- **Then** each is `trip`
- **And** `Fotos/2020-08 Gardasee` (no year folder), `2020/Gardasee`, `2020/2020-13 x` (no month 13),
  `2020/2020-02-32 x` and `2020/2020-08Gardasee` are `other`

### DUPLICATES-008.21 – A trip under a month folder, with any date separator

- **Given** `Photos/2020/08_August/2020-08-15 Gardasee`, `Photos/2020/08/2020-08-15`,
  `Fotos/2020/2020-08-15-Gardasee`, `Fotos/2020/2020-08-15_Gardasee`
- **Then** each is `trip`
- **And** a month folder without a year above it, a month `13`, `2020/August/…`, a name without a
  separator after the date or with `.` are `other`

### DUPLICATES-008.22 – A camera card dump is a backup

- **Given** `DCIM/100_FUJI`, `100CANON`, `100MSDCF`
- **Then** each is `backup`
- **And** `1000_FUJI`, `10_FUJI`, `100_`, `100_fuji` and `100_Gardasee` are `other`

### DUPLICATES-008.4 – Selection and slideshow share the words of SELFOLDERS-001

- **Given** `selektion-trip-a-2010`, `Auswahl 2011`, `My SELECTION`, `best-of-2014`, `Diashow Rom 2015`,
  `slide_show x` and `Auswahl Diashow`
- **Then** the first four are `selection`, the last three `slideshow`, exactly where
  SELFOLDERS-001.2 finds a candidate of that kind

### DUPLICATES-008.5 – The first kind in the order wins

- **Given** `2020/2020-08 Gardasee web`, `Auswahl Backup`, `Backup Export` and `Import web`
- **Then** they are `trip`, `selection`, `backup` and `export`

### DUPLICATES-008.6 – The keeper rank

- **Then** the ranks are trip 1, other 2, import 3, export 4, backup 5, and selection and slideshow
  have none

### DUPLICATES-008.7 – An override wins and can be removed

- **Given** the folder `Photos/2020/2020-08 Gardasee`, detected `trip`
- **When** the user puts the kind `backup`
- **Then** the answer is `kind: backup`, `detected: trip`, `overridden: true`, and `GET` lists it
- **When** the user then puts `null`
- **Then** the answer is `kind: trip`, `overridden: false`, and `GET` lists no override

### DUPLICATES-008.8 – A path outside the library roots

- **Given** the library root `/Photos`
- **When** the user puts a kind for `Archive/x`, or for an empty path
- **Then** the answer is `400 bad-path` and nothing is stored

### DUPLICATES-008.9 – An unknown kind

- **When** the user puts the kind `holiday`, or a number
- **Then** the answer is `400 bad-value` and nothing is stored

### DUPLICATES-008.10 – Another user's override is invisible

- **Given** bob set `export` on a folder alice also sees
- **Then** alice's `GET` lists no override and alice's kinds of that folder are detected

### DUPLICATES-008.11 – A path that is no folder

- **When** the user puts a kind for a path below the roots where no folder is
- **Then** the answer is `404 folder-not-found` and nothing is stored

### DUPLICATES-008.12 – A deleted user's overrides go with them

- **Given** alice and bob each set a kind on a folder
- **When** alice is deleted
- **Then** alice's overrides are gone and bob's stay

### DUPLICATES-008.13 – A pair counts its shared groups per side

- **Given** a trip folder `Photos/2020/2020-08 Gardasee` with 4 pictures and a backup folder
  `Photos/DCIM` with 2, sharing 2 exact groups of 100-byte copies
- **When** the pairs are listed
- **Then** there is one pair: `a` the trip with 2 copies, 200 bytes and coverage 50, `b` the backup
  with 2 copies and coverage 100, 2 groups, 4 copies, `savedBytes` 200, `tiers` 2 exact, state
  `no-rule`

### DUPLICATES-008.14 – A group in three folders counts toward each pair

- **Given** one group with a copy in each of the folders A, B and C, and one group in A and B only
- **Then** the pairs are A–B with 2 groups and B–C and A–C with 1 group each, and each pair's
  `moreFolders` is 1

### DUPLICATES-008.15 – Coverage rounds down

- **Given** a folder of 3 pictures, 2 of them copies in the pair
- **Then** its coverage is 66

### DUPLICATES-008.16 – Kinds, overrides and the locked state

- **Given** a pair of `Photos/Auswahl 2011` and `Photos/Export`, and the user's override `trip` on
  the export folder
- **Then** `a` is the export folder with kind `trip`, `overridden: true`, `b` the selection folder,
  and the state is `selection`

### DUPLICATES-008.17 – Status counts and the order

- **Given** a pair with a `decide` group and a `check` group, and a second pair with more bytes to
  free
- **Then** the second pair comes first and the first counts `decide` 1, `check` 1 and `tiers` 1
  `exact`, 1 `same`

### DUPLICATES-008.18 – Pages of pairs

- **Given** three pairs
- **When** the user asks for `offset=1&limit=1`
- **Then** the answer holds the second pair and `total` 3; `offset=3` holds none

### DUPLICATES-008.19 – Failure: no roots, a bad window, a bad path, a stale hash

- **Given** no library roots, **then** the answer is `{"pairs": [], "total": 0}`
- **When** the `offset` is below 0 or the `limit` 0 or 501, **then** it is `400 bad-value`
- **When** the `path` lies outside the library roots, **then** it is `400 bad-path`
- **Given** a copy whose stored hash is of another etag, **then** it forms no pair

### DUPLICATES-008.20 – A large library reads each store once

- **Given** 50,000 hashed photos in 100 folders
- **When** the pairs are listed
- **Then** every pair is counted, the hashes, the flags, the XMP cache and the overrides are each
  read once, and the metadata in batches of 1,000 leads

## Out of scope

- The lock of a single copy and its release once *Selection folders* marks a folder *Resolved*:
  DUPLICATES-006.
- The page, the badge and its menu.

## History

| Date | Change |
|---|---|
| 2026-12-18 | Written with the detector, the override table and its routes (overhaul step D2) |
| 2026-12-18 | Folder pairs and `GET /api/v1/duplicates/folders` (overhaul step D3) |
| 2026-12-18 | The pair's state `rule` and its `keep` side (overhaul step D5, DUPLICATES-007) |
| 2026-12-18 | The state `selection` ends once *Selection folders* resolved the folder (overhaul step D7, DUPLICATES-006.14) |
| 2026-12-19 | Trips under a month folder, `-` or `_` after the date, and camera card dumps as `backup` (DUPLICATES-008.21, .22) |
| 2026-12-19 | The month-folder trip rule (`YYYY-MM` in a year folder) and the card-dump backup words (`dcim`, `camera`, `whatsapp`, `instantupload`) |

# DUPLICATES-008 – Folder kinds: detection by name, the override per user and its routes

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates overhaul 2026-12-18, variant A
  (`docs/dev/plans/duplicates-folders-concept.md`, *2 · Folder kinds*; mockup
  `docs/dev/mockup/duplicates.html`), build step D2; ADR 0119, ADR 0120
- Depends on: DUPLICATES-002, FOLDERS-004, SELFOLDERS-001, APP-004

## Purpose

The folder pairs of the overhaul say what each folder is for: a trip, an import, an export, a
backup, a selection or a slideshow. The kind pre-selects which copy a pair keeps and locks the
copies that belong to *Selection folders*. This spec covers how a kind is found from a folder's
name, the override a user sets on one folder, and the two routes that read and write the overrides.
The pairs, the rule and the page that show the kinds are later steps of the overhaul.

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
    followed by a space and more, in a folder whose name is a four-digit year;
  - `backup`: one of the words `backup`, `sicherung`, `dcim`, `camera`, `whatsapp`, `instantupload`;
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

## Out of scope

- The folder pairs, the pair rule and the migration of `duplicateFolders` (later steps of the
  overhaul).
- The badge and its menu on the page.

## History

| Date | Change |
|---|---|
| 2026-12-18 | Written with the detector, the override table and its routes (overhaul step D2) |

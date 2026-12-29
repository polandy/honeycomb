# DUPLICATES-002 – Duplicate groups and the keeper suggestion

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`,
  *What counts as a duplicate*, *Groups and the keeper suggestion*), build slice X2; ADR 0097
- Depends on: DUPLICATES-001, LISTING-002, APP-004

## Purpose

The *Duplicates* page needs the user's copies of one photo as **duplicate groups**, each with a
suggested **keeper** and the rule that chose it. The server computes them on request from the
stored content and visual hashes (DUPLICATES-001) and Nextcloud's file metadata; nothing is
stored and nothing is changed.

## Behaviour

- `GET /apps/honeycomb/api/v1/duplicates?path=<folder>&offset=<n>&limit=<n>` answers the groups
  of the user's library roots, or, with `path`, only of the copies at or below that folder, one
  page at a time (ADR 0110). A `path` outside the library
  roots answers `400` with the reason `bad-path` (APP-004). Without library roots it answers no
  group. Errors follow APP-004.
- A **copy** is one picture of LISTING-002 in a folder of a library root: its photo files (RAW and
  rendered, paired by base name in the same folder) and the sidecars they own. Its *lead* is the
  rendered file, else the RAW. A copy takes part only while its lead has a stored hash of the
  lead's current etag (a visual hash also of method 1).
- **Exact copy** link: two leads with the same content hash.
- **Same image** link: two leads whose visual hashes differ in at most 6 of 64 bits, whose capture
  times are equal to the second, whose camera (make and model) is the same, and whose aspect
  ratios (long side over short side) differ by at most 1 %. When either side has no capture time,
  the link needs a distance of at most 2 bits instead, still with the aspect gate. An unknown
  width or height leaves the aspect gate open. Any other pair, a near-duplicate of a burst
  included, is no link.
- **Burst frames** are never a same-image link, whatever the gates above say. Two leads are
  different frames when:
  - both carry a sub-second capture time (EXIF `SubSecTimeOriginal` in Nextcloud's file metadata,
    digits only, read as a decimal fraction, so `5` equals `50`) and the two differ: one second is
    not enough when both carry sub-seconds; or
  - both base names carry a camera counter with the same prefix, ignoring case, and different
    numbers, leading zeros ignored. A counter is a word anywhere in the base name: it starts after
    the name's start or a character that is no letter or digit, begins with a letter, goes on with
    letters or digits and an optional `_` or `-`, and ends in digits before the name's end or a
    character that is no letter or digit (`DSCF0495`, `XT2A1082`, `IMG_1234`, `_MG_1234` with the
    prefix `MG_`, `DSC01234`, `P1000123`, `IMG_0_BURST…`). The prefix is the shortest that leaves
    digits to the word's end, so `XT2A1082` is prefix `XT2A` and number `1082`. A renamed file
    keeps its counter (`20241201-1345-33_familien-fotoshooting_dscf1530` against `DSCF1531` are
    different frames). When a name carries several counters, each prefix found in both names is
    compared, with its last number in each. A name without a counter (`2024-05-01 Holiday`) or
    with only other prefixes (`Export_0496`) compares none; a suffix after the counter
    (`IMG_0495 (1)`, `IMG_0495-Edit`) does not count, so a copy with the same counter stays the
    same image.
  A side without a sub-second or a counter leaves that check open.
- Linked copies form one **duplicate group**, transitively; each copy is in at most one group. Its
  tier is `exact` when every lead has the same content hash and the keeper holds every other photo
  file of the copies that would go: each RAW or further photo file beside a removed copy's lead has
  a file of equal content hash among the keeper's photo files. Else it is `same`. Only stored
  hashes of the current etag count. A RAW without one is not proven equal: the library hashing
  reads a file only while another one of its root has its size (DUPLICATES-001), so a RAW without a
  same-size twin has no equal there. A locked copy never goes, so its RAW is not compared.
- **Status:** `decide` (*Needs a decision*) when one copy is picked and another rejected (reason
  `flags-disagree`), or when a `same` group, joined transitively through a third copy, holds two
  copies of different content hashes that are burst frames (reason `burst-frames`), or in a
  `same` group when no rule but the oldest separates the copies (reason `raw-differs` when the
  keeper would lack a photo file beside a removed copy's lead, else `no-rule`); else `check`
  (*Check this one*) when the keeper has fewer pixels than another copy, or no RAW while another
  copy has one, whichever rule chose it (reason `other-larger`): the folder rules never override
  that, so where they would, the keeper is the one the other rules pick, as if no folder rule
  existed; else `check` when the keeper lacks a photo file beside a removed copy's lead (reason
  `raw-differs`, in a `same` group of other leads too); else `check`
  when a `same` group has a copy without capture time (reason `no-capture-time`); else `clear`. A
  `decide` group has no keeper, whatever the folder rules say. Last, a keeper that is a digiKam
  version changes it (reason `version`, see *digiKam versions*).
- **digiKam versions** (ADR 0137). When digiKam saves an edited photo as a new version, it writes the
  steps and the files the version came from into the new file's own XMP, as the property
  `digiKam:ImageHistory` (see *Source*). A copy with a file that holds this property, in the photo or
  in a sidecar, is a **version**: a deliberate edit, not a spare copy. Its `kept` is `version`, it
  reads *Version, kept*, is never offered for removal and has no choice to keep or remove it. When
  the property cannot be looked for, the copy is treated the same with `kept: unreadable`, *Kept:
  its edit history could not be read*: the file cannot be opened, is cut off or malformed, or holds
  its XMP packed. Both come before the reasons of DUPLICATES-006.27; only while the trash bin is off
  for the user no file is read, and every copy reads *Kept: the trash bin would not keep it*.
  - What is read: the XMP segments of a JPEG up to the picture data, the extended XMP included; a
    HEIF file without an XMP item only up to its item list; every other format digiKam saves (PNG,
    TIFF, JPEG 2000, JPEG XL, WebP, AVIF, PGF) and every sidecar in full. A camera RAW is not read,
    digiKam writes none. The listing remembers the answer per file and etag, but not that a file was
    unreadable.
  - A version lets no other copy go in its place. When the suggested keeper is one, the only other
    copy becomes the keeper (rule `original`, nothing to remove); between several others the group
    needs a decision. A group of versions alone keeps its keeper and removes nothing.
  - `digiKam:ImageUniqueID` marks no version: digiKam writes one into any file it saves, and reads
    the camera's own EXIF id in its place.
  - Source: [digiKam](https://invent.kde.org/graphics/digikam) at `33d0457e`:
    `core/libs/metadataengine/dmetadata/dmetadata_history.cpp` (`setItemHistory` :38 writes
    `Xmp.digiKam.ImageHistory`, `hasItemHistoryTag` :67 asks whether it is not empty,
    `getItemUniqueId` :84 falls back to the EXIF ids, `setItemUniqueId` :128),
    `core/libs/dimg/dimg_metadata.cpp` (`prepareMetadataToSave` :249 writes the history only when the
    image has one, :267 a new unique id), `core/libs/dimg/history/dimagehistory.cpp` (`toXml` :491)
    and `core/libs/database/item/scanner/itemscanner_history.cpp` (:30, the scan reads both).
- **Keeper rules**, in order; the first rule that leaves one copy names it (`rule`), a rule that
  leaves several hands those on:
  1. `folder`: the user's **folder rules** (DUPLICATES-007, ADR 0121). A copy loses to another
     copy in a different folder when the rule between their two folders keeps the other folder:
     first the **pair rule** of exactly those two folders (*Keep the copies in A*, *in B*, or
     *Decide per group*, which keeps neither and stops the search), else the first **migrated
     rule** in list order that names a folder at or above either copy's folder (one at or above
     both keeps neither). The copies that lose to none go on. A rule never beats a **locked** copy,
     one in a folder of kind `selection` or `slideshow` (DUPLICATES-008), and a rule whose folder
     is gone takes no part. In a group in three or more folders a pair rule decides only between
     its two folders.
  2. `pair`: the copy that holds a RAW, then the one with the most photo files. Sidecars do not
     count: a small export with a sidecar is no better copy than the original.
  3. `original`: not an export. An export is a copy whose EXIF `Software` names an editor, whose
     file or folder name has the word `export`, `exports` or `web`, or that has fewer pixels than
     another copy of the group.
  4. `pixels`: the most pixels.
  5. `metadata`: the most of rating, flag, colour label, tags and *Keep RAW*, from the decision
     store (ADR 0040) and the XMP cache of the current etag.
  6. `oldest`: the lowest file id of the lead, the copy Nextcloud saw first.
- **Saved bytes:** the sizes of every file of every copy but the keeper, sidecars included; null
  without a keeper. A locked copy and one that stays (`kept`, DUPLICATES-006) are left out. The
  order of the list and the folder pairs (DUPLICATES-008) are computed before `kept` is known.
- **Paging:** the answer holds the groups from `offset` (default 0) on, at most `limit` of them
  (1 to 500, default 500), and `total`, the number of groups of the whole list. An `offset` at or
  past `total` answers no group. An `offset` below 0 or a `limit` outside 1 to 500 answers `400`
  with the reason `bad-value`. Every page is computed afresh from the stored hashes; nothing is
  cached between pages, so a page always shows the current flags, folder priority and dismissals
  (ADR 0110).
- **Finding the pairs:** the server never compares all pairs. Exact copies meet by their content
  hash; for the same image it keys each visual hash on every pair of its eight bands of 8 bits
  (28 keys) and only compares two leads that share a key, each pair once. Two hashes within 6
  bits agree in at least two whole bands, so no pair within the distance is missed. A request
  reads the stored data in a fixed number of queries per store, whatever the library's size; at
  50,000 hashed photos it answers in about a second (`scripts/measure-duplicates.sh`, ADR 0110).
- **The answer:** `{"groups": [...], "total": 1}`, sorted by saved bytes, the largest first,
  groups without a keeper last, then by the lead file id of their first copy. A group:

  ```json
  {"id": "<SHA-256 of the sorted fileId:etag list, comma-separated>", "tier": "exact",
   "status": "clear", "reason": null, "keeper": 0, "rule": "pair", "savedBytes": 1234,
   "copies": [{"lead": 12, "folder": "Photos/2024", "files": [{"fileId": 12, "name": "a.jpg",
     "size": 1000, "etag": "e1", "role": "rendered"}], "width": 6000, "height": 4000,
     "captureTime": 1700000000, "camera": "Canon EOS R5", "export": false, "flag": "picked",
     "keepRaw": false, "rating": 3, "colourLabel": null, "tags": [],
     "locked": false, "kept": null}]}
  ```

  `keeper` is the index of the suggested copy in `copies`, which are in lead file id order; `role`
  is `raw`, `rendered` or `sidecar`; `locked` and `kept` are those of DUPLICATES-006.

## Acceptance criteria

### DUPLICATES-002.1 – Exact copies form a group

- **Given** two copies in different folders whose leads have the same current content hash
- **When** the groups are listed
- **Then** they form one group of tier `exact` with both copies, their files and the fingerprint
  `id`; a copy whose stored hash is of another etag takes no part

### DUPLICATES-002.2 – The same image passes the gates

- **Given** two copies whose visual hashes differ in at most 6 bits, with equal capture time,
  camera and aspect ratio
- **When** the groups are listed
- **Then** they form one group of tier `same`; a difference of 7 bits, another capture time
  (to the second), another camera or an aspect ratio more than 1 % off forms none

### DUPLICATES-002.3 – A copy without capture time

- **Given** two copies with similar visual hashes, one without capture time
- **When** the groups are listed
- **Then** at a distance of at most 2 bits they form a group with status `check` and reason
  `no-capture-time`; at 3 bits they form none

### DUPLICATES-002.4 – Linked copies form one group

- **Given** copies A and B that are exact copies and a copy C that is the same image as B
- **When** the groups are listed
- **Then** A, B and C form one group of tier `same`, and no copy is in two groups

### DUPLICATES-002.5 – The keeper rules in order

- **Given** a group whose copies differ in folder priority, RAW, export, pixels, metadata or file id
- **When** the keeper is suggested
- **Then** the first rule that leaves one copy names it as `keeper` with its `rule`: the folder
  rule before a pair, a pair before a non-export, a non-export before more pixels, more pixels
  before richer metadata, richer metadata before the lowest file id

### DUPLICATES-002.6 – Only the oldest separates

- **Given** copies that no rule but the oldest separates
- **When** the keeper is suggested
- **Then** an `exact` group keeps the lowest lead file id with rule `oldest` and status `clear`; a
  `same` group has status `decide`, reason `no-rule`, no keeper and no saved bytes

### DUPLICATES-002.7 – A pick and a reject need a decision

- **Given** a group where one copy is picked and another rejected
- **When** the groups are listed
- **Then** its status is `decide` with reason `flags-disagree`, no keeper and no saved bytes

### DUPLICATES-002.8 – Saved bytes and the order

- **Given** groups with a keeper and without one
- **When** the groups are listed
- **Then** each group's `savedBytes` is the sum of every file of its other copies, sidecars
  included, and the groups come largest first, those without a keeper last

### DUPLICATES-002.9 – The scope

- **Given** copies inside and outside a folder of the library roots
- **When** the groups are listed with that folder as `path`
- **Then** only copies at or below it are grouped; a `path` outside the library roots answers
  `400` with the reason `bad-path`, and without library roots the answer has no group

### DUPLICATES-002.10 – Sidecars belong to their copy

- **Given** a library folder with `a.jpg`, `a.cr3`, `a.cr3.xmp` and `a.xmp`
- **When** the copy is listed in a group
- **Then** it is one copy with the lead `a.jpg`, the RAW and both sidecars as its files

### DUPLICATES-002.11 – Burst frames in one second are no duplicates

- **Given** two copies that pass the gates of DUPLICATES-002.2, in the same second
- **When** the groups are listed
- **Then** they form none when both carry sub-seconds that differ, or when their names carry the
  same camera prefix with different counters anywhere in the name (`DSCF0495`, `DSCF0496`;
  `XT2A1082`, `XT2A1083`; `…_fotoshooting_dscf1530`, `DSCF1531`); a re-export with the same
  sub-second and counter, renamed or not, or a copy without either, still forms a group

### DUPLICATES-002.12 – A group with burst frames needs a decision

- **Given** two burst frames that a third copy joins into one `same` group
- **When** the groups are listed
- **Then** its status is `decide` with reason `burst-frames`, no keeper and no saved bytes; it is
  never `clear`

### DUPLICATES-002.13 – The index misses no pair and compares few

- **Given** leads whose visual hashes differ in up to 6 bits, spread over six bands, among many
  random hashes
- **When** the groups are listed
- **Then** every pair within 6 bits of each other, or of one content hash, is found, exactly as
  comparing every pair would; 7 bits apart is no pair; and for random hashes the index compares
  only a few pairs per lead, not all pairs

### DUPLICATES-002.14 – The list comes in pages

- **Given** groups, none, fewer than a page or more than a page
- **When** the groups are listed with `offset` and `limit`
- **Then** the answer holds the groups from `offset` on, at most `limit`, in the order of
  DUPLICATES-002.8, and `total`; no group answers an empty page with `total` 0, the last page holds
  the rest, an `offset` past the end holds none, and a bad `offset` or `limit` answers `400` with
  `bad-value`

### DUPLICATES-002.15 – A pair rule comes before every other keeper rule

- **Given** a pair rule *Keep the copies in A* between the folders A and B, and a group of a copy in
  A and a copy in B that the rules `original`, `metadata` or `oldest` would each decide
  for B (B holds a RAW only when A does too, and has no more pixels)
- **When** the keeper is suggested
- **Then** the copy in A is the keeper with the rule `folder`; *Decide per group* on the same pair
  leaves the other rules to decide, even when a migrated rule names B

### DUPLICATES-002.16 – A pair rule before a migrated rule, in list order

- **Given** migrated rules for `Photos/Originals` then `Backup`, and a pair rule *Keep the copies
  in Backup* between `Backup` and `Photos/Originals/2024`
- **When** the keeper of a group in those two folders is suggested
- **Then** the pair rule wins and keeps `Backup`; a group in `Photos/Originals/2024` and `Other`
  keeps `Photos/Originals/2024` by the migrated rule; two copies at or below the same migrated
  folder are left to the other rules

### DUPLICATES-002.17 – A rule never keeps the smaller copy

- **Given** a rule that keeps folder A, and a group whose copy in B has more pixels, or a RAW while
  the copy in A has none
- **When** the keeper is suggested
- **Then** the group's status is `check` with reason `other-larger` and the keeper is the copy in B
  by the rule the other rules name; with a pick and a reject, or burst frames, the group stays
  `decide`

### DUPLICATES-002.18 – A rule never beats a locked copy, nor names a folder that is gone

- **Given** a migrated rule for `Trips` and a group of a copy in `Trips` and one in `Auswahl 2011`
  (kind `selection`)
- **When** the keeper is suggested
- **Then** the folder rule leaves both copies, and the other rules decide
- **Given** a rule whose folder was deleted
- **Then** it takes no part and the other rules decide

### DUPLICATES-002.19 – A sidecar never makes the smaller copy the keeper

- **Given** a copy of 6000 × 4000 pixels without a sidecar and an export of it of 1200 × 800 with one
- **When** the keeper is suggested
- **Then** the full-size copy is the keeper by the rule `original`
- **Given** a keeper with fewer pixels than another copy, chosen by any rule (a RAW beside a small
  JPEG, against a full-size JPEG alone)
- **Then** the group is `check` with reason `other-larger`

### DUPLICATES-002.20 – Equal JPEGs with other RAWs are not exact

- **Given** two copies whose JPEGs have one content hash and whose RAWs differ, or have no stored
  hash of their current etag
- **When** the groups are listed
- **Then** the group is `same`, never `clear`: `check` with reason `raw-differs`, or `decide` with
  that reason when only the oldest separates the copies; equal RAWs make it `exact` and `clear`, and
  a locked copy's other RAW changes nothing

### DUPLICATES-002.21 – A digiKam version is kept

- **Given** a copy whose JPEG, HEIC, PNG, TIFF or sidecar holds `digiKam:ImageHistory`
- **When** the groups are listed
- **Then** its `kept` is `version`, whatever else would keep it while the trash bin is on, and it
  reads *Version, kept* without a choice; a file with `digiKam:ImageUniqueID` alone is no version; a
  file is read once per etag, a camera RAW never

### DUPLICATES-002.22 – An unreadable history keeps the copy

- **Given** a copy with a file that cannot be opened, is cut off or malformed, or packs its XMP
- **Then** its `kept` is `unreadable`, or `version` when another file of it says so, and the next
  listing reads it again

### DUPLICATES-002.23 – A version never lets the others go

- **Given** a group whose suggested keeper is a version or unreadable
- **Then** with one other copy, that one is the keeper by the rule `original` and nothing is saved;
  with several others the status is `decide` with reason `version` and no keeper; with none, nothing
  changes; *Keep all* leaves the versions out, so the last copy the user keeps is never one

## Out of scope

- Which photo a version came from: its history names files, which honeycomb does not follow.
- Dismissed groups (*Not duplicates*), the page and the run status (slices X3, X4).

## History

| Date | Change |
|---|---|
| 2026-12-12 | Written with the grouping, the gates, the keeper rules and the listing endpoint (slice X2) |
| 2026-12-13 | The folder priority is the user's setting `duplicateFolders` (slice X6) |
| 2026-12-15 | Burst frames (sub-second or camera counter differ) are never the same image (D1) |
| 2026-12-15 | The camera counter is found anywhere in the name, so renamed files and prefixes with a digit (`XT2A1082`) are compared |
| 2026-12-15 | The index keys on pairs of bands (50,000 photos: 17 s to 1 s) and the answer comes in pages with `total` (D3, ADR 0110) |
| 2026-12-18 | Keeper rule `folder` reads the pair rules first, then the migrated `duplicateFolders`; it never keeps the smaller copy (`check`, `other-larger`) nor beats a locked copy (overhaul step D5, ADR 0121) |
| 2026-12-26 | The rule `pair` counts photo files only; `other-larger` whichever rule chose the keeper; `exact` needs every removed photo file among the keeper's, else `raw-differs` (.19, .20) |
| 2026-12-29 | Each copy says whether it stays (`kept`), and `savedBytes` leaves it out (DUPLICATES-006.27, ADR 0136) |
| 2026-12-29 | digiKam versions are told by `digiKam:ImageHistory` and kept, checked in digiKam's source (.21, .22, .23, ADR 0137) |

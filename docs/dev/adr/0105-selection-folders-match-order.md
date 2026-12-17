<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0105 – Selection folders: match by DocumentID, then content hash, then EXIF

- Status: accepted
- Date: 2026-12-14
- Amended by: [0113](0113-selection-folders-search-outward-by-level.md) (the rules search outward
  from each selection folder, the nearest level wins), [0117](0117-selection-folders-match-without-the-document-id.md)
  (DocumentID in tiers, the EXIF key of capture time and camera, a visual tie-break)
- Extends: [0097](0097-duplicates-content-hashes-and-server-visual-hash.md) (the content hash),
  [0104](0104-selection-folders-as-a-removable-module.md) (the module and its tables)

## Context

The selection-folders tool (spec SELFOLDERS-002) must find, for every copy in a selection folder,
the library picture it came from. The owner's analysis of 2026-12-14 matched by Lightroom DocumentID
first, then content hash, then EXIF, and the owner approved that order with the mockup. Nothing in
honeycomb reads `xmpMM:DocumentID` today, and the EXIF readers know only make, model and capture time.
A wrong match is the one way a wanted photo could leave, so the order and the ambiguity rule are a
lasting choice of this module.

Options per key:

- **File name** (`016-IMG_3107` to `IMG_3107`): cheap, but camera numbers repeat every 10,000 shots
  and across cameras; not approved.
- **DocumentID:** Lightroom gives each original an id and writes it, or the id it was derived from,
  into every export. The strongest link where present.
- **Content hash:** proves equal bytes, needs no metadata; finds copies made by a file manager.
- **EXIF key** (capture time, camera serial, image number): survives a re-export without XMP, but a
  burst can repeat a capture second and some cameras write no serial or number.

## Decision

- **The order** is DocumentID, content hash, EXIF; the first rule that finds a picture decides, and
  a later rule is not asked. A rule that finds two or more different pictures makes the copy
  *ambiguous*, and an ambiguous copy is *No original*: it is never trashed.
- **DocumentID** compares the copy's `xmpMM:DocumentID`, `xmpMM:OriginalDocumentID` and
  `xmpMM:DerivedFrom/stRef:documentID` with each library picture's `xmpMM:DocumentID` and
  `xmpMM:OriginalDocumentID`, from embedded XMP and sidecars, read with the existing XMP parser
  through its public functions. P1 fixtures include real Lightroom exports to prove which field
  carries the link.
- **Content hash** is the SHA-256 of ADR 0097, through the shared content hash store; the scan
  computes what is missing for copies and for library files of a copy's size.
- **EXIF** requires all three of `DateTimeOriginal` (with `SubSecTimeOriginal` when both files have
  it), `BodySerialNumber` and `ImageNumber`, present and equal in both. A missing field matches
  nothing, so a camera without them yields *No original*, which is safe. The module reads these tags
  with its own small TIFF/EXIF reader under `lib/SelectionFolders/`; the listing's readers stay
  unchanged.
- **The match only finds the original.** Whether the copy may leave is decided afterwards by bytes
  (equal content hash) or pixels (ADR 0106), never by the key that matched.
- **The index** of library document ids and EXIF keys lives in the module's `files` table per etag,
  so *Scan again* reads only changed files.

## Consequences

- A renamed copy with no XMP, other bytes and incomplete EXIF stays as *No original*; it is tagged and
  kept, never lost.
- Reading the library's XMP and EXIF headers once costs a pass over every photo file of the roots;
  the scan shows it as its own pass with counts and can pause.
- The rules are pure TypeScript over the facts the server stores, so they are tested without files.

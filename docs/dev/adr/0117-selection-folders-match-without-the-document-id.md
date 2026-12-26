<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0117 – Selection folders: DocumentID tiers, a camera EXIF key and a visual tie-break

- Status: accepted
- Date: 2026-12-17
- Amends: [0105](0105-selection-folders-match-order.md) (the keys of the DocumentID and EXIF rules)
- Extends: [0097](0097-duplicates-content-hashes-and-server-visual-hash.md) (the stored visual hash,
  read only), [0113](0113-selection-folders-search-outward-by-level.md) (the levels, unchanged)

## Context

Copies exported by tools other than Lightroom, or whose original was never in the catalog, carry no
usable DocumentID. The EXIF rule of ADR 0105 needed `BodySerialNumber` and `ImageNumber`, which most
cameras do not write or write as `0000000000`: on the owner's library it found about 10 % of the copies
and, for an HDR result, picked the bracket frame whose EXIF the result kept. The DocumentID rule threw
every id of the copy against every id of a picture, so an `-edited` file that keeps its source's
`OriginalDocumentID` made its own export ambiguous.

The owner's analysis of 2026-12-17 on a real library: the rules below find 97 % of the copies that
the DocumentID matches, without the DocumentID, and pick no wrong original. The owner approved them
on 2026-12-17.

## Decision

- **The order stays** DocumentID, content hash, EXIF, level by level (ADR 0113); an ambiguous copy
  stays *No original*.
- **DocumentID in four tiers**, asked in order. A tier that finds exactly one picture decides; one
  that finds two or more makes the copy ambiguous and stops the match; one that finds none hands on
  to the next:
  1. the copy's `xmpMM:DerivedFrom/stRef:documentID` equals a picture's `xmpMM:DocumentID`;
  2. the copy's `xmpMM:DocumentID` equals a picture's `xmpMM:DocumentID`;
  3. the copy's `xmpMM:OriginalDocumentID` equals a picture's `xmpMM:DocumentID`;
  4. any id of the copy equals a picture's `xmpMM:OriginalDocumentID`.

  A picture's `DerivedFrom` is never a key, as before.
- **The EXIF key** is `DateTimeOriginal`, `Make` and `Model`, all three present and equal (make and
  model trimmed, at most 100 bytes each; a time over 32 bytes gives no key, subseconds keep
  16). `SubSecTimeOriginal` takes part when both files have
  it, compared as a digit string with its trailing zeros stripped: `30` equals `3`, `03` does not.
  `BodySerialNumber` and `ImageNumber` leave the key.
- **Several EXIF candidates** at a level are decided by the stored visual hash of ADR 0097 (method 1)
  alone: the candidate nearest the copy wins when its distance is at most **6** bits and the next one
  is at least **3** bits farther; otherwise the copy is ambiguous. A copy or a candidate without a
  current method-1 hash makes it ambiguous, since the missing one could be the original. The visual
  hash of a picture is its rendered member's, else its RAW's. The visual hash never matches on its
  own, and no exposure or dimension filter takes part. The thresholds are named once, in
  `lib/SelectionFolders/VisualTieBreak.php`.
- **One EXIF candidate** decides without a visual check, as before.
- **The stored reads are re-read once.** The module's `files` table keeps the reads per etag
  (ADR 0105); a row read with the earlier key holds no make or model and mixes the two own ids. The
  stored `exif_key` starts with a read format (`2`), also on a row without a key, and a row of
  another format counts as unread, so the next scan reads it again. `document_ids` keeps the
  `DocumentID`s, then a record separator and the `OriginalDocumentID`s. No column and no migration
  is added.

## Options considered

- **A migration that clears `read_etag`:** explicit, but a migration of data only, with its release
  fixture, for a cache the module can mark itself.
- **A new column for the `OriginalDocumentID`s:** the table already holds three strings of 4000
  characters; a fourth comes close to MariaDB's row size and would have to be `TEXT`.
- **The visual hash as a fourth rule:** a near-duplicate or a burst frame would be taken as the
  original; the owner's analysis found wrong originals that way.

## Consequences

- Copies without a DocumentID from cameras without serial or image number are found; a burst in
  one second is told apart when its frames differ clearly, and stays *No original* when they do not.
- Two bodies of the same model in the same second, or the same picture stored in two folders, are
  ambiguous unless the visual hashes set one candidate clearly apart.
- The first scan after the update reads every file once more.
- A tie-break waits for the visual hashes: before the library hashing reached a folder, its EXIF
  candidates stay ambiguous until *Scan again*.

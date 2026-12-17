<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0113 – Selection folders: search for originals outward from each selection folder, level by level

- Status: accepted
- Date: 2026-12-17
- Amends: [0105](0105-selection-folders-match-order.md) (where a rule looks for the original)
- Extends: [0104](0104-selection-folders-as-a-removable-module.md) (the module's tables, unchanged)

## Context

The owner ran the selection-folders scan on the full library (tens of thousands of photos, several
hundred selection folders) on 2026-12-16: the pass *Reading the library* took very long. A selection
folder usually sits beside the folders that hold its originals (`2019-07 Sardinien/Selektion` next
to `2019-07 Sardinien/Day 1`), so most originals are found without reading the rest of the library.

Measured with `scripts/measure-selection-scan.sh` on a generated library (20,000 originals of
1.2 MB in 250 trips, a `Selektion` of 10 copies per trip, 200 folders scanned, the e2e container):
the scan before this ADR took 1,312 s in 282 chunks and read all 20,509 library files. Two costs
dominated, the database did not (loading all 22,500 rows takes 0.07 s):

- **The head read.** Each file was opened twice, once for a 1 MiB head and once more for the
  embedded XMP. A 1 MiB read through `OCP\Files` costs about 80 ms; the JPEG segments before the
  image data are a few kilobytes.
- **The whole library** was read before the first copy was matched, whether or not the originals
  lay beside the selection folders.

## Decision

- **Levels.** For a selection folder, level 1 searches the subtree of its parent folder (its
  siblings and their subfolders); each further level searches the subtree one folder higher, up to
  the user root, which is the last level. A selection folder goes up only while it has a copy that
  no rule found; a copy found nowhere up to the user root is *No original*.
- **The nearest level wins.** At each level the rules of ADR 0105 run in their order on the library
  below that level's folder; the first level where a rule finds a picture decides, and a copy that
  is ambiguous at a level stays ambiguous and goes no higher. Before this ADR, a picture far away
  could make a near match ambiguous, or a far DocumentID beat a near content hash; now the near one
  is the original. This is as safe as before: the class still comes from bytes or pixels against
  that original (ADR 0106), so a copy leaves only when it equals the near original.
- **Each file is read once per scan.** The library listing stays one file-cache query at the start;
  only reading is gated by the level. A file read for one selection folder is not read again for
  another or at a higher level: its values stay in the `files` table of its etag, as before, which
  also makes *Scan again* read only the files that changed.
- **Passes.** The copies are read first, then each level is a reading pass and a matching pass.
  The level is stored with the pass in the existing pass column (`library:2`, `match:2`), so a run
  resumes at the level and place it left; the status answers `level`, and the library pass's place
  counts the files below the folders the current level searches. No table or column is added; the
  removal plan of ADR 0104 is unchanged. A scan stored by the previous version (`library`, `match`)
  resumes at the copies pass; the rows it already read are not read again.
- **One head read per file.** A JPEG is read segment by segment up to its image data, and its EXIF
  and embedded XMP come from that one read; a RAW or sidecar keeps the 1 MiB head.

## Consequences

- A selection folder whose originals lie beside it finishes after reading only its trip; the
  progress line names the level ("Searching beside the selection folders", "Searching 2 folder
  levels higher").
- One copy that has no original anywhere still makes its folder read the whole library, once; the
  shorter head read is what makes that pass faster.
- The same fixture of originals as siblings, two levels up and nowhere gives the same matches as
  the whole-library match (`ScanLevelsTest`); only a copy whose key or id also matches a farther
  picture is matched to the nearer one instead of being ambiguous or matched far.

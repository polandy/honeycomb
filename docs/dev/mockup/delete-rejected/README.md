<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Delete rejected mockup: across folders from the library

Open `index.html` in a browser; there is no build. **Owner approved 2026-12-08, variant A**, with
the study's recommendations; variants B (a *Rejected* view in the navigation) and C (per folder
only) stay in the file for the record and are not built. The spec is
[DELETE-005](../../specs/delete/DELETE-005-delete-rejected-across-folders.md); restore is ADR 0091,
the listing ADR 0090. Its open question DR-3 (Restore) is answered by ADR 0091.

## Screens

| Screen | How to reach it |
|---|---|
| Progress card with *N rejected photos · X GB* and *Delete rejected…* | Variant A, any level chip |
| Row ⋯ sheet with *Delete N rejected…* (disabled for read-only and empty folders) | ⋯ of a row |
| Scope: *Only <folder>*, *<level> and subfolders*, *Whole library*, the shared and done switches, the read-only note | *Delete rejected…* |
| Reject review with rescue | *Review N rejects* |
| Summary with *Back to review*, *Cancel* focused | *Continue: delete N* |
| Progress and Stop | *Move N files to trash* |
| Result, toast and *Restore N* | Let it run, or *Stop*; tick *fail* for *Deleted with problems* |
| Lock line of protected originals | Tick *protect* |

Built beyond the mockup, from the task text: the note that rejects saved only in XMP sidecars are
not included (scope step), and the typed confirmation *delete* for the whole library or more than
1,000 photos (summary). The mockup's *shared with you* reads *shared by you* in the app: library
folders are on the user's own storage only (ADR 0090).

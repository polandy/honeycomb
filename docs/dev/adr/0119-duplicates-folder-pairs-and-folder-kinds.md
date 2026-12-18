<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0119 – Duplicates: folder pairs, folder kinds and the pair rule

- Status: accepted
- Date: 2026-12-18
- Extends: [0097](0097-duplicates-content-hashes-and-server-visual-hash.md),
  [0101](0101-duplicates-cleanup-keeper-recheck-and-client-job.md),
  [0104](0104-selection-folders-as-a-removable-module.md)
- Concept: [duplicates-folders-concept.md](../plans/duplicates-folders-concept.md)

## Context

*Duplicates* answers "which photo" but not "where": the list names no folder, and the only folder
steer is the global `duplicateFolders` priority list in Settings (DUPLICATES-007), which applies to
every group and shows no preview. The keeper rules do not know what a folder is for, so they can
keep a slideshow copy and trash the trip copy, and a phone backup that mirrors a year is hundreds of
single groups. *Selection folders* trashes the same files, but only after tagging the trip. The
owner approved variant A of the concept on 2026-12-18.

## Decision

**Folder pairs.** The server derives a pair from every two folders that share at least one
duplicate group. A group with copies in three or more folders counts toward each pair it touches
and is marked "also in n more folders"; a rule decides only between its two folders. A pair is
derived data, never stored.

**Folder kinds.** Each folder has one kind, detected by name, overridable per folder and stored per
user. The table is the single source for detection and keeper rank:

| Kind | Detected by | Keeper rank |
|---|---|---|
| `trip` | `YYYY-MM …` or `YYYY-MM-DD …` under a year folder | 1 (kept) |
| `other` | anything else | 2 |
| `import` | `import`, `unsortiert`, `inbox` | 3 |
| `export` | `export`, `web` | 4 |
| `backup` | `backup`, `sicherung`, `DCIM`, `Camera`, `WhatsApp`, `InstantUpload` | 5 (removed first) |
| `selection`, `slideshow` | the words of SELFOLDERS-001 | none: never removed here |

Matching is case-insensitive on whole name segments; the first kind in the order selection,
slideshow, trip, backup, export, import wins, otherwise `other`. A user override beats detection.

**Pair rule.** A pair has one rule: *keep the copies in A*, *keep the copies in B* or *decide per
group*; the kinds pre-select the suggestion. The rule replaces the `duplicateFolders` list: each
existing entry migrates once into rules "this folder wins over every partner", then the list is
removed. A rule is the first keeper rule, evaluated on the server, again at removal. It never
overrides *flags-disagree*, *burst-frames*, a kept copy with fewer pixels or no RAW while the other
has one (reported as *Check*), or a locked copy.

**Locked copies.** A copy in a `selection` or `slideshow` folder is never removed by Duplicates;
the server refuses it with `400 {"error": "locked"}`. Their removal, the trip tag and the optional
move of selection-only photos belong to *Selection folders*, and a `done` folder that receives
photos stays done (FOLDERS-006). This holds while that module is removed (ADR 0104).

**Safety, unchanged.** Removal is the trash bin only (DELETE-001 without `permanent`), the keeper
etag and content hash are re-checked per group (ADR 0101), and each cleanup writes a run log so
*Restore* survives a reload. The run-log table and the endpoints get their own ADR in the build
step that adds them (rule 6).

## Consequences

- One confirmed rule clears hundreds of groups; the preview names every exception.
- The keeper no longer depends on a hidden global list; a migration step moves its entries.
- Selection and slideshow folders have one owner, so the trip tag cannot be lost.
- Kind detection by name can misjudge a folder; the override per folder is the escape hatch.
- Specs DUPLICATES-004, -005, -006 and -007 change in the build steps, not in this PR.

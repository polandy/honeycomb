<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Duplicates overhaul: where the copies lie (concept)

Status: **approved by the owner (2026-12-18), variant A; sign-off for the build steps D2 onward is
given** (ADR 0003, rule 3). Step D1 of 9: concept, mockup and ADR only; no code, no spec criterion
yet. Interactive mockup:
[`docs/dev/mockup/duplicates.html`](../mockup/duplicates.html), open it in a
browser; fake data, every folder name and number is invented. Builds on the
[first duplicates concept](duplicates-concept.md) (DUPLICATES-001 to -008). Decision record:
[ADR 0119](../adr/0119-duplicates-folder-pairs-and-folder-kinds.md).

## Summary

Make **folder pairs** the first view of *Duplicates* ("these two folders share 412 copies"). Each
pair shows both full paths and the **kind** of each folder (trip, backup, export, selection,
slideshow). One **rule** per pair ("keep the copies in *2020-08 Gardasee*") goes through a
preview, and every exception is named. Copies in selection and slideshow folders stay with
*Selection folders*, so this page never moves them. Removed copies still go only to the trash bin:
decisions are merged into the keeper first, and *Restore* works after a reload.

## Owner decisions (2026-12-18)

- **Variant A** (folder pairs first) is approved; *By group* stays as A's second tab.
- Copies in **selection and slideshow folders stay locked** on this page and are handed off to
  *Selection folders*. That tool tags the trip, trashes verified copies, optionally moves
  selection-only photos into the trip folder (step 3 of this overhaul, unticked by default) and
  removes an empty folder only on a click. There is **no second flow on the duplicates page**.
- A **done folder** that receives photos stays done and shows "n new" (FOLDERS-006 unchanged);
  Duplicates never reopens it automatically.

## Diagnosis: the page answers "which photo" but never "where"

- **No paths in the list.** A group row names only the keeper's file and reason (DUPLICATES-004);
  the folder shows up only inside the detail (DUPLICATES-005).
- **No folder-level picture.** A phone backup that mirrors a year becomes hundreds of single
  groups; nothing says "Handy-Backup 2020 is 98 % copies of 2020/*".
- **The folder rule is hidden and global.** The `duplicateFolders` priority list in Settings
  (DUPLICATES-007) applies to every group and shows no preview.
- **The rules do not know folder kinds.** Keeper rules 2 to 6 can keep the copy in a slideshow
  folder and trash the one in the trip folder; "backup" is a word no rule knows.
- **Overlap with Selection folders.** SELFOLDERS-005 trashes copies only after tagging the trip
  (`Selektion/…`, `Diashow/…`); Duplicates can trash the same files without that tag.
- **The detail is hard to compare.** Copy columns scroll sideways, the phone pages one copy at a
  time; two paths are never visible together.
- **Needs a decision is a dead end for bulk work.** A folder-level answer would settle most.
- **Undo is forgotten.** *Restore all* lives only on the report card (ADR 0101); STATS-001 has no
  duplicates figure.

## Concept: three levels (folder pair, group, copy), one rule engine, the same safe removal

### 1 · Overview: folder pairs

The server builds a **folder pair** from every two folders that share at least one duplicate
group, counting groups, copies, bytes and tiers. A group with copies in three folders counts toward
each pair it touches; the pair detail flags it as "also in 1 more folder". Each pair shows:

- both paths, shortened in the middle (`Fotos/…/DCIM/Camera`), the full path in the tooltip and the
  accessible name;
- a **folder kind** badge on each side;
- coverage: "98 % of this folder are copies", the strongest hint that a folder is a backup;
- its state: *Rule: keep 2020-08 Gardasee*, *No rule yet*, *Needs a decision (3)* or *Handled in
  Selection folders*.

Filters: library root, folder kind, a folder search, *Needs a decision*. Default sort: space to
free.

### 2 · Folder kinds

Detected by the folder name, shown as a badge with a word (never colour alone), changeable from
the badge menu, stored per user:

| Kind | Detected by | Keeper rank |
|---|---|---|
| Trip | `YYYY-MM …` or `YYYY-MM-DD …` under a year folder | 1 (kept) |
| Other | anything else | 2 |
| Import | `import`, `unsortiert`, `inbox` | 3 |
| Export | `export`, `web` (today's rule 3) | 4 |
| Backup | `backup`, `sicherung`, `DCIM`, `Camera`, `WhatsApp`, `InstantUpload` | 5 (removed first) |
| Selection / Slideshow | SELFOLDERS-001 words | never removed here |

### 3 · The keeper: one rule per pair, with a preview

A pair offers *Keep the copies in A*, *in B* or *Decide per group*; the folder kinds pre-select the
suggestion. A pair rule **replaces** the global `duplicateFolders` list: existing entries migrate
as rules "this folder wins over every partner". A rule is the first keeper rule. It never
overrides:

- *flags-disagree* or *burst-frames* (they stay *Needs a decision*);
- a kept copy with fewer pixels or no RAW while the other copy has one (named *Check: the backup
  copy is larger*);
- a locked copy in a selection or slideshow folder.

The preview bar shows how many groups follow the rule, how many stay and why, and what the merge
writes into the keepers ("37 ratings, 12 tag sets, 5 picks").

### 4 · Group and copy: a vertical list, all paths visible

The detail drops the sideways columns. Each copy is one row: the full path (middle-shortened) and
its kind badge; the verdict (*Keep*, *Remove* or *Locked: selection folder*, always a word); one
line of facts (pixels, files, size, capture time, rating, flag, tags); and *Why*, the rule that
decided. The phone shows the same stack without a pager. The overrides keep today's words: *Keep
this one instead*, *Keep this one too*, *Keep all*, *Not duplicates*.

### 5 · Decisions of removed copies

The merge rules of DUPLICATES-006 stay unchanged (flag the copies agree on, *Keep RAW* if any copy
has it, highest rating, the keeper's colour label else the first of the others, union of tags). New:
the confirmation and the preview count the merge per pair. A removed copy from a trip folder adds
nothing extra, because the trip is already in the keeper's path.

### 6 · Statistics

STATS-001 gets one counter group, `duplicates_removed_pictures/files/bytes`, shown as "Duplicates
removed: 1,204 copies, 7.9 GB". It is a sub-count of *trashed*, so *Space freed* stays one sum and
nothing is counted twice. A restore subtracts it, as trash does today.

## Flows

- **Clear a backup folder (the main case).** Duplicates › Folder pairs, largest first › pick a
  pair (*Gardasee ⇄ Handy-Backup: 98 % copies*) › rule *Keep Gardasee* (pre-selected) › preview
  *398 follow · 10 decide · 4 check* › *Review…* by folder (files, space, merge) › job group by
  group, *Stop* between groups › report with *Restore all* and *Remove empty folder…*.
- **Decide the leftovers.** Filter *Needs a decision* › group detail with all copies stacked and
  their paths › *Keep this one instead* or *Not duplicates* › *Move 1 copy to trash…* (the same
  dialog).
- **A slideshow folder.** Pair *Rom ⇄ Diashow Rom 2015* › *Locked: Handled in Selection folders* ›
  *Open in Selection folders* (tag step, then trash step) › back; the pair disappears after the
  next scan.

## Safety: nothing new can delete for good

- **Trash bin only.** Removal goes through DELETE-001 without `permanent`. A file the trash bin
  will not keep is reported as *a file could not be moved* and stays where it is.
- **Review before move.** The dialog lists the copies per source folder ("From Handy-Backup
  2020/DCIM/Camera: 398 copies, 412 files, 1.9 GB"), the kept folder and the merge. *Cancel* has
  focus; the red button names the count.
- **Re-check on the server.** The keeper etag and content hash per group (DUPLICATES-006); a folder
  rule is re-evaluated on the server, so a rule that changed since the preview skips that group.
- **Restore after a reload.** Each cleanup writes a run log, as the selection folders' tag step
  does; the page keeps a *Recent cleanups* list with *Restore* while the trash bin still holds the
  files (ADR 0091 restore, restored photos marked rejected).
- **The last copy and locked copies are never removed.** The server refuses a copy in a selection
  or slideshow folder with `400 locked`.
- **`protect_originals`:** pairs, rules and preview stay; ticks, *Review…* and the action bar are
  replaced by "Removing is switched off by your admin". Saving a rule is allowed, it writes
  nothing to files.
- **An empty folder after a run** is offered as *Remove empty folder…*, never automatic
  (SELFOLDERS-006).

## How it fits with Selection folders: one owner per folder

A folder of kind *Selection* or *Slideshow* belongs to the *Selection folders* tool. Duplicates
still lists pairs with such a folder, so the overview is complete. Their copies show as *Locked:
selection folder*, and the pair offers *Open in Selection folders*, which opens that folder's
detail. Only that tool tags the trip (`Selektion/<trip>`, `Diashow/<trip>`) and then trashes the
copy; it may later also move selection-only photos into the trip folder (unticked by default) and
removes an empty folder only on a click. A group with a locked copy can still lose its other
redundant copies here, for example the backup copy in a group of trip, slideshow and backup. Once
*Selection folders* marks a folder *Resolved* or *Empty*, its remaining copies are not locked any
more. While the module is removed (ADR 0104), the lock still holds, and the pair reads "Selection
folder: keep or remove it in Files". A *done* folder that receives photos stays done and shows "n
new" (FOLDERS-006); nothing here reopens it.

## Variants for the overview

- **A · Folder pairs (chosen).** Coverage, kinds and a rule per pair, groups inside the pair. It
  answers "where" and "which one stays" in one place; one confirmed rule clears hundreds of groups.
- **B · Folder tree.** Each folder has a bar "share of photos with a copy elsewhere". Good for
  finding a backup, but two steps to a decision and cramped on a phone. Open: a later second tab.
- **C · Groups with paths.** Today's list plus every copy's path and a folder filter. Smallest
  change, but per photo; hundreds of rows still need a batch. Kept as A's second tab *By group*.

## UI rules the mockup follows

- No sideways scroll at 390 px: rows wrap, copies stack, the old copy columns are gone.
- 44 px targets for every button, chip, radio and row (`--default-clickable-area` in the app, never
  a literal).
- Middle-shortened paths: the first and the last segment stay whole. The full path is in `title`
  and in the accessible name. The cut is made in script by a width budget per breakpoint, never
  with CSS ellipsis at the end.
- Keyboard: rows are buttons; the rule is a radio group (arrow keys move); the dialog traps focus,
  `Esc` cancels, *Cancel* has initial focus; the phone action bar sits in the lower half.
- Screen readers: a pair's name is "Gardasee and Handy-Backup 2020/DCIM/Camera, 412 copies, 3.1
  GB, rule: keep Gardasee". Verdicts and kinds are words, job progress is a `role=progressbar` with
  text, the report is a live region.
- Shared components: PageLayout, Card, segment, chips, NcSelect, ConfirmDialog (a bottom sheet on
  the phone), RunProgress/JobStrip, NcNoteCard, ListFailedState, skeletons. New primitives only
  `PathText` (the middle shortening) and `FolderKindBadge`.

## Decisions (self)

| Question | Decision | Alternatives |
|---|---|---|
| First view of Duplicates | Folder pairs (A) | folder tree B, group list with paths C |
| Folder rule location | On the page per pair; the global list migrates into rules | keep the Settings list, keep both |
| A rule vs pixels/RAW | Never keep a copy with fewer pixels or no RAW when the other has one; listed as *Check* | rule always wins, rule only for exact copies |
| Selection/slideshow copies | Locked here, handled by *Selection folders* (owner, 2026-12-18) | Duplicates also runs the tag step, hide such folders |
| Folder kinds | Detected by name, overridable per folder, stored per user | manual only, an EXIF/software heuristic |
| Detail layout | Vertical copy rows on every viewport, no phone pager | today's columns, a table |
| Restore | A persisted run log and a *Recent cleanups* list | report card only, link to the trash bin only |
| Statistics | A `duplicates_removed_*` sub-count of *trashed* | no counter, a separate sum |
| Groups in three or more folders | Counted in each pair, marked "also in n more folders"; a rule decides only between its two folders | an n-folder cluster view |
| Done folder that receives photos | Stays done, shows "n new", never reopened (owner, 2026-12-18) | reopen automatically |

## Task breakdown (one PR each, in order)

1. **D1** (this PR): concept, repo mockup, ADR 0119. Owner sign-off given.
2. **D2 to D9**: server folder pairs and kinds, the pair rule engine and the migration of
   `duplicateFolders`, the folder-pair page, the group detail as copy rows, the review-by-folder
   dialog, the run log with *Recent cleanups*, the statistics counter, and the hand-off to
   *Selection folders* (with step 3 there: move selection-only photos into the trip folder). The
   exact split is planned per step with its spec.

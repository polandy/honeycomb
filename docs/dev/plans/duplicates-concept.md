<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Find and clean up duplicate photos (concept)

Status: **draft, awaiting the owner's sign-off** (owner request 2026-12-10). Concept and mockup
only: nothing is built and no spec criterion exists yet; the specs, ADRs and `TODO.md` items
follow the approval. Interactive mockup:
[`docs/dev/mockup/duplicates.html`](../mockup/duplicates.html), open it in a browser; it has the
scan, the group list, the group detail, the batch, the confirmation and the background cleanup
on a desktop and a phone width, with fake data and placeholder images.

## Summary

honeycomb gets one new page, **Duplicates** (beside *Similarity* and *Orphaned sidecars*). A
background job on the server finds copies of the same photo in the user's library, the page
lists them as **groups**, every group carries a **suggested keeper** with the reason, and the
user cleans up with one tap per group or one batch over many. Removing only ever means **moving
to the Nextcloud trash bin after an explicit confirmation**, as a background run that can be
stopped and restored.

1. **Three tiers, two shipped.** *Exact* (same bytes) and *Same image* (different files, same
   picture) ship in the first version. *Near-duplicates and bursts* are not duplicates and
   stay with *Series*, which already groups them.
2. **No new decoding for what exists.** The visual hash of ADR 0024 is reused and filled for the
   whole library by a server job; the exact tier hashes content only where file sizes collide.
3. **digiKam first.** The keeper's files are never rewritten except its sidecar, which gets
   the merged picks, rating, colour label and tags. Every removed file travels with its
   sidecar. Nothing renames, moves or edits a file digiKam knows.
4. **A keeper is suggested, never decided.** The user overrides per group; a group the rules
   cannot decide stays out of every batch.

## What counts as a duplicate

The word *photo* here is a **pair** (the glossary): a JPEG, its RAW and their sidecars are one
unit. A RAW+JPEG pair next to each other is one photo, not two. A duplicate is **a second unit
for the same picture**.

| Tier | Name in the UI | Means | Detection | Ships in v1 |
|---|---|---|---|---|
| 1 | *Exact copy* | Same bytes, any name or folder | Same size, then the same SHA-256 of the content | yes |
| 2 | *Same image* | The same picture in another file: a copy of a RAW+JPEG pair in another folder, an edited export, a resized copy, a re-encode, a file with stripped or different metadata | The 64-bit visual hash (ADR 0024) within a threshold, confirmed by the gates below | yes |
| 3 | *Near-duplicate* | Another shot of the same scene: a burst, a bracket, a second try | Same hash family, larger distance, seconds apart | **no** (stays *Series*) |

**Tier 2 in detail.** A hash alone cannot tell a re-export from the next frame of a burst, so a
candidate (hash distance of at most 6 of 64 bits) is a *Same image* group only if it passes the
**gates**:

- the aspect ratio agrees within 1 % (a crop is another picture; a resize is not);
- the capture time (EXIF `DateTimeOriginal`) is **equal to the second** and the camera model is
  the same, which a resize, re-encode or export keeps;
- two frames of one burst can share that second: when both carry a sub-second
  (`SubSecTimeOriginal`) the sub-seconds must agree, and two camera counters in the file names
  (`DSCF0495`, `DSCF0496`) must agree too (DUPLICATES-002);
- a candidate with **no capture time** on one side (a messenger copy) is kept only at a
  distance of at most 2, and the group is marked *Check this one*: it is never suggested in a
  batch.

Why 6: ADR 0024's series link tolerates 10 bits because a series is a soft grouping. A duplicate
must be right when it is removed; the capture-time gate does the discriminating, the hash only
shortlists. The thresholds are named constants and are tuned on the owner's library with the
calibration approach of [`../calibration.md`](../calibration.md) before release.

**Tier 3 is kept apart.** A candidate at a larger distance (7 to 10 bits) or with another
capture time within 30 s is a *near-duplicate*. The page names the tier in a disabled third
tab, *Near-duplicates and bursts*, whose text says "These are shots of one scene, not copies.
Series groups them" with a link to the series; no cleanup runs on it. Reason for keeping it out:
removing a burst frame is a *culling* decision (a reject), not a cleanup of a copy, and the
cull already has the tools for it (*Pick this, reject the rest*, reject-first).

**Not duplicates, by rule.** A photo with a `digiKam:ImageHistory` (a digiKam *version* of an
original) is shown as *Version, kept* and is never suggested for removal; its original is not
either (see *digiKam compatibility*). Videos, sidecar-only files and Immich assets are out of
scope: Immich has its own duplicate handling and honeycomb reaches those assets only through
its API (ADR 0041).

## Scale and cost

Target: tens of thousands of photos in thousands of folders, a cleanup run every few weeks.

| Work | Where | Cost control |
|---|---|---|
| *Size pass* | The file index of the library scan (ADR 0072): `size` and `etag` per file are already in `oc_filecache` | No file is read. Only files that share a size with another file go on. |
| *Content hash* (tier 1) | Server job, streamed through `OCP\Files` | Only size collisions; one pass over the bytes, no decode. |
| *Visual hash* (tier 2) | Server job, from Nextcloud's 256 px preview of the JPEG (`IPreview`) | The same 64-bit dHash and table as ADR 0024, so the Series feature benefits; a RAW-only unit uses its embedded preview. |
| *Grouping* | SQL for tier 1 (`GROUP BY size, sha256`); for tier 2 eight 8-bit bands of the hash (a distance of at most 6 leaves one band equal, pigeonhole), joined, then the gates | No all-pairs compare; 50,000 hashes are a few seconds. |

**Incremental.** Both hashes are stored per *(file id, etag)*. The etag changes whenever the
content does, so an unchanged file is never read again; the hourly library scan
(`QueueLibraryScans`, ADR 0072) knows which folders changed and queues only those. A new run
finds 20 new photos in seconds.

**Background job.** `HashLibraryFiles`, a `QueuedJob` like `ScanLibraryFolders`, works in
slices of a few hundred files and queues itself while work remains, so one cron run stays short
and a restart loses at most a slice. The page shows it as an F3 background job (feedback
concept): "Hashing 12,480 of 48,200 photos", counts per phase, *Pause*, *Stop*, and the number
of groups found so far, which the list shows live. Closing the tab does not stop it (unlike the
browser-side similarity run).

**Where hashes live.** Tier 2 reuses `honeycomb_hashes` (ADR 0024 and 0046). Tier 1 needs one
new table, `honeycomb_content_hashes` (`file_id`, `etag`, `size`, `sha256`), and the dismissed
groups need `honeycomb_duplicate_dismissals` (user, group fingerprint). Both are new tables, so
**an ADR (the next free number, written first in slice X1) must precede the code** (rule 6). Groups
themselves are computed from the hash tables on request, not stored, so they never go stale.

**Cost to watch.** Previews of RAW-only photos are the dear step; the first run on such a
library is the slow one, and the page says "first run, this can take hours" with the counts. A
setting to skip RAW-only units is not needed: they are hashed last, and tier 1 does not need
them.

**Scope.** Only the user's own library roots; shared folders, group folders and external
storage are skipped, as for similarity. A copy that lives in a folder the user cannot delete
from is shown, never removable, and forces the keeper to be the other copy.

## Groups and the keeper suggestion

The list shows one row per group: a thumbnail, the tier chip, the copy count, "saves 18.4 MB"
(the removed files, RAW and sidecars included) and the suggested action. Sort: *Most saved*
(default), *Tier*, *Folder*. Filter: tier, *Needs a decision*.

**The suggestion** is the first copy in this order; the first rule that separates the copies
decides, and the group's reason line names it ("Keeps IMG_2041.jpg: has a RAW").

1. **Folder priority** (a user setting, empty by default): the ordered list of "keep copies
   from here first" folders, e.g. `Photos/Originals` before `Backup`.
2. **Complete pair**: the unit that holds the RAW (and the most members).
3. **Original over export**: not a derivative. A file whose EXIF `Software` or XMP `CreatorTool`
   is an editor, whose name or folder says *export* or *web*, or whose pixels are fewer than
   another copy's, is the export.
4. **Resolution**: more pixels.
5. **Richest metadata**: more of rating, flag, colour label, tags, GPS, title (the merge below
   makes this a tiebreak only).
6. **Oldest path**: the earliest creation time, then the lowest file id: the copy that was
   there first.

A group where **no rule separates the copies** (rule 6 alone decided, or two folders tie in the
priority) is marked *Needs a decision* and the suggestion is empty; it stays out of every batch.

**Override.** In the group detail every copy has a *Keep* / *Remove* toggle, so the user may
keep two or all; *Keep this one instead* is the one tap for a swap. *Not duplicates* dismisses
the group (it never returns, until a file changes); *Keep all* is the same for this run only.
The override is remembered for the open run, not stored. The detail lays the copies side by
side (one column each, a swipeable pager on a phone) with the facts that decided: size,
pixels, folder, members, rating, flag, tags, the first reason it lost.

## Cleanup flow and safety

The rules are binding for the build and are the part to check first.

1. **Nothing is removed without an explicit confirmation.** Not a scan, not a suggestion, not
   a batch selection. The only door is the confirmation dialog, which lists the counts and has
   no preselected destructive button: *Cancel* has focus.
2. **Always the trash bin.** Removal moves each removed unit (JPEG, RAW, sidecars) to the
   Nextcloud trash bin through the existing trash service (ADR 0013), so Nextcloud's restore
   works. A file the trash bin would not keep is excluded from the run and listed in a warning
   (rule 2 of `CLAUDE.md`, ADR 0036); a group with such a copy leaves every batch.
3. **The keeper is checked again, at the server, just before its copies go.** Etag and, for
   tier 1, the stored hash must match what the group showed. A changed keeper skips the group
   and says "changed since the scan"; **the last copy is never removed**, whatever the client
   sent.
4. **Merge first, then trash, per group.** The metadata merge below is written to the keeper's
   sidecar first; if that write fails the group is skipped whole and reported, nothing of it is
   trashed.
5. **`protect_originals` (ADR 0079).** While it is on the server refuses the trash request
   (`403 protected`). The page still scans and lists, shows "Removing is switched off by your
   admin" in place of the buttons, and the merge writes stay allowed (they are sidecar writes).
6. **Background run.** A confirmed cleanup is one *trash* job in the client queue (ADR 0093):
   the dialog closes, the job strip shows progress per group, *Stop*, *Hide*, and at the end
   *Restore* (ADR 0091) for everything this run removed, plus *Try again* for failures. Chunks
   follow ADR 0029. A run that stops half-way has completed groups and untouched groups, never
   a half group: the unit is a group.
7. **Undo.** The end screen reads "Moved 41 copies to the trash bin. Restore"; *Restore* puts
   back all of the run, the keepers' merged metadata stays (it is harmless: a union).
8. **Report.** "Cleaned 38 groups, 41 copies, 612 MB; 2 groups skipped: changed since the
   scan", with the skipped groups listed and reopened in the list.

### Merging picks, rejects, ratings, tags and XMP

Removing a copy must not lose a decision the user made on it. The keeper gets, in its own
sidecar and the honeycomb decision (ADR 0040), the following, computed from every copy of the
group:

| Field | Rule | Why |
|---|---|---|
| Flag | Pick if any copy is picked and none is rejected; Reject if any is rejected and none picked; **both present: no merge, the group is *Needs a decision*** | A reject and a pick disagree; guessing could trash a wanted photo. |
| *Keep RAW* | On if any copy has it | The most protective value. |
| Rating | The highest | Never lower a rating. |
| Colour label | The keeper's; else the first non-empty of the others in suggestion order | A label has no order. |
| Tags | The union (`digiKam:TagsList`, `lr:hierarchicalSubject`, `dc:subject`, XMP-004) | Tags only ever add meaning. |
| Everything else in the XMP (darktable history, crop, face regions) | Left alone: only the keeper's own values count | Merging edit histories would invent an edit nobody made. |

The merge writes only fields that change, through the sidecar writer (XMP-001, 06-xmp-interop),
and creates the keeper's sidecar if it had none and the user's *write XMP* setting is on;
with the setting off, the merge is shown in the confirmation as "not written to sidecars" and
kept in the decision store only.

## digiKam compatibility

digiKam compatibility comes first. For the same files in a digiKam library:

- **Sidecars travel with their photo.** Each removed member's sidecar (`IMG_1.jpg.xmp` and
  `IMG_1.xmp`) goes to the trash with it, in the same request. An orphaned sidecar is never
  left behind, and a keeper's sidecar is never trashed.
- **A keeper is only touched in its sidecar,** and only by the merge above. No file is renamed,
  moved or re-encoded; no embedded metadata is written (honeycomb never does, ADR 0032).
- **digiKam's own database is untouched.** honeycomb never reads or writes it. After a run,
  digiKam sees the removed files as gone on its next scan, and shows the merged tags and rating
  once it reads the keeper's sidecar. The user docs say to let digiKam rescan, and that a copy
  restored from the trash bin reappears there.
- **digiKam versions are not duplicates.** A file whose XMP holds `digiKam:ImageHistory`
  (digiKam's version stack) and its original are shown *Version, kept* and are never offered for
  removal. **Unverified:** the exact property names digiKam uses for the history and the unique
  id (`ImageHistory`, `ImageUniqueID`); check against digiKam's source in the way
  06-xmp-interop's sources table does before the spec is written.
- **The folder priority** can name digiKam's album roots so that "the digiKam copy" wins.

## Where it sits in the UX concept

| | Desktop | Phone |
|---|---|---|
| **Entry** | A navigation item *Duplicates* (a page of its own, like *Similarity*), a card on *Folders*' ⋯ menu "Find duplicates in this folder" (scopes the run), and "Find copies" on a grid selection (ADR 0092's selection mode) | The same, in the navigation drawer |
| **Page** | Header with the run status and *Scan again*; two columns: the group list on the left, the open group on the right | One column: the list; a group opens as a full page with *‹ Duplicates*; the batch bar is fixed above the thumb zone |
| **Group detail** | Copies side by side, 2 to 4 columns, wider ones scroll | One copy at a time, a pager (swipe, dots, "1 of 3"), the facts under it; *Keep this one* is a fixed button |
| **Batch** | Tick groups, or *Select all suggested*; the bar "Keep suggested in 24 groups, move 31 copies to the trash bin" | The same bar, full width |
| **Confirm, progress** | A dialog; then the job strip bottom right (ADR 0093) | A bottom sheet; the job strip above the thumb zone |

The mockup follows `docs/dev/ux/feedback-concept.md` (levels F2/F3, counts, *Stop*, status
region, the words), uses Nextcloud's colour variables, 44 px targets and never colour alone
(icon and word for tier, keeper and remove). It is **not** a place to cull: it never changes a
flag by itself, except the merge named above. A glossary entry, *duplicate group*, *keeper* and
*Duplicates*, is part of the build (the glossary's *Series* word is not reused; a *series* is a
burst, a *group* is copies).

## Build slices (after the approval)

| Slice | Content | Model |
|---|---|---|
| X1 | The ADR (tables, thresholds, bands), `honeycomb_content_hashes`, `HashLibraryFiles` job, the server visual hash | opus |
| X2 | Grouping service, gates, keeper rules, the listing endpoint | opus |
| X3 | Page, list, run status (F3), tier tabs | sonnet |
| X4 | Group detail, override, *Not duplicates*, desktop and phone | sonnet |
| X5 | Merge, the confirmation, the trash job, report and *Restore*, `protect_originals`, server re-check | opus |
| X6 | Batch *Keep suggested*, *Select all suggested*, folder priority setting, user docs, e2e journey | sonnet |

## Decisions (self)

Each is recorded with the `fanin_decide` log; the owner reviews them with the approval.

| # | Question | Answer (recommended) | Why |
|---|---|---|---|
| 1 | Which tiers ship first? | *Exact* and *Same image*; near-duplicates stay with *Series* | The first two are copies and safe to clean up; a burst frame is a culling decision |
| 2 | Where is the visual hash computed for all photos? | On the server, from `IPreview`, into the existing table | The browser run needs an open tab for tens of thousands of photos; the server has the previews and a job framework |
| 3 | Is a content hash taken for every file? | No, only for files with a colliding size | It avoids reading terabytes; tier 1 loses nothing, since equal bytes mean equal size |
| 4 | Hash distance for *Same image*? | At most 6 of 64, gated by equal capture time, camera and aspect | Shortlist by hash, decide by metadata; ADR 0024's 10 is too loose to delete on |
| 5 | A copy without capture time? | At most 2 bits, marked *Check this one*, never in a batch | A messenger copy is the common case and the most error-prone |
| 6 | Folder priority first or last in the keeper order? | First, when configured | The user stated it; the heuristics are guesses |
| 7 | A reject and a pick in one group? | No auto merge: *Needs a decision* | Guessing could trash a wanted photo |
| 8 | Merge tags and rating, or only keep the keeper's? | Merge (union, highest) into the keeper's sidecar | Removing a copy must not lose work, and a union cannot hurt |
| 9 | Are groups stored? | No; computed from the hash tables, only dismissals are stored | Stored groups go stale on every move or delete |
| 10 | Scope of the first run? | All own library roots, optionally one folder subtree | A subtree run is the cheap trial for a new user |
| 11 | digiKam versions? | Never offered for removal (*Version, kept*) | They are deliberate edits; property names unverified, to check before the spec |
| 12 | Does a batch run on everything? | Only on groups with a clear suggestion and no *Check this one*, *Needs a decision* or no-trash copy | A batch must never contain a guess |
| 13 | Is the cleanup a server job or a client job? | Client job queue of ADR 0093 | One trash queue, one strip, one resume mechanism; trashing is lock-bound per user anyway |
| 14 | Immich assets? | Out of scope | Immich has its own duplicates; honeycomb reaches the assets only through its API |
| 15 | Directory for the mockup | `docs/dev/mockup/duplicates.html` | The repository's folder is `mockup/`, singular, not `mockups/` as the task text said |

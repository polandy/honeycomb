<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Move Immich photos into Nextcloud, renamed (concept)

Status: **approved by the owner 2026-12-13** (honeycomb-378, reworked after the owner's review:
the photos are removed from Immich at the end), including the *Decisions* below. The owner
confirmed each explicitly: the four-step flow with a separately confirmed removal into Immich's
trash; *By month and event* as the default with *Keep the event in one folder* on; collisions
skip-identical, *Add suffix* or *Skip*, no *Replace*; rejects left out by default; live photos
move with their video; RAW+JPEG pairs move whole. Phase 1 (copy and verify) is built as
[IMMICH-008](../specs/immich/IMMICH-008-move-to-nextcloud.md) and
[ADR 0102](../adr/0102-immich-copy-endpoint-and-part-verify.md); the removal, phase 2, as
[IMMICH-009](../specs/immich/IMMICH-009-remove-from-immich.md) and
[ADR 0103](../adr/0103-immich-copy-record-and-removal.md).
Interactive mockup: [`docs/dev/mockup/immich-to-nextcloud/index.html`](../mockup/immich-to-nextcloud/index.html),
open it in a browser: it plays the whole flow (select, destination, new names, copy, run, remove
from Immich, end) at phone width in dark and desktop width in light, with the copy ending *done*,
*partial* or *stopped*. `?w=phone&step=names&end=partial` opens a given state.

## Problem

The family phones back up into Immich's upload library (ADR 0041). The photos worth keeping
belong in the Nextcloud library, renamed and filed like every other photo there, with their
decisions, and then **leave Immich**, so the library holds them once and Immich does not show
them twice (it reads the Nextcloud library as an external library). Today that means
downloading from Immich, renaming by hand, uploading and deleting in Immich: slow, error prone,
the pick, rating and colour label made in honeycomb are lost, and nothing checks that the copy
is whole before the original goes.

## Two phases, one rule

A move to Nextcloud has two phases, and the second never starts before the first is proven:

1. **Copy and verify.** Each picture is copied into Nextcloud and checked against Immich's size
   and checksum before it gets its name. Nothing in Immich changes.
2. **Remove from Immich.** Only the pictures whose copy is verified, rechecked right before,
   go to **Immich's trash**, after a separate confirmation that names the count. Restorable
   there for 30 days; `force` is never sent (ADR 0041).

The user can stop after phase 1 (*Keep in Immich*): then the result is a copy, and the removal
stays available later for exactly those photos.

## The usual pattern

What the library and honeycomb already use:

| Where | Pattern | Example |
|---|---|---|
| The owner's library | `Photos/<year>/<MM_Month>/<event>/` | `Photos/2026/07_Juli/Summer-trip/` |
| Name templates (`05-name-templates.md`) | `{date:%m}_{date:%B}` gives the month folder in the user's language | `01_Januar` |
| Move default (ADR 0064) | file name `{date:%Y%m%d}-{date:%H%M%S}_{job}_{number}.{ext}` | `20261109-143205_Zoo_1234.RAF` |

**Proposed preset *By month and event*,** the default of the move to Nextcloud, target folder `/Photos`:

```text
{date:%Y}/{date:%m}_{date:%B}/{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number:4}.{ext}
```

`PXL_20260731_101500123.jpg` taken 2026-07-31 10:15:00 in the album *Summer trip* becomes
`Photos/2026/07_Juli/Summer-trip/20260731-101500_Summer-trip_0123.jpg`.

- **Same template language** as move: every preset and a custom template work here; the preset is
  added to the move's list too. The move to Nextcloud remembers its own last template and target folder.
- **`{job}` is the event.** Started from an Immich album, the album name is the prefill
  (sanitised: `Summer trip` gives `Summer-trip`). Without an album the field is empty and *Next*
  says why it waits ("Name the event, e.g. Zoo"), as long as the template uses `{job}`.
- **`{number:4}`** keeps a camera's counter whole (`DSCF1234` gives `1234`) and trims a phone's
  millisecond stamp (`PXL_…_101500123` gives `0123`); the full original stays findable through
  the time in the name.
- **Values from Immich:** capture time from `exifInfo.dateTimeOriginal` in the photo's own local
  time (`localDateTime`), else the file's creation time in the user's time zone; `{camera}` and
  `{make}` from `exifInfo.model` and `.make`; `{name}` from `originalFileName`. Sanitising and
  fallbacks are those of the name templates.
- **One event, one folder.** A switch *Keep the event in one folder*, on by default, renders the
  folder part of the template from the earliest capture time of the copy, the file name from each
  photo's own. A trip from 31 July to 2 August lands in `07_Juli/Summer-trip/` instead of being
  split across two month folders. Off renders every part per photo, as move does.

## What is copied for a picture

| In Immich | In Nextcloud |
|---|---|
| A photo asset | one file, the original bytes (`GET /assets/{id}/original`), never a preview |
| RAW and JPEG of the same shot (an Immich stack, or the same base name, capture second and device) | one pair: both members, one set of values, the time read from the RAW first. Selecting one member adds the other, and the dialog says so |
| A live photo (iPhone: still plus a hidden motion video, `livePhotoVideoId`) | the still and the motion video under the same base name (`…_4402.HEIC`, `…_4402.MOV`), as Nextcloud and the phone pair them. Switch *Include the motion part*, on |
| A motion photo with the video inside the JPEG (Pixel) | one file; nothing to add |
| A video asset | one file, renamed by the same template |
| A stack of edits | only the chosen asset, as everywhere in the Immich source (ADR 0041) |
| Immich's own XMP sidecar | not copied: the API offers no download of it |
| honeycomb's decision for the asset (flag, rating, colour label, *Keep RAW*) | carried over: rating and colour label into a new sidecar written as digiKam names and fills it (`06-xmp-interop.md`), flag and *Keep RAW* into the flag row of the new file. The decision of the asset in Immich stays as it is |
| Immich favourite, description | favourite becomes *picked* only when the connection maps picks to favourites (`picksAsFavorites`); the description goes into `dc:description` |

**Rejected photos are left out** by default; the dialog counts them and a switch takes them in.

## Flow

The flow is the move dialog's (MOVE-004): three steps and a run in the job strip (ADR 0093,
DELETE-005 *Background run*), then the removal step in the job panel. The mockup plays it.

It is built from the parts of the design concept (`docs/dev/design-concept.md`, ADR 0100):
`ModalPanel` of size `full` on a phone, a segment for the pattern and the summary view,
`NcCheckboxRadioSwitch` for the switches, `JobStrip` and `JobPanel` for the run, and the red
`ConfirmDialog` with the focus on *Cancel* for the removal (§5.6, *Moves files to the trash bin*).

1. **Select** in the Immich source. Three entry points, one dialog:
   - the grid's selection (*Move to Nextcloud…* in the selection bar),
   - one photo in the loupe (its menu),
   - an album (*Move album to Nextcloud…* on the album row in *Folders*, IMMICH-005); the album
     name fills the event.
2. **Destination.** Target folder (`/Photos`, *Change* opens the Nextcloud folder picker), the
   event, the pattern (presets in a segment, *Custom* shows the template field with its column
   errors), the switches, and a live preview: *The photos will land in* with each target
   subfolder and its count. Notes say what was added (partners of pairs) and left out (rejects).
3. **New names.** The move summary: grouped by target subfolder, one row per picture with its
   preview, the original names and the new name, and its files below (`RAF`, `JPG`, `xmp`, `MOV`).
   Views *All*, *Conflicts*, *Skipped*. A name can be edited in place (the part before the
   extension; allowed characters only, checked as typed; a pair renames as one). States per row:
   - *New*: nothing there.
   - *Same name in this copy*: the later one gets `-2` (as move).
   - *Conflict*: a different file has that path. **Add suffix** (default) or **Skip**. There is no
     *Replace*: a copy never overwrites. A skipped picture is not copied and so never removed.
   - *Already in Nextcloud*: a file of the same size and SHA-1 is at that path; not copied again,
     but counts as verified, so it can leave Immich.
   - *Copied before*: honeycomb's copy record names a verified file of this asset elsewhere; not
     copied again, counts as verified; **Copy again** takes it in (with a suffix where needed).
4. **Copy.** The confirm step, one sentence per fact: how many photos and files, the size, the
   free space of the target (quota), the decisions carried over, and **Then** with what follows:
   "When the copy is verified, you can remove these photos from Immich. You confirm that
   separately." The button says what happens now: *Copy 7 photos to Nextcloud*.
5. **Run.** The dialog closes; the job strip shows *Copying 3 of 7 photos to Nextcloud…* with
   the size and time left; its panel lists each photo (waiting, copying with its bytes, checking,
   ✓ verified, failed with the reason), *Stop* and *Hide*. Tiles in flight carry a *Copying*
   pill; a verified tile carries *In Nextcloud*.
6. **Remove from Immich.** When the copy ends, the strip says *Copied 7 photos · ready to remove
   from Immich* and the panel's primary action is **Remove 8 from Immich…** (the count of every
   verified picture of this move, those already in Nextcloud included), next to **Keep in
   Immich**. It opens a `ConfirmDialog`: title *Remove 8 photos from Immich?*, the facts (only
   photos whose copy in Nextcloud is verified; they go to Immich's trash, restorable for 30 days;
   pairs and live photos go whole; photos in a shared album disappear for its other members too,
   named with the album), focus on *Cancel*, the red confirm *Remove 8 from Immich*. The removal
   runs in the same strip: *Removing 3 of 8 photos from Immich…*.
7. **End**, in one of the four states of the feedback concept, for the whole move:
   - *done*: "Moved 8 photos to Nextcloud · 171 MB · removed from Immich" with **Open folder**
     and **Restore in Immich** (IMMICH-004.33),
   - *partial*: "Moved 5 photos to Nextcloud · 2 failed" with each failed photo, its reason and
     "Stays in Immich"; **Try again** copies exactly those, and the removal step offers only the
     verified ones,
   - *stopped*: "Stopped: copied 3 of 7 photos to Nextcloud"; **Copy the rest**, and the removal
     step for the verified ones,
   - *failed*: "Could not copy the photos. Nothing was copied, nothing left Immich. Try again."
   - *Keep in Immich* ends as a copy: "Copied 7 photos to Nextcloud · kept in Immich"; the job row
     stays until dismissed and keeps **Remove from Immich…**.
8. **Later.** A tile with *In Nextcloud* (a verified copy record) can be selected in the Immich
   source at any time and removed with *Remove from Immich…*, through the same confirmation and
   the same recheck. Assets without a verified record are never offered.

## Safety

- **Nothing leaves Immich before its copy is verified.** The removal is a separate,
  confirmed step and acts only on pictures with a verified copy record. Right before the trash
  request, PHP rechecks per picture that the Nextcloud file of the record still exists with the
  recorded size and SHA-1 (the stored checksum, recomputed when the file changed since); a
  picture that fails the recheck stays in Immich and is reported ("The copy in Nextcloud changed;
  kept in Immich").
- **Never deleted permanently, never overwritten.** The removal is Immich's trash only
  (`DELETE /assets` with `force:false`, restorable 30 days); the server refuses a body with
  `force:true`. In Nextcloud the copy only creates files: an existing path is a conflict (suffix or
  skip), there is no *Replace*.
- **A pair, a live photo, leave whole.** Both assets of a pair go to the trash in one request;
  a live photo is one asset and takes its motion video with it. A pair whose copy is not verified
  for both members keeps both in Immich. A stack: only the chosen asset was copied, so only it is
  removed; the others stay in the stack.
- **No unverified file under a real name.** PHP streams the original from Immich into a hidden
  `.<name>.part` in the target subfolder through `OCP\Files`, computes size and SHA-1 while
  streaming, compares both with Immich's `checksum` and file size, and only then renames the file
  to its final name. A mismatch moves the `.part` to the Nextcloud trash bin (it is honeycomb's
  own write, never a user file) and reports *checksum differs*. A path that appeared during the
  copy gets the next free suffix, and the report names it. Members and the sidecar of a pair are
  written as `.part` first and renamed together; a pair whose second member fails leaves no member
  behind.
- **Idempotent re-run.** honeycomb keeps a copy record per (connection, asset id): the new file id,
  the path, the size and the checksum, and whether it was removed from Immich. A re-run, a *Try
  again* or a resume skips every asset with a verified record and every asset whose identical file
  is already at the target path. Moving the same album twice copies nothing the second time and
  offers the removal for what is still in Immich.
- **Partial failure and resume.** Both phases are jobs of `useJobs()` with a persisted queue, as
  the trash run: work done stays done, *Stop* lets the file in flight finish, a reload pauses and
  the next open offers *Resume* with the saved position. A reload between the phases keeps the job
  row with *Remove from Immich…*. Reasons named per photo: Immich did not answer, the asset is
  gone from Immich (trashed meanwhile), checksum differs, no space left, no permission on the
  target folder, the name became invalid, the copy changed before the removal.
- **Permissions.** The target folder must allow creating files (a share without *create* is
  refused in the folder picker with the reason). The key needs `asset.read` and `asset.download`
  for the copy and `asset.delete` for the removal. Without `asset.download` the action is
  disabled with "Your API key lacks `asset.download`"; without `asset.delete` the copy works and
  the removal step says "Your API key lacks `asset.delete`; the photos stay in Immich"
  (IMMICH-004.12, .30).
- **Large selections.** No upper limit. The summary is a virtual list grouped by folder; over
  500 photos the dialog shows counts per folder first and the rows on demand. The copy step
  checks the quota against the total size and refuses with both numbers when it does not fit.
- **Immich API and limits.** Metadata in blocks of 100 (`POST /search/metadata` with ids, as
  IMMICH-004.5), one original per request, at most 2 downloads at a time; the removal in blocks of
  100 ids, as the write to Immich. A request without an answer says "No answer in time: the photo
  may have been copied" and the record decides on the next try. The browser never talks to
  Immich; the key stays on the server (ADR 0041).

## Words

New UI word for the glossary on approval: **move to Nextcloud**: copying whole Immich pictures
(all assets of a pair, the motion part, a new sidecar) into a Nextcloud target folder, renamed by
the name template, verifying each copy, and then, after a separate confirmation, removing the
verified ones from Immich into Immich's trash. Each step names what it does now: *Copy 7 photos
to Nextcloud* · *Copying 3 of 7 photos to Nextcloud…* · *Remove 8 from Immich…* · *Removing 3 of
8 photos from Immich…* · *Moved 8 photos to Nextcloud · removed from Immich* · *Copied 7 photos
to Nextcloud · kept in Immich*. *Remove from Immich* always means Immich's trash; the UI never
says "delete" for it. The unit is *photos*; files appear in the file report only.

## Decisions (by recommendation)

| # | Question | Decision | Why |
|---|---|---|---|
| 1 | Name of the action | *Move to Nextcloud*, in two phases: copy and verify, then remove from Immich | The photos leave Immich, which is what *move* means; each button still says its own step |
| 2 | When does a photo leave Immich? | Only after its copy is verified, rechecked right before, and after a separate confirmation in the job panel | The owner's rule: nothing removed before the Nextcloud copy is verified |
| 3 | What does removal do in Immich? | Immich's trash, restorable 30 days; never `force` | ADR 0041: nothing deleted permanently; *Restore in Immich* stays possible |
| 4 | Can the user stop after the copy? | Yes, *Keep in Immich*; the removal stays offered on the job row and on the *In Nextcloud* tiles | A copy alone is a valid end; removal can follow later, with the same checks |
| 5 | Archive in Immich | Dropped from this flow | The goal is removal; archive kept both copies and hid the duplicate only |
| 6 | Default pattern | Preset *By month and event* into `/Photos` | The owner's library structure, in the existing template language |
| 7 | Event across a month boundary | One folder, by the earliest photo (switch, on) | One event is one folder in the library |
| 8 | Phone numbers in the name | `{number:4}` | Camera counters stay whole, phone stamps stay short |
| 9 | Collisions | Identical file not copied and counted verified, else suffix (default) or skip; no *Replace* | Never overwrite; a re-run is a no-op and can still remove |
| 10 | RAW and JPEG | Paired by stack or base name, second and device; one member adds the other; both leave together | Rule 2: a pair belongs together |
| 11 | Live photos | Still and motion video under one base name, switch on | Keeps the live photo whole where Nextcloud and phones expect it |
| 12 | Sidecars | A new digiKam-first sidecar from honeycomb's decision; Immich's sidecar not copied | The API offers no sidecar; honeycomb's decision is the truth for an asset (ADR 0041) |
| 13 | Rejects in a selection | Left out by default, switch to take them in | Copying a reject into the library is almost never wanted |
| 14 | Verify | Size and SHA-1 against Immich's checksum, while streaming, before the final rename | No second read, and no bad file ever under a real name |
| 15 | Where it runs | Client-driven jobs in the job strip, one asset per request, resumable | The job model the owner approved for the trash run (ADR 0093); live progress per photo |
| 16 | Videos | Moved like a single, same template | A selection may hold them; leaving them silently out would surprise |
| 17 | Limits | No cap; 2 parallel downloads; metadata and removal in blocks of 100 | Large albums must work; Immich and PHP stay unstretched |

## Open for the owner

1. The two-phase flow and the pattern as proposed (recommended).
2. Whether the removal should be preselected in the copy step, so the panel removes right after
   the verify without a second confirmation (recommended: no; the separate confirmation is the
   point where the user sees which photos are verified and which stay).
3. Whether photos in a shared Immich album may be removed at all (recommended: yes, named in the
   confirmation, as IMMICH-004.8 does for the write to Immich).

## Step 2

Implementation is separate tasks after approval: an ADR for the copy record table and the
`asset.download` scope (rule 6), a spec `IMMICH-008`, the template preset and the event switch in
the TypeScript renderer, the PHP copy endpoint with the verify, the removal with its recheck, and
the dialog and jobs. Each with real-render e2e on phone and desktop against the Immich stub, no
sleeps.

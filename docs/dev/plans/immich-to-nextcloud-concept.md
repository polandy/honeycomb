<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Copy Immich photos into Nextcloud, renamed (concept)

Status: **proposal, awaiting owner approval** (honeycomb-378, 2026-12-13). Nothing is built.
Interactive mockup: [`docs/dev/mockup/immich-to-nextcloud/index.html`](../mockup/immich-to-nextcloud/index.html),
open it in a browser: it plays the whole flow (select, destination, new names, confirm, run, end)
at phone width in dark and desktop width in light, with the end *done*, *partial* or *stopped*.
`?w=phone&step=names&end=partial` opens a given state.

## Problem

The family phones back up into Immich's upload library (ADR 0041). The photos worth keeping
belong in the Nextcloud library, renamed and filed like every other photo there, with their
decisions. Today that means downloading from Immich, renaming by hand and uploading: slow, error
prone, and the pick, rating and colour label made in honeycomb are lost on the way.

## The usual pattern

What the library and honeycomb already use:

| Where | Pattern | Example |
|---|---|---|
| The owner's library | `Photos/<year>/<MM_Month>/<event>/` | `Photos/2026/07_Juli/Summer-trip/` |
| Name templates (`05-name-templates.md`) | `{date:%m}_{date:%B}` gives the month folder in the user's language | `01_Januar` |
| Move default (ADR 0064) | file name `{date:%Y%m%d}-{date:%H%M%S}_{job}_{number}.{ext}` | `20261109-143205_Zoo_1234.RAF` |

**Proposed preset *By month and event*,** the default of the copy, target folder `/Photos`:

```text
{date:%Y}/{date:%m}_{date:%B}/{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number:4}.{ext}
```

`PXL_20260731_101500123.jpg` taken 2026-07-31 10:15:00 in the album *Summer trip* becomes
`Photos/2026/07_Juli/Summer-trip/20260731-101500_Summer-trip_0123.jpg`.

- **Same template language** as move: every preset and a custom template work here; the preset is
  added to the move's list too. The copy remembers its own last template and target folder.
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

The flow is the move dialog's (MOVE-004): three steps, then a run in the job strip (ADR 0093,
DELETE-005 *Background run*). The mockup plays it.

It is built from the parts of the design concept (`docs/dev/design-concept.md`, ADR 0100):
`ModalPanel` of size `full` on a phone, a segment for the pattern, the summary view and *Keep* or
*Archive*, `NcCheckboxRadioSwitch` for the switches, `JobStrip` and `JobPanel` for the run, and
the red `ConfirmDialog` with the focus on *Cancel* for the Immich trash (§5.6).

1. **Select** in the Immich source. Three entry points, one dialog:
   - the grid's selection (*Copy to Nextcloud…* in the selection bar),
   - one photo in the loupe (its menu),
   - an album (*Copy album to Nextcloud…* on the album row in *Folders*, IMMICH-005); the album
     name fills the event.
2. **Destination.** Target folder (`/Photos`, *Change* opens the Nextcloud folder picker), the
   event, the pattern (presets as chips, *Custom* shows the template field with its column
   errors), the two switches, and a live preview: *The photos will land in* with each target
   subfolder and its count. Notes say what was added (partners of pairs) and left out (rejects).
3. **New names.** The move summary: grouped by target subfolder, one row per picture with its
   preview, the original names and the new name, and its files below (`RAF`, `JPG`, `xmp`, `MOV`).
   Filters *All*, *Conflicts*, *Skipped*. A name can be edited in place (the part before the
   extension; allowed characters only, checked as typed; a pair renames as one). States per row:
   - *New*: nothing there.
   - *Same name in this copy*: the later one gets `-2` (as move).
   - *Conflict*: a different file has that path. **Add suffix** (default) or **Skip**. There is no
     *Replace*: a copy never overwrites.
   - *Already in Nextcloud*: a file of the same size and SHA-1 is at that path; skipped, nothing
     to choose.
   - *Copied before*: honeycomb's copy record names a file of this asset elsewhere; skipped by
     default, **Copy again** takes it in (with a suffix where needed).
4. **Confirm.** One sentence per fact: how many photos and files, the size, the free space of the
   target (quota), the decisions carried over, and **Afterwards in Immich**: *Keep* (default) or
   *Archive* (hidden from Immich's timeline, still there; needs `asset.update`). The button says
   the count: *Copy 9 photos*.
5. **Run.** The dialog closes; the job strip shows *Copying to Nextcloud · 3 of 9* with the
   current file and the time left; its panel lists each photo (waiting, copying with its bytes,
   checking, ✓ copied, failed with the reason), *Stop* and *Hide*. Tiles in flight carry a
   *Copying* pill; a copied tile carries *In Nextcloud*.
6. **End** in one of the four states of the feedback concept, in the strip and its panel:
   - *done*: "Copied 9 photos to Nextcloud · 412 MB" with **Open folder**,
   - *partial*: "Copied 7 photos to Nextcloud · 1 failed · 1 not sent", each failed photo with its
     reason, **Try again** for exactly those,
   - *stopped*: "Stopped: copied 4 of 9 photos to Nextcloud", **Copy the rest**,
   - *failed*: "Could not copy the photos. Nothing was copied. Try again."
   The end view also offers, for the verified copies only, **Archive in Immich** and **Move to
   Immich trash…**. The trash is a later, explicit step with its own confirmation that names the
   count and says the photos stay restorable in Immich's trash for 30 days; `force` is never sent
   (ADR 0041).

## Safety

- **Never delete or overwrite.** The copy only creates files. An existing path is a conflict
  (suffix or skip); there is no *Replace*. Immich is untouched unless the user picks *Archive*,
  or later the Immich trash.
- **No unverified file under a real name.** PHP streams the original from Immich into a hidden
  `.<name>.part` in the target subfolder through `OCP\Files`, computes size and SHA-1 while
  streaming, compares both with Immich's `checksum` and file size, and only then renames the file
  to its final name. A mismatch moves the `.part` to the Nextcloud trash bin (it is honeycomb's
  own write, never a user file) and reports *checksum differs*. A path that appeared during the
  copy gets the next free suffix, and the report names it.
- **A pair is all or nothing.** Members and the sidecar are written as `.part` first and renamed
  together; a pair whose second member fails leaves no member behind (the first `.part` goes to
  the trash bin) and fails as one picture.
- **Idempotent re-run.** honeycomb keeps a copy record per (connection, asset id): the new file id,
  the path and the checksum. A re-run, a *Try again* or a resume after a reload skips every asset
  with a record whose file still has that checksum, and an asset whose identical file is already
  at the target path. Copying the same album twice copies nothing the second time.
- **Partial failure and resume.** The run is a job of `useJobs()` with a persisted queue, as the
  trash run: work done stays done, *Stop* lets the file in flight finish, a reload pauses and the
  next open offers *Resume* with the saved position. Reasons named per photo: Immich did not
  answer, the asset is gone from Immich (trashed meanwhile), checksum differs, no space left, no
  permission on the target folder, the name became invalid.
- **Permissions.** The target folder must allow creating files (a share without *create* is
  refused in the folder picker with the reason). The key needs `asset.read` and `asset.download`;
  without `asset.download` the action is shown disabled with "Your API key lacks
  `asset.download`" (IMMICH-004.30 style). *Archive* needs `asset.update`, the Immich trash
  `asset.delete`; a missing scope disables just that choice.
- **Large selections.** No upper limit. The summary is a virtual list grouped by folder; over
  500 photos the dialog shows counts per folder first and the rows on demand. The confirm step
  checks the quota against the total size and refuses with both numbers when it does not fit.
- **Immich API and limits.** Metadata in blocks of 100 (`POST /search/metadata` with ids, as
  IMMICH-004.5), one original per request, at most 2 downloads at a time, so neither Immich nor
  PHP's request time is stretched. A request without an answer says "No answer in time: the photo
  may have been copied" and the record decides on the next try. The browser never talks to
  Immich; the key stays on the server (ADR 0041).

## Words

New UI word for the glossary on approval: **copy to Nextcloud**: copying whole Immich pictures
(all assets of a pair, the motion part, a new sidecar) into a Nextcloud target folder, renamed by
the name template; the assets stay in Immich. Not *move*, whose files leave the source, and not
*import*. The unit in the UI is *photos*; files appear in the file report only. Patterns:
*Copy 9 photos* · *Copying 3 of 9 photos to Nextcloud…* · *Copied 9 photos to Nextcloud ·
412 MB* · *Stopped: copied 4 of 9 photos to Nextcloud*.

## Decisions (by recommendation)

| # | Question | Decision | Why |
|---|---|---|---|
| 1 | Copy or move? | Copy; Immich keeps the asset by default | The owner's default; Immich stays the phones' backup |
| 2 | What then in Immich? | *Keep* (default) or *Archive* in the dialog; the Immich trash only from the end view, for verified copies, with its own confirmation | Nothing leaves Immich unless asked twice and only after a verified copy |
| 3 | Default pattern | Preset *By month and event* into `/Photos` | The owner's library structure, in the existing template language |
| 4 | Event across a month boundary | One folder, by the earliest photo (switch, on) | One event is one folder in the library |
| 5 | Phone numbers in the name | `{number:4}` | Camera counters stay whole, phone stamps stay short |
| 6 | Collisions | Identical file skipped, else suffix (default) or skip; no *Replace* | Never overwrite; a re-run is a no-op |
| 7 | RAW and JPEG | Paired by stack or base name, second and device; one member adds the other | Rule 2: a pair belongs together |
| 8 | Live photos | Still and motion video under one base name, switch on | Keeps the live photo whole where Nextcloud and phones expect it |
| 9 | Sidecars | A new digiKam-first sidecar from honeycomb's decision; Immich's sidecar not copied | The API offers no sidecar; honeycomb's decision is the truth for an asset (ADR 0041) |
| 10 | Rejects in a selection | Left out by default, switch to take them in | Copying a reject into the library is almost never wanted |
| 11 | Verify | Size and SHA-1 against Immich's checksum, while streaming, before the final rename | No second read, and no bad file ever under a real name |
| 12 | Where it runs | A client-driven job in the job strip, one asset per request, resumable | The job model the owner approved for the trash run (ADR 0093); live progress per photo |
| 13 | Videos | Copied like a single, same template | A selection may hold them; leaving them silently out would surprise |
| 14 | Limits | No cap; 2 parallel downloads; metadata in blocks of 100 | Large albums must work; Immich and PHP stay unstretched |

## Open for the owner

1. The flow and the pattern as proposed (recommended).
2. Whether *Archive* should be the default instead of *Keep*: Immich reads the Nextcloud library
   as an external library, so after its next scan a kept photo shows twice in Immich's timeline
   (recommended: keep, as asked; the end view offers *Archive* in one tap).
3. Whether the Immich trash belongs in this feature at all (recommended: yes, only from the end
   view as above).

## Step 2

Implementation is separate tasks after approval: an ADR for the copy record table and the
`asset.download` scope (rule 6), a spec `IMMICH-008`, the template preset and the event switch in
the TypeScript renderer, the PHP copy endpoint, and the dialog and job. Each with real-render e2e
on phone and desktop against the Immich stub, no sleeps.

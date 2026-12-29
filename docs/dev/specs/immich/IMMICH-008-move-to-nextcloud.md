# IMMICH-008 – Move to Nextcloud, phase 1: copy and verify

- Status: implemented
- Area: immich
- Origin: concept [`immich-to-nextcloud-concept.md`](../../plans/immich-to-nextcloud-concept.md),
  approved by the owner 2026-12-13; [mockup](../../mockup/immich-to-nextcloud/index.html); ADR 0102
- Depends on: IMMICH-002, IMMICH-003, IMMICH-004, MOVE-001, APP-005

## Purpose

*Move to Nextcloud* copies selected Immich photos into a Nextcloud target folder, renamed by the
name template, and verifies every copy against Immich before it gets its name. Phase 1 ends with
the verified copy; nothing in Immich changes. The removal from Immich is phase 2,
[IMMICH-009](IMMICH-009-remove-from-immich.md).

## Behaviour

- **Flow:** select → *Move to Nextcloud…* → 1 · Destination → 2 · New names → 3 · Copy (confirm)
  → the run in the job strip and its panel. The dialog fills the screen on a phone. A fourth step,
  *Remove from Immich*, is listed as what follows the verify (IMMICH-009).
- **Pictures:** a RAW and a rendered asset of the selection with one base name (any case), capture
  second and camera model are one pair, the RAW first; videos never pair. A live photo takes its
  motion part along while *Include the motion part of live photos* is on (default). Rejected
  photos are left out while *Include rejected photos* is off (default) and counted in a note.
- **Names:** the template language of MOVE-001 with the event as `{job}` and the month names in
  the user's language. Presets: *By month and event* (default,
  `{date:%Y}/{date:%m}_{date:%B}/{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number:4}.{ext}`),
  *By day*, *Keep the names* and *Custom*. *Keep the event in one folder* (default on) renders the
  folder from the event's earliest capture time and each name from the photo's own. The target
  defaults to `/Photos`; the target and pattern last used are remembered per user.
- **Collisions:** the server answers per picture *new*, *identical* (every member already there
  with Immich's size and SHA-1) or *conflict* with the next free suffix. A conflict takes *Add
  suffix* (default) or *Skip*; there is no replace. A picture whose verified copy lies at another
  path is *Copied before*, wherever that copy was moved: it is not copied, unless *Copy again*. Two
  pictures of this copy with one name take `-2`, `-3` in order (*same name in this copy*).
- **Copy:** one picture per request, at most two at a time. Each member streams into a hidden
  `.<name>.<token>.honeycomb-part`, the token random per request
  (Nextcloud refuses `.part` names) with size and SHA-1 counted, then all parts of the picture are
  renamed together. A new digiKam-first sidecar `<ext>.xmp` from honeycomb's decision goes along
  for a picture with a flag, rating or colour label; the flag and *Keep RAW* also go into the flag
  rows of the new files. The sidecar of a JPEG alone hides what the JPEG embeds (XMP-003.65), so the
  browser writes it after the copy, from the placed file; until it is there the copy is not recorded
  as verified and the photo cannot leave Immich.
- **The run:** a job of kind `immich-copy` in the job strip with a panel that lists each photo's
  state. *Stop* ends after the pictures in flight. Three failures in a row stop sending. The run is
  stored in the browser; after a reload it shows *Paused* with *Resume*. It ends *done*,
  *partial*, *stopped* or *failed* (APP-005.4), with *Try again* for the failed photos and *Copy
  the rest* for those a Stop left.

## Acceptance criteria

### IMMICH-008.1 – Entry and the selection

- **Given** a selection in the Immich grid with a rejected photo, in an open album
- **When** the user chooses *Move to Nextcloud…* in the action bar
- **Then** the dialog opens on step 1 for the photos without the reject, the note counts the
  reject as left out, the event holds the album's name, and the switch takes the reject in

### IMMICH-008.2 – Facts from Immich

- **Given** up to 100 asset ids per request
- **When** the client asks `POST …/copy/facts`
- **Then** the server answers each asset's name, size, checksum, capture time (`localDateTime`),
  camera, kind and motion part from Immich, the motion parts read along; a missing checksum is
  Immich's version error

### IMMICH-008.3 – Target and landing folders

- **Given** step 1
- **When** the user changes the target, the event or the pattern
- **Then** the list of target folders shows each folder with its photo count, and the target and
  pattern are remembered for the next copy

### IMMICH-008.4 – The default pattern

- **Given** no remembered pattern
- **When** the dialog opens
- **Then** *By month and event* is checked and names a photo
  `2026/07_July/Zoo/20260731-101500_Zoo_0123.jpg` (English)

### IMMICH-008.5 – Why Next waits

- **Given** a pattern with `{job}` and no event, or a custom pattern that does not parse
- **When** step 1 shows
- **Then** *Next* is disabled and the line beside it says *Name the event* or *Fix the pattern
  first*; the problem of a custom pattern is named under it

### IMMICH-008.6 – Keep the event in one folder

- **Given** an event from 31 July to 2 August
- **When** the switch is on, or off
- **Then** every photo lands in the July folder, each named by its own time; with it off, the
  August photos land in the August folder

### IMMICH-008.7 – Values

- **Given** a phone photo `PXL_20260731_101500123.jpg`
- **When** it is named by the default pattern
- **Then** `{number:4}` takes its last four digits (`0123`) and the event is sanitised for a file
  name

### IMMICH-008.8 – Pairs move whole

- **Given** `DSCF1234.RAF` and `DSCF1234.JPG` of one second and camera in the selection
- **When** they are planned
- **Then** they are one picture with one name, the RAW first, and the RAW's decision; two phones
  of one second or a RAW of another second stay singles

### IMMICH-008.9 – Live photos

- **Given** a live photo
- **When** it is planned with the switch on, or off
- **Then** its motion video goes along under the same name, or stays out; without it the live photo
  cannot leave Immich (IMMICH-009.21)

### IMMICH-008.10 – Collision states

- **Given** the server's answers
- **When** step 2 shows
- **Then** each row says *New*, *Same name in this copy*, *Already in Nextcloud · identical*,
  *Copied before* (IMMICH-008.32), or *Conflict* with *Add suffix* (default) and *Skip*; a skipped
  or identical picture or one copied before is not copied and there is no replace

### IMMICH-008.11 – The check

- **Given** up to 500 planned pictures with each member's size and checksum
- **When** the client asks `POST …/copy/check`, each member with its asset id
- **Then** the server answers per picture new, identical or conflict with the next free suffix and
  whether that suffix is new or identical, and whether the target takes new files; a sidecar alone
  at the name is a conflict

### IMMICH-008.12 – Copy and verify

- **Given** a picture to copy
- **When** the client sends `POST …/copy`
- **Then** each member streams from `GET /assets/{id}/original` into its hidden part, its size and
  SHA-1 match Immich's, all parts are renamed together and the answer is `verified` with the final
  names. A name too long for its part is cut there, with a hash of the whole name after it, so the
  parts of one picture stay apart

### IMMICH-008.13 – A mismatch

- **Given** an original whose size or SHA-1 differs from Immich's
- **When** it is copied
- **Then** the answer is `failed` with `size` or `checksum`, the part goes to the trash bin, the
  folders the copy created are removed when they are really empty (as MOVE-002.23) and nothing gets
  the name

### IMMICH-008.14 – A pair all or nothing

- **Given** a pair whose second member fails, or whose second rename fails
- **When** it is copied
- **Then** every part and every file already renamed goes to the trash bin

### IMMICH-008.15 – A part left over

- **Given** a hidden part of an earlier, broken copy of the name, with any token or, from an older
  version, none, and a part a running copy is writing
- **When** the picture is copied again
- **Then** the old part goes to the trash bin first, the running copy's part stays, and the copy is
  verified. A running copy holds a lock on its parts; core frees it when the request ends, and an
  hour later when the server killed it

### IMMICH-008.16 – A name taken meanwhile

- **Given** another file placed at the name while the bytes streamed
- **When** the parts would be renamed
- **Then** the picture takes the next free suffix; when the file placed there is the same
  original, the answer is `identical` and the parts go to the trash bin; a name taken between the
  renames fails the picture with `name` and the file there stays (ADR 0018)

### IMMICH-008.17 – Sidecar and flag rows

- **Given** a picked asset with *Keep RAW*, a RAW or another picture that is no JPEG alone
- **When** it is copied
- **Then** a digiKam-first sidecar with its flag and rating is placed with it, and the flag rows of
  the new files say picked and Keep RAW; an undecided asset gets neither

### IMMICH-008.18 – Identical and idempotent

- **Given** a copy that ran before
- **When** it runs again
- **Then** each picture answers `identical` and nothing is copied twice

### IMMICH-008.19 – Why a copy failed

- **Given** an asset Immich no longer holds, Immich not answering, no space or no permission
- **When** it is copied
- **Then** the row says why (`gone`, `noAnswer`, `noSpace`, `noPermission`, …) and *Stays in Immich*

### IMMICH-008.20 – Confirm

- **Given** step 2
- **When** the user goes on to step 3
- **Then** it lists photos, files and size to copy, those already there or skipped, and that the
  removal from Immich comes after the verify; *Copy N photos to Nextcloud* starts the run

### IMMICH-008.21 – The run and Stop

- **Given** a started copy
- **When** it runs and the user presses *Stop*
- **Then** the job strip and the panel count the photos, the pictures in flight finish and no
  other starts

### IMMICH-008.22 – The ends

- **Given** a run that settles
- **When** every photo is verified, identical or skipped; some failed; Stop left some; or nothing
  was copied and something failed
- **Then** it ends *done*, *partial* (*Try again*), *stopped* (*Copy the rest*) or *failed*, and
  *Open folder* opens the target in Files

### IMMICH-008.23 – Resume after a reload

- **Given** a run a reload broke off
- **When** the page opens again
- **Then** the panel shows *Paused* with the photos copied so far, and *Resume* copies the rest,
  each photo once

### IMMICH-008.24 – Nothing leaves Immich

- **Given** a verified copy
- **When** it ends
- **Then** no Immich write endpoint is called; the removal is offered as *Remove N from Immich…*
  and runs only after its own confirmation (IMMICH-009)

### IMMICH-008.25 – Request validation

- **Given** a malformed request (bad target, folder or name segment, too many members, a
  duplicate extension, a sidecar that is no XMP packet, an unknown conflict choice, bad ids)
- **When** it reaches a copy route
- **Then** the server answers `400` and touches no file

### IMMICH-008.26 – Without `asset.download`

- **Given** a key without the scope
- **When** a picture is copied
- **Then** the answer is the scope error naming `asset.download` and nothing is placed

### IMMICH-008.27 – Two copies of one name at once

- **Given** two requests that copy different pictures with the same new name into one folder, the
  second starting while the first still streams
- **When** both end
- **Then** neither touches the other's parts: each file holds the bytes of its own original, one
  picture has the name and the other the next suffix; a copy whose part is gone fails and is not
  recorded for the removal from Immich. The removal's recheck (IMMICH-009) stays as it is: the
  recorded etag is that of the file the request itself wrote and verified

### IMMICH-008.28 – The sidecar of a JPEG alone

- **Given** a JPEG alone, or the JPEG still of a live photo, with a flag, rating or colour label
- **When** it is copied
- **Then** the copy names the sidecar without its bytes, and the server places and verifies the
  file, answers its file id as `awaitsSidecar`, records it as awaiting its sidecar, which is no
  verified copy, and writes no flag row; the browser
  reads the XMP the placed file embeds and creates the sidecar `<ext>.xmp` from all of it
  (XMP-003.65), honeycomb's decision over it; where the decision has no stars, no flag or no colour
  label, the embedded one stays. A JPEG without XMP, or with a refused one, gets the decision alone
- **And** the browser asks the copy again with `sidecarWritten`: the server finds the file and its
  sidecar, answers `identical`, carries the flag into the file's row and records the copy; only then
  is the photo verified

### IMMICH-008.29 – A sidecar that is not written keeps the photo in Immich

- **Given** a placed JPEG whose sidecar is missing or no whole XMP packet, because the tab closed
  after the copy, the embedded XMP could not be read, or the write failed
- **When** the run ends, resumes or copies the photo again, also in a later run
- **Then** no verified copy is recorded and an earlier record of the asset is replaced, so the
  photo cannot be removed from Immich; the run fails it as `sidecar` with *Copied, but its sidecar
  could not be written; the next try writes it*, and *Try again*, *Resume* or a new copy writes the
  sidecar without copying the file again, also after the decision changed in Immich
- **And** the record tells a later run that the sidecar is owed, so a shared one or that of its RAW
  does not stand in for it; when the run finds the sidecar written, it carries the flag along
- **And** any later copy that finds the photo owed its sidecar asks for it, also as part of a pair,
  whose decision it then gets, or without a decision while a broken sidecar is there; without
  either, nothing is owed any more
- **And** a sidecar that is empty, zeros or a packet without its end is replaced, its bytes kept as
  a version; one that cannot be read is left and the photo waits
- **And** a second copy request that fails keeps its own reason, as the sidecar is written
- **And** when no photo was copied, one lacks its sidecar and others failed otherwise or were not
  sent, the headline is *Could not finish copying N photos. Nothing left Immich. Try again.*

### IMMICH-008.30 – A sidecar already there

- **Given** a JPEG alone already in Nextcloud, not awaiting a sidecar, with one: its own, whatever
  it holds, the shared `<base>.xmp` or that of its RAW; or one that another program creates while
  honeycomb writes its own
- **When** the photo is copied
- **Then** that sidecar and the flag row stay as they are and the copy is recorded, since a new
  sidecar would hide the values of the older one
- **And** an identical JPEG without a sidecar whose flag row holds another flag than the asset was
  decided in Nextcloud: it gets no sidecar and is recorded

### IMMICH-008.31 – Two copies at a time

- **Given** a run with several photos
- **When** it copies
- **Then** at most two copy requests are in flight. A folder this run placed nothing in yet gets
  its first photo alone, also after a photo *Copied before*, which lies elsewhere, and no other
  such folder at the same time, since a copy creates the folders it needs and removes them again
  when it fails; after a reload every photo in flight waits again

### IMMICH-008.32 – Copied before

- **Given** a picture that is not identical at its new name, and whose every member has a copy
  record with a file that still holds (found by file id, the recorded size and SHA-1), of the
  original Immich holds now
- **When** step 2 shows
- **Then** its row says *Copied before* and *At* the path the copy has now, and it is not copied
- **When** the run reaches it
- **Then** the server checks the copy again, answers `identical` with its path and records it anew,
  so the photo counts as verified and can leave Immich, also when it was removed and restored there
  since; a copy that no longer holds is copied as a new one, its decision with it. A decision made
  after the earlier copy is not carried over
- **And** a record that still awaits its sidecar (IMMICH-008.29) is no earlier copy
- **And** a check that names a malformed asset id is refused

### IMMICH-008.33 – Copy again

- **Given** a row *Copied before*
- **When** the user chooses *Copy again*
- **Then** the row shows what its new name holds (new, conflict) and the photo is copied there; the
  earlier copy stays, the record names the new one, and the next dialog says *Copied before* again

## Out of scope

The removal from Immich with its recheck, the copy record table and the *In Nextcloud* tile marker
(IMMICH-009); the embedded XMP of a HEIC or video, which honeycomb does not read (XMP-005); pairing
with unselected partners or by stack; editing a single name in step 2.

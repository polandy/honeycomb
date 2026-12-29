# IMMICH-009 – Move to Nextcloud, phase 2: remove verified photos from Immich

- Status: implemented
- Area: immich
- Origin: concept [`immich-to-nextcloud-concept.md`](../../plans/immich-to-nextcloud-concept.md),
  approved by the owner 2026-12-13; [mockup](../../mockup/immich-to-nextcloud/index.html), step
  *4 · Remove from Immich*; ADR 0103
- Depends on: IMMICH-008, IMMICH-004, APP-004, APP-005

## Purpose

After a verified copy (IMMICH-008), the user removes those photos from Immich in a separate,
confirmed step: into Immich's trash, never for good, each picture rechecked right before, a pair
whole or not at all. The removal is offered right after the copy, on the job row after *Keep in
Immich*, and later on every *In Nextcloud* tile.

## Behaviour

- **Copy record:** each copy answered `verified` or `identical` records every member: its picture,
  its Nextcloud file, size, SHA-1 and etag, and whether it is a motion part (ADR 0103). The
  picture's member count includes a live photo's motion part that was left out (IMMICH-008.9). A
  picture whose sidecar is still awaited is recorded as such, which is no verified copy
  (IMMICH-008.29).
- **Offer:** when the copy ends with verified pictures, the panel's primary action is *Remove N
  from Immich…* (N counts the verified and the identical pictures), next to *Keep in Immich*.
- **Confirm:** a red `ConfirmDialog`, the focus on *Cancel*, title *Remove N photos from Immich?*,
  the facts one per line: only photos whose copy in Nextcloud is verified; Immich's trash,
  restorable there for 30 days; pairs and live photos leave whole; a live photo copied without its
  motion part stays in Immich; each shared album by name. The confirm button is *Remove N from
  Immich*.
- **The run:** the same job and strip as the copy, *Removing X of N photos from Immich…*, in blocks
  of at most 100 asset ids that never split a picture. *Stop* ends after the block in flight; a
  reload pauses the run and *Resume* sends the rest.
- **The recheck:** right before its trash request, the server rechecks each picture: every member
  has a record, its file exists by id with the recorded size, and a changed etag recomputes the
  SHA-1. A picture that fails stays in Immich with *The copy in Nextcloud changed; kept in Immich*
  or *The copy is no longer in Nextcloud; kept in Immich*.
- **The motion part:** the recheck then asks Immich for each still. A live photo whose motion part
  has no record stays with *No verified copy is recorded for it; kept in Immich*, also when an
  earlier version wrote the record. A still Immich no longer shows stays as `gone`.
- **Restore:** while the panel shows the end, *Restore in Immich* takes the removed photos back
  (IMMICH-009.22), also while `protect_originals` is on, as it deletes nothing.
- **Never for good:** `DELETE /assets` with `force: false`, motion parts left out.
- **`protect_originals`:** while it is on, no removal shows and the server refuses it.

## Acceptance criteria

### IMMICH-009.1 – The copy records what it verified

- **Given** a picture the copy answers `verified` or `identical`, without `awaitsSidecar`
- **When** the answer is sent
- **Then** a record per member holds its picture (the first member's asset id), file id, size,
  Immich's SHA-1, etag and whether it is a motion part; a later copy of the asset replaces it, and a
  `failed` or `skipped` picture records nothing

### IMMICH-009.2 – The offer after the copy

- **Given** a copy that ended with verified or identical pictures and others skipped or failed
- **When** the panel shows its end
- **Then** its primary action is *Remove N from Immich…* where N counts only the verified and
  identical pictures, next to *Keep in Immich*

### IMMICH-009.3 – The confirmation

- **Given** *Remove N from Immich…*
- **When** the user chooses it
- **Then** a red confirmation opens with the focus on *Cancel*, titled *Remove N photos from
  Immich?*, naming Immich's trash, its 30 days, pairs and live photos leaving whole, a live photo
  copied without its motion part staying, and each shared album by name; its button says *Remove N
  from Immich*

### IMMICH-009.4 – Cancel sends nothing

- **Given** the confirmation
- **When** the user chooses *Cancel*
- **Then** it closes, no removal request is sent and the offer stays

### IMMICH-009.5 – Without `asset.delete`

- **Given** a key without `asset.delete`
- **When** the confirmation opens
- **Then** it says *Your API key lacks `asset.delete`; the photos stay in Immich* and its button is
  disabled

### IMMICH-009.6 – Keep in Immich

- **Given** the offer
- **When** the user chooses *Keep in Immich*
- **Then** the run ends as a copy, *Copied N photos to Nextcloud · kept in Immich*, and the job row
  keeps *Remove N from Immich…* until it is dismissed

### IMMICH-009.7 – Blocks of 100, pictures whole

- **Given** pictures with 250 assets to remove, pairs among them
- **When** the run sends them
- **Then** each request names at most 100 asset ids, every picture's assets in one request, and
  the strip says *Removing X of N photos from Immich…*

### IMMICH-009.8 – The recheck

- **Given** a picture whose Nextcloud file has changed since the copy (another size, or another
  etag and another SHA-1), or is gone
- **When** its removal request arrives
- **Then** it stays in Immich with the reason `changed` or `missing`, no trash request names it,
  and a file with a new etag but the recorded SHA-1 passes
- **And** a picture whose still Immich names a motion part for, without a record of that part, stays
  with `notCopied`, whichever version wrote its records; a still Immich no longer shows, in its
  trash and archive too, stays with `gone`; neither is named in a trash request

### IMMICH-009.9 – A pair leaves whole

- **Given** a pair whose one member fails the recheck or has no record, or a request naming one
  member of a recorded pair
- **When** the removal runs
- **Then** both members stay in Immich, or both go to the trash in one request

### IMMICH-009.10 – Only verified pictures

- **Given** a copy with skipped, failed and not copied pictures, and an asset without a record
- **When** the removal runs
- **Then** the client never sends the skipped, failed or not copied ones and the server answers an
  asset without a record `notCopied` without sending it to Immich

### IMMICH-009.11 – Never for good

- **Given** a removal
- **When** it reaches Immich
- **Then** each trash request is `DELETE /assets` with `force: false` and no motion part

### IMMICH-009.12 – A trash call that fails

- **Given** a block whose trash call Immich does not answer or refuses
- **When** the removal runs
- **Then** every picture of the block stays in Immich with its reason, no record is marked removed,
  the earlier blocks stay removed, and an unknown asset repeats the call per picture. When Immich
  does not answer the question for the motion parts, the pictures that passed the recheck stay too,
  with `noAnswer` or `failed`, and no trash request follows

### IMMICH-009.13 – Repeated safely

- **Given** a picture whose records are marked removed
- **When** its removal is asked again
- **Then** it answers `removed` without a call to Immich

### IMMICH-009.14 – Resume after a reload

- **Given** a removal a reload broke off
- **When** the page opens again
- **Then** the panel shows *Paused* with the photos removed so far and *Resume* sends the rest,
  each picture once

### IMMICH-009.15 – The ends

- **Given** a removal that settles
- **When** every picture left Immich; some stayed; Stop left some; or none left and some failed
- **Then** it ends *done* (*Moved N photos to Nextcloud · removed from Immich*), *partial* (each
  stayed photo with its reason and *Stays in Immich*, *Try again*), *stopped* (*Remove the rest*) or
  *failed* (*Could not remove the photos from Immich. Nothing left Immich.*)

### IMMICH-009.16 – `protect_originals`

- **Given** the admin's `protect_originals` on
- **When** a copy ends, or tiles are selected, or a removal request arrives anyway
- **Then** no removal shows and the server answers `403` `protected` without a call to Immich

### IMMICH-009.17 – The *In Nextcloud* tile

- **Given** an asset with a record not marked removed, or verified in the run of this page
- **When** the Immich grid shows it
- **Then** its tile carries the *In Nextcloud* pill

### IMMICH-009.18 – Later, from the tiles

- **Given** a selection with *In Nextcloud* tiles and others
- **When** the user chooses *Remove N from Immich…* in the action bar
- **Then** N counts the *In Nextcloud* tiles only, the same confirmation opens and its removal runs
  in the job strip with the same recheck

### IMMICH-009.19 – Request validation

- **Given** a removal or restore request with no ids, more than 100, a duplicate or a malformed id
- **When** it reaches the route
- **Then** the server answers `400` and calls Immich not at all

### IMMICH-009.20 – The records go with their owner

- **Given** a user deleted, or a connection gone past its grace
- **When** the cleanup runs
- **Then** their copy records are removed; a connection gone for less than 30 days keeps them, also
  when it has nothing but copy records (IMMICH-003.32)

### IMMICH-009.21 – A live photo copied without its motion part stays

- **Given** a live photo copied with *Include the motion part of live photos* off
- **When** its removal is asked
- **Then** it stays in Immich with the reason `notCopied`, *Not every part of it has a verified
  copy; kept in Immich.*, and no trash request names it, since Immich would trash the motion part
  too; once a later copy takes the motion part along, it leaves whole

A record written before 2026-12-26 does not count the left-out motion part; the question to Immich
of IMMICH-009.8 keeps such a live photo too.

### IMMICH-009.22 – Restore in Immich

- **Given** an ended removal with photos in Immich's trash
- **When** the user chooses *Restore in Immich* in the panel
- **Then** the run takes the removed pictures back out of the trash, whole, in blocks of at most 100
  asset ids, a live photo by its still, and their records and counts say *in Immich* again; the
  copies in Nextcloud stay. A record not marked removed answers `restored` without a call
- **And** once every photo is back, a copy run ends as *Copied N photos to Nextcloud · restored in
  Immich*, *The photos are back in Immich*, with *Remove N from Immich…* offered again; one with
  failed or uncopied photos ends as that copy did, and *Try again* there is a copy again; a removal
  from the tiles ends as *Restored N photos in Immich*

### IMMICH-009.23 – A photo that does not come back

- **Given** a restore Immich refuses, does not answer, or that names a photo no longer in its trash
- **When** it runs
- **Then** that photo stays marked removed with its reason, an unknown asset repeats the call per
  picture, and the run ends *partial* (*Restored X of N photos in Immich*) or *failed* (*Could not
  restore the photos in Immich*); after Stop or a reload it ends *stopped* (*Stopped: restored X of
  N photos in Immich*); *Restore in Immich* tries only those left
- **And** its row reads *Not restored* with the reason, and a photo no longer in Immich's trash is
  not counted as in it; *Restore in Immich* stays, as the next try looks again
- **And** when *Try again* removes a kept photo after that, the restored ones stay *Back in Immich*
  and out of its counts

## Out of scope

Restoring photos trashed in Immich itself, or after the panel is dismissed: Immich's own trash does.

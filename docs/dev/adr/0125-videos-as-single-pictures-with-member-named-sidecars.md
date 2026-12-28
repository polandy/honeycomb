<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0125 – Videos are single pictures, their sidecar is `<file name>.xmp`

- Status: accepted
- Date: 2026-12-21
- Extends: [0009](0009-listing-endpoint.md) (listing),
  [0089](0089-patch-existing-sidecars-in-place.md) (sidecars)

## Context

Family phone folders hold videos beside photos, and honeycomb listed only `image/*`. The owner wants
them in the grid and the loupe, with Pick, Reject, stars and colour labels kept in a
digiKam-compatible sidecar. Options for the sidecar name:

- **`clip.mp4.xmp`**, the full file name plus `.xmp`. This is how digiKam names the sidecar of any
  file it cannot write metadata into, and the form honeycomb already writes for photos
  (`IMG.NEF.xmp`, XMP-001).
- **`clip.xmp`**, the base name. Two files of one base name (`IMG_1.HEIC` and `IMG_1.MOV`) would
  share one sidecar.

## Decision

- A video is a **single picture**: a fixed list of video extensions (`mp4 m4v mov 3gp webm mkv avi
  mpg mpeg`, in `lib/Domain/pairing-extensions.json`, read by PHP and TypeScript) is a third role
  that never pairs. A video's pairing key is its full file name, so `IMG_1.MOV` never pairs with
  `IMG_1.HEIC` (Live and Motion photos stay out of scope). An extension the user listed as RAW or
  rendered keeps that role.
- Its sidecar is **`<file name>.xmp`** (`clip.mp4.xmp`), the existing member-named rule; a
  base-named `clip.xmp` is not a video's sidecar.
- The listing, the image route, the flag, trash, move, copy and folder-done paths treat a video as
  a listed media file. Pixel work (visual hashes, quality, exposure) never runs on a video.
- The loupe streams the file itself from Nextcloud's WebDAV route with native controls (the browser
  sends the range requests); the grid shows core's preview frame where core can render one. No new
  route, no transcoding.
- The duration is read in the browser from the file's metadata (`preload="metadata"`); Nextcloud
  stores none and the server has no ffprobe to rely on.

## Consequences

- No migration, no new table, no new dependency.
- A server without a video preview provider (ffmpeg) shows the tile without a frame, as a photo
  whose preview failed (GRID-001.41).

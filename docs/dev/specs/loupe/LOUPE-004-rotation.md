# LOUPE-004 – Rotation

- Status: implemented
- Area: loupe
- Origin: owner request 2026-12-10, `docs/dev/ux/feedback-concept.md` (Rotation), `docs/dev/06-xmp-interop.md`
- Depends on: LOUPE-001, XMP-001, XMP-003, XMP-006

## Purpose

Turns a photo a quarter to the left or right without touching its pixels or its file: the new
orientation is metadata in the picture's XMP sidecar, the way digiKam keeps it, so the photo is
turned in digiKam too. Detecting by itself that a photo needs turning is a concept only
(*Automatic detection* below).

## Behaviour

**Where.** The loupe's *More* menu has *Rotate left* and *Rotate right* on desktop and on touch,
and the keys `,` and `.` (also `<` and `>`) do the same. A source that offers rotation turns its
photos: a folder cull, also while the originals are protected; an Immich connection and the search
results do not. *Left*, *Right* and *Flip* of the crop tool write the same value the same way, with
the edit on *Done* (EDIT-005.5, EDIT-001.12).

**What is stored.** The EXIF orientation 1 to 8 as `tiff:Orientation` in every sidecar of the
picture, absolute to the stored image, so it replaces the file's own orientation tag in every
program that reads the sidecar. A sidecar the picture lacks is created, as `<member file>.xmp`
(XMP-001); one that hides a JPEG's embedded XMP starts from it, decision included (XMP-003.65).
Nothing else of an existing sidecar changes, and no decision field is written into it. The file itself
is never written, so `protect_originals` changes nothing here.

**What it composes with.** The previews are upright by the file's own orientation. honeycomb shows
the orientation of the sidecar as the turn between the two orientations: a quarter turn, a half
turn, or a mirror where the orientation mirrors. A picture without `tiff:Orientation` in any
sidecar shows as its file does.

**Which photo.** The picture the user acted on, as one: a RAW+JPEG pair turns together (its
sidecars all state the same orientation, as every decision of a pair does), a burst or series turns
only the shown photo.

**digiKam.** digiKam names the values as honeycomb does (`ORIENTATION_ROT_90` is 6, `ROT_270` is 8,
`metaengine.h`) and turns an image by writing the EXIF orientation tag of the file, or of the
sidecar when it writes sidecars (`MetadataWritingMode`). That it also writes `Xmp.tiff.Orientation`
and reads it in preference to the file's tag is **unverified**; honeycomb's sidecar value is the
standard XMP form of the same tag, which Exiv2 and ExifTool read.

## Acceptance criteria

### LOUPE-004.1 – Rotate left and right

- **Given** a photo of a folder cull in the loupe
- **When** the user chooses *Rotate left* or *Rotate right* in the *More* menu, or presses `,` or
  `.`
- **Then** its orientation turns a quarter to that side, from any of the eight orientations; four
  turns return to the start and the opposite turn undoes one; the menu entries and the keys are
  absent where the source does not rotate

### LOUPE-004.2 – The turned photo shows at once

- **Given** a picture turned, or whose sidecar states an orientation other than its file's
- **When** a tile, the loupe or the filmstrip shows it
- **Then** the image carries the CSS transform of the difference between the sidecar's orientation
  and the file's own, a quarter turn lays the loupe's image out in the swapped shape and fits it
  to the stage, and the turn shows before the write is answered

### LOUPE-004.3 – The orientation is read and written as digiKam keeps it

- **Given** a sidecar with `tiff:Orientation` as attribute or element, valid from 1 to 8
- **When** it is read, and when an orientation is written into it, a new sidecar or one digiKam
  wrote
- **Then** the cache row holds the value (null for none, for a value outside 1 to 8 and for a source
  without one); the write sets that property alone (over embedded XMP a new sidecar starts as
  XMP-003.65 says), patched in place, with the rating, flag, label, tags and every other property
  kept; a value outside 1 to 8 is refused; and all eight values read back as written; the cache's
  `orientation` column is a nullable `smallint` and a request row without it states none

### LOUPE-004.4 – The write

- **Given** a rotation
- **When** it is written
- **Then** every sidecar of the picture is written in one pass with the latest orientation, none of
  its decision fields but in a new sidecar beside embedded XMP (XMP-003.65); two quick turns write
  the second from the first; while it runs the leave guard counts it as an open write; a failed
  write takes the turn back to the orientation last written, not to an unwritten earlier turn, and
  the sidecar failure toast shows; a written turn stays shown, and the next one starts from it, also
  where the write created the sidecar

### LOUPE-004.5 – The turn survives a reload

- **Given** a photo turned in the loupe
- **When** the page is reloaded
- **Then** the loupe shows it turned, from its sidecar

## Automatic detection (concept only)

Not built. Deciding from the pixels that a photo's display orientation is wrong needs a model of
what upright looks like. The options:

| Option | Cost | Verdict |
|---|---|---|
| Missing or odd EXIF orientation only | Cheap, local; finds only files without a tag, and a wrong tag looks right | Too little: the common failure is a *correct tag on a wrongly held camera*, which it cannot see |
| Heuristics (sky at the top, faces, horizon) | Small code; unreliable on night, indoor and macro shots; every false suggestion costs a review | Not reliable enough to suggest |
| A local face or scene model (ONNX or WASM, about 10 to 100 MB) | Heavy: a model to ship and update, CPU on the server or in the browser, an ADR for the dependency | Reliable only for photos with people |

**Recommendation:** do not build it now. If wanted later: a browser-side face-orientation model,
run on the large grid tier of the photos in view, that only *suggests* (a badge and a *Review
suggested rotations* batch with one-tap apply and *Undo*), never turns silently, and never sends a
pixel off the server or the device. It needs its own ADR first (ADR 0001).

## Not in the spec

- Rotating in the grid, in the series compare and for many selected photos at once (the grid's
  tiles do show a turned photo).
- Undo of these commands through the undo history: the opposite turn undoes one. A turn saved in
  Edit is part of the edit's undo step (EDIT-005).
- Writing the orientation into the file.

## History

- 2026-12-12: added.
- 2026-12-22: a written turn stays shown when the write created the sidecar.
- 2026-12-24: Edit writes the orientation through the same path, with the crop.
- 2026-12-29: a turn that creates the sidecar takes the embedded XMP over (XMP-003.65).

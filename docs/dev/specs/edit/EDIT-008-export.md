# EDIT-008 – Export an edited copy

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Export, decisions 25 to 35), ADR 0124, mockup
  `docs/dev/mockup/minimal-edit/` (`*-export.png`, `phone-export-download.png`); tasks T24
  to T27
- Depends on: EDIT-001, EDIT-002, EDIT-004, EDIT-005, APP-005, LISTING-003, DELETE-001

## Purpose

Export writes a new JPEG with the edit applied, into a Nextcloud folder or as a download, so the
edited picture can go where honeycomb's settings are not read. The original, its sidecars and the
edit stay as they are, and no existing file is ever replaced.

## Behaviour

Export is offered in the loupe's title row and in Edit's tool rail and menu, key `Shift+S`, for
every photo Edit is offered for, with or without an edit. The dialog has one decision per row and
a default for each, so *Export* can be pressed at once:

| Row | Choices | Default |
|---|---|---|
| Save to | **Nextcloud folder** or **Download** | Nextcloud folder |
| Folder (Nextcloud only) | the folder picker (LISTING-003) | the photo's folder the first time, then the last folder used, per user (ADR 0019) |
| File name | free text, the ending `.jpg` is fixed | `<name>-edited`, or `<name>-export` for a photo without an edit |
| Size | Original, 2560 px, 1600 px on the long edge; a size larger than the photo is not offered | Original |
| Quality | Best (95), High (90), Small (80) | High |
| Remove the location from the copy | checkbox | off |

The copy is a JPEG, 8 bit, sRGB, rendered in the browser through the same pipeline as the loupe
from the largest picture honeycomb can get (the JPEG of a pair, else the original if the browser
decodes it, else Nextcloud's largest preview). A RAW picture (EDIT-010) is rendered from its proxy
for the sizes up to 2560 px, and *Original* is
replaced by *Full size*, offered where the device can develop the RAW at full resolution (EDIT-012.5
to .8). The server stores the bytes through `OCP\Files`,
create-only, through `POST /api/v1/exports` (ADR 0124). The copy is an ordinary photo afterwards:
its stem differs, so it does not pair with the RAW, and it has no edit of its own. In this spec
*copy* means the **exported copy** (glossary), never the *Copy…* action of MOVE-006.

**The name.** Checked without its fixed ending. The longest name is 250 bytes in UTF-8 with
`.jpg`, the server's limit for a name in a path (APP-004.10). Besides the ten characters of
EDIT-008.6, the control characters a new folder's name refuses (MOVE-005.15), a dot at the start
and a dot or a space at the end are refused. A taken name that ends in `-<n>` continues from
`n + 1`; every other one starts at `-2`. Where the counter would make the name too long, the name
before it is shortened by whole characters, so the counted name also stays within 250 bytes. A
number with leading zeros (`DSC-0412`) or of more than 15 digits is part of the name, not a
counter.

**The size.** Every size starts from the size of the picture the edit is rendered from, turned as
it is shown, and its crop. The device's limit is the longest edge in pixels it can render.
The sizes offered come from the picture that was loaded, so a photo of which only a preview can be
shown gives a copy no larger than that preview. Until it is loaded, the summary takes the size of a
JPEG from the listing.

**The device's limit** is measured once per page: one pixel is drawn into the far corner of a square
canvas and read back, at 16384 px, then 8192 px, then 4096 px, and the first size that gives the
pixel back is the limit. The canvas is kept in memory, as a read from the GPU would copy all of it
and stop the page, on a slow machine for seconds. WebGL's `MAX_TEXTURE_SIZE` and
`MAX_VIEWPORT_DIMS` bound it as well. Where none of the three gives the pixel back, the limit is
4096 px. A canvas whose drawing buffer the browser made smaller than asked fails instead of giving a
small or black copy.

**The render.** One pass into a canvas outside the page, freed afterwards. A copy smaller than the
photo is rendered from a picture reduced in halves first, so fine detail does not flicker into
patterns. Another size or quality drops a running render's result and renders again; the location
only rebuilds the metadata. Closing the dialog stops the load and starts no download.

**The dialog.** The action is named after its target, so for *Download* it reads *Download*. After
a failure it reads *Try again*, the dialog stays open with its choices, and nothing is downloaded.
A wrong name shows its reason under the field. The focus starts on the name, selected, and with a
finger on the dialog's heading, so the screen keyboard stays closed. `Enter` in the name exports
once the copy is ready, `Esc` closes. In *Save to* only targets that work are shown.

**From Edit.** The edit is saved first and stays open. That save shows no message with *Undo*, as
*Undo* there would change the edit under the open sliders. A failed save says so and opens no
dialog. In the loupe's title row the button's place stays free on a photo that cannot be edited, so
no other button moves while paging.

**The metadata.** The copy has one EXIF block, right after the start of the file; it replaces
EXIF and XMP the browser's encoder wrote. It is read from the original's EXIF block: of a JPEG,
of a RAW file built as TIFF, or of the JPEG embedded in a RAF. What is kept is a closed list:

- the capture, digitising and change times with their offsets and sub-seconds
- the camera's and the lens's make and model
- aperture, exposure time, ISO, exposure bias, focal length and its 35 mm value, metering mode,
  flash, white balance and exposure program
- artist and copyright
- the location, unless it is removed

Everything else is dropped, maker notes included; the copy states its own EXIF version. A block
above the 64 KB a JPEG allows loses its largest fields until it fits, the date and the camera
last. An original without EXIF, or of another format (PNG, WebP, HEIC, CR3), gives a copy whose
only EXIF field is the sRGB colour space.

An original is broken, and the export fails, when a JPEG has no end or a segment is cut, when a
RAF is cut before or inside its embedded JPEG's header, or when a directory or a kept value of
the EXIF block points outside it or back to a directory already read. A dropped field may point
anywhere, and data behind a JPEG's end is no error.

## Acceptance criteria

### EDIT-008.1 – Export is offered with its key

- **Given** a photo Edit is offered for, with or without an edit
- **When** the user taps Export in the loupe's title row or in Edit, or presses `Shift+S`
- **Then** the export dialog opens with the defaults of the table above

### EDIT-008.2 – Export inside Edit saves first

- **Given** an open edit with changes
- **When** the user opens Export
- **Then** the edit is saved before the dialog renders the copy, so the sidecar and the copy agree

### EDIT-008.3 – The summary says what will be written

- **Given** the dialog
- **When** the size or the crop gives the copy its dimensions
- **Then** the summary line reads "JPEG · W × H px" at once and adds the file size when the render
  is ready; *Export* is enabled from then on, and rendering is busy state on that line (APP-005, F1)

### EDIT-008.4 – Sizes are never enlarged

- **Given** a photo and its crop
- **When** the dialog lists the sizes
- **Then** no size larger than the cropped photo is offered, a quarter turn swaps the edges, and
  where the device's canvas limit is below the photo's size *Original* is the largest size it can
  render and the summary shows that size

### EDIT-008.5 – A taken name gets the next counter

- **Given** a folder that already holds a file of the chosen name, the original's own name
  included
- **When** the dialog shows the name and the user exports
- **Then** the dialog says "… is already there. The copy is saved as …-2.jpg." before the click, the
  copy gets the next free counter (`-2`, `-3`, `-10` after `-9`, compared case-insensitively) in a
  name of at most 250 bytes with its ending, and the existing file's bytes are unchanged

### EDIT-008.6 – A bad name disables Export

- **Given** the dialog
- **When** the name is empty, blank, longer than 250 bytes with its ending, holds one of
  `/ \ : * ? " < > |` or a control character, starts with a dot, or ends in a dot or a space
- **Then** *Export* is disabled and a line says why

### EDIT-008.7 – The server never replaces

- **Given** two exports of the same name into the same folder at the same moment
- **When** the server stores them
- **Then** it picks the free name itself and writes two files; no code path writes into an existing
  file

### EDIT-008.8 – The copy's metadata

- **Given** an original with capture date, camera, lens, exposure, location, an orientation and an
  embedded thumbnail
- **When** it is exported
- **Then** the copy keeps the capture data and the location, has orientation 1, its new pixel
  dimensions, no embedded thumbnail, an sRGB tag, and no `crs:` setting, rating or flag; with
  *Remove the location* ticked it has no location; an original without EXIF gives a valid JPEG with
  the sRGB tag only; ExifTool reads each without a warning

### EDIT-008.9 – A broken original writes nothing

- **Given** a truncated original, or one whose EXIF block points outside itself or in a loop
- **When** the copy's metadata is built
- **Then** the export fails with a typed error and nothing is written

### EDIT-008.10 – The copy looks like the screen

- **Given** an edited photo
- **When** it is downloaded at a chosen size
- **Then** the file is a JPEG of the summary's dimensions whose probe pixel matches the loupe's
  within the tolerance, and the original's bytes are unchanged

### EDIT-008.11 – Export to a folder ends with Undo

- **Given** the target *Nextcloud folder*
- **When** the export finishes
- **Then** the upload showed progress and *Stop* (APP-005, F2), the copy is in the folder with the
  reported name, and a toast says "Exported to {path}" with *Undo*, which moves only the copy to the
  trash bin

### EDIT-008.12 – Stop leaves nothing

- **Given** an upload in progress
- **When** the user taps *Stop*, or the upload fails
- **Then** the folder's listing is unchanged; no partial file is left

### EDIT-008.13 – A download has no Undo

- **Given** the target *Download*
- **When** the export finishes
- **Then** the browser downloads the file and a toast says "Download started: {name}", without
  *Undo*

### EDIT-008.14 – Failures in the user's words

- **Given** a folder that is gone or read only, a shared folder without create permission, a path
  outside the user's folder, a body that is not a JPEG, a full quota, or a file too large for the
  server
- **When** the export is stored
- **Then** each gives its own typed error and no file, and the dialog stays open with its choices
  and says what to do ("Choose another folder")

### EDIT-008.15 – The last folder is offered again

- **Given** an export into a folder
- **When** the user opens the dialog again, also after a reload
- **Then** that folder is offered

### EDIT-008.16 – Export of a selection

- **Given** a grid selection of photos
- **When** the user exports it into one folder with one set of options
- **Then** the photos are exported in order, names that clash inside the selection get counters, a
  failure is reported by name and the others continue, *Stop* ends after the current photo, and the
  end message names the folder, the number written and each failure

### EDIT-008.17 – The dialog fits a phone

- **Given** a 427 px wide viewport
- **When** the dialog opens
- **Then** it lies inside the viewport without horizontal scroll

## Out of scope

WebP and AVIF, the device's share sheet, export presets, replacing the original, server-side
rendering, and videos: a video has no edit (EDIT-004.2), so Export is not offered on one and leaves
it out of a selection.

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-21 | The source and sizes of a RAW picture's export (ADR 0126, task T00) |
| 2026-12-22 | Videos are out of scope (ADR 0125) |
| 2026-12-24 | The logic of the name, the size and the metadata (task T24): .4 to .6 without the dialog, .8, and .9 as far as no copy is built; the dialog and the server's part come with T25 and T26 |
| 2026-12-25 | The dialog with the target *Download*, the render at full size and the measured canvas limit (task T25): .1 to .4, .10, .13, .17, the dialog's part of .6 and .9; *Nextcloud folder*, the default target, comes with T26 |

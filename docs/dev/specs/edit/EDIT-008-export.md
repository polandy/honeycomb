# EDIT-008 – Export an edited copy

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Export, decisions 25 to 35), ADR 0124, mockup
  `docs/dev/mockup/minimal-edit/` (`*-export.png`, `phone-export-download.png`); tasks T24
  to T27
- Depends on: EDIT-001, EDIT-002, EDIT-004, EDIT-005, APP-004, APP-005, MOVE-005, LOUPE-003, DELETE-001

## Purpose

Export writes a new JPEG with the edit applied, into a Nextcloud folder or as a download, so the
edited picture can go where honeycomb's settings are not read. The original, its sidecars and the
edit stay as they are, and no existing file is ever replaced.

## Behaviour

Export is offered in the loupe's title row and in Edit's tool rail and menu, key `Shift+S`, for
every photo Edit is offered for, with or without an edit, and for a selection of the grid (see
*A selection*). The dialog has one decision per row and
a default for each, so *Export* can be pressed at once:

| Row | Choices | Default |
|---|---|---|
| Save to | **Nextcloud folder** or **Download** | Nextcloud folder |
| Folder (Nextcloud folder only) | the folder tree of the move dialog, one folder at a time, with *New folder* (MOVE-005.13, .15) | the photo's folder the first time, then the last folder used, per user (ADR 0019) |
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
it never pairs with a RAW (*The name of a RAW*), and it has no edit of its own. In this spec
*copy* means the **exported copy** (glossary), never the *Copy…* action of MOVE-006.

**The name.** Checked without its fixed ending. The longest name is 250 bytes in UTF-8 with
`.jpg`, the server's limit for a name in a path (APP-004.10). Besides the ten characters of
EDIT-008.6, the control characters a new folder's name refuses (MOVE-005.15), a dot at the start
and a dot or a space at the end are refused. A taken name that ends in `-<n>` continues from
`n + 1`; every other one starts at `-2`. Where the counter would make the name too long, the name
before it is shortened by whole characters, so the counted name also stays within 250 bytes. A
number with leading zeros (`DSC-0412`) or of more than 15 digits is part of the name, not a
counter.

**The name of a RAW.** A copy never becomes the JPEG half of a pair, as deleting it would then
delete the RAW too. A name is a RAW's when the pairing (LISTING-002) would join the copy with a RAW,
the exported original or any other: the same base name in any letter case, by the user's extension
lists, and in the mode *Separate subfolders* also with a RAW in the folder above or in the other
subfolder. Two RAWs of one base name count as well. A folder the user cannot read is left out, as its
files never pair. A typed name that is free and a RAW's is
refused: the dialog says "{name} would pair with the RAW of that name. Choose another name." and the
server refuses it by itself. A name honeycomb gives is never a RAW's: a counter skips it like a
taken one, a default name that is a RAW's starts with a counter, in the dialog as long as that folder
is chosen and the name is not typed, and so do the names of a selection. A download pairs with
nothing, so it takes every name. While the folder's names load or cannot be read, the server's
refusal is the check. The client and the server run the same vectors
(`tests/fixtures/pairing/export-names.json`).

**The size.** Every size starts from the size of the picture the edit is rendered from, turned as it
is shown, and its crop. The device's limit is the longest edge and the most pixels of a canvas it
can render. *Original* keeps the real size within both, else it is the largest size of the same
shape that does. A photo longer than that edge, and one the user has turned that is above either, is
reduced to the limit before its crop is taken. The sizes offered come from the picture that was
loaded, so a photo of which only a preview can be shown gives a copy no larger than that preview.
Until it is loaded, the summary takes the size of a JPEG from the listing.

**The device's limit** is measured once per page: one pixel is drawn into the far corner of a square
canvas and read back, at 16384 px, then 8192 px, and the first size that gives the pixel back is the
most pixels in all. Where neither does, that is 4096 × 4096 px, without a probe. The longest edge is
then looked for in the same way with canvases of that many pixels, from 16384 px wide down to the
square. The canvas is kept in memory, as a read from the GPU would copy all of it and stop the page,
on a slow machine for seconds. WebGL's `MAX_TEXTURE_SIZE` and `MAX_VIEWPORT_DIMS` bound the edge as
well.

**A share without download.** Core's WebDAV hands the original out although the sharer turned *Allow
download* off, so before each load the dialog and the run ask `POST /api/v1/download/check`
(DOWNLOAD-001.19) for the file the copy is rendered from. When it may not be downloaded nothing is
read, neither the original nor its preview, and there is no copy: a copy would leave the share. The
button stays, as the listing does not know the share's attribute; the dialog says why instead. The
check answers a file that is gone the same way, so the message names both.

**The render.** One pass into a canvas outside the page, freed afterwards. A browser may give WebGL
a smaller drawing buffer than the canvas asks for (Chromium at most 5760 × 5760 pixels in all),
which is not the device's limit: the copy is then drawn in tiles, halved along the longer edge until
one fits the buffer, and put together on a 2D canvas in memory. Every tile is drawn through the
viewport of the whole copy, so each pixel gets the same place in the photo and in the crop as in one
pass and the tiles join without a seam. Where the browser gives no buffer at all the export fails
instead of giving a small or black copy. A copy smaller than the photo is rendered from a picture
reduced in halves first, so fine detail does not flicker into patterns. Another size or quality
drops a running render's result and renders again; the location only rebuilds the metadata. Closing
the dialog stops the load and starts no download.

**The folder.** The row shows the path without its first slash; a long one loses its start, its
tooltip has all of it. *Choose* opens the folder tree in place of the rows, inside the same dialog
and without a change of its size; a tap or `Enter` takes a folder, *Back* or `Esc` returns to the
rows. A last folder that is gone or may not be read gives way to the photo's own. The folder is
remembered once a copy is in it, never by a choice alone. The note about a taken name comes from the
folder's listing; it is empty while that loads or when it fails, its two lines keep their room, and
the name the server answers is the one that counts. A long name loses its middle in the note, as its
end has the counter. The tree lists only folders inside the root, so *Root folder* above it is a
choice of its own.

**The upload.** The summary shows the share that is sent, *Stop* takes the place of *Export*, and
the rows are locked. *Stop* brings the dialog back with its choices; closing the dialog stops the
upload too, and both say "Stopped: nothing was exported". *Run in background* takes the place of
*Cancel*: it closes the dialog and the upload goes on to its toast. A failure that no dialog shows
is an error that stays until it is closed, with *Try again*, which sends the same copy into the same
folder once more; a stop is told in such an error too, without *Try again*, as the person asked for
it. While a copy is sent the browser asks before the page is left. The background upload is no row
in the list of background jobs, as it is one request of seconds; the export of a selection is one.
Once every byte is sent *Stop* is disabled, as the server stores the copy whether or not the browser
still listens; a dialog closed then still ends with the toast. After a failed upload *Try again*
sends the same copy without another render, and another folder, name or target clears the message.
When the answer is lost after everything was sent, or a gateway answers `502` or `504` in the
server's place, the dialog says that the copy may be there. When the folder is in the listing on the
screen, that is read again, also after *Try again* or *Undo* on the grid once the loupe is closed;
an open loupe stays on its photo.

**The store.** `POST /api/v1/exports` takes the multipart fields `folder`, `name` (with `.jpg`) and
`file` and answers `201` with `{ "fileId", "etag", "path", "name" }`. It is limited like every
writing route and checks everything again, in this order:

| Refusal | Code | Status |
|---|---|---|
| more bytes than `upload_max_filesize` or `post_max_size` | `too-large` | 413 |
| no file, or one that was cut off | `request` | 400 |
| a path that leaves the user's files | `request` | 400 |
| a name the rules above or the server forbid | `name` | 400 |
| a folder that is gone, is a file or is not the user's | `folder-not-found` | 404 |
| a folder without the permission to create a file and to write its bytes | `folder-not-writable` | 403 |
| bytes that do not start with `FF D8 FF` | `not-a-jpeg` | 400 |
| less free space than the copy needs, now or while it is written | `quota` | 507 |
| a free name that is a RAW's | `pairs-with-raw` | 409 |
| any other failure of the storage | `storage` | 500 |

A share that allows new files but no changes counts as not writable: Nextcloud would create the file
and then refuse its bytes. The exports into one folder wait for each other. Under that lock the
server lists the folder, refuses the name of a RAW, takes the first free name, asks once more
whether it is there, and creates an **empty** file. On a name that was taken in that moment
Nextcloud's `newFile` without content does not fail and leaves the bytes alone, so a file that is
not empty is somebody else's and the next name is tried, at most 100 times. Only then are the bytes
written, into the node just created. A write that fails or stores fewer bytes removes that node, as
long as it still has its file id. The audit line and the log name file ids, never the folder's path.

An upload may be as large as the smaller of `upload_max_filesize` and `post_max_size`, 512 MB each
in Nextcloud's images. The largest *Best* export of the test pictures is 302 kB (4800 × 3200 px,
`series-sharp.jpg`), far below it.

***Undo*** sends the copy's file id and etag to `POST /api/v1/trash` without permission to delete for
good, so a copy that was changed since stays and the message says so. It is not offered while the
originals are protected or the server has no trash bin.

**The dialog.** The action is named after its target: *Export* for a Nextcloud folder, *Download*
for *Download*. After
a failure it reads *Try again*, the dialog stays open with its choices, and nothing is downloaded.
A wrong name shows its reason under the field. The focus starts on the name, selected, and with a
finger on the dialog's heading, so the screen keyboard stays closed. `Enter` in the name exports
once the copy is ready, `Esc` closes. In *Save to* only targets that work are shown.

**A selection.** *Export* stands in the selection bar's *More* menu at every width, after *Paste
settings* (GRID-003.22), without a key: `Shift+S` stays unassigned in the grid. It is offered where
the source offers Edit, so not over search results, and is disabled with its reason while nothing
is selected or Edit is offered for no selected picture. One selected photo opens the dialog above
with both targets. More than one picture opens the dialog for several photos:

- *Nextcloud folder* is the only target, so there is no *Save to*; there is no name field, and a line
  says "Names: the photo's name with -edited or -export."
- All three sizes are offered. A photo smaller than the chosen one is exported at its own size, which
  is no failure.
- The summary counts the photos and what is left out: "12 photos, 2 videos are left out." Left out
  are the pictures Edit is not offered for: videos, read-only photos and photos in Immich.
- The folder starts as for one photo, with the first photo of the selection. The focus starts on
  *Export*, so `Enter` exports, and with a finger on the dialog's heading. Over the grid both
  dialogs follow the theme, over the loupe the stage.

*Export* closes the dialog and starts a background job (feedback concept, F3) with the strip and the
panel of the delete job. The photos are exported in the order of the grid, one at a time: load,
render, upload, then the next. Before each, writes on their way are waited for and its edit is read;
the pixels are freed before the upload. The job shows "3 of 11 photos" and the name of the photo in
work. Each copy gets its photo's default name, shortened where it would be too long, with a counter
where the run has given that name already; the report has the names the server gave.

*Stop* ends the run after the photo in flight. A photo that cannot be loaded, decoded, rendered or
stored, or whose edit or metadata cannot be read, is named with its reason and the others go on. A
folder that is gone or not writable, a full quota, a lost connection, an answer that never came and
a browser without WebGL2 end the run, as every further photo would fail; the report says so. *Try
again* exports every photo without a copy, failed or not reached, with the same options. *Undo*
moves exactly the written copies to the trash bin, one at a time and with *Stop*; it names each copy
that stayed and is offered again for those. The strip stays until it is closed.

One such job runs at a time: a second start is refused with "An export is already running.", while
one photo can still be exported in its own dialog. The run lives in the page, which asks before it
is left meanwhile. When the folder is in the listing on the screen, that is read again after a run or
an *Undo*, but only once the selection has ended and no edit is open, as a new listing would end both.
Several runs in one selection, also into other folders, give one new listing. The export of one
selected photo waits in the same way.

**From Edit.** The edit is saved first and stays open. That save shows no message with *Undo*, as
*Undo* there would change the edit under the open sliders. A failed save says so and opens no
dialog. In the loupe's title row the button's place stays free on a photo that cannot be edited, so
no other button moves while paging.

**The metadata.** The copy has one EXIF block, right after the start of the file; it replaces
EXIF and XMP the browser's encoder wrote. It is read from the original's EXIF block: of a JPEG,
of a RAW file built as TIFF, or of the JPEG embedded in a RAF. A CR3 holds it as three boxes in
`moov`, read as LISTING-004 reads them, and the location from a fourth. What is kept is a closed list:

- the capture, digitising and change times with their offsets and sub-seconds
- the camera's and the lens's make and model
- aperture, exposure time, ISO, exposure bias, focal length and its 35 mm value, metering mode,
  flash, white balance and exposure program
- artist and copyright
- the location, unless it is removed

Everything else is dropped, maker notes included; the copy states its own EXIF version. A block
above the 64 KB a JPEG allows loses its largest fields until it fits, the date and the camera
last. An original without EXIF, or of another format (PNG, WebP, HEIC), gives a copy whose
only EXIF field is the sRGB colour space. A CR3 never fails the export for its metadata: a box that
is missing or cut is left out, as is a metadata box that cannot be read or whose byte order differs
from that of the first one read. A box whose length does not fit is left out with every box behind
it in the same parent.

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
  where the device's canvas limit, by edge or by area, is below the photo's size *Original* is the
  largest size it can render and the summary shows that size
- **And** a drawing buffer smaller than the photo does not reduce *Original*

### EDIT-008.5 – A taken name gets the next counter

- **Given** a folder that already holds a file of the chosen name, the original's own name
  included
- **When** the dialog shows the name and the user exports
- **Then** the dialog says "… is already there. The copy is saved as …-2.jpg." before the click, the
  copy gets the next free counter (`-2`, `-3`, `-10` after `-9`, compared case-insensitively) that is
  not a RAW's (.18), in a name of at most 250 bytes with its ending, and the existing file's bytes
  are unchanged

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
- **And** a CR3 keeps the same from its boxes; one that is missing, cut or unreadable leaves its
  fields out and the export succeeds

### EDIT-008.9 – A broken original writes nothing

- **Given** a truncated original, or one whose EXIF block points outside itself or in a loop
- **When** the copy's metadata is built
- **Then** the export fails with a typed error and nothing is written

### EDIT-008.10 – The copy looks like the screen

- **Given** an edited photo
- **When** it is downloaded at a chosen size
- **Then** the file is a JPEG of the summary's dimensions whose probe pixel matches the loupe's
  within the tolerance, and the original's bytes are unchanged; a copy drawn in tiles has the pixels
  of one drawn in one pass

### EDIT-008.11 – Export to a folder ends with Undo

- **Given** the target *Nextcloud folder*
- **When** the export finishes
- **Then** the upload showed progress, *Stop* and *Run in background* (APP-005, F2), the copy is in
  the folder with the reported name, and a toast says "Exported to {path}" with *Undo*, which moves
  only the copy to the trash bin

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
- **Then** the photos are exported in order, names that clash inside the selection or
  are a RAW's (.18) get counters, a failure is reported by name and the others continue, *Stop* ends
  after the current photo, and the end message names the folder, the number written and each failure
- **And** before the start the dialog counts what is left out; a failure every further photo would
  meet ends the run; *Try again* exports the photos without a copy, and *Undo* moves only the written
  copies to the trash bin

### EDIT-008.17 – The dialog fits a phone

- **Given** a 427 px wide viewport
- **When** the dialog opens
- **Then** it lies inside the viewport without horizontal scroll

### EDIT-008.18 – A copy never pairs with a RAW

- **Given** a folder with a RAW, the exported original or another one, that the pairing would join
  with a JPEG of the chosen name, in any letter case
- **When** the user types that name, or a client sends it
- **Then** the dialog disables *Export* and says why, and the server answers `pairs-with-raw` and
  writes nothing; a default, counted or selection's name takes the next counter instead, and a
  folder without such a RAW takes the name as it is

### EDIT-008.19 – A photo of a share without download is not exported

- **Given** a photo that may be edited, in a folder shared with the user with *Allow download* off
- **When** the user opens Export on it, or exports a selection that holds it
- **Then** no original is read; the dialog fails with "This photo is in a share without download, or
  it is gone. Nothing was exported.", for both targets; a selection's run names the photo with "The
  photo is in a share without download, or it is gone" and exports the others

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
| 2026-12-25 | The default target *Nextcloud folder* with its folder tree, the upload, *Undo* and the endpoint (task T26): .5, .7, .11, .12, .14, .15; the row *Folder* named LISTING-003, but the tree for one folder is MOVE-005's |
| 2026-12-25 | The export of a selection as a background job (task T27): .16; decided there: a read-only photo is left out like a video, *Try again* includes the failed photos, and the grid lists the copies once the selection has ended |
| 2026-12-26 | *Original* above the drawing buffer is drawn in tiles, and the device's limit has an edge and an area: .4, .10 |
| 2026-12-26 | A copy never pairs with a RAW: .18, the code `pairs-with-raw`; decided there: it covers the subfolders of *Separate subfolders* and honeycomb's own names take a counter |
| 2026-12-26 | A photo of a share without download is not exported: .19 |
| 2026-12-29 | A RAW-only CR3 keeps its capture data and location: .8 |

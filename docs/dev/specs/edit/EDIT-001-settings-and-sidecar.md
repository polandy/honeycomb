# EDIT-001 – Edit settings and the sidecar

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (The edit model, Where the edit lives,
  Settings from other programs), ADR 0124, mockup `docs/dev/mockup/minimal-edit/` (*What is
  saved*); tasks T01, T03, T04, T17, T19
- Depends on: XMP-001, XMP-003, XMP-006, XMP-008, LOUPE-004

## Purpose

An edit is a short list of numbers in the picture's XMP sidecars, in the Camera Raw settings
namespace `crs:`, so the original file is never changed and a crs-aware tool renders the same
edit. This spec fixes the settings, their ranges, what is written and what is kept.

## Behaviour

One vocabulary, in the sidecar and in the code: `crs:`
(`http://ns.adobe.com/camera-raw-settings/1.0/`), process version 2012 and later. There is no
honeycomb-only copy of the values.

| Setting | `crs:` property | Range | Step | Neutral |
|---|---|---|---|---|
| Exposure | `Exposure2012` | −5.00 … +5.00 | 0.05 | 0 |
| Contrast | `Contrast2012` | −100 … +100 | 1 | 0 |
| Highlights | `Highlights2012` | −100 … +100 | 1 | 0 |
| Shadows | `Shadows2012` | −100 … +100 | 1 | 0 |
| Whites | `Whites2012` | −100 … +100 | 1 | 0 |
| Blacks | `Blacks2012` | −100 … +100 | 1 | 0 |
| Temp (rendered file) | `IncrementalTemperature` | −100 … +100 | 1 | 0 |
| Tint (rendered file) | `IncrementalTint` | −100 … +100 | 1 | 0 |
| White balance, Temp, Tint, Profile, Noise reduction (RAW picture) | see EDIT-011 | | | |
| Vibrance | `Vibrance` | −100 … +100 | 1 | 0 |
| Saturation | `Saturation` | −100 … +100 | 1 | 0 |
| Black and white | `ConvertToGrayscale` | True, False | – | False |
| Texture | `Texture` | −100 … +100 | 1 | 0 |
| Clarity | `Clarity2012` | −100 … +100 | 1 | 0 |
| Dehaze | `Dehaze` | −100 … +100 | 1 | 0 |
| Vignette | `PostCropVignetteAmount` | −100 … +100 | 1 | 0 |
| Midpoint | `PostCropVignetteMidpoint` | 0 … 100 | 1 | 50 |
| Feather | `PostCropVignetteFeather` | 0 … 100 | 1 | 50 |
| Sharpening | `Sharpness` | 0 … 150 | 1 | 0; 40 for a RAW picture |
| Crop | `HasCrop`, `CropLeft`, `CropTop`, `CropRight`, `CropBottom`, `CropAngle` | fractions 0 … 1, angle −45 … +45 | 0.1° | no crop |
| Turn, flip | `tiff:Orientation` (LOUPE-004) | 8 values | – | as shot |

A picture has an **input kind** (EDIT-010): a RAW picture is edited from its RAW's sensor data,
every other picture from its rendered file. The table holds for both kinds, with two differences.
White balance: Temp and Tint are increments on a rendered file; a RAW picture has an absolute white
balance, a profile and noise reduction instead (EDIT-011), and is never written with the increments.
Neutral values: a setting's neutral value may differ per kind (Sharpening), and "neutral" in the
criteria below means the neutral value of the picture's kind. The crop geometry is EDIT-005.

**The format.** The text of every property, the crop's corner convention and the sign of `CropAngle`,
with what verified each, are in [`06-xmp-interop.md`](../../06-xmp-interop.md#edit-settings). A
positive `CropAngle` turns the photo counter-clockwise, and the crop describes the stored photo, before
`tiff:Orientation`. No fixture of a crs-aware tool exists yet, so the process version string is
unverified. Reading and writing follow these rules:

- The read returns the names of unreadable properties; the caller logs them.
- Midpoint and Feather count only beside a Vignette that is not 0; without it they read as neutral.
- A crop is read only with `HasCrop` `True`; a side that is missing or unreadable is the photo's edge.
  Corners in the wrong order are no crop, and `HasCrop` is named as unreadable. A frame that leaves
  the photo is shrunk onto it, except by a rounding error, so an untouched crop is written back
  unchanged. A crop of the whole photo is no crop.
- Whoever writes or reads an edit states the stored photo's size and the orientation the photo is
  shown in. The crop is drawn on the shown photo and stored on the stored one, so a later quarter
  turn does not move it (XMP-001.40).
- Noise reduction on a rendered picture is not rendered, so it is a foreign setting there.
- On a rendered picture an absolute white balance (`WhiteBalance`, `Temperature`, `Tint`) is another
  program's: it is foreign and stays in the sidecar. With `WhiteBalance` `As Shot` it changes nothing
  and is not named; it stays too. So does `WhiteBalance` `Custom` without `Temperature` and `Tint`:
  the mode name alone states nothing beyond the increments.
- A vignette companion (`PostCropVignetteStyle`, `-Roundness`, `-HighlightContrast`) with another
  value than the one honeycomb writes (.5) is foreign: a save and a reset leave it as it is, also
  beside a new vignette.

**Writing and resetting.** An edit is one more field of the sidecar sync (XMP-003.58). A sidecar an
edit creates also takes the decision, the tags and the orientation the picture states, because the
newest sidecar decides what the picture shows. While an existing sidecar of the picture cannot be
read, what it states is unknown, so a write with an edit creates none and answers that sidecar's
reason. An edit that writes no property, and a reset, create none. A reset of a RAW picture removes
its white balance also while the as-shot values are not known, unlike a save (EDIT-011). Reading takes
the newest sidecar (XMP-003.59). Undo of a save is no reset and no save of the edit before: it takes
back what that save changed (EDIT-004.13), `crs:ProcessVersion` and `crs:Version` included.

**The settings model.** Every numeric setting of the table and of EDIT-011 is one entry in one
parameter table; an adjustment names the entries it renders. Adjustments of different input kinds
may name the same entry, which is then listed once; two that share a kind may not, no two entries
share an id or a `crs` name, and every adjustment id is unique. Whether an edit is neutral, and whether
two edits are equal, is judged for one picture's source: a missing value counts as the neutral value
of its kind. *Temp* of a RAW snaps to 50 K over its whole range. The as-shot *Temp* and *Tint* are
snapped and clamped like a read value before they are a RAW's neutral, so every value of an edit
reads back as it was written: 5437 K is 5450 K. A RAW whose as-shot values are not known yet starts
at 5500 K and tint 0. The profile is held as 0 (Standard), 1 (Neutral) or 2
(Vivid) and written by name. Highlight reconstruction is no setting.

**Who reads it:** honeycomb shows the edit; digiKam shows the original and lists the values; a
Camera Raw based developer shows the edit for a RAW with the shared sidecar `IMG.xmp`, with its own
profile and, for a RAW picture, honeycomb's white balance; Nextcloud
Files and Photos show the original.

## Acceptance criteria

### EDIT-001.1 – Values are clamped and checked on read

- **Given** a sidecar whose edit property is outside its range, between two steps, or not a number
- **When** honeycomb reads the edit
- **Then** an out-of-range value is clamped to the nearest end, a value between steps is snapped
  to the step, and a value that is not a number is treated as absent and logged

### EDIT-001.2 – Only changed values are written

- **Given** an edit with some settings away from neutral
- **When** it is saved
- **Then** the sidecar holds exactly those properties and `crs:HasSettings="True"`, and
  `crs:ProcessVersion` and `crs:Version` only when the sidecar had none; no property is written
  with its neutral value, except the companions of a vignette (EDIT-001.5) and of a white balance
  (EDIT-011.5)

### EDIT-001.3 – Numbers are written as the reference editor writes them

- **Given** Exposure +0.65, Shadows −12 and Sharpening 40
- **When** the edit is saved
- **Then** the sidecar reads `crs:Exposure2012="+0.65"`, `crs:Shadows2012="-12"` and
  `crs:Sharpness="40"`: a sign on signed settings, two decimals for Exposure, none elsewhere

### EDIT-001.4 – A setting back at neutral is removed

- **Given** a saved edit with Contrast +20
- **When** Contrast is set back to 0 and the edit saved
- **Then** `crs:Contrast2012` is gone from the sidecar, not written as 0; when no setting is left
  away from neutral and no foreign setting remains, `crs:HasSettings` is removed too

### EDIT-001.5 – The vignette carries its companions

- **Given** Vignette −30 with Midpoint 40 and Feather 60
- **When** the edit is saved
- **Then** the sidecar holds Amount, Midpoint and Feather together with
  `PostCropVignetteStyle="1"`, `PostCropVignetteRoundness="0"` and
  `PostCropVignetteHighlightContrast="0"`; with Vignette at 0 none of these six is written

### EDIT-001.6 – The edit goes into every sidecar of the picture

- **Given** a pair whose RAW and rendered member each have a sidecar
- **When** an edit is saved
- **Then** both sidecars hold the same edit, written through the existing patch writer and
  `PUT /api/v1/sidecars`; the original files are never opened for writing

### EDIT-001.7 – Nothing else in the sidecar changes

- **Given** a sidecar with a rating, a colour label, tags, a flag and an orientation
- **When** an edit is saved into it
- **Then** every property outside the table above is unchanged, byte for byte; a sidecar the save
  creates beside it leaves the picture's decision, tags and orientation as they read before, and none
  is created while an existing one cannot be read

### EDIT-001.8 – Foreign settings are kept byte for byte

- **Given** a sidecar from another program with settings honeycomb does not render (a tone curve,
  a colour mix, masks, another program's profile or look, lens profile settings)
- **When** an edit is saved into it, or the edit is reset
- **Then** those settings are unchanged, byte for byte; honeycomb changes only the properties of
  the table above

### EDIT-001.9 – Settings from another program are adopted

- **Given** a sidecar that holds only properties of the table above, written by another program
- **When** the picture is opened in Edit
- **Then** those values are the edit, shown on the sliders, and can be changed and saved

### EDIT-001.10 – Foreign settings are named, tool defaults are not

- **Given** a sidecar with settings honeycomb does not render
- **When** the edit is read
- **Then** the read lists them as foreign, a vignette companion with another value than
  honeycomb writes and, on a rendered picture, an absolute white balance other than As Shot (and
  other than Custom without Temperature and Tint) among them; a setting written at the other tool's
  default (sharpening 40 on a RAW that honeycomb does not develop, the default noise reduction; the
  list comes from task T03's fixture) and a darktable history are not listed

### EDIT-001.11 – Reset removes only honeycomb's settings

- **Given** a picture with an edit and foreign settings
- **When** the user resets the edit and it is saved
- **Then** every property of the table above is removed except `tiff:Orientation`, a RAW's
  white balance also when its as-shot values are not known; the foreign settings stay byte for byte,
  and `crs:HasSettings` stays while they remain

### EDIT-001.12 – Turn and flip stay orientation

- **Given** a picture turned right and flipped in Edit
- **When** the edit is saved
- **Then** the turn and the flip are written as `tiff:Orientation` through the rotation path of
  LOUPE-004, not as crop values; only the free angle is `crs:CropAngle`

### EDIT-001.13 – The fixture round-trips

- **Given** the sidecar fixture written by a crs-aware tool for a known edit and crop
- **When** honeycomb reads it and writes it back
- **Then** it reads the known values, and honeycomb's properties come out byte-stable

### EDIT-001.14 – A read-only or failed save is reported per file

- **Given** a picture whose sidecar cannot be written (read only, XMP-008) or whose save fails
- **When** the edit is saved
- **Then** the sidecar sync's existing typed error is reported per file, and the edit stays open
  (EDIT-004.12)

### EDIT-001.15 – No sidecar for another program is created

- **Given** a picture with no sidecar where honeycomb's naming convention writes none
- **When** an edit is saved
- **Then** honeycomb writes only where its naming convention already writes, and creates no
  sidecar for another program; an edit that is neutral, and a reset, create none

### EDIT-001.16 – The XMP cache knows the edit

- **Given** a folder whose sidecars hold edits
- **When** the listing is loaded
- **Then** each row of the XMP cache carries the picture's edit as short JSON in its nullable
  `edit` column, a sidecar without settings gives null, and a value longer than the column's limit
  is stored as null and logged; a sidecar's row written by an older reader
  version is read again, behind the picture's decision (XMP-006.15)

## Out of scope

The look of each setting (EDIT-002), the settings of a RAW picture (EDIT-011), the crop geometry
(EDIT-005), thumbnails (EDIT-007), and
writing anything into the original file or into Immich (ADR 0041).

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-21 | The input kind: white balance and neutral values per kind; the RAW settings are EDIT-011 (ADR 0126, task T00) |
| 2026-12-23 | The settings model (task T01): .1's clamp and snap rule is in place; reading a sidecar and logging come with T03 |
| 2026-12-23 | The as-shot white balance is on the slider steps (follow-up of T01) |
| 2026-12-23 | Reading and writing as property maps (task T03): .1 to .5 and .10, without a sidecar; the logging of .1, the write path (.6 to .8, .11, .14, .15) and .13 are open: the fixture so far is ExifTool's, not a crs-aware tool's |
| 2026-12-23 | The sidecar write path (task T04): .6 to .8, .11, .14 as far as the sync answers it, .15, and the logging of .1; no screen writes an edit before T13 |
| 2026-12-24 | The XMP cache (task T17): .16; the text, its limit and whose sidecar counts are in XMP-006; no thumbnail shows the edit before T18 |
| 2026-12-24 | Turn and flip in Edit (task T14): .12, in the same save as the crop |
| 2026-12-24 | Settings from other programs (task T19): .9 and .10 for a rendered picture; its absolute white balance and another program's vignette companions are foreign |
| 2026-12-26 | Undo of a save takes back what it changed (EDIT-004.13); .2 and .11 are unchanged |

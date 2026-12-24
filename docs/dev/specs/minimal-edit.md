<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Photo editing in the loupe (concept, design and build plan)

- Status: approved by the owner on 2026-12-21 after testing the interactive mockup (ADR 0003).
  The binding behaviour is in specs EDIT-001 to EDIT-009 under
  [`edit/`](edit/EDIT-001-settings-and-sidecar.md) (step E0); where this concept and a spec
  differ, the spec wins. This file stays the concept and the build plan.
- Date: 2026-12-20. Supersedes the first draft of the same day (`honeycomb:Edit` struct, static
  mockups, ten phases).
- Mockup: [`docs/dev/mockup/minimal-edit/index.html`](../mockup/minimal-edit/index.html),
  interactive, no build; photo sources in [`SOURCES.md`](../mockup/minimal-edit/SOURCES.md).
- ADR: [0124](../adr/0124-edit-pipeline-crs-settings-and-adjustment-registry.md) (accepted), amended
  by [0126](../adr/0126-raw-develop-in-the-browser.md) (accepted).
- **One design for JPEG and RAW (approved by the owner on 2026-12-21):** this file describes
  everything the edit of a rendered file and the develop of a RAW share; the paragraphs marked *RAW
  develop* say where a RAW differs and point to [`raw-develop.md`](raw-develop.md), which holds only
  what is RAW-specific. The specs EDIT-001 to EDIT-012 carry both (task T00). The build order of
  both is [`edit-tasks.md`](edit-tasks.md), which replaces the step list E1 to E30 below.

## Contents

1. [Why](#why) and [what the owner gets](#what-the-owner-gets)
2. [Try the mockup](#try-the-mockup)
3. [Research: the editor's features](#research-the-editors-features)
4. [The edit model](#the-edit-model) and [where it lives](#where-the-edit-lives)
5. [Rendering](#rendering) and [how the look is verified](#how-the-look-is-verified)
6. [Auto](#auto)
7. [Architecture](#architecture)
8. [The flow](#the-flow), [copy settings](#copy-settings), [tooltips](#tooltips),
   [info overlay](#info-overlay), [edited thumbnails](#edited-thumbnails) and [export](#export)
9. [Build plan](#build-plan)
10. [Decisions (self)](#decisions-self)

## Why

The owner culls in honeycomb but misses the editing of their old mobile editor. A quick edit often
decides whether a photo is kept: a dark but sharp photo looks like a reject until its shadows are
lifted, a tilted horizon looks careless until it is straightened. honeycomb should offer that
editing inside the culling flow, with the parameters, ranges and slider behaviour the owner knows,
and store it so that other tools that understand the same settings render the same edit.

### Conflict with the non-goals

[Requirements §1.10](../01-requirements.md) says honeycomb does **not** edit pictures, "now or
later". The owner's request of 2026-12-20 overrides that line. With the sign-off of 2026-12-21,
step E0 added the section *1.11 Photo editing* with the scope below and narrowed §1.10 to "no
developing of RAW data, no local edits (masks, healing), no lens corrections, no profiles".

*RAW develop:* the owner's request of 2026-12-21 lifts three of those four: developing RAW data, the
lens corrections the camera stored in the RAW, and profiles. Local edits stay a non-goal. Task T00
rewrote §1.10 and added §1.12 when [`raw-develop.md`](raw-develop.md) was approved.

## What the owner gets

- **Edit** in the loupe: a button between Reject and Pick, key `Shift+E`. On a phone a bottom sheet
  with one group at a time, on a tablet in landscape and on a desktop a side panel with collapsible
  groups, as in the reference editor.
- **Auto:** one tap sets the Light and Colour sliders from the picture's histogram. The values stay
  editable and one undo takes them all back.
- **Light:** Exposure, Contrast, Highlights, Shadows, Whites, Blacks.
- **Colour:** Temp, Tint, Vibrance, Saturation, Black and white.
- **Effects:** Texture, Clarity, Dehaze, Vignette with Midpoint and Feather.
- **Detail:** Sharpening.
- **Crop:** free and fixed aspects, straighten ±45°, turn left and right, flip.
- **Before and after:** hold to see the original, or a split view with a draggable divider.
- **Undo and redo** of every step inside the edit, **Reset**, and the saved edit undoable from the
  toast and with `Ctrl+Z`.
- **Copy settings, Paste settings, Copy to next:** the fastest way through a series shot in the same
  light. *Copy settings* opens a dialog with a checkbox per group and per adjustment, as in the
  reference editor; Paste and Copy to next apply only what is checked
  ([Copy settings](#copy-settings)).
- **A tooltip on every control:** a bubble with the control's name and key, on hover with a mouse,
  on keyboard focus and on a long press on touch, which never activates the control
  ([Tooltips](#tooltips)).
- **Info overlay:** a two-finger tap on the photo, `Shift+I` or a toolbar button steps through an
  RGB histogram, the photo's details and nothing ([Info overlay](#info-overlay)).
- **Every thumbnail shows the edit:** grid, filmstrip and every other small picture show the crop,
  the sliders and the effects, with a small *Edited* mark, and follow an edit or a Reset at once
  ([Edited thumbnails](#edited-thumbnails)).
- **Export:** a new JPEG with the edit applied, into a Nextcloud folder of the owner's choice or as
  a download, with a choice of size and quality. It never replaces a file ([Export](#export)).
- **The original file is never changed.** The edit is a short list of numbers in the XMP sidecar, in
  the standard Camera Raw settings (`crs:`), so a crs-aware tool renders the same edit.

## Try the mockup

Open `docs/dev/mockup/minimal-edit/index.html` in a browser (a file URL works, there is no build and
no network access). It needs WebGL2, which every current browser has.

- Four sample pictures: a dark, tilted, slightly cool harbour pair (made so from a good photo, to
  have something to fix), its neighbour for *Copy to next*, a hazy lake for Dehaze and a forest
  path.
- Everything in the v1 list works on real pixels: the sliders, Auto, Black and white, crop with
  handles, aspects, straighten, turn and flip, hold-for-Before, the split view, undo and redo,
  Reset, Copy settings, Paste settings, Copy to next, Done and Cancel, the *Edited* mark in the
  filmstrip, and *What is saved*, which shows the `crs:` lines the real app would write.
- **Copy settings** (the two-sheets button bottom right on a desktop, the ⋮ menu inside Edit on a
  phone, or `Shift+C`) opens the dialog: the *Select* menu (All, Modified, None), one row per group
  with a checkbox that is checked, mixed or empty and a count such as `5/6`; the chevron opens the
  group's adjustments with their values. The round check button copies. *Paste settings*
  (`Shift+V`) and *Copy to next* then apply exactly the checked settings; check *Crop* to see a
  crop travel. The dialog remembers the selection.
- **Tooltips:** rest the mouse on any control, reach it with Tab, or press and hold it on a touch
  screen for half a second. The bubble names the control and its key; a long press shows the bubble
  and does not run the control. Paste before anything was copied is dimmed and its bubble says why.
- **Info overlay:** tap the photo with two fingers, press `Shift+I`, or use the ⓘ button in the
  title row (inside Edit on a phone: the ⋮ menu). First the RGB histogram, which follows the sliders
  while they move, then the details, then nothing. The state stays while stepping through photos.
  The dates and ratings in the details are made up for the samples.
- **Thumbnails:** the back arrow of the loupe leads to the grid. Its tiles and the filmstrip
  thumbnails are rendered from the saved edit, so a crop changes a tile's shape and Black and white
  shows in it; the sliders mark says *Edited*; the *Edited* button filters the grid. Reset, the
  toast's *Undo*, Paste and Copy to next change the thumbnails at once.
- **Export** (the arrow-out-of-a-tray button, or `Shift+S`) opens the dialog. *Download* really
  downloads the edited JPEG. *Nextcloud folder* is simulated: the mockup keeps a list of the names
  it "wrote", so a second export shows how a taken name gets a counter, and the toast's *Undo* takes
  the copy back. The sizes are small (640 and 400 px) because the samples are 960 px wide; the app
  offers 2560 and 1600 px.
- Double-click or double-tap a slider to set it back. Keys: `Shift+E` Edit, `A` Auto, hold `Y`
  Before, `Shift+C` and `Shift+V` Copy settings and Paste settings, `Shift+I` the info overlay,
  `Ctrl+Z` and `Ctrl+Shift+Z`, `Enter` or `Esc` Done, `Shift+S` Export, arrows for the next picture.
- Rows with a *Later* chip are planned but not in v1; they are shown so the owner can say which ones
  are missed most.
- Below 900 px width the phone layout shows; from 900 px the panel layout. The renders `phone-*.png`
  and `desktop-*.png` beside the mockup show both, among them `*-grid.png`, `phone-filmstrip.png`,
  `*-export.png`, `*-copy.png` (the dialog), `*-copy-light.png` (one group opened), `*-tooltip.png`,
  `*-info-histogram.png` and `*-info-details.png`.

What the mockup is not: its constants are a first fit by eye, not yet fitted to reference renders
([How the look is verified](#how-the-look-is-verified)); it saves nothing on a server (only the
download is real); Before shows on pointer-down on the photo, where the app uses a long press so
that pinch and pan keep working.

### What was checked

Rendered through the pinned Playwright container (the image `scripts/playwright-image.sh` prints,
`--network host`) at 427 × 952 (phone, touch), 744 × 1133 (tablet, touch) and 1440 × 900:

| Check | Result |
|---|---|
| Page errors, WebGL errors | none on all three |
| Horizontal scroll in loupe, edit, crop, effects | 0 px on all three |
| Neutral settings change no pixel (19 probes, before against after) | largest difference 0 of 255 |
| A real pointer drag on Exposure moves the value, one undo step per drag, double-click resets, two undos restore | passes |
| Crop: a corner dragged far outside stops at the photo; 1:1, turn right and straighten 1.6° stay inside the photo | passes |
| Dragging a slider on the phone viewport, 60 pointer moves | every move got its own frame (61 input events, at least 84 animation frames) |
| Thumbnails after Auto, a 1:1 crop and Done (phone and desktop) | the grid tile turns square (662 × 440 to 440 × 440 px) and its centre pixel changes, the filmstrip thumbnail likewise; both carry the mark; an untouched tile keeps its pixels |
| Thumbnails after Reset and after the toast's Undo | Reset restores the original pixels and removes the mark; Undo brings the edited tile and the mark back |
| Copy to next, Black and white on a third picture, the *Edited* filter | marks on exactly the three edited pictures, the filter shows exactly those ("3 of 4 photos"), accessible names end in ", edited" |
| Export dialog (phone and desktop) | inside the viewport, 0 px horizontal scroll; opened inside Edit it saves the edit first |
| Export twice into the same folder | the second copy is named `…-edited-2.jpg` and the dialog says so before the click; Undo removes only that copy |
| Export under the original's own name in its folder | saved as `DSC_0412-2.jpg`; the original is not replaced |
| Empty name, name with a slash | Export is disabled and a line says why |
| Download at 400 px | a real JPEG of 400 × 266 px (41 kB) with the edited look |
| Copy settings dialog (phone and desktop) | a sheet docked to the bottom at full width on the phone, a centred 400 px dialog on the desktop; 0 px horizontal scroll; the rows read Crop 0/2, Light 6/6, Colour 5/5, Effects 4/4, Detail, Geometry 0/2 |
| Select: None, Modified, All | None disables the confirm button and copies nothing; Modified checks exactly the changed settings (mixed group boxes); All checks 20 |
| Open Light, uncheck five, go back | the group row reads 1/6 with a mixed box |
| Copy only Light, paste on a picture with its own Saturation and crop | Exposure arrives, Saturation and the crop stay; the toast says "Pasted 6 settings" and its Undo restores the picture |
| Copy only Crop, Copy to next | no dialog; the 638 × 638 crop arrives as 638 × 574, fitted to the next photo |
| Every control has a tooltip text, none a native `title` | passes for every button, tab, slider, select and tile on both layouts |
| Mouse: hover 400 ms, leave, hover a dimmed Paste, Tab, Esc | the bubble shows inside the viewport and names the key, the control did not run, the bubble hides on leave; Paste says "copy settings first"; focus shows the bubble; Esc hides the bubble and stays in the view |
| Touch: long press on Edit, then a normal tap | the long press shows "Edit this photo (Shift+E)" and the loupe stays; the tap enters Edit and shows no bubble |
| Tooltip inside the open Copy settings dialog | shows above the dialog on focus and on hover |
| Info overlay: `Shift+I` (desktop), two-finger tap (phone), toolbar button, menu entry | each steps histogram, details, off; one finger or two fingers that move do nothing |
| Histogram while Exposure goes to +1.5 | redrawn with the frame; its mean moves from 28.7 to 39.7 of 100 |
| Details, then next photo, then Pick | "1 of 4 \| Edited", then "2 of 4 \| Original" with the overlay still on, then "Picked" in the last line |

**Smoothness, honestly:** the container has no GPU, so the shader runs on a CPU rasteriser. There a
full-resolution frame of the phone viewport (854 × 568 device pixels) takes about 85 ms, which is
not smooth and says nothing about a phone's GPU. Two things are true independent of the hardware:
the render is a single draw call with seven texture reads per pixel, and while a slider or the crop
frame is dragged the mockup renders at one device pixel per CSS pixel (a quarter of the pixels) and
returns to full resolution on release. Whether that reaches 60 frames per second on the owner's
phone is for the owner's test to confirm; step E9 of the plan adds a frame-time counter that the e2e
test reads, so the number is measured on real devices rather than assumed.

## Research: the editor's features

Sources: the owner's six reference screenshots (read, not copied), general knowledge of the editor's
current mobile version, and ExifTool's table of the `crs:` namespace (`lib/Image/ExifTool/XMP.pm`)
for the exact property names. No vendor code, icon or asset was used. Rows marked ¹ are in the
editor's public feature set but not in the screenshots.

**v1** is built first; **later** is designed for and shown as a disabled row; **never** is out of
scope and not shown.

| Area | Feature | Rating | Reason |
|---|---|---|---|
| Top | Auto | v1 | The owner's first tap; see [Auto](#auto) |
| Top | Profile (browse) | never | Profiles are the vendor's colour science and files; a JPEG preview has its look baked in |
| Light | Exposure, Contrast, Highlights, Shadows, Whites, Blacks | v1 | The core of every quick edit |
| Light | Tone curve (parametric and point) | later | Needs its own editor widget; the settings model already has room (`ToneCurvePV2012`, `Parametric*`) |
| Light | HDR editing | never | Needs HDR source data and an HDR display path |
| Colour | Temp, Tint | v1 | Increments on a rendered file, Kelvin and tint on a RAW, see [White balance](#white-balance) |
| Colour | White balance presets and picker | presets with RAW develop, picker later | The picker needs a sample-a-pixel tool; presets other than *As Shot* need the RAW and come with it |
| Colour | Vibrance, Saturation | v1 | |
| Colour | Black and white | v1 | One toggle (`ConvertToGrayscale`); the grey mixer is later with the colour mixer |
| Colour | Colour mixer (hue, saturation, luminance per colour) | later | 24 more values and a second panel level; one module in the pipeline |
| Colour | Colour grading (shadows, midtones, highlights wheels) | later | Needs a wheel widget; one module (`ColorGrade*`, `SplitToning*`) |
| Colour | Point colour ¹ | never | A local, sampled edit; rarely needed while culling |
| Effects | Texture, Clarity, Dehaze | v1 | The three sliders that most often rescue a flat photo |
| Effects | Vignette: Amount, Midpoint, Feather | v1 | |
| Effects | Vignette: Roundness, Highlights | later | Rarely moved; two more parameters of the same module |
| Effects | Grain: Amount, Size, Roughness | later | Needs a noise pattern that is stable across sizes |
| Effects | Glow | never (for now) | No `crs:` property of that name is in ExifTool's table, so there is nothing standard to write; revisit when the property is known |
| Detail | Sharpening: Amount | v1 | |
| Detail | Sharpening: Radius, Detail, Masking | later | Three parameters of the same module |
| Detail | Noise reduction, colour noise reduction | noise reduction with RAW develop (a RAW picture only), colour noise reduction later | An edge-preserving filter costs more than one pass; on a rendered file it stays later; AI denoise is never |
| Optics | Remove chromatic aberration, lens corrections | with RAW develop, from the camera's own data | The camera JPEG is already corrected; a developed RAW gets the corrections the camera stored in it ([`raw-develop.md`](raw-develop.md#lens-corrections-from-the-raf)); a lens profile database stays out |
| Geometry | Upright, distortion, perspective ¹ | never | A RAW developer's job |
| Lens blur ¹ | Depth blur | never | Needs a depth model |
| Rail | Crop, straighten, turn, flip | v1 | |
| Rail | Straighten by drawing a line, auto straighten | later | A helper on top of the same angle value |
| Rail | Presets | later | Stored settings applied through the same paste path; needs a small manager |
| Rail | Healing, remove | never | Local pixel edits |
| Rail | Masking (subject, sky, brush, gradients) | never | Local edits; the settings and the render would need a second dimension |
| Rail | Versions | never | Two saved states per picture double the storage rules; session undo and Reset cover culling |
| Rail | History list | later | The undo stack already holds labelled steps; a list is a view on it |
| Rail | Reset | v1 | |
| Rail | Before and after | v1 | Hold, and a split view |
| Menu | Copy and paste settings | v1 | The Copy settings dialog: a checkbox per group and per adjustment, the Select presets All, Modified, None |
| Menu | Copy settings: Profile, Optics, Masking, Healing groups | never | honeycomb has none of these settings |
| Photo | Info overlay on a two-finger tap: histogram, details, nothing | v1 | The histogram is of the edited picture and follows the sliders |
| All | A tooltip on a long press of a control | v1 | The existing `AppTooltip`, on every control |
| Menu | Export an edited copy | v1 | Nextcloud folder or download; see [Export](#export) |

## The edit model

One vocabulary, in the sidecar and in the code: the Camera Raw settings namespace `crs:`
(`http://ns.adobe.com/camera-raw-settings/1.0/`), process version 2012 and later. There is no
second, honeycomb-only copy of the values; the first draft's `honeycomb:Edit` struct is dropped,
because two copies can disagree and the rule for which one wins is a bug waiting to happen.

| Slider | `crs:` property | Range | Step | Neutral |
|---|---|---|---|---|
| Exposure | `Exposure2012` | −5.00 … +5.00 | 0.05 | 0 |
| Contrast | `Contrast2012` | −100 … +100 | 1 | 0 |
| Highlights | `Highlights2012` | −100 … +100 | 1 | 0 |
| Shadows | `Shadows2012` | −100 … +100 | 1 | 0 |
| Whites | `Whites2012` | −100 … +100 | 1 | 0 |
| Blacks | `Blacks2012` | −100 … +100 | 1 | 0 |
| Temp (rendered file) | `IncrementalTemperature` | −100 … +100 | 1 | 0 |
| Tint (rendered file) | `IncrementalTint` | −100 … +100 | 1 | 0 |
| White balance (RAW) | `WhiteBalance` | As Shot, presets, Custom | – | As Shot |
| Temp (RAW) | `Temperature` | 2000 … 50000 K | 50 K | the as-shot value |
| Tint (RAW) | `Tint` | −150 … +150 | 1 | the as-shot value |
| Profile (RAW) | `honeycomb:Profile` | Standard, Neutral, Vivid | – | Standard |
| Vibrance | `Vibrance` | −100 … +100 | 1 | 0 |
| Saturation | `Saturation` | −100 … +100 | 1 | 0 |
| Black and white | `ConvertToGrayscale` | True, False | – | False |
| Texture | `Texture` | −100 … +100 | 1 | 0 |
| Clarity | `Clarity2012` | −100 … +100 | 1 | 0 |
| Dehaze | `Dehaze` | −100 … +100 | 1 | 0 |
| Vignette | `PostCropVignetteAmount` | −100 … +100 | 1 | 0 |
| Midpoint | `PostCropVignetteMidpoint` | 0 … 100 | 1 | 50 |
| Feather | `PostCropVignetteFeather` | 0 … 100 | 1 | 50 |
| Sharpening | `Sharpness` | 0 … 150 | 1 | 0 for a rendered file, 40 for a RAW |
| Noise reduction (RAW) | `LuminanceSmoothing` | 0 … 100 | 1 | 0 |
| Crop | `HasCrop`, `CropLeft`, `CropTop`, `CropRight`, `CropBottom`, `CropAngle` | fractions 0 … 1, angle −45 … +45 | 0.1° | no crop |
| Turn, flip | `tiff:Orientation` (LOUPE-004) | 8 values | – | as shot |

**The input kind.** A picture is edited from one of two sources: its **rendered file** (a JPEG, or a
RAW's embedded preview), or, when it has a RAW of a supported camera, the **sensor data of that
RAW** (*RAW develop*, [`raw-develop.md`](raw-develop.md#which-photos-are-developed)). The kind
belongs to the picture, so every device reads the same settings the same way. A row of the table
without a kind serves both; a neutral value may differ per kind. Everything below holds for both
kinds unless it says otherwise.

Rules of the model:

1. **Validation:** a value outside its range is clamped on read, a value that is not a number is
   treated as absent and logged; a crop that leaves the photo is shrunk to fit
   ([Geometry](#geometry)).
2. **What is written:** only properties that differ from neutral, plus `crs:HasSettings="True"`, and
   `crs:ProcessVersion` and `crs:Version` only when the sidecar has none. Numbers are written the
   way the reference editor writes them: a sign on signed sliders (`+0.65`, `-12`), two decimals for
   exposure, none elsewhere. A property that returns to neutral is removed, not written as 0. An
   edit that is neutral in every property removes `HasSettings` too, unless foreign settings remain.
3. **Vignette companions:** Midpoint and Feather are written only when Amount is not 0, together
   with `PostCropVignetteStyle="1"` (highlight priority, the editor's default),
   `PostCropVignetteRoundness="0"` and `PostCropVignetteHighlightContrast="0"`, because a reader
   needs all of them to draw the same vignette.
4. **Unknown and unsupported settings are kept byte for byte.** A sidecar from another tool with a
   tone curve, a colour mix, masks or a lens profile keeps them; honeycomb changes only the
   properties in the table.
5. **The exact process version string, the crop convention and the sign of the angle are pinned by a
   fixture,** not by memory: step E2 takes one sidecar written by a crs-aware tool for a known crop
   and edit and makes it the round-trip test. Until then they are marked unverified in the code.

### White balance

White balance is the one setting whose meaning depends on the source.

- **A rendered file** has its white balance baked in. Temp and Tint are **increments** on it,
  exactly the properties the reference editor itself uses for a JPEG (`IncrementalTemperature`,
  `IncrementalTint`, −100 … +100).
- **A RAW** (*RAW develop*) knows the light it was shot in. Temp is the **temperature in Kelvin**
  and starts at the camera's as-shot value, Tint likewise, and a *White balance* list offers As Shot
  and the presets (`crs:WhiteBalance`, `crs:Temperature`, `crs:Tint`). As Shot writes no numbers.
  These are the properties a RAW developer reads, so a Camera Raw based developer that opens the RAW
  with honeycomb's sidecar shows the same white balance choice, rendered by its own profile. How the
  numbers are computed and where they differ from the reference editor's:
  [`raw-develop.md`](raw-develop.md#absolute-white-balance).

A picture is never written with both forms: the incremental properties belong to rendered pictures,
the absolute ones to RAW pictures. Between the two kinds white balance is not pasted ([Copy
settings](#copy-settings)).

A picture with a RAW of a camera honeycomb does not develop is edited on its rendered file. For it
the earlier limit stands: a RAW developer that opens the RAW with honeycomb's sidecar applies every
other setting and is expected to ignore the increments.

### Geometry

The crop is a rectangle that stays upright on the screen while the photo turns under it, as in the
reference editor. In code it is `{cx, cy, w, h}` in pixels of the oriented photo relative to its
centre, plus the angle; a crop is valid when the turned rectangle lies inside the photo:

```text
ex = (w·|cos θ| + h·|sin θ|) / 2      |cx| + ex ≤ W / 2
ey = (w·|sin θ| + h·|cos θ|) / 2      |cy| + ey ≤ H / 2
```

Changing the angle keeps the crop's shape and shrinks it just enough to stay valid; dragging a
handle stops at the photo's edge. In the sidecar the crop is the two opposite corners of the turned
rectangle as fractions of the stored photo, before `tiff:Orientation` (`CropLeft`/`CropTop`,
`CropRight`/`CropBottom`), and `CropAngle` in degrees. Quarter turns and the flip are not crop
values: they go through `tiff:Orientation` and the existing rotation path of LOUPE-004, so every
tool that honours orientation shows them.

## Where the edit lives

- **In the XMP sidecar, never in the image.** The original file is never opened for writing (rule 1,
  ADR 0032). The edit is patched into the existing sidecar like every other field (ADR 0089), into
  **every sidecar of the picture**, as LOUPE-004 does for rotation, so a pair stays one picture.
- **Through the existing write path:** the browser reads the sidecar, patches it with `patchXmp`,
  and saves it with `PUT /api/v1/sidecars`. The PHP side stores bytes and rechecks paths; it learns
  nothing about editing (ADR 0006).
- **No sidecar is created for another program.** honeycomb writes where its naming convention
  already writes.
- **The XMP cache** (XMP-006) gains one column with the picture's edit as short JSON, so the grid
  can draw edited tiles without reading sidecars. That is a new, append-only migration (rule 11) and
  part of ADR 0124.

### Who reads what

| Program | Reads the edit? | Evidence | What it shows |
|---|---|---|---|
| honeycomb | yes | this concept | the edit |
| digiKam | **no**: `crs` is only listed for the metadata viewer | digiKam master 5a2e015, `core/libs/metadataengine/engine/metaengine_xmp.cpp:1343` | the original, uncropped; the values in its metadata view; turns and flips through `tiff:Orientation` |
| darktable | **partly**: crop, angle, exposure, blacks, vignette, saturation | darktable master bc1c87a, `src/develop/lightroom.c` | only from `IMG.xmp`, at import without an own sidecar or on the first darkroom open |
| Camera Raw based developers | **yes** for a RAW with the shared sidecar `IMG.xmp` | the vendor's sidecar rule (a RAW reads `IMG.xmp`, a JPEG its embedded XMP); not tested here | the edit, developed from the RAW with the developer's own profile; the white balance too when honeycomb developed the RAW (absolute values), its own as-shot white balance otherwise |
| Nextcloud Files and Photos, file managers, phones | no | – | the original |
| ExifTool | reads all values | `XMP.pm`, crs table | the numbers |

**digiKam comes first** ([`06-xmp-interop.md`](../06-xmp-interop.md)): the edit adds properties in a
namespace digiKam does not write, and changes none that digiKam reads, so rating, labels, tags and
orientation behave exactly as before. A tool that ignores the settings shows the untouched original,
which is the safe failure: nothing is lost and nothing looks broken. The info sheet of an edited
picture says "Other programs may show this photo without the edit."

**Risk, the same as ADR 0067:** digiKam writing a sidecar without reading it first can drop foreign
properties, and with them the edit. The edit survives in the other sidecars of the pair, and the
sidecar backup of the requirements covers the rest.

### Settings from other programs

| Found in the sidecar | honeycomb does |
|---|---|
| Only properties of the table above | adopts them as the edit; it can be refined |
| Those plus settings honeycomb does not render (curve, colour mix, masks, another program's camera profile or look, lens profile settings, …) | renders what it supports, shows the chip *Edited elsewhere* with the note "Some settings from another program are not shown here.", and keeps Edit enabled; saving changes only honeycomb's properties and leaves the rest byte for byte |
| A setting written at the other tool's default (sharpening 40 on a RAW, noise reduction) | counts as not rendered and does not raise the chip; the list of such defaults comes from the E2 fixture |
| darktable history (`darktable:history`) | ignored for the look; Edit works |

The first draft disabled Edit for such sidecars. Keeping it enabled is better for the owner, who has
years of sidecars from the old editor: the picture stays editable, and nothing foreign is ever
overwritten.

## Rendering

The edit is rendered in the browser with WebGL2 on the preview the loupe already shows (IMAGES-001:
1024 px to fit, 4096 px when zoomed, 256 px for tiles). Nothing is rendered on the server and no new
image is stored.

**One pipeline, a head per input kind.** The stages below are the pipeline of a **rendered file**.
For a **RAW** (*RAW develop*) the first stages are replaced by a scene-referred head on the linear
proxy (white balance in camera space, highlight reconstruction, camera matrix, exposure, highlights
and shadows on scene light, the profile's curve: [`raw-develop.md`](raw-develop.md#the-develop));
from Whites and Blacks on, both kinds run the same stages with the same formulas. The source of a
RAW is its proxy, decoded once per device in the browser; still nothing is rendered on the server
and no edited image is stored.

The preview is display-referred sRGB with the camera's look baked in. The pipeline decodes it to
linear light, applies the stages in a fixed order and encodes back. Each stage is an identity at its
neutral value, so neutral settings return the input exactly (checked in the mockup: 0 of 255).

| # | Stage | Settings | How v1 renders it | Expected closeness to a crs renderer |
|---|---|---|---|---|
| 0 | Geometry | crop, angle, orientation | Texture coordinates of the turned crop rectangle, bilinear | Exact up to resampling |
| 1 | White balance | Temp, Tint | Channel gains in linear light on a blue-yellow and a green-magenta axis, normalised to keep luminance | Close for small moves; the direction and neutral point match, the strength is fitted |
| 2 | Dehaze | Dehaze | Dark-channel haze estimate from a blurred map, `J = (I − A) / t + A` with the airlight `A` from the picture's statistics; negative values add haze | Approximate: same direction and character, a different haze estimate |
| 3 | Exposure | Exposure | Linear gain `2^EV`, then a soft shoulder so highlights roll off instead of clipping | Close in mid-tones; the shoulder is fitted |
| 4 | Highlights, Shadows | Highlights, Shadows | Gains weighted by a mask that mixes the blurred and the pixel luminance, so edges keep their contrast and halos stay small | Medium: the original is locally adaptive in its own way; fitted per slider |
| 5 | Whites, Blacks | Whites, Blacks | End-point moves in the gamma domain that leave the mid-tones alone | Close after fitting |
| 6 | Contrast | Contrast | S-curve around a mid-grey pivot | Close after fitting |
| 7 | Texture, Clarity | Texture, Clarity | Local contrast on luminance at a small radius (Texture) and a large radius weighted to the mid-tones (Clarity), from two blurred maps | Approximate: same frequency bands, different filters |
| 8 | Sharpening | Sharpening | Unsharp mask on luminance at pixel scale | Approximate; subtle at preview size by nature |
| 9 | Vibrance, Saturation | Vibrance, Saturation | Saturation scales chroma evenly; Vibrance scales it by how unsaturated the pixel is | Close after fitting; skin-tone protection of the original is not modelled |
| 10 | Black and white | Black and white | Luminance with fixed weights | Close; the grey mixer comes later |
| 11 | Vignette | Amount, Midpoint, Feather | Radial falloff on the cropped frame, darkening by gain and brightening by lift | Close after fitting |

The mockup's shader implements exactly this table; its constants are the starting values for the
fitting.

**What "as close as possible" can mean:** the vendor's algorithms are not published. The property
names, ranges, neutral points and the direction and character of every slider are the same, so the
owner's habits carry over ("Shadows +40, Highlights −30" does what they expect). The pixels cannot
be identical; the fitting below makes them as close as a single-pass shader on an 8-bit JPEG allows,
and the tolerance says how close that is, per slider, in numbers.

**Limits of a JPEG source:** clipped highlights cannot be recovered, strong shadow lifts show noise
and 8-bit banding earlier than on RAW data. The reference editor has the same limits on a JPEG. A
picture developed from its RAW does not have them: that is what RAW develop is for.
Colour is treated as sRGB; a wide-gamut JPEG is shown slightly desaturated in the edit view until
colour management is added (later).

## How the look is verified

Three layers, each a deterministic test:

1. **The shader matches the reference renderer.** Every adjustment has two implementations of the
   same formula in one file: a GLSL snippet and a pure TypeScript function. Vitest proves the
   TypeScript one (identity at neutral, monotone, clamps, known values). A Playwright test renders
   fixed settings with the shader in the pinned container, whose software rasteriser is
   deterministic, reads the pixels back and compares them with the TypeScript render: at most 2 of
   255 per channel.
2. **The reference renderer matches a crs renderer.** A script (`scripts/edit-fixtures.mjs`) writes,
   for three freely licensed sample pictures, one copy per fixture with the settings embedded: every
   v1 slider alone at four values (both ends and both half-way points; exposure at ±1 and ±2), and
   eight combined looks. The owner imports that folder into a crs-aware editor once and exports it
   unchanged at a fixed size, sRGB, highest quality; the exports become
   `tests/fixtures/edit/reference/` with their licence noted (the pictures are CC0, the renders add
   no rights). The test renders each fixture with the reference renderer and compares in CIELAB
   after a 2 px blur at 512 px (so resampling and sharpening differences do not dominate): **mean
   ΔE00 and 95th-percentile ΔE00 per fixture**.
3. **The tolerance ratchets.** `tests/fixtures/edit/tolerance.json` holds the limit per fixture
   group. A script (`scripts/edit-fit.mjs`) fits each stage's constants to the references by least
   squares and prints the reached values; the limits are then set just above them and may only go
   down afterwards.

| Fixture group | Target, mean ΔE00 | Target, 95th percentile |
|---|---|---|
| Exposure, Contrast, Whites, Blacks, Saturation, Vibrance, Temp, Tint, Vignette, Black and white | ≤ 3 | ≤ 8 |
| Highlights, Shadows | ≤ 4 | ≤ 10 |
| Texture, Clarity, Dehaze, Sharpening | ≤ 5 | ≤ 12 |
| Combined looks | ≤ 4 | ≤ 10 |

For scale: a ΔE00 of 1 is about the smallest difference a trained eye sees side by side, 2 to 3 is
visible only in direct comparison, above 5 two renders look like different edits. The targets are
proposals; the fitting step reports what is reachable and the owner sees the worst fixture side by
side (`scripts/edit-fit.mjs --sheet` writes an HTML contact sheet) before the limits are fixed.

Until the owner's exports exist, layer 1 and the invariants hold the pipeline together and the
constants stay at the mockup's values; nothing in the plan before step E21 waits for the exports.

## Auto

Auto has to be good enough that the owner's first tap is usually the last one for Light. The
reference editor's Auto is a trained model and cannot be copied; honeycomb's Auto is a small,
deterministic analysis that anyone can read, test and tune.

### Input

Statistics of the picture as shown (the 1024 px preview reduced to at most 480 px, after the crop):
a 256-bin histogram of gamma-encoded luminance, its percentiles, the mean saturation, and the
average colour of the near-neutral pixels (low saturation, mid-tones).

*RAW develop:* for a RAW the picture as shown is its unedited develop, and Auto's white balance
result is a temperature and a tint instead of increments (task R08).

### Algorithm

Each step works on the statistics as predicted after the steps before it, so the sliders do not
fight each other.

| Step | Slider | Rule |
|---|---|---|
| 1 | Exposure | Move the median towards the target 0.46 by 60 % of the distance in stops; never push the 99.5th percentile further than 1.5 × white in linear light, which the shoulder of stage 3 still holds; clamp to ±2.00, round to 0.05, and leave 0 when the move is below 0.10 |
| 2 | Highlights | Negative in proportion to how far the 90th percentile sits above 0.78 after step 1, down to −60 |
| 3 | Shadows | Positive in proportion to how far the 10th percentile sits below 0.22 after step 1, up to +50 |
| 4 | Whites, Blacks | Bring the 99.5th percentile to 0.97 and the 0.5th to 0.03; clamp to ±40 |
| 5 | Contrast | From the spread between the 25th and 75th percentile: a flat picture gets up to +30, a harsh one down to −10 |
| 6 | Temp, Tint | 60 % of the correction that would make the near-neutral average grey; only when at least 2 % of the pixels are near-neutral; clamp to ±25 |
| 7 | Vibrance | From the mean saturation: a dull picture gets up to +28, a colourful one 0 |
| – | Saturation | Always 0 |

Auto never touches the crop, the angle, Black and white, Effects or Detail. A picture in black and
white gets no Temp, Tint or Vibrance.

### What it writes

Ordinary slider values on their steps, into the working edit, as **one undo step** labelled *Auto*;
a toast says "Auto set the Light and Colour sliders" with *Undo*. Every slider stays editable. Auto
on an already edited picture replaces the Light and Colour values and keeps the rest. The same
statistics always give the same values: no randomness, no clock, no network.

### How it is judged

1. **Recovery (numeric):** each sample picture is a good original. The test degrades it in known
   ways with the reference renderer (−1.5 and +1 stop, flat, harsh, a cool and a warm cast, and two
   combinations), runs Auto on the degraded picture and renders the result. Auto must bring the
   picture **at least 40 % closer** to the original (mean ΔE00) in every case, and never further
   away.
2. **Do little (numeric):** on the good originals Auto stays small: Exposure within ±0.25, every
   other slider within ±15.
3. **Invariants (unit tests on synthetic histograms):** deterministic; values in range and on their
   steps; a darker input never gets a lower exposure; Auto applied to its own result moves Exposure
   by less than 0.15; the predicted share of clipped pixels at either end stays below 0.5 %.
4. **The owner's eye:** `scripts/edit-fit.mjs --auto-sheet` writes a contact sheet of before, Auto
   and, where the owner supplies them, the reference editor's Auto for the same pictures. The
   numbers gate CI; the sheet decides whether the targets are right.

In the mockup Auto gives Exposure +0.65, Whites +40, Blacks −35 on the dark harbour and Exposure
−0.25, Vibrance +17 on the lake, which look right; Whites and Blacks reach their clamp on two of
four samples, which says their strength in stage 5 is too low. That is a constant for step E21 to
fit, not a change of the design.

## Architecture

Three layers with one direction of dependency: **pure logic** (settings, geometry, reference render,
Auto, history) knows nothing of the DOM, WebGL or the network; **the renderer** turns the registry
into a shader; **the UI** is built from the registry. PHP changes only for the cache column.

*RAW develop* adds no layer: the registry knows the **input kind** of an adjustment, the renderer
draws an **edit source** (an 8-bit picture or a linear proxy), and a develop service outside the
pure logic provides the proxy. Its modules (`src/logic/raw/`, `src/raw/`) and the changed seams are
in [`raw-develop.md`](raw-develop.md#architecture) and
[`edit-tasks.md`](edit-tasks.md#interfaces-the-changed-tasks-share).

```text
src/logic/edit/                 pure TypeScript, 95 % lines / 90 % branches (ADR 0006)
  schema.ts                     ParamSpec, EditSettings, neutral(), clamp, isNeutral, equal
  registry.ts                   Adjustment interface, register order, lookups by id and group
  adjustments/                  one file per adjustment: params + glsl + reference()
    white-balance.ts  dehaze.ts  exposure.ts  tone-regions.ts  end-points.ts  contrast.ts
    local-contrast.ts  sharpen.ts  vibrance.ts  grayscale.ts  vignette.ts
    index.ts                    the one list that registers them, in pipeline order
  colour.ts                     sRGB decode and encode, luminance, CIELAB, ΔE00
  aux.ts                        blurred maps and dark channel from a small pixel grid
  reference.ts                  renders settings on a pixel grid by running every reference()
  geometry.ts                   crop model, valid, fit, turn, flip, view transform
  crs.ts                        EditSettings to and from crs properties, foreign settings
  stats.ts                      histogram, percentiles, neutral average (Auto's input)
  auto.ts                       statistics to slider values
  history.ts                    labelled undo and redo stack of settings
  copy-selection.ts             the groups and settings of the Copy settings dialog, presets, counts
  clipboard.ts                  what Copy settings carries and how Paste merges the checked part
  session.ts                    the state of one open edit: working, saved, dirty, gestures
src/logic/xmp/edit-merge.ts     mergeEdit(doc, settings): patches crs properties into a sidecar
src/edit/                       not pure: WebGL, DOM, Vue
  gl-program.ts                 builds the fragment shader from the registry, binds uniforms
  renderer.ts                   canvas, textures, draw(settings, view), frame-time counter
  tile-renderer.ts              one shared context that renders edited tiles to bitmaps
  use-edit-session.ts           wires session.ts to the loupe, the sidecar sync and the keys
  EditScreen.vue  EditStage.vue  EditPanel.vue  EditGroup.vue  EditSlider.vue  CropOverlay.vue
```

### The seams

```ts
/** One slider or toggle: its crs property, range and neutral value. */
export interface ParamSpec {
  readonly id: string            // 'exposure'
  readonly crs: string           // 'Exposure2012'
  readonly label: string         // the UI word, translated by the panel
  readonly min: number
  readonly max: number
  readonly step: number
  readonly neutral: number
  readonly digits: number        // decimals when written and shown
  readonly signed: boolean       // written with a leading '+'
  readonly parent?: string       // a sub-slider shown under another one (vignette midpoint)
}

/** One stage of the pipeline; a new adjustment is one such file and one line in index.ts. */
export interface Adjustment {
  readonly id: string
  readonly group: GroupId                  // 'light' | 'colour' | 'effects' | 'detail'
  readonly domain: 'linear' | 'gamma'      // where in the pipeline it runs
  readonly params: readonly ParamSpec[]
  readonly needs: readonly AuxMap[]        // 'blurSmall' | 'blurLarge' | 'darkChannel' | 'airlight'
  /** GLSL body of `vec3 hc_<id>(vec3 c, Ctx x)`; reads its uniforms by param id. */
  readonly glsl: string
  /** The same formula on one pixel; the truth the shader is tested against. */
  reference(rgb: Rgb, values: Values, ctx: PixelContext): Rgb
  /** Extra properties a reader needs when this adjustment is active (vignette style). */
  companions?(values: Values): ReadonlyMap<string, string>
}

/** The edit of one picture. Missing ids are neutral; geometry null means no crop. */
export interface EditSettings {
  readonly values: Readonly<Record<string, number>>
  readonly grayscale: boolean
  readonly crop: Crop | null     // { cx, cy, w, h, angle } in oriented pixels
}

/** crs.ts */
export function readEdit(props: ReadonlyMap<string, string>, size: Size): EditRead
export function writeEdit(settings: EditSettings, size: Size): ReadonlyMap<string, string | null>
export interface EditRead { settings: EditSettings; foreign: readonly string[] }

/** auto.ts */
export function auto(stats: ImageStats, current: EditSettings): EditSettings

/** reference.ts */
export function renderReference(src: PixelGrid, settings: EditSettings): PixelGrid
```

- **Adding an adjustment** (grain, colour mixer, a curve) is one file under `adjustments/` with its
  parameters, its GLSL and its reference function, and one line in `index.ts`. The settings model,
  the crs serialisation, the shader, the uniforms, the panel rows, Copy and Paste, Reset and the
  neutral test all come from the registry, and a conventions test fails when a registered adjustment
  has no reference test or no fixture.
- **Changing the look** of a stage touches that file only; the fit script reports whether the
  tolerance still holds.
- **A second renderer** (a server-side export, a WebGPU path) implements the same registry;
  `reference.ts` is already one.
- **Persistence** is one more field on the existing sidecar edit: `SidecarEdit.edit?: EditSettings |
  null` in `src/logic/sidecar-sync.ts`, merged by `mergeEdit` beside `mergeDecision` and
  `mergeOrientation` in `src/logic/xmp/merge.ts`, written by `useSidecarSync.writeEdit` with the
  retry, conflict and read-only handling every other field has (XMP-003, XMP-008).
- **Undo:** inside an open edit `history.ts` holds the steps (one per gesture, Auto, Paste, Reset;
  limit 50 like `UNDO_LIMIT`). A saved edit is one entry in the cull's existing undo history
  (`src/cull/cull-history.ts`), so `Ctrl+Z` after Done restores the previous edit of that picture.
- **Edited thumbnails:** every thumbnail reads the edit from the XMP cache row; an unedited one
  stays a plain image. An edited one is rendered once by `thumb-renderer.ts` from a preview tier,
  kept in a bounded cache under a key that changes with the edit, and shown with the *Edited* mark.
  One WebGL context serves them all ([Edited thumbnails](#edited-thumbnails)).
- **Export** reuses the renderer at full size and adds two pure modules (the name, the JPEG's
  metadata) and one create-only endpoint ([Export](#export)).
- **`PhotoLoupe.vue` is at the file-size limit**, so editing is a sibling screen (`EditScreen.vue`)
  that the loupe screen switches to, not more code in the loupe.

## The flow

- **Enter:** *Edit* in the loupe's action bar between Reject and Pick, or `Shift+E`. Not offered
  where the picture is read-only (XMP-008), in Browse's protected views, for Immich assets (ADR
  0041), or on a video (decision 73).
- **Layout:** from 900 px a side panel (340 px) with the groups Light, Colour, Effects, Detail as an
  accordion and a tool rail (Adjust, Crop, Copy settings, Paste settings, Copy to next, Reset, What
  is saved). Below
  900 px a bottom sheet of fixed height with tabs Auto | Light | Colour | Effects | Detail | Crop
  and one group visible, so the photo never jumps. A dot on a group or tab says it holds a change.
- **Sliders:** drag, or focus and arrow keys (Shift for ten steps); double-click or double-tap
  resets one slider; the value is shown as the editor shows it (`+0.65`, `−12`). The fill grows from
  the neutral point. Touch targets are 44 px on coarse pointers.
- **Crop:** the frame stays upright, the photo turns under it; eight handles, move by dragging
  inside, aspect chips (Free, Original, 1:1, 4:3, 3:2, 16:9, and a swap of the orientation), a
  Straighten slider, Left, Right, Flip, Reset crop. The rest of the photo is dimmed, not hidden.
- **Before and after:** hold `Y`, hold the *Before* button, or long-press the photo; the split
  button shows both halves with a divider to drag. Before keeps the crop, so the two halves line up.
- **Leave:** *Done*, `Enter` or `Esc` save and return to the loupe; *Cancel* discards the session's
  changes. Stepping to the next picture inside Edit saves and stays in Edit, which is what makes
  editing a series fast. A save is an action with an end and follows the feedback concept (ADR
  0086): a toast "Edit saved" with *Undo*; a failed save keeps the edit open and says what failed in
  the user's words.
- **Copy settings** (`Shift+C`), **Paste settings** (`Shift+V`), **Copy to next:** see
  [Copy settings](#copy-settings). Paste on a grid selection writes many sidecars and is a job with
  progress and Stop (feedback concept, level F2).
- **Tooltips** on every control and the **info overlay** on the photo: see [Tooltips](#tooltips)
  and [Info overlay](#info-overlay).
- **Reset edit** removes honeycomb's properties and keeps foreign ones; it is one undo step.
- **Edited mark:** a chip in the loupe title row, a small mark on every thumbnail; a grid filter
  *Edited* comes with the cache column.

### Copy settings

*Copy settings* opens a dialog built like the reference editor's, in honeycomb's tokens: a bottom
sheet below 600 px, a centred dialog above.

*RAW develop:* a RAW picture offers one more group, *Profile*. Between pictures of the same input
kind everything checked travels. Between a RAW and a rendered picture, white balance and profile are
not pasted, a value at its kind's default arrives as the target's default (Sharpening 40 of a RAW
does not become an edit of a JPEG), and the toast names what stayed.

- **Header:** close (X) on the left, the title *Copy settings*, a round confirm button with a check
  on the right. A line below names the source photo.
- **Select:** a menu with the presets *All*, *Modified* (the settings that differ from neutral on
  this photo) and *None*. It shows *Custom* when the checkboxes match no preset.
- **One row per group** with a checkbox in three states (checked, mixed, empty), the count of
  checked settings (`5/6`) and a chevron. Tapping the row or its box checks or clears the whole
  group; the chevron opens the group's settings, each with its own checkbox and its value on this
  photo, and a back arrow returns.

| Group | Settings | Checked by default |
|---|---|---|
| Crop | Crop frame, Straighten | no |
| Light | Exposure, Contrast, Highlights, Shadows, Whites, Blacks | yes |
| Colour | Temp, Tint, Vibrance, Saturation, Black and white | yes |
| Effects | Texture, Clarity, Dehaze, Vignette (with Midpoint and Feather) | yes |
| Detail | Sharpening (one setting: a plain row without count and chevron) | yes |
| Geometry | Rotate, Flip | no |

- **Confirm** copies and says "Copied 16 settings from DSC_0412". With nothing checked the button is
  dimmed and its tooltip says "Check at least one setting to copy". `Enter` confirms, `Space`
  toggles the focused row, `Esc` or the X closes without copying.
- **Paste settings** and **Copy to next** apply exactly the checked settings and leave every other
  setting of the target as it is. A checked setting is pasted with its value even when that value
  is neutral, so pasting can also set a slider back. Each paste is one undo step and its toast has
  *Undo*.
- **Copy to next** copies from the shown photo with the remembered selection and opens no dialog,
  so a series stays one tap per photo.
- **The selection is remembered** per user (view state, ADR 0019), so the dialog opens as it was
  left; the first time it opens with the defaults of the table.
- **Crop and geometry on another photo:** Rotate and Flip are applied as they are. The crop frame
  travels as a share of the photo and is then fitted into the target (`fit` of `geometry.ts`), so
  it is always valid, also on a photo of another shape or orientation.
- **Paste before a copy** is dimmed; its tooltip says "Copy settings first".

### Tooltips

Every control of the editing UI, and with step E28 every control of honeycomb, has a tooltip: the
existing `AppTooltip` of the design concept (§4), never the native `title`.

- **Text:** the name of the control, what it does where the name alone does not say it, and its key:
  "Export a copy (Shift+S)". A control with a visible label gets one too; it adds the key.
- **Mouse:** after resting 400 ms on the control; gone when the pointer leaves or the button is
  pressed.
- **Keyboard:** on focus by Tab. `Esc` closes the bubble first and nothing else.
- **Touch:** a press held 500 ms shows the bubble. Lifting the finger then **does not activate** the
  control, and the bubble stays 1.5 s. A press that moves more than 10 px is a scroll or a drag and
  shows nothing. A short tap activates as always and shows no bubble.
- **Controls whose own gesture is a hold or a drag** (the *Before* button, the sliders, the crop
  handles) show the bubble on hover and on focus only; on touch the hold belongs to the control.
- **A control that cannot run now** stays focusable (`aria-disabled`), is dimmed and says why in
  its bubble; a tap on it does nothing.
- The bubble is drawn above dialogs and sheets, flips below the control when there is no room above
  and never leaves the viewport. It is linked with `aria-describedby`.
- Not the **tile info** of the grid, which stays what it is (glossary).

### Info overlay

An overlay at the top left of the photo with three states, stepped in the order **histogram,
details, off**; it starts off.

- **Histogram:** a small translucent panel with the red, green and blue curves over each other. It
  is the histogram of the picture as shown: the edited picture, redrawn with every rendered frame
  while a slider moves, and the original while Before is held. It is counted on a small render
  (at most 256 px on the long edge) by `rgbHistogram` beside the existing `histogram` of
  `src/logic/histogram.ts`.
- **Details:** plain white text with a soft shadow, no panel: position and state ("6 of 8 |
  Original" or "Edited"), the file name, the date and time taken, the flag (Picked, Rejected,
  Unflagged) and the star rating.
- **Step it:** a two-finger tap on the photo; `Shift+I` (`I` stays the Info panel); the ⓘ button
  in the title row, pressed while a state is on, with a tooltip. Inside Edit on a phone the button
  is in the ⋮ menu, because the top bar is full.
- **Two-finger tap:** both fingers down and up within 350 ms and neither moved more than 12 px, so
  a pinch or a two-finger pan is never taken for it. It is one more result of
  `src/logic/loupe-gesture.ts`, timed by the events' own time stamps. It is off while the crop tool
  is open, where two fingers belong to the frame.
- **It stays** while moving between photos, in the loupe and in Edit, and is kept per user (view
  state, ADR 0019).
- The overlay never takes a tap: it lets pointer events through to the photo. The split view's
  *Before* label moves to the bottom while the overlay is on.

### Edited thumbnails

**Rule:** wherever honeycomb shows a small picture of a photo that has an edit, it shows the edited
look: crop, angle, sliders, Black and white and effects. That is the grid, the filmstrip, the series
and similar-photo groups, Duplicates, Browse and the pictures inside dialogs and
toasts. The loupe shows it anyway. An unedited photo is untouched by all of this: a plain image, no
renderer, no cost.

*RAW develop:* an edited RAW picture's thumbnail is rendered from its proxy when the device has it,
else from the rendered file as an **approximate preview** of the same settings
([`raw-develop.md`](raw-develop.md#the-flow)); the source is part of the thumbnail's key. An
unedited RAW picture is never developed for a thumbnail.

**The mark:** a small round badge with the sliders glyph in a corner of the thumbnail, with the
accessible name "Edited" (the thumbnail's own name ends in ", edited"). It is a shape, not a colour,
is visible on light and dark pictures, and never covers the Pick and Reject marks; the mockup puts
it top right, and step E18 settles the corner against the marks a tile already carries. It is not a
button. The grid filter *Edited* lists the photos that carry it.

**How a thumbnail is made:** in the browser, by the same pipeline as the loupe, from a preview tier
Nextcloud already serves. Nothing is written for it: the original file and Nextcloud's own previews
stay as they are, and the server stores no edited image (ADR 0124). One shared component
(`EditedThumb`) and one renderer serve every place, so no view can forget the rule.

- The source tier is chosen for the **result**: a crop that keeps a quarter of the picture needs the
  next larger preview, so the thumbnail stays sharp.
- The stages whose radius depends on the picture's size (Texture, Clarity, Dehaze, Sharpening,
  Vignette) take their radius relative to the full picture, so a thumbnail and the loupe show the
  same look, not a stronger one.
- The result is kept as an encoded image in a bounded cache (least recently used first out), under
  the key **file id + source version (etag) + edit digest + size tier + pipeline version**.

**When a thumbnail is made again:** whenever its key changes, and only then.

| Event | What happens |
|---|---|
| Done, or stepping on inside Edit | The new edit is put into the photo's state at once; every visible thumbnail of it re-renders in the same frame queue. The save runs beside it; if it fails, the state and the thumbnails return to the last saved edit and the toast says so |
| Paste settings, Copy to next | The same for each target photo; on a grid selection the tiles change as the job reaches them |
| Reset edit | The edit is gone, the key is the plain one: the thumbnail is the unedited preview again and the mark disappears. Nothing is rendered |
| Undo and redo of a saved edit | The previous edit's key; usually still in the cache, so it is instant |
| A sidecar changed outside honeycomb (digiKam, another device) | The XMP cache row gets the new edit on the next scan or load; the digest differs, the thumbnail renders again when it is next shown |
| The original was replaced or rotated | The etag or the orientation differs: new key |
| A release changes a formula or a fitted constant | The pipeline version differs: every edited thumbnail renders again, once |

- **Order:** thumbnails on screen first, then the ones just outside; a bounded queue on the shared
  WebGL context, one render per frame slot, so scrolling stays smooth. A thumbnail that left the
  screen leaves the queue.
- **Never the wrong picture:** while an edited thumbnail waits for its render it shows a neutral
  placeholder of the result's shape, not the unedited photo; a flash of the old look would read as
  "my edit is gone". Once a thumbnail has been shown, the old render stays until the new one is
  ready.
- **Without WebGL2,** or when the context is lost and cannot be restored, the thumbnail shows the
  unedited preview **with** the mark, and the loupe says once that edits cannot be shown on this
  device. The mark never lies about what the sidecar holds.
- **Outside honeycomb** (Nextcloud Files and Photos, a synced folder, a share link) the thumbnails
  show the original, because the edit is settings, not pixels. To have the edited picture
  there, the owner exports it.

### Export

Export writes **a new JPEG with the edit applied**. The original, its sidecars and the edit stay as
they are, and no existing file is ever replaced.

- **Where it is offered:** in the loupe's title row and in Edit's tool rail and menu, key
  `Shift+S`, for every photo Edit is offered for. Inside Edit, Export saves the edit first, so the
  copy and the sidecar agree. A photo without an edit can be exported too (a smaller copy to send).
- **The dialog** has one decision per row and a default for each, so *Export* can be pressed at
  once:

| Row | Choices | Default |
|---|---|---|
| Save to | **Nextcloud folder** or **Download** | Nextcloud folder |
| Folder (Nextcloud only) | the folder picker honeycomb already has (`FolderPicker.vue`) | the photo's folder the first time, then the last folder used, kept per user (ADR 0019) |
| File name | free text, the ending `.jpg` is fixed | `<name>-edited`, or `<name>-export` for a photo without an edit |
| Size | Original, 2560 px, 1600 px on the long edge; a size larger than the photo is not offered | Original |
| Quality | Best (95), High (90), Small (80) | High |
| Remove the location from the copy | checkbox | off |

- **A summary line** under the rows says what will be written: "JPEG · 4000 × 2667 px · 2.1 MB".
  The dimensions are known at once (they follow the crop and the size); the file size appears when
  the render is ready, and *Export* is enabled from then on.
- **Names, one rule:** if the folder already holds a file of that name, the copy gets the next free
  counter (`-2`, `-3`, …), and the dialog says so before the click ("… is already there. The copy
  is saved as …-2.jpg."). This also holds for the original's own name. There is no *Replace*. An
  empty name or one with `/ \ : * ? " < > |` disables *Export* with a line that says why. The
  server picks the free name again when it writes, so two exports at the same moment cannot collide.
- **Format:** JPEG, 8 bit, sRGB. Every device and every recipient reads it; WebP and AVIF can join
  the row later without changing the dialog.
- **Metadata of the copy:** the capture data is copied from the original (date, camera, lens,
  exposure, and the location unless the box is ticked); orientation is 1 because the pixels are
  already turned and cropped; the pixel dimensions are the new ones; the embedded thumbnail is
  dropped (it would show the unedited picture); the colour space is tagged sRGB. The edit's `crs:`
  settings are **not** written into the copy, so no tool applies the edit a second time. The rating
  and the decision are not copied either: the copy is a new photo.
- **Feedback** (feedback concept, ADR 0086): rendering the copy is busy state on the summary line
  (F1). Export to a folder is an upload with progress and *Stop* (F2); Stop or a failure leaves no
  partial file. The end is a toast "Exported to Photos/2026/Chania/DSC_0412-edited.jpg" with *Undo*,
  which moves the copy to the trash bin (rule 2). A download ends in "Download started:
  DSC_0412-edited.jpg"; the browser owns the file from there, so there is no Undo.
- **Failures in the user's words:** the folder is read-only or gone ("Choose another folder"), the
  quota is full, the file is too large for this server, the connection broke. The dialog stays open
  with the choices kept; nothing was written.
- **What is rendered:** the browser loads the largest picture honeycomb can get for the photo (the
  JPEG of a pair, else the original if the browser decodes it, else Nextcloud's largest preview),
  runs the same pipeline as the loupe at the chosen size and encodes with the canvas. Where a
  device's canvas limit is below the photo's size, *Original* is the largest size the device can
  render and the summary line shows it; nothing is silently made smaller than it says.
  *RAW develop:* a RAW picture is exported from its proxy up to 2560 px; full size develops the RAW
  at full resolution and is offered where the device can do it (a later slice, on a computer).
- **The copy is an ordinary photo afterwards:** `…-edited.jpg` does not pair with the RAW (the stem
  differs), has no edit of its own and shows up in the grid of its folder like any other file.
- **Not in v1:** export of a selection (a job with progress, F3), other formats, the device's share
  sheet, export presets. They are in the [Later](#later-each-one-adjustment-or-one-view) list.

## Build plan

> **Replaced as the build order (2026-12-21):** the one task list for the JPEG edit and the RAW
develop is [`edit-tasks.md`](edit-tasks.md). It keeps 15 of the steps below as they are and changes
15 where the input kind reaches them; its *Was* column names each. The step sections below stay as
the detail of those tasks; where a row of the task list says *changed*, the row wins.

Each step is one pull request, test first (the failing tests are their own commit), deterministic
(no sleeps, no wall clock, no network), with the repository's gates green. A step lists what it
builds, the interfaces it implements from [Architecture](#architecture), the tests that prove it and
the model that can do it without design judgement, and the column *Criteria* names the spec
criteria it implements. The owner tested the mockup and approved it on 2026-12-21; E0 made it
binding.

Order and parallel work: E1 first; then E2, E4, E5, E10, E11 and E12 can run side by side; E13 joins
them; E14 to E19 follow in any order; E20 and E21 need the owner's exports and can come at any time
after E8. E23 follows E18. Export (E24 to E26) needs only the renderer and the loupe screen, so it
can start after E13 and run beside E14 to E19; E27 comes last. E28 (tooltips in the rest of
honeycomb) and E29 (the info overlay's logic) depend on nothing here and can start at once; E30
follows E13 and E29.

| Step | Title | Depends on | Model | Criteria |
|---|---|---|---|---|
| E0 | Sign-off documents | approval | opus | – |
| E1 | Settings schema and registry | E0 | sonnet | EDIT-001.1 |
| E2 | crs serialisation | E1, E4 | opus | EDIT-001.1 to .5, .10, .13 |
| E3 | Edit in the sidecar write path | E2 | opus | EDIT-001.6 to .8, .11, .14, .15 |
| E4 | Geometry | E1 | sonnet | EDIT-005.1 to .5 (the maths) |
| E5 | Reference renderer, Exposure, Contrast | E1 | opus | EDIT-002.1, .3 |
| E6 | Highlights, Shadows, Whites, Blacks | E5 | sonnet | EDIT-002.3, .4 |
| E7 | White balance, Vibrance, Saturation, Black and white | E5 | sonnet | EDIT-002.5 |
| E8 | Effects and Detail | E6 | opus | EDIT-002.6 |
| E9 | WebGL renderer from the registry | E8 | opus | EDIT-002.2, .7, .11, .12 |
| E10 | Auto | E1, E5 | sonnet | EDIT-003.2 to .6 |
| E11 | History, clipboard, session | E1 | sonnet | EDIT-004.8; EDIT-006.4, .8, .9 (the logic) |
| E12 | Panel components | E1 | opus | EDIT-004.3 to .7 |
| E13 | Edit in the loupe | E3, E9, E11, E12 | opus | EDIT-004.1, .2, .9 to .14, .17, .21; EDIT-003.1 |
| E14 | Crop | E4, E13 | opus | EDIT-005.1 to .8; EDIT-001.12 |
| E15 | Before and after | E13 | sonnet | EDIT-004.15, .16 |
| E16 | Copy settings dialog, Paste, Copy to next | E11, E13 | opus | EDIT-006.1 to .13 |
| E17 | Edit in the XMP cache | E2 | opus | EDIT-001.16 |
| E18 | Edited thumbnails in grid and filmstrip, the mark | E9, E17 | opus | EDIT-007.1, .3 to .14 |
| E19 | Settings from other programs | E13 | sonnet | EDIT-001.9, .10; EDIT-004.19, .20 |
| E20 | Reference fixtures and the comparison | E8, owner's exports | opus | EDIT-002.8, .9 |
| E21 | Fit the look | E10, E20 | fable or opus | EDIT-002.10; EDIT-003.7, .8 |
| E22 | Documentation | E1 to E21 | sonnet | every EDIT criterion marked |
| E23 | Edited thumbnails in every other view | E18 | sonnet | EDIT-007.2 |
| E24 | Export logic: name, size, JPEG metadata | E1, E4 | opus | EDIT-008.4 to .6, .8, .9 |
| E25 | Export dialog, full-size render, download | E9, E13, E24 | opus | EDIT-008.1 to .4, .10, .13, .17 |
| E26 | Export into a Nextcloud folder | E25 | opus | EDIT-008.5, .7, .11, .12, .14, .15 |
| E27 | Export of a selection | E16, E26 | opus | EDIT-008.16 |
| E28 | A tooltip on every control | E0 | opus | APP-002.12 to .16 |
| E29 | Info overlay logic: RGB histogram, two-finger tap, state | E0 | sonnet | EDIT-009.1, .3, .5, .6 (the logic) |
| E30 | Info overlay in the loupe and in Edit | E13, E29 | opus | EDIT-009.1 to .8; EDIT-005.9 |

### E0: Sign-off documents

- **Goal:** Make the approved concept binding: requirements §1.11 and the narrowed §1.10, the
  glossary words below, ADR 0124 set to accepted, and this plan split into specs
  `docs/dev/specs/edit/EDIT-001` (settings and sidecar), `EDIT-002` (render and look), `EDIT-003`
  (Auto), `EDIT-004` (edit in the loupe), `EDIT-005` (crop), `EDIT-006` (copy and paste), `EDIT-007`
  (edited previews), `EDIT-008` (export), `EDIT-009` (info overlay), status accepted, criteria as
  Given / When / Then with the owner's changes from the mockup test worked in.
- **Files:** docs only; `docs/dev/specs/README.md` index, `docs/dev/doc-duty.map`, `TODO.md` gets
  one item per step below.
- **Interfaces:** none.
- **Tests first:** none; `scripts/specs.sh` and markdownlint are the gate.
- **Accepted when:** every later step can name the criteria it implements.
- **Depends on:** the owner's approval.
- **Model:** opus: turning a concept into checkable criteria needs judgement about wording, not
  about design.
- **Done:** 2026-12-21, after the owner approved the mockup; the column *Criteria* above maps each
  step to its criteria.

### E1: Settings schema and registry

- **Goal:** The pure settings model and an empty pipeline that later steps fill.
- **Files:** `src/logic/edit/schema.ts`, `registry.ts`, `adjustments/index.ts` (empty list), tests
  under `tests/js/logic/edit/`.
- **Interfaces:** `ParamSpec`, `Adjustment`, `EditSettings`, `neutral()`, `clampValue(spec, v)`,
  `isNeutral(settings)`, `equalSettings(a, b)`, `registry.params()`, `registry.byGroup(group)`,
  `registry.ordered()`.
- **Tests first:** clamp at and beyond both ends, a non-number, a value between steps snaps to the
  step; `neutral()` is neutral; two registrations with the same id or crs name throw a typed error;
  order is the registration order.
- **Accepted when:** coverage gate holds; no DOM, no WebGL import.
- **Depends on:** E0.
- **Model:** sonnet: interfaces are given above, behaviour is small and fully listed.

### E2: crs serialisation

- **Goal:** Read an edit from crs properties and write it back, keeping everything foreign.
- **Files:** `src/logic/edit/crs.ts`, fixtures `tests/fixtures/edit/crs/*.xmp` (one written by a
  crs-aware tool for a known edit and crop, supplied by the owner or made with ExifTool from the
  documented names).
- **Interfaces:** `readEdit`, `writeEdit`, `EditRead.foreign`, constants for `HasSettings`,
  `ProcessVersion`, the tool-default list.
- **Tests first:** round trip of every parameter at both ends and neutral; number formats (`+0.65`,
  `-12`, `0` never written); a neutral value maps to removal (`null`); out-of-range and garbage
  values; a foreign curve is listed in `foreign` and not in the write map; the fixture reads to the
  known values, which pins the crop convention, the angle sign and the process version string;
  vignette companions.
- **Accepted when:** the fixture round-trips byte-stable through read then write for honeycomb's
  properties.
- **Depends on:** E1, E4 for the crop conversion.
- **Model:** opus: the unverified conventions are settled here from the fixture; a wrong guess would
  be written into real sidecars.

### E3: Edit in the sidecar write path

- **Goal:** Persist an edit through the existing sidecar sync.
- **Files:** `src/logic/xmp/model.ts` (namespace and preferred prefix `crs`),
  `src/logic/xmp/edit-merge.ts`, `src/logic/xmp/merge.ts` (call it from `writeSidecar`),
  `src/logic/sidecar-sync.ts` (`SidecarEdit.edit`), `src/sidecars/sidecar-sync-run.ts`
  (`writeEdit`).
- **Interfaces:** `mergeEdit(doc, settings | null): XmpDocument`;
  `useSidecarSync().writeEdit(picture, settings)`.
- **Tests first:** merge into an empty sidecar, into one with rating and tags (untouched), into one
  with foreign crs settings (byte-equal outside honeycomb's properties), into a digiKam-written
  fixture; reset removes only honeycomb's properties; both sidecars of a pair are planned; a
  read-only sidecar yields the existing typed error; a failed save is reported per file.
- **Accepted when:** the PHP side is unchanged; XMP-001 and XMP-003 gain their criteria.
- **Depends on:** E2.
- **Model:** opus: touches the safety-critical sidecar path; needs the failure paths, not just the
  happy one.

### E4: Geometry

- **Goal:** The crop model as pure functions.
- **Files:** `src/logic/edit/geometry.ts`.
- **Interfaces:** `orientedSize`, `fullCrop`, `isValid`, `fit`, `maxRect(aspect, angle)`,
  `dragHandle(crop, handle, dx, dy, aspect)`, `turn`, `flip`, `viewTransform`, `toFractions` and
  `fromFractions`.
- **Tests first:** the validity rule at 0°, ±45° and a quarter turn; `fit` keeps the aspect and
  never returns an invalid crop (property test over a fixed grid of angles and rectangles, no
  randomness); a handle dragged outside stops at the edge; a minimum size; turn four times is the
  identity; flip twice is the identity; fractions round-trip.
- **Accepted when:** the mockup's `crop.js` cases pass as ported tests.
- **Depends on:** E1.
- **Model:** sonnet: a port of the mockup's tested maths with the cases listed.

### E5: Reference renderer and the first two stages

- **Goal:** The pipeline frame (decode, stage order, encode) and Exposure and Contrast as the
  pattern every later adjustment copies.
- **Files:** `src/logic/edit/colour.ts`, `reference.ts`, `adjustments/exposure.ts`,
  `adjustments/contrast.ts`, `adjustments/index.ts`; a conventions test that every registered
  adjustment has a test file.
- **Interfaces:** `renderReference(src, settings)`, `PixelGrid`, `PixelContext`, sRGB and CIELAB
  helpers, `deltaE00`.
- **Tests first:** neutral settings return the input exactly; Exposure +1 doubles linear mid-grey
  below the shoulder; monotone in the slider for a ramp; no value leaves 0 … 1; `deltaE00` against
  the published test pairs of the formula.
- **Accepted when:** the pattern file is short enough to copy: params, glsl, reference, three tests.
- **Depends on:** E1.
- **Model:** opus: sets the pattern and the numeric conventions.

### E6: Light: Highlights, Shadows, Whites, Blacks

- **Goal:** The remaining Light stages.
- **Files:** `adjustments/tone-regions.ts`, `adjustments/end-points.ts`, `src/logic/edit/aux.ts`
  (blurred luminance).
- **Interfaces:** two `Adjustment` modules; `buildAux(grid)`.
- **Tests first:** per slider: identity at 0, monotone, acts on its tonal region and leaves the
  opposite end within a stated bound (Shadows +100 moves a 10 % grey up and a 90 % grey by less than
  1 %); the mask keeps an edge sharp (a step edge fixture).
- **Accepted when:** registered; the mockup constants are the starting values.
- **Depends on:** E5.
- **Model:** sonnet: copies the E5 pattern with formulas given in the mockup shader.

### E7: Colour: white balance, Vibrance, Saturation, Black and white

- **Goal:** The Colour stages.
- **Files:** `adjustments/white-balance.ts`, `vibrance.ts` (both sliders), `grayscale.ts`.
- **Interfaces:** three `Adjustment` modules.
- **Tests first:** white balance keeps luminance of a grey within 1 %, Temp +x then −x is the
  identity within rounding; Saturation −100 equals Black and white for a grey-balanced weight set;
  Vibrance moves a dull colour more than a saturated one; identity at neutral.
- **Accepted when:** registered.
- **Depends on:** E5.
- **Model:** sonnet.

### E8: Effects and Detail

- **Goal:** Texture, Clarity, Dehaze, Vignette and Sharpening.
- **Files:** `adjustments/local-contrast.ts`, `dehaze.ts`, `vignette.ts`, `sharpen.ts`; `aux.ts`
  gains the dark channel and the airlight.
- **Interfaces:** four `Adjustment` modules, `companions` for the vignette.
- **Tests first:** a flat field stays flat for Texture, Clarity and Sharpening at any value; Dehaze
  on a synthetic hazed ramp raises its contrast and never produces a negative value; Vignette is
  symmetric, 0 at the centre, monotone with radius, Midpoint and Feather move the falloff as named;
  identity at neutral.
- **Accepted when:** registered; all v1 sliders render in the reference renderer.
- **Depends on:** E6.
- **Model:** opus: Dehaze and the local-contrast maps have edge cases (airlight near black, the
  transmission clamp) that need care.

### E9: WebGL renderer from the registry

- **Goal:** Draw an edit on a canvas with one generated shader.
- **Files:** `src/edit/gl-program.ts`, `src/edit/renderer.ts`, e2e `tests/e2e/edit-render.spec.ts`
  with a test page.
- **Interfaces:** `createRenderer(canvas): { setSource(bitmap, aux), draw(settings, view),
  readPixels(), frameMs(), dispose() }`; the shader text is `prelude + each adjustment.glsl + main`
  built from `registry.ordered()`.
- **Tests first:** Vitest: the generated source contains every registered stage once, in order, and
  one uniform per parameter (asserted on the builder's structured output, not on source text of
  `src/`). e2e: for six fixed settings the shader's pixels equal `renderReference` within 2 of 255;
  context loss restores and redraws; `frameMs()` reports a number after a draw.
- **Accepted when:** a lost WebGL context or a browser without WebGL2 gives the typed error the UI
  turns into "Editing is not available in this browser."
- **Depends on:** E8.
- **Model:** opus: WebGL state and context loss are easy to get subtly wrong.

### E10: Auto

- **Goal:** The analyser of the [Auto](#auto) section.
- **Files:** `src/logic/edit/stats.ts`, `auto.ts`.
- **Interfaces:** `imageStats(grid): ImageStats`, `auto(stats, current): EditSettings`; every
  constant named.
- **Tests first:** the invariants of [How it is judged](#how-it-is-judged) on synthetic histograms;
  fixed expected values for three hand-made histograms (dark, flat, bright); no neutral pixels means
  Temp and Tint 0; Black and white means no colour moves; current Effects, Detail and crop are kept.
- **Accepted when:** same input, same output, on steps and in range.
- **Depends on:** E1, E5 for the luminance helper.
- **Model:** sonnet: a port of `auto.js` with the rules in a table.

### E11: History, clipboard and session

- **Goal:** The state of one open edit as pure logic.
- **Files:** `src/logic/edit/history.ts`, `copy-selection.ts`, `clipboard.ts`, `session.ts`.
- **Interfaces:** `createHistory(limit)` with `begin(label)`, `commit(settings)`, `undo()`,
  `redo()`; `COPY_GROUPS`, `defaultSelection()`, `preset(name, settings)`, `presetOf(selection,
  settings)`, `groupState(selection, group)` (`all`, `some`, `none`), `count`, `toggleGroup`,
  `toggle`; `copyOf(settings, size, selection)`, `paste(target, size, clip)`; `createSession(saved)`
  with `change`,
  `gestureStart`, `gestureEnd`, `apply(label, fn)`, `dirty`, `result()`, `cancel()`.
- **Tests first:** a drag of many changes is one step; a gesture that ends where it began adds none;
  undo then a new change clears redo; the limit drops the oldest; cancel returns the saved settings;
  `dirty` is false after undoing everything. Selection: the defaults leave Crop and Geometry
  unchecked; All, Modified and None, and Modified on a neutral photo is None; a group is `some` with
  one of six; every registered parameter belongs to exactly one copy setting (a new adjustment
  cannot be forgotten). Paste: only checked settings change, a checked neutral value overwrites,
  an empty selection changes nothing, a pasted crop is valid on a target of another shape and after
  a turn, Vignette carries Midpoint and Feather.
- **Accepted when:** no timers, no DOM.
- **Depends on:** E1.
- **Model:** sonnet.

### E12: Panel components

- **Goal:** The panel built from the registry, not yet wired to the loupe.
- **Files:** `src/edit/EditSlider.vue`, `EditGroup.vue`, `EditPanel.vue`; strings in `l10n`.
- **Interfaces:** `EditPanel` props `settings`, `layout: 'panel' | 'sheet'`, emits `change(id,
  value)`, `gesture-start`, `gesture-end`, `auto`, `toggle-grayscale`; *Later* rows from a list
  beside the registry.
- **Tests first:** one row per registered parameter in its group; the value text format; arrow keys
  step, Shift steps ten; double-click emits the neutral value; a group with a change shows its dot;
  the sheet shows one group and its tabs carry `aria-selected`; no hover-only control.
- **Accepted when:** matches the mockup at 427 px and 1440 px in the UI PR's screenshots; uses
  `@nextcloud/vue` parts where one fits and Nextcloud colour variables.
- **Depends on:** E1.
- **Model:** opus: UI against the binding design concept; the mockup removes the design judgement,
  the component boundaries still need care.

### E13: Edit in the loupe

- **Goal:** Open, change, save and cancel an edit of the shown picture.
- **Files:** `src/edit/EditScreen.vue`, `EditStage.vue`, `use-edit-session.ts`; `LoupeScreen.vue`
  switches to it; `ActionBar.vue` gains *Edit*; `src/logic/hotkeys.ts` gains `Shift+E`, `A` and the
  edit-mode map; the shortcut sheet.
- **Interfaces:** `useEditSession(picture)` returning the session, `save()`, `cancel()`, `settled`
  (a state the e2e waits on, no timing).
- **Tests first:** unit: the key map, save writes through `writeEdit` once per picture, a failed
  save keeps the screen open with the message, leaving by navigation saves, Cancel writes nothing
  (asserted on the recorded calls). e2e: enter, drag Exposure, Done, reload: the sidecar holds
  `crs:Exposure2012` and the loupe shows the edited render; `Ctrl+Z` after Done restores the
  previous sidecar content; Edit is absent on a read-only picture.
- **Accepted when:** no horizontal scroll at 427 px; the save follows the feedback concept.
- **Depends on:** E3, E9, E11, E12.
- **Model:** opus: the integration step, with the undo and failure paths.

### E14: Crop

- **Goal:** The crop tool.
- **Files:** `src/edit/CropOverlay.vue`, the Crop tab in `EditPanel.vue`, the turn and flip through
  the rotation flow (`src/sidecars/rotation-flow.ts`).
- **Interfaces:** `CropOverlay` props `crop`, `size`, `aspect`, emits `change` and gestures; pointer
  maths only through `geometry.ts`.
- **Tests first:** unit: handle roles and labels, keyboard moves of a focused handle, aspect chips
  emit the fitted crop. e2e: drag a corner, straighten, Done: the sidecar holds the crop of the E2
  convention and the loupe, the tile and the filmstrip show the cropped picture; a turn writes
  `tiff:Orientation` as LOUPE-004 does.
- **Accepted when:** usable with one thumb: handles 44 px on touch.
- **Depends on:** E4, E13.
- **Model:** opus: pointer handling on touch.

### E15: Before and after

- **Goal:** Hold for Before, and the split view.
- **Files:** `EditStage.vue`, a small `src/logic/edit/compare.ts` for the divider position and the
  before settings (neutral values, same geometry).
- **Interfaces:** `beforeOf(settings)`; renderer `draw(settings, view, { split })`.
- **Tests first:** unit: `beforeOf` keeps the crop and clears the rest; the long-press starts Before
  only without movement (injected clock). e2e: with the split at 50 % a probe left of it equals the
  unedited pixel and one right of it the edited one.
- **Accepted when:** pinch and pan still work while not holding.
- **Depends on:** E13.
- **Model:** sonnet.

### E16: Copy, Paste, Copy to next

- **Goal:** Choose what to copy in the Copy settings dialog and carry it to other pictures
  ([Copy settings](#copy-settings)).
- **Files:** `src/edit/CopySettingsDialog.vue` (on the shared dialog and checkbox parts, the
  tri-state as `indeterminate`), `use-edit-session.ts`, `ActionBar.vue` and the selection bar, a
  view-state key for the remembered selection, a job runner on the existing progress pieces for a
  selection.
- **Interfaces:** the dialog takes `settings` and `selection` and emits `copy(selection)` and
  `close`; `pasteEdit(pictures, clip)` returning a per-picture report.
- **Tests first:** unit: one row per group with its count and state (`aria-checked="mixed"`); the
  chevron shows the group's settings with their values and Back returns; Select applies a preset
  and shows Custom otherwise; confirm is `aria-disabled` with nothing checked and emits nothing
  (asserted on the recorded events); Enter confirms, Space toggles, Esc closes; the dialog opens
  with the stored selection; paste on one picture is one undo step; on a selection the report lists
  written, skipped (read-only) and failed pictures; Stop ends after the picture in flight and the
  report says how many were done. e2e: copy only Light, paste on a picture with its own crop and
  Saturation: the sidecar gains the Light values and keeps the rest; Copy to next opens no dialog
  and writes both sidecars.
- **Accepted when:** matches `phone-copy.png` and `desktop-copy.png`; no horizontal scroll at
  427 px; follows the feedback concept level F2 for the selection.
- **Depends on:** E11, E13.
- **Model:** opus: a dialog with keyboard and focus rules and a multi-file write with partial
  failure.

### E17: Edit in the XMP cache

- **Goal:** The grid knows which pictures are edited and how, without reading sidecars.
- **Files:** a new migration adding a nullable `edit` column (short JSON, length-limited) to
  `honeycomb_xmp_cache`, its schema fixture and `SchemaUpgradeTest` case, the release fixture;
  `lib/Db/XmpCacheMapper.php`, `lib/Domain/XmpCacheRow.php`, `lib/Service/Xmp/XmpCacheService.php`;
  `src/logic/xmp-cache.ts` (reader version bump so old rows are re-read).
- **Interfaces:** `XmpCacheRow.edit: string | null`; the listing carries it.
- **Tests first:** PHP: the migration is idempotent and passes the database limits of ADR 0055; a
  row with and without an edit round-trips; an over-long value is stored as null and logged. TS: the
  reader extracts the edit with `readEdit`, a sidecar without settings gives null, the version bump
  invalidates old rows.
- **Accepted when:** XMP-006 updated in the same PR.
- **Depends on:** E2.
- **Model:** opus: a migration is append-only and cannot be fixed after release.

### E18: Edited thumbnails in grid and filmstrip, the mark

- **Goal:** Grid tiles and filmstrip thumbnails show the edited look and the *Edited* mark, and
  follow every event in the table of [Edited thumbnails](#edited-thumbnails).
- **Files:** `src/logic/edit/thumb-key.ts` (the key and the choice of the source tier, pure),
  `src/logic/edit/thumb-cache.ts` (pure LRU with a byte bound), `src/logic/edit/thumb-queue.ts`
  (visible first, bounded, cancellable; the frame slot is injected), `src/edit/thumb-renderer.ts`
  (the shared WebGL context), `src/components/EditedThumb.vue` and `EditedMark.vue`, the tile and
  filmstrip components, the grid filter *Edited*.
- **Interfaces:** `thumbKey(photo, edit, tier, pipelineVersion): string`; `sourceTier(size, edit,
  tiers): Tier`; `createThumbCache(maxBytes)`; `createThumbQueue(render, slot)` with `request(key,
  job, visible)`, `cancel(key)` and `settled(): Promise<void>`; `renderThumb(source, settings,
  size): Promise<Blob>`. `EditedThumb` sets `data-edit-key` to the key it shows and
  `data-settled` when the shown picture belongs to that key: the seam the e2e tests assert on.
- **Tests first:** unit: the key changes with the edit, the etag, the tier and the pipeline version
  and with nothing else; a neutral edit gives the plain key; a crop that keeps a quarter picks the
  next tier; LRU eviction order and the byte bound; the queue serves visible requests first and
  drops a cancelled one (recorded calls); an unedited photo never reaches the renderer (recorded
  calls, proved to fail without the guard); a failed save returns the state to the last saved edit.
  e2e on the settled seam: after Done the tile's and the filmstrip thumbnail's probe pixel differ
  from the original and the mark shows; a 1:1 crop makes the tile square; Reset restores the
  original pixel and removes the mark; undo brings both back; a sidecar changed on the server shows
  after reload; the filter lists exactly the edited photos; with WebGL2 switched off the original
  shows with the mark.
- **Accepted when:** scrolling a grid of unedited photos creates no WebGL context; an edited
  thumbnail never shows its unedited picture first (asserted on the recorded sources of the
  `img`); the corner of the mark is settled against the existing tile marks in the design concept.
- **Depends on:** E9, E17.
- **Model:** opus: shared-context rendering, memory bounds and a deterministic seam.

### E19: Settings from other programs

- **Goal:** The *Edited elsewhere* chip, its note and the info sheet line.
- **Files:** `EditScreen.vue`, the loupe title row, the info sheet.
- **Interfaces:** reads `EditRead.foreign`.
- **Tests first:** a fixture sidecar with a tone curve shows the chip and the note; saving an edit
  on it leaves the curve byte-equal (e2e reads the file back); a sidecar with only tool defaults
  shows no chip.
- **Accepted when:** nothing foreign is ever removed, also by Reset.
- **Depends on:** E13.
- **Model:** sonnet.

### E20: Reference fixtures and the comparison

- **Goal:** The machinery of [How the look is verified](#how-the-look-is-verified), ready for the
  owner's exports.
- **Files:** `scripts/edit-fixtures.mjs`, `scripts/edit-compare.mjs`, `tests/fixtures/edit/samples/`
  (CC0 pictures with a `SOURCES.md` and a `REUSE.toml` entry), `tests/js/logic/edit/look.test.ts`, a
  developer runbook `docs/dev/edit-look.md` for the export.
- **Interfaces:** `compareRenders(a, b): { mean, p95 }` in `src/logic/edit/colour.ts`.
- **Tests first:** the comparison gives 0 for equal grids and the known value for a fixed colour
  pair; the fixture list is generated from the registry, so a new adjustment without fixtures fails;
  the look test skips nothing: without reference files it fails with the message that names the
  runbook, and the PR that adds the script adds the references.
- **Accepted when:** the owner has exported the fixtures once (the only manual step of the plan).
- **Depends on:** E8; the owner's exports.
- **Model:** opus: test design that must not be false-green.

### E21: Fit the look

- **Goal:** Fit every stage's constants to the references and fix the tolerances.
- **Files:** `scripts/edit-fit.mjs`, constants in `adjustments/*.ts`,
  `tests/fixtures/edit/tolerance.json`, this section of the spec with the reached numbers.
- **Interfaces:** none new.
- **Tests first:** the look test at the new limits; the Auto recovery and do-little tests on the
  sample pictures; a test that the limits in `tolerance.json` never exceed the previous commit's is
  part of `scripts/` conventions.
- **Accepted when:** the owner has seen the worst fixture of each group side by side and the Auto
  contact sheet; reached numbers are in EDIT-002.
- **Depends on:** E10, E20.
- **Model:** fable or opus: the one step that needs judgement about look, and where a formula may
  have to change shape rather than constants.

### E22: Documentation and release notes

- **Goal:** User manual chapter *Editing*, the shortcut sheet, `06-xmp-interop.md` (the properties
  honeycomb writes and who reads them), specs set to implemented.
- **Files:** `docs/user/`, `docs/dev/06-xmp-interop.md`, `docs/dev/specs/edit/`.
- **Interfaces:** none.
- **Tests first:** `scripts/specs.sh`: every criterion has a marked test.
- **Accepted when:** no criterion ends in `(gap)`.
- **Depends on:** all above.
- **Model:** sonnet.

### E23: Edited thumbnails in every other view

- **Goal:** No small picture in honeycomb shows an edited photo unedited: series and similar-photo
  groups, Duplicates, Browse, the pictures in dialogs and toasts.
- **Files:** the components of those views switch to `EditedThumb`; a convention script
  `scripts/thumbnails.sh` (with its gate test) that fails when a component outside `EditedThumb`
  builds a preview URL for an `img`.
- **Interfaces:** none new.
- **Tests first:** the gate test with a fixture component that breaks the rule; per view one e2e
  that an edited photo's thumbnail carries `data-edit-key` of its edit and the mark.
- **Accepted when:** the gate lists no exception.
- **Depends on:** E18.
- **Model:** sonnet: a mechanical sweep behind a gate.

### E24: Export logic: name, size, JPEG metadata

- **Goal:** Everything of Export that needs no DOM and no network.
- **Files:** `src/logic/export/name.ts`, `size.ts`, `jpeg-metadata.ts`, `options.ts` (the
  constants: sizes, qualities, suffixes, the forbidden characters), fixtures under
  `tests/fixtures/export/` (small generated JPEGs with EXIF, GPS, a thumbnail and an orientation).
- **Interfaces:** `defaultExportName(stem, hasEdit): string`; `exportNameError(name): NameError |
  null`; `freeName(name, taken: ReadonlySet<string>): string`; `exportSize(oriented: Size, crop,
  longEdge: number | null, limit: number): Size`; `withMetadata(encoded: Uint8Array, original:
  Uint8Array, opts: { size: Size; removeLocation: boolean }): Uint8Array`.
- **Tests first:** names: the counter after `-2` is `-3`, `-9` to `-10`, a name that already
  ends in a counter, case-insensitive clash, the original's own name, every forbidden character,
  empty and blank, a name of the maximum length; sizes: never larger than the source, the crop and a
  quarter turn swap the edges, the device limit caps *Original*; metadata, read back with the
  repository's EXIF reader: the date and the camera are kept, orientation is 1, the dimensions are
  the new ones, no embedded thumbnail, no `crs:` property, GPS kept by default and absent when
  removed, an original without EXIF gives a valid JPEG, a truncated original fails with the typed
  error and writes nothing.
- **Accepted when:** the coverage gate holds for `src/logic/export/`; ExifTool in the interop job
  reads the fixtures' output without a warning.
- **Depends on:** E1, E4.
- **Model:** opus: a binary format where a wrong byte is silent.

### E25: Export dialog, full-size render, download

- **Goal:** The dialog of the mockup with the *Download* target, working on the real picture.
- **Files:** `src/components/ExportDialog.vue`, `src/edit/export-render.ts` (full-size render and
  canvas encoding, the canvas limit measured once), `src/composables/useExport.ts`, the loupe title
  row and Edit's rail and menu, the shortcut sheet.
- **Interfaces:** `renderExport(source, settings, size, quality): Promise<Uint8Array>`;
  `useExport()` with `open(photo)`, `options`, `summary`, `run()` and a `settled` state.
- **Tests first:** component: the defaults, the name error disables *Export* with its message, a
  size above the photo is not offered, the summary follows the crop and the size, Export inside Edit
  saves first (recorded order of calls); e2e: the downloaded file is a JPEG of the summary's
  dimensions whose probe pixel matches the loupe's within the tolerance, the original's bytes are
  unchanged (hash before and after), the dialog fits a 427 px viewport without horizontal scroll.
- **Accepted when:** an export at *Original* of the largest test picture finishes on the tablet
  profile; the measured canvas limit and the fallback are in the spec.
- **Depends on:** E9, E13, E24.
- **Model:** opus: memory limits and a new dialog under the design concept.

### E26: Export into a Nextcloud folder

- **Goal:** The *Nextcloud folder* target: pick a folder, upload with progress and *Stop*, never
  replace, undo into the trash bin.
- **Files:** `lib/Controller/ExportController.php`, `lib/Service/ExportService.php`, the route, the
  OpenAPI entry, `src/api/exports.ts`, `ExportDialog.vue` (folder row with `FolderPicker.vue`),
  the view state field for the last folder, the user manual chapter *Export*, an ADR for the
  endpoint's shape if it differs from ADR 0124's sketch.
- **Interfaces:** `POST /api/v1/exports` (multipart: `folder`, `name`, `file`) answers `201`
  with `{ fileId, path, name }`; errors as typed codes: folder missing, folder read-only, name
  invalid, not a JPEG, too large, quota. `ExportService::store(string $folder, string $name,
  string $bytes): ExportedFile` writes through `OCP\Files` only, create-only, and picks the free
  name itself.
- **Tests first:** PHPUnit: a taken name gives `-2` and the existing file's bytes are unchanged; two
  stores of the same name give two files; a path outside the user's folder, a read-only folder, a
  shared folder without create permission, a missing folder, a body that is not a JPEG (checked by
  its first bytes), a name with a slash, a full quota: each its own typed error and **no file**
  (asserted on the folder's listing). e2e: export, the file is in the folder with the reported name;
  *Stop* during the upload leaves the folder's listing unchanged; *Undo* moves the copy to the trash
  bin and only the copy; the last folder is offered again after a reload.
- **Accepted when:** no code path can overwrite (review item: no `putContent` on an existing
  node); the upload size the server accepts is measured against the largest *Best* export and the
  limit's message is in the user's words.
- **Depends on:** E25.
- **Model:** opus: a writing endpoint with failure paths (rule 1, safety-critical).

### E27: Export of a selection

- **Goal:** Export the selected photos of the grid into one folder with one set of options.
- **Files:** the grid's selection bar, `useExport.ts` (a queue), the job display of the feedback
  concept.
- **Interfaces:** `runMany(photos, options)` reporting per photo.
- **Tests first:** the queue exports in order, Stop ends after the current photo and reports what
  was written, a failure on one photo is reported by name and the others continue, names that clash
  inside the selection get counters.
- **Accepted when:** the end message names the folder, the number written and each failure.
- **Depends on:** E16, E26.
- **Model:** opus.

### E28: A tooltip on every control

- **Goal:** Every control of honeycomb has an `AppTooltip` with its name and key
  ([Tooltips](#tooltips)); the editing UI (E12 to E16, E25, E30) uses it from its first PR.
- **Files:** `src/components/AppTooltip.vue` and its directive, a pure
  `src/logic/tooltip-press.ts` (the long press: start, move, end, cancel, with the events' time
  stamps), the views that still carry a native `title` (71 in `src/**/*.vue` today), an eslint
  rule `no-native-title`, `docs/dev/design-concept.md` §4 for the hold-and-drag exception.
- **Interfaces:** `tooltipPress(config)` returning `show`, `suppressClick` and `cancel`
  decisions from pointer events; the directive takes the text, the key and `hold: true` for
  controls whose own gesture is a hold or a drag.
- **Tests first:** unit: 500 ms held shows and marks the following click as swallowed; 499 ms does
  neither; a move of more than 10 px cancels; a second finger cancels; a `hold` control never shows
  on touch; an `aria-disabled` control shows its reason and emits no click (recorded events). Lint:
  a fixture with `title` on a button fails. e2e (touch project): a long press on *Edit* shows the
  bubble and the loupe stays, a tap afterwards opens Edit; Pick keeps APP-002.10 (a press
  decides); the bubble is inside the viewport at 427 px and above an open dialog.
- **Accepted when:** no native `title` on an interactive element is left; every button, tab,
  slider and menu entry of the editing UI has a tooltip in the UI PR's screenshots.
- **Depends on:** E0; independent of the other steps.
- **Model:** opus for the press logic and the directive; the sweep over the views can be handed to
  sonnet as a second PR.

### E29: Info overlay logic: RGB histogram, two-finger tap, state

- **Goal:** The pure parts of the [info overlay](#info-overlay).
- **Files:** `src/logic/histogram.ts` (`rgbHistogram`), `src/logic/loupe-gesture.ts` (the
  two-finger tap), `src/logic/info-overlay.ts` (states, next state, the detail lines),
  `src/logic/view-state.ts` (the key `info_overlay`).
- **Interfaces:** `rgbHistogram(pixels)` returning three arrays of `HISTOGRAM_BINS` and the peak
  without the end bins; `nextInfoState(state)`; `infoLines(photo, position, total, edited)`; the
  gesture reports `two-finger-tap`.
- **Tests first:** a pure red grid fills only the red curve's last bin; an empty grid gives zeros
  and a peak that does not divide by zero; a clipped picture's end bins do not flatten the rest; the
  cycle is histogram, details, off, histogram; an unknown stored value reads as off; lines for
  edited and original, for each flag, for 0 and 5 stars, for a photo without a capture time, and
  "10 of 12"; two fingers down and up inside 350 ms without travel is a tap, at 351 ms is not, with
  13 px of travel is not, a pinch is not, one finger is not, three fingers are not.
- **Accepted when:** no DOM, no clock; the coverage gate holds.
- **Depends on:** E0.
- **Model:** sonnet.

### E30: Info overlay in the loupe and in Edit

- **Goal:** Show and step the overlay.
- **Files:** `src/components/InfoOverlay.vue` (a canvas for the histogram, the text lines, the
  shared `StarRating` read-only), `LoupeTitleRow.vue` (the button, with its tooltip),
  `EditScreen.vue` and its menu, `src/logic/hotkeys.ts` (`info-overlay`, `Shift+I`) and the
  shortcut sheet, the renderer's small read-back for the histogram.
- **Interfaces:** `InfoOverlay` props `state`, `histogram`, `lines`; the renderer gains
  `sample(maxEdge)` returning the pixels of the shown picture.
- **Tests first:** unit: the button is `aria-pressed` while a state is on; each state renders its
  part and off renders nothing; the overlay has `pointer-events: none` as a class the test asserts;
  the state is written to the view state once per change (recorded calls). e2e: `Shift+I` twice
  shows the details of the shown photo, the next photo shows its own details without another key;
  after a reload the state is still details; in Edit the histogram's data changes after an Exposure
  drag has settled (`settled` of E13, no timing); touch project: a two-finger tap steps the
  state and a pinch does not.
- **Accepted when:** matches `*-info-histogram.png` and `*-info-details.png`; the histogram costs
  no extra full-size render (it reads the small sample); no horizontal scroll at 427 px.
- **Depends on:** E13, E29; without an edit the overlay works on the plain preview, so the loupe
  part can ship before E13 if wanted.
- **Model:** opus: touches the loupe's gestures and the renderer.

### Later, each one adjustment or one view

Tone curve (`adjustments/curve.ts` and a curve widget), white balance picker, colour mixer with the
grey mixer, colour grading, grain, noise reduction on a rendered file, the remaining vignette and sharpening
parameters, presets, straighten by a drawn line, a history list, a luminance curve in the histogram,
and colour management for wide-gamut files. Each is one registered file plus its panel widget where
the generic slider row is not enough; none needs a change of the settings model or the sidecar
rules. For Export: WebP and AVIF, the device's share sheet, export presets, and a thumbnail cache
that survives a reload (the browser's Cache storage under the same key).

## Decisions (self)

Decided by recommendation, as the task asks; the owner can overturn any of them at sign-off.

1. **One vocabulary: crs only.** The first draft's `honeycomb:Edit` struct beside the crs properties
   is dropped; two copies can disagree.
2. *(Narrowed by decision 70.)* **Temp and Tint are increments** (`IncrementalTemperature`,
   `IncrementalTint`) for every picture,
   because honeycomb only ever renders an already rendered image. The first draft kept them out of a
   RAW's sidecar; writing them is harmless (a RAW developer ignores them) and keeps one rule.
3. **Foreign settings are preserved and Edit stays enabled**, with the chip *Edited elsewhere*; the
   first draft disabled Edit.
4. **v1 is wider than the first draft:** it adds Auto, Black and white, Texture, Clarity, Dehaze,
   Vignette, Sharpening and flip, because the owner asked for the editor they know, and each is one
   module of the same pipeline.
5. **Later rows are shown disabled** with a *Later* chip so the owner can say what they miss;
   **never** rows are not shown.
6. **Glow is never, for now:** no crs property of that name is documented in ExifTool's table.
7. **The mockup is a folder of plain scripts** that runs from a file URL: no build, no modules,
   sample pictures embedded, so the owner can open it on a phone from Nextcloud.
8. **Layout switch at 900 px:** side panel with accordion and tool rail above, bottom sheet with
   tabs and a fixed height below. A fixed sheet height keeps the photo from jumping when the group
   changes.
9. **Copy settings carries what is checked** (changed after the owner's review, see 43 to 48). The
   first rule, never crop, angle or orientation, lives on as the default selection.
10. **Before keeps the crop,** so before and after line up pixel for pixel.
11. **Done, Enter and Esc save; only Cancel discards.** While culling, losing an edit by a reflex
    Esc costs more than an unwanted save, which one undo takes back.
12. **Stepping to the next picture inside Edit saves and stays in Edit.**
13. **Auto sets Light and Colour only,** never Dehaze, Effects, Detail or the crop, and is one undo
    step.
14. **Auto is a readable algorithm, not a model:** deterministic, testable, tunable; judged by
    recovery of degraded pictures, by doing little on good ones, and by the owner's eye.
15. **Every adjustment carries its shader and its reference function in one file;** the TypeScript
    reference is the truth, the shader is tested against it, and the reference is fitted to exported
    renders.
16. **The tolerance is ΔE00 (mean and 95th percentile) per fixture, ratcheting down.** The numbers
    in this document are targets until step E21 reports what is reachable.
17. **Edited tiles are rendered in the browser** from the 256 px preview and cached in memory; the
    server stores no edited image.
18. **The XMP cache gets one `edit` column** with the settings as short JSON instead of a flag and a
    hash: the tile needs the values anyway.
19. **Editing is a sibling screen of the loupe,** not more code in `PhotoLoupe.vue`, which is at the
    size limit.
20. **Quarter turns and the flip use `tiff:Orientation`** and the existing rotation path; only the
    free angle is a crs value.
21. **Unverified facts are pinned by a fixture, not written from memory:** the process version
    string, the crop corner convention, the sign of `CropAngle`, and whether a RAW developer ignores
    the increments. Step E2 settles them before anything is written to a real sidecar.
22. **While dragging, the preview renders at one device pixel per CSS pixel** and at full resolution
    on release.
23. **The sample pictures are CC0 photographs from Wikimedia Commons,** degraded on purpose where
    the mockup needs something to fix; sources and changes are in the mockup's `SOURCES.md`. No
    picture of the owner's library and none of the reference screenshots is in the repository.
24. **No pull request yet:** the branch is pushed for the owner to test the mockup; the
    requirements, the glossary and the ADR status change in E0 after approval (done 2026-12-21).

25. **Export is in v1** (owner's addition of 2026-12-20), with two targets: a Nextcloud folder and a
    download. The first draft had it as a later phase.
26. **Export never replaces a file and has no *Replace* choice.** A taken name gets the next free
    counter, the dialog says so beforehand, and the server picks the free name again when it writes.
    One rule also protects the original from its own name.
27. **JPEG only in v1,** 8 bit, sRGB: it is what every recipient opens. Quality is three named
    steps (Best 95, High 90, Small 80; default High) instead of a number slider, size is Original,
    2560 or 1600 px on the long edge (default Original), never enlarged.
28. **The default name is `<name>-edited`** (`-export` without an edit), editable, with a fixed
    `.jpg`. It reads plainly in a file list and its stem does not pair with the RAW. The digiKam
    version name of the first draft (`_v1`) and `xmpMM:DerivedFrom` are dropped: the copy is an
    ordinary photo, not a version honeycomb tracks.
29. **The folder defaults to the photo's own folder, then to the last one used,** kept per user.
    No fixed "Exports" folder: the owner picks once and it sticks.
30. **The copy keeps the capture data and, by default, the location;** a checkbox removes the
    location for a copy that is passed on. It is off by default because an export into the owner's
    own Nextcloud is the common case and silently losing data is worse.
31. **The copy carries no `crs:` settings, no rating and no decision,** and no embedded thumbnail,
    so nothing applies the edit twice or shows the unedited picture.
32. **The browser renders the export,** through the same pipeline as the loupe; the server only
    stores the bytes, create-only, through `OCP\Files`. It keeps the backend thin (ADR 0006) and
    guarantees the copy looks like the screen. The cost is the device's canvas limit, which caps
    *Original* honestly instead of adding a JPEG encoder dependency.
33. **Export inside Edit saves the edit first,** so the sidecar and the copy cannot disagree.
34. **Export is `Shift+S`** and sits in the loupe's title row and Edit's rail; a folder export is an
    upload with progress and Stop and an Undo into the trash bin, a download has no Undo.
35. **Export of a selection, other formats and the share sheet come later** (E27 and the Later
    list); one photo at a time covers the owner's request.
36. **Every thumbnail shows the edit** (owner's addition of 2026-12-20), through one shared
    component, and a gate (E23) keeps a new view from showing the original by mistake.
37. **Thumbnails stay rendered in the browser;** nothing is written for them, so the original and
    Nextcloud's previews are untouched and Reset is free. A server-side render was rejected again:
    it needs an image library in the backend and a second implementation of the look.
38. **A thumbnail is made again exactly when its key changes:** file id, source version, edit
    digest, size tier, pipeline version. The app's own changes apply at once (optimistic, taken
    back if the save fails); a change from outside arrives with the XMP cache row.
39. **An edited thumbnail never shows the unedited picture while it renders;** a placeholder of the
    result's shape stands in. Without WebGL2 the original shows with the mark.
40. **The mark is a small sliders badge with the accessible name "Edited",** a shape rather than a
    colour; top right in the mockup, the final corner is settled in E18 against the existing marks.
41. **Outside honeycomb thumbnails show the original;** Export is the way to get edited pixels into
    Nextcloud Files, Photos or a share.
42. **The cache is in memory in v1** (encoded images, bounded by bytes); a cache that survives a
    reload is on the Later list, once the pipeline version is stable after E21.
43. **Copy settings is a dialog like the reference editor's** (owner's review): X left, round
    confirm right, a Select menu, a tri-state row per group with count and chevron, a second level
    per adjustment. It is a bottom sheet on a phone and a centred dialog from 600 px.
44. **Six groups, twenty settings, honeycomb's own:** Crop (Crop frame, Straighten), Light (6),
    Colour (4 and Black and white, where its switch sits in the panel), Effects (Texture, Clarity,
    Dehaze, Vignette), Detail (Sharpening), Geometry (Rotate, Flip). Vignette is one setting that
    carries Midpoint and Feather, since a midpoint without its amount means nothing. Detail has one
    setting and is a plain row. No Profile, Optics, Masking or Healing: honeycomb has none.
45. **Crop and Geometry are unchecked by default,** everything else checked: a pasted crop is
    usually wrong for the next frame, and the look is what a series shares. The selection is
    remembered per user, so whoever wants the crop checks it once.
46. **Modified means different from neutral on the source photo,** not different from the last
    save. The Select menu shows *Custom* when no preset matches.
47. **Copy to next and Paste never open the dialog;** they use the remembered selection. A dialog
    on every photo of a series would undo the speed the function exists for.
48. **A checked setting is pasted even at its neutral value,** and a pasted crop travels as a share
    of the photo and is fitted to the target, so paste gives the same result on every photo shape.
49. **In the dialog Enter confirms and Space toggles;** with nothing checked the confirm button is
    dimmed and says why, instead of copying an empty set.
50. **Every control has a tooltip, also one with a visible label,** through the existing
    `AppTooltip` and its timings (400 ms hover, focus, 500 ms long press). The mockup's native
    `title` attributes are gone.
51. **A long press shows the bubble and swallows the click that follows,** so asking what a button
    does can never run it; the bubble stays 1.5 s after the finger lifts; 10 px of travel cancels.
52. **Hold and drag controls show no tooltip on a long press** (Before, sliders, crop handles): the
    hold is their action. They keep hover and focus. The design concept gets this sentence in E28.
53. **A control that cannot run stays focusable and says why** (`aria-disabled`, not `disabled`),
    as the design concept asks; a disabled button could show no bubble at all.
54. **E28 covers all of honeycomb, not only the editor,** because the owner asked for every
    tappable element; 71 native `title` attributes are left in the views today.
55. **Info overlay order: histogram, details, off; off at first.** The state is kept per user and
    across photos, in the loupe and in Edit.
56. **The overlay's key is `Shift+I`,** because `I` is the Info panel of the loupe. The button
    sits in the title row; inside Edit on a phone it is in the ⋮ menu, as the top bar is full.
57. **The histogram shows the picture as shown:** the edit, live, and the original while Before is
    held. Three overlaid curves on 64 bins, scaled to the peak without the two end bins so that a
    clipped sky does not flatten the rest.
58. **A two-finger tap is 350 ms and 12 px at most,** recognised in the loupe's gesture logic from
    the events' time stamps, and off in the crop tool. One finger keeps its meaning.
59. **The details are text without a panel,** as in the reference: position and state, name, date
    and time taken, flag and stars. They use the glossary's flag words.
60. **The phone loupe has no Copy settings button;** on a phone copy and paste live in the ⋮ menu of
    Edit, as before, and `Shift+C` works wherever a keyboard is attached.

61. **Step E0 (2026-12-21) takes the approved mockup v2 as it is.** The owner approved it without
    further changes, so the specs carry the concept with decisions 1 to 60; no other change from the
    mockup test was worked in.
62. **Nine specs as planned, and a criteria column in the build plan** instead of criteria lists in
    each step, so a step names its criteria in one place and `TODO.md` repeats them.
63. **The decision controls keep APP-002.10** (owner 2026-12-09): a long press on Pick, Reject,
    Unflag, a star or a swatch decides and shows no tooltip. Decision 51 holds for every other
    control; E28's touch test long-presses *Edit* instead of Pick.
64. **E28's rules for all of honeycomb are gaps of APP-002** (APP-002.12 to .16), not a tenth EDIT
    spec: the tooltip is one shared component, and its spec is where a reader looks.
65. **The file an export writes is an *exported copy*** in the glossary, because *copy* is already
    the action of MOVE-006; the dialog's own text may still say "the copy".
66. **`doc-duty.map` gains rules only for documents that exist:** `src/logic/edit/crs.ts` and
    `src/logic/xmp/edit-merge.ts` go with `docs/dev/06-xmp-interop.md`. A rule to a missing
    document fails `scripts/doc-duty.sh`, so E22 (the chapter *Editing*) and E26 (the chapter
    *Export*) add the rules for `src/edit/`, `src/logic/export/` and the export endpoint with
    their chapters.
67. **One `TODO.md` item per step,** appended to the end of *Milestones* in plan order, each
    naming its criteria; E28 and E29 depend on nothing and can be taken at once.
68. *(Superseded in part by decision 71.)* **§1.10 is narrowed, not deleted:** RAW development,
    local edits, lens corrections and profiles
    stay non-goals, and §1.11 names the editing scope and points here.
69. **The E0 pull request targets `main`** and carries the concept branch's commits with it, so the
    concept, the mockup and their sign-off land together in one squash commit; the branch
    `concept/minimal-edit` has no pull request of its own.

70. **(2026-12-21.) The edit has an input kind.** A picture with a RAW of a supported camera
    is edited from the RAW's sensor data, every other picture from its rendered file. Increments are
    the white balance of rendered pictures only; a RAW uses the absolute properties. One registry,
    one panel, one sidecar vocabulary, one pipeline tail; the head differs.
71. **(2026-12-21.) RAW develop, the camera's own lens corrections and honeycomb's own
    profiles are in scope** by the owner's request; local edits stay out. The decisions that are
    RAW-specific are in [`raw-develop.md`](raw-develop.md#decisions-self).
72. **(2026-12-21.) One task list.** [`edit-tasks.md`](edit-tasks.md) replaces the order of
    the steps E1 to E30; the step sections stay as detail.
73. **(2026-12-22.) A video has no edit.** Videos are listed as single pictures (ADR 0125), and
    pixel work never runs on one: Edit is not offered on a video, a video has no input kind, and
    Paste and Export on a selection leave it out (Paste reports it as skipped). Stepping onto one
    inside Edit saves and closes Edit, *Copy to next* is dimmed before one, and it has no histogram.

## Glossary words (added to the glossary in E0)

- **Edit:** the saved settings of a picture (light, colour, effects, detail, crop); the original
  stays unchanged.
- **Edited:** the mark on a picture that has an edit. **Edited elsewhere:** the mark on a picture
  whose sidecar holds settings honeycomb does not render.
- **Auto:** sets the Light and Colour sliders from the picture.
- **Copy settings, Paste settings, Copy to next, Reset edit:** take the checked settings of an edit,
  put them on other pictures, put them on the next picture, remove the edit.
- **Info overlay:** the histogram or the details shown over the photo. Not the Info panel and not
  the tile info.
- **Before:** the unedited look, shown while held or in the split view.
- **Export:** write a new JPEG with the edit applied, into a Nextcloud folder or as a download.
  **Exported copy:** the file an export wrote; the original is never replaced (*copy* alone is the
  action of MOVE-006).

## Out of scope

*(Until 2026-12-21 this list also named developing RAW data, lens corrections and profiles; with
[`raw-develop.md`](raw-develop.md) approved, developing RAW data, the camera's own lens corrections
and honeycomb's own profiles are in scope.)*

Local edits of any kind, a lens profile database, vendor camera profiles, edit versions, replacing
the original with its edited picture, editing in Browse's protected views (read-only stays
read-only), editing Immich assets (ADR 0041: honeycomb does not write to Immich), and editing
videos (decision 73).

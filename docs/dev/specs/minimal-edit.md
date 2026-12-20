<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Minimal edit in the loupe (concept)

- Status: proposal, awaiting the owner's sign-off of this concept and its mockups (ADR 0003)
- Date: 2026-12-20
- Mockups: [`docs/dev/mockup/minimal-edit/`](../mockup/minimal-edit/index.html), phone and desktop
  renders beside each screen
- Proposed ADR: 0124 (written after sign-off, see [Phased plan](#phased-plan))
- Reads against: [requirements](../01-requirements.md), [workflow](../02-workflow.md),
  [XMP interop](../06-xmp-interop.md), [design concept](../design-concept.md), ADR 0008, 0032,
  0067, 0089, LOUPE-004, IMAGES-001

This is a concept, not a spec of merged code: it has no criteria IDs and sits outside the spec
folders that `scripts/specs.sh` checks. Each phase below writes its own spec
(`docs/dev/specs/edit/EDIT-00n-*.md`) when it is built.

## Why

The owner used to cull in a mobile photo editor and made small edits on the way: a crop, a
straightened horizon, a little more exposure, lifted shadows. A quick edit often decides whether a
photo is kept: a dark but sharp photo looks like a reject until its shadows are lifted. honeycomb
should allow that much editing inside the culling flow, without leaving the loupe and without
becoming a RAW developer.

### Conflict with the non-goals

[Requirements §1.10](../01-requirements.md) says honeycomb does **not** edit pictures, "now or
later", and that it must not be proposed. The owner's request of 2026-12-20 overrides that line.
This concept therefore proposes, on sign-off:

- a new section *1.11 Minimal edit (owner request 2026-12-20)* in the requirements with the scope
  below, and §1.10 narrowed to "no developing beyond the minimal edit of §1.11: no masks, healing,
  lens corrections, profiles, sharpening or noise reduction";
- ADR 0124 recording the storage and rendering decisions below.

Neither is changed before the owner signs off, so the requirements stay true for every other
session meanwhile.

## What the owner gets

- **Edit** in the loupe (button between Reject and Pick, key `Shift+E`), on a phone with one hand.
- **Crop** with fixed aspects, **straighten** (±45°) and **rotate** by 90°.
- **Light:** Exposure, Contrast, Highlights, Shadows, Whites, Blacks.
- **Colour:** Warmth, Tint, Vibrance, Saturation.
- **Before / after:** hold to see the original; on desktop also side by side.
- **Undo** inside the edit, **Reset**, and the whole saved edit undoable with `Ctrl+Z` and the
  toast.
- **Copy edit** to the next photo, the next photos of the series or a grid selection.
- The **grid, filmstrip and loupe show the edited look**, with a small *Edited* mark.
- The **original file is never changed.** The edit is a set of numbers in the XMP sidecar, written
  in the same words Lightroom uses, so crs-aware programs can show the same edit.

## Features of a mobile editor: v1, later, never

The reference is the editing feature set of the Lightroom mobile app as of 2026. Adobe's help pages
refuse automated reads (HTTP 403), so the list below comes from search snippets and third-party
guides and is **unverified against Adobe's own documentation** where marked *(u)*. The panel names
only place the feature here; the honeycomb UI uses its own words and icons.

| Feature (editor panel) | honeycomb | Reason |
|---|---|---|
| Crop, aspect presets, turn frame (Crop) | **v1** | Framing decides keep or reject; cheap; crs `CropTop/Left/Bottom/Right` |
| Straighten, level by a drawn line (Crop) | **v1** | A tilted horizon is the most common quick fix; crs `CropAngle` |
| Rotate 90° (Crop) | **v1** | Exists already (LOUPE-004, `tiff:Orientation`); shown in the crop tab |
| Flip horizontal / vertical (Crop) | later | Rare in culling; needs orientation values beyond LOUPE-004 |
| Exposure, Contrast (Light) | **v1** | Core of "is this photo usable"; `Exposure2012`, `Contrast2012` |
| Highlights, Shadows, Whites, Blacks (Light) | **v1** | Lifted shadows and pulled highlights save most photos; the 2012 sliders |
| Point / parametric tone curve (Light) | later | Precise but slow on a phone; `ToneCurvePV2012` is a point list, easy to store later |
| Auto (Light) | later | Lightroom's Auto is a trained model *(u)*; a histogram auto of our own can come later, named as such |
| White balance: temperature, tint (Colour) | **v1** | Colour casts decide keepers; JPEG: `IncrementalTemperature/Tint` |
| White balance picker (Colour) | later | Needs a pick-a-neutral-point gesture; after v1 proves the WB model |
| Vibrance, Saturation (Colour) | **v1** | Cheap, global, well understood |
| Colour mixer / HSL (Colour) | later | Eight hues × three sliders crowd a phone panel; not a culling decision |
| Colour grading (Colour) | later | Creative, not corrective |
| Texture, Clarity, Dehaze (Effects) | later | Local-contrast operators, slow on large tiers and hard to match the look |
| Vignette (Effects) | later | Simple and darktable imports it (`PostCropVignette*`), but rarely decides a keep |
| Grain (Effects) | never | Creative, invisible at culling sizes |
| Sharpening, noise reduction (Detail) | never | Invisible at tier sizes; belongs to export from a real developer |
| Lens corrections, chromatic aberration (Optics) | never | Needs lens profiles; RAW developers do this |
| Geometry, Upright, guided upright (Geometry) | never | Perspective warp, profile-dependent, beyond "minimal" |
| Masks: brush, linear, radial, subject, sky (Masking) | never | Local edits are developing, not culling; AI masks need models |
| Remove / heal / clone (Remove) | never | Retouching; changes pixels the owner cannot check at culling sizes |
| Lens blur (Effects) *(u)* | never | AI depth, heavy, creative |
| Profiles, creative profiles | never | Proprietary looks; honeycomb shows the camera's JPEG look |
| Presets (Adobe's and the user's) | later | honeycomb's own saved edits later; Adobe preset packs never (proprietary) |
| Copy / paste settings *(u)* | **v1** | The fastest way through a series shot in the same light |
| Before / after | **v1** | Needed to judge an edit; hold to compare is a familiar pattern |
| Reset (all, per slider) | **v1** | Safety net next to undo |
| Edit history / step undo | **v1**, in the session | Undo and redo while editing; the saved edit is one `Ctrl+Z` step |
| Versions (named edit states) *(u)* | never | digiKam keeps versions as files; honeycomb keeps one edit per photo |
| Export / save an edited copy | later | Needed once others must see the edit (see [Export](#export)); not to decide a keep |

## The edit model

One edit per picture (the pair: JPEG, RAW and their sidecars). The values, ranges and slider
semantics are those of Adobe's Process 2012 settings in the `crs:` namespace
(`http://ns.adobe.com/camera-raw-settings/1.0/`, ExifTool `lib/Image/ExifTool/XMP.pm` line 114,
commit 1d97818), so a stored number means what it means in Lightroom.

| UI name | crs property | Range, step | Neutral | ExifTool type |
|---|---|---|---|---|
| Exposure | `Exposure2012` | −5.00 … +5.00 EV, 0.05 | 0 | real |
| Contrast | `Contrast2012` | −100 … +100, 1 | 0 | integer |
| Highlights | `Highlights2012` | −100 … +100, 1 | 0 | integer |
| Shadows | `Shadows2012` | −100 … +100, 1 | 0 | integer |
| Whites | `Whites2012` | −100 … +100, 1 | 0 | integer |
| Blacks | `Blacks2012` | −100 … +100, 1 | 0 | integer |
| Warmth (JPEG, HEIC) | `IncrementalTemperature` | −100 … +100, 1 | 0 | integer |
| Tint (JPEG, HEIC) | `IncrementalTint` | −100 … +100, 1 | 0 | integer |
| Vibrance | `Vibrance` | −100 … +100, 1 | 0 | integer |
| Saturation | `Saturation` | −100 … +100, 1 | 0 | integer |
| Crop | `HasCrop`, `CropTop`, `CropLeft`, `CropBottom`, `CropRight` | 0 … 1 of the image | no crop | boolean, real |
| Straighten | `CropAngle` | −45 … +45°, 0.1 | 0 | real |
| Aspect lock | none; the chosen aspect is honeycomb's own (`CropConstrainToWarp` stays 0) | – | – | – |
| Rotate 90° | `tiff:Orientation` (LOUPE-004) | 1, 3, 6, 8 | 1 | integer |

Besides the values honeycomb writes `crs:HasSettings="True"`, `crs:ProcessVersion` and
`crs:WhiteBalance="Custom"` when Warmth or Tint is set. Three details are fixed by a **reference
fixture**, a sidecar the owner writes once in Lightroom on a generated sample image, committed in
phase E1: the exact `ProcessVersion` value (current Lightroom versions write a value like `15.4`,
unverified); the crop frame, that is whether `Crop*` is measured in the stored or the oriented
image and which way `CropAngle` turns (darktable's `src/develop/lightroom.c` near line 1824 hints
at the stored frame); and the JPEG white-balance words.

The same values are also kept in honeycomb's namespace (ADR 0008) as one struct, so honeycomb
does not depend on another program's vocabulary to read its own edit back:

```xml
<honeycomb:Edit rdf:parseType="Resource">
  <honeycomb:EditVersion>1</honeycomb:EditVersion>
  <honeycomb:Exposure>0.45</honeycomb:Exposure>
  <honeycomb:Shadows>42</honeycomb:Shadows>
  <honeycomb:Warmth>8</honeycomb:Warmth>
  <honeycomb:CropAngle>2.4</honeycomb:CropAngle>
</honeycomb:Edit>
```

Only non-neutral values are written; an edit back at neutral removes the struct and the `crs:`
properties honeycomb wrote.

### RAW white balance

For a RAW file Lightroom stores white balance as an absolute `crs:Temperature` (Kelvin) and
`crs:Tint`. honeycomb never develops the RAW and does not know the as-shot Kelvin, so it cannot
write a correct absolute value. Warmth and Tint are therefore written as
`IncrementalTemperature/Tint` only where the shown file is a JPEG or HEIC (its own sidecar, or the
shared sidecar of a pair), and only into `honeycomb:Edit` in a RAW's own sidecar. A crs-aware RAW
developer then shows light, saturation and crop of the edit with its own as-shot white balance.
The edit panel says so for a RAW-only picture: "Warmth and Tint stay in honeycomb for RAW files."

## Where the edit lives

- **In the XMP sidecar, never in the image.** The original file is never opened for writing
  (rule 1, ADR 0032). The edit is patched into the existing sidecar like every other field (ADR
  0089), into **every sidecar of the picture** (as LOUPE-004 does for rotation), so the pair
  stays one picture.
- **No new sidecar is created for another program.** honeycomb writes where its naming
  convention already writes (`IMG.NEF.xmp` by default, `IMG.xmp` with the shared naming).
- **The XMP cache** (XMP-006) gains an edit hash and a has-edit flag per file, so the grid knows
  which tiles to render edited without reading sidecars; that is a new migration (rule 11).

### Who reads what

| Program | Reads honeycomb's edit? | Evidence | What it shows |
|---|---|---|---|
| honeycomb | yes: `honeycomb:Edit` first, `crs:` when only that is there | this concept | the edit |
| digiKam | **no**: `crs` is only listed for the metadata viewer | digiKam master 5a2e015, `core/libs/metadataengine/engine/metaengine_xmp.cpp:1343` (`getXmpTagsList`); no renderer of `crs` in the checked directories | the original, uncropped; the values in its metadata view |
| darktable | **partly**: crop, angle, exposure, blacks, vignette, saturation; no Contrast/Highlights/Shadows 2012 mapping found | darktable master bc1c87a, `src/develop/lightroom.c` (`dt_get_lightroom_xmp` near 332, mapping 854–1134) | only from `IMG.xmp` (extension replaced, so never `IMG.NEF.xmp`), at import when it has no own sidecar (`src/common/image.c:2452`) or on the first darkroom open (`src/develop/develop.c:2573–2579`) |
| Lightroom Classic, Camera Raw | **yes** for RAW with the shared sidecar `IMG.xmp` | Adobe's sidecar rule (RAW reads `IMG.xmp`, JPEG reads its embedded XMP); not tested here | the edit, developed from the RAW with Adobe's profile; a JPEG's sidecar is not read |
| Nextcloud Files and Photos, file managers, phones | no | – | the original |
| ExifTool | reads all values | `XMP.pm` crs table from line 1443 | the numbers |

So with honeycomb's default naming **only honeycomb shows the edit**; with the shared naming
Lightroom and, partly, darktable show it for RAW files. A tool that ignores the settings shows the
untouched original, not cropped or straightened, which is the safe failure: nothing is lost and
nothing looks broken. The info sheet of an edited picture says "Other programs may show the photo
without this edit."

### Edits from other programs

| Found in the sidecar | honeycomb does |
|---|---|
| `honeycomb:Edit` | uses it; if the `crs:` values differ (another program changed them), the `crs:` values win and the struct is rewritten on the next save |
| Only `crs:` values within the v1 set, the rest at Lightroom's defaults | adopts them as the edit, so a light Lightroom edit can be refined in honeycomb |
| `crs:` values outside the v1 set (curve points, HSL, masks, clarity, lens profile, …) | shows the photo **unedited** with the chip *Edited in another program*; Edit is disabled with that reason; nothing is overwritten |
| darktable history (`darktable:history`) | ignored for the look; Edit works; the info line says darktable keeps its own edit |

"Lightroom's defaults" needs a list, since Lightroom writes many properties at their default (for
example sharpening and noise reduction on RAW files); phase E1 derives it from the reference
fixture, and a sidecar with only a light edit must read as adoptable.

**Risk, the same as ADR 0067:** digiKam writing a sidecar without reading it first can drop
foreign properties, and with them the edit. The edit survives in the other sidecars of the pair,
and the sidecar backup of the requirements covers the rest.

## Rendering

- **The tier image, not the file.** Editing always works on the preview tiers of IMAGES-001: the
  1024 px tier in the loupe, the 4096 px tier when zoomed, the 256 px tier for tiles. A RAW shows
  its largest embedded JPEG and a HEIC its preview JPEG, as today. honeycomb never decodes RAW data.
- **A WebGL2 fragment shader** in the loupe: one draw per slider change, well under a frame on a
  phone at 1024 px. Per pixel: sRGB to linear; white balance as a chromatic adaptation in linear
  RGB; exposure as a multiply by 2^EV; contrast as an S-curve around middle grey (0.18);
  highlights and shadows as tone shifts weighted by a **blurred luminance mask** (an edge-aware
  128 px downsample, built once per photo), so they act on regions, not single pixels; whites and
  blacks as end-point moves with a soft clip; vibrance weighted towards low saturation with skin
  hues protected; saturation uniform; back to sRGB. Crop and straighten are a texture transform.
- **A pure TypeScript reference** of the same per-pixel maths (`src/logic/edit/`, no DOM) is the
  tested source of truth (rule 4, ADR 0006); the shader mirrors it, and a real-render e2e checks
  the shader against it within 1/255 per channel on generated images.
- **Grid and filmstrip show the edited look.** Only tiles of edited pictures are rendered: one
  shared offscreen WebGL2 context renders the 256 px tier into a cached object URL keyed by file
  id, modification time and edit hash, visible tiles first. Until it lands the tile shows the
  unedited image with the *Edited* mark, so nothing waits for the renderer and nothing shifts.
- **Without WebGL2** Edit is disabled with the reason "This browser cannot show edits"; tiles and
  loupe show the unedited image with the mark.
- **Phones:** the 1024 tier is about 0.7 megapixels; the shader and the 128 px mask fit easily.
  Tiles render in batches of 8 per frame, so scrolling stays smooth.

### How close to Lightroom

Process 2012's tone operators are not published. honeycomb can match the **semantics and
direction** of every slider exactly and the **look** only approximately. Expected agreement,
measured as CIEDE2000 between honeycomb's render and Lightroom's export of the *same JPEG* with the
same values:

| Setting | Expected mean ΔE00 | Why |
|---|---|---|
| Crop, straighten, rotate | ≈ 0 (geometry within 1 px) | Pure geometry, same numbers |
| Exposure | < 2 | Both multiply in linear light; Lightroom adds a highlight roll-off |
| Warmth, Tint (JPEG) | < 2–3 | The incremental scale is fitted to the fixture |
| Contrast, Vibrance, Saturation | < 3–4 | Curve shapes are fitted, not known |
| Highlights, Shadows, Whites, Blacks | 3–8 at strong values | Local, adaptive operators in Lightroom |

On a RAW, Lightroom develops the RAW with its own profile and honeycomb edits the camera's JPEG,
so the base looks differ before any edit; the comparison is therefore always made on JPEGs.

### How it is verified

1. **Sample images** in `tests/fixtures/edit-look/`: generated grey wedges, gradients, colour
   patches and skin tones (made by a committed script), plus about four photos under CC0 or in the
   public domain, with source and licence in `REUSE.toml`. Never the owner's photos.
2. **Settings fixtures:** one crs sidecar per slider at −100, −50, +50, +100 (Exposure ±1 and ±3)
   and six mixed edits, about 50 in all.
3. **Reference renders:** the owner opens the samples with the fixtures once in Lightroom or Camera
   Raw and exports sRGB JPEGs at the tier size; they are committed. darktable-cli renders crop and
   exposure as a second, scriptable reference.
4. **Comparison:** a deterministic script renders the samples through the TypeScript reference and
   reports mean and 95th-percentile ΔE00 per fixture into a table in the spec. The thresholds above
   become a gate once tuned; a change to the look must not make any fixture worse.
5. The mockups' edited look is a plain CSS filter and says so; it is no evidence of the look.

## The flow

Screens: [loupe](../mockup/minimal-edit/loupe.html), [crop](../mockup/minimal-edit/crop.html),
[light](../mockup/minimal-edit/light.html),
[before and after](../mockup/minimal-edit/before-after.html),
[copy edit](../mockup/minimal-edit/copy-edit.html),
[paste on a selection](../mockup/minimal-edit/paste-selection.html).

- **Entry.** *Edit* sits in the loupe's action bar between Reject and Pick, in thumb reach on a
  phone; `Shift+E` on a keyboard (`E` already opens the loupe). An edited picture shows the
  *Edited* chip in the title row and a small mark on its filmstrip and grid tile; the pill on the
  photo lists the changed values.
- **Edit mode** keeps the culling context: the title row, the counter and the photo stay; the
  panel replaces the filmstrip and action bar. Phone: a bottom panel with the tabs *Crop*, *Light*
  and *Colour*, at most 60 % of the height (the design concept's bottom sheet); desktop and tablet
  in landscape: a 340 px panel on the right showing *Light* and *Colour* together.
- **One hand.** Every control sits in the lower half on a phone; sliders span the width in 44 px
  rows; the value stands next to the slider and the centre has a mark; a double-tap on a slider's
  name resets it. Paging and swipe-to-decide are off in edit mode, so a slider drag never pages.
  Pinch zoom stays.
- **Crop tab.** The crop frame with handles and thirds; aspect chips *Free*, *Original*, *1:1*,
  *4:5*, *16:9* and *Turn frame*; the straighten ruler (±45°, 0.1° steps, snaps at 0); *Rotate
  left* and *Rotate right* (LOUPE-004); *Level* (drag a line along the horizon, the angle follows);
  *Reset crop*. The frame always stays inside the straightened photo.
- **Action row:** *Cancel* (drops the session's changes), *Undo*, *Redo*, *Before* (hold),
  *More* (Copy edit, Reset edit, and Side by side on desktop), *Done*.
- **Done and leaving.** *Done*, `Enter` and `Esc` save; the toast says "Edit saved" with *Undo*
  (UndoToast, 5.2 s). `Ctrl+Z` after leaving undoes the whole saved edit as one step of the
  50-step stack. Inside the edit, `Ctrl+Z` and `Ctrl+Shift+Z` step through the session. Paging to
  the next photo, closing the loupe or switching views saves too and never asks; only *Cancel*
  discards.
- **Decisions still work in edit mode:** `P`, `X`, `U`, ratings and labels apply to the photo
  being edited; an edit never changes a flag.
- **Before and after.** Phone: hold *Before* to see the original; a pill says "Before · release to
  see the edit". Keyboard: hold `Y`. Desktop: *Side by side* in *More* shows a wipe with a
  draggable divider and *Before* / *After* tags.
- **Copy edit** (`Shift+C`) opens a sheet (a dialog on desktop) with the groups *Light* and
  *Colour* ticked and *Straighten* and *Crop* not ticked, since framing belongs to one photo, and
  *Paste on*: *Next photo*, *Next N in the series* (the loupe's series) or *Keep copied*.
  *Paste edit* (`Shift+V`) pastes the kept edit on the loupe photo or the grid selection.
  `Ctrl+Shift+C` is avoided because browsers open their developer tools with it.
- **Paste on many.** In the grid's selection bar, *Paste edit* and *Reset edit* act on all selected
  pictures; the toast says "Pasted the edit on 12 photos" with *Undo*. From 20 pictures on the run
  shows F2 progress with Stop (feedback concept, ADR 0086); a picture edited in another program is
  skipped and counted in the end line ("2 skipped: edited in another program"). Crop is not pasted
  on a photo of the other orientation, and the end line says so.

## Export

Not in v1. In v1 the edit serves the decision what to keep, and that decision is made inside
honeycomb, which shows the edit everywhere. An edited copy becomes necessary when the owner wants
to share or print from Nextcloud without a developer. A later phase can add *Save edited copy*:
the browser renders the full-size JPEG (or the largest embedded JPEG of a RAW) through the same
shader and uploads it; the server writes a **new file beside the original** through `OCP\Files`
(rule 1), named the digiKam way (`IMG_0001_v1.jpg`, digiKam's
`core/libs/versionmanager/versionnamingscheme.cpp:101`) with `xmpMM:DerivedFrom` pointing at the
original, and never replaces a file. That needs its own ADR (a write route, quality, colour
profile, size limits).

## Decisions (self)

Taken without asking, as the task requires; each is open to the owner's veto at sign-off.

1. **Non-destructive only.** The original image is never written; the edit is numbers in the
   sidecar. Why: rules 1 and 2, trust, and digiKam stays the place where files change.
2. **Two vocabularies, written together:** `honeycomb:Edit` (canonical, versioned) and the standard
   `crs:` Process 2012 properties. Why: crs lets Lightroom and darktable show the edit where they
   look; our own struct keeps honeycomb independent of Adobe's changing words and reads back exactly.
3. **digiKam first means "never break digiKam":** digiKam ignores crs and shows the original; the
   values stay visible in its metadata view and honeycomb never loses them. No digiKam version
   file is written, because that is export (later).
4. **No extra sidecar for other programs.** Writing `IMG.xmp` beside `IMG.NEF.xmp` would create a
   second truth; the shared naming that already exists is the switch for Lightroom users.
5. **Foreign edits are never overwritten.** A sidecar with crs settings outside our set disables
   Edit for that picture. Why: one lost Lightroom edit costs more than a missing slider.
6. **The v1 set:** crop, straighten, rotate, the six Light sliders, Warmth, Tint, Vibrance,
   Saturation, copy and paste, before and after, undo and reset. Why: these decide keepers and are
   global operations a browser renders fast and close to Lightroom.
7. **RAW white balance stays in honeycomb's namespace.** Why: an absolute Kelvin value cannot be
   derived without developing the RAW, and a wrong one would misrender in Lightroom.
8. **WebGL2 on the tier images, with a pure TypeScript reference.** Why: speed on phones, the
   existing preview pipeline, and deterministic tests of the maths (rule 4).
9. **Grid and filmstrip show the edited look** with an *Edited* mark. Why: the owner culls by look;
   a mark alone would leave a dark photo looking like a reject.
10. **No export in v1;** a later *Save edited copy* writes a new file beside the original.
11. **Keys:** `Shift+E` Edit, hold `Y` for before, `Shift+C` Copy edit, `Shift+V` Paste edit; all
    free in `src/logic/hotkeys.ts` (Shift and a letter decides only for P, X and U). `Enter` and
    `Esc` save, *Cancel* discards. Why: an Esc that throws work away is the classic lost-edit trap,
    and Undo covers a mistaken save.
12. **Leaving saves and never asks** (the design concept: no confirmation for reversible actions).
13. **Copy edit leaves crop and straighten off by default.** Why: framing is per photo; light and
    colour carry across a series.
14. **Words:** *Edit*, *Edited*, *Copy edit*, *Paste edit*, *Reset edit*, *Before*, *Warmth* and
    British *Colour*; not *Develop*, *Preset* or Adobe's panel names. Why: rule 7 and the request's
    rule against brand names; *Warmth* reads better than *Temperature* for a relative shift.
15. **The concept lives at `docs/dev/specs/minimal-edit.md`**, as the task names it, outside the
    checked spec folders; the specs of the phases go to `docs/dev/specs/edit/`.
16. **Requirements and ADR wait for the sign-off,** so no session builds against a proposal.
17. **The Lightroom feature list is marked unverified** where only third-party sources answered.

## Phased plan

Each phase is one pull request with its spec, tests first, and real-render e2e on phone and
desktop for UI. Model recommendations follow the risk: Opus where a mistake damages data, interop
or the look; Sonnet where the mockup and the shared components define the work.

| Phase | Pull request | Model | Why this model |
|---|---|---|---|
| E0 | Requirements §1.11 and §1.10, ADR 0124 accepted, glossary words, TODO items (docs only) | Sonnet | Writing down decisions already made here |
| E1 | Edit model in `src/logic/edit/`: values, ranges, neutral, the crs and `honeycomb:Edit` mapping both ways, the foreign-edit rules, the Lightroom default list; the owner's reference sidecar as fixture | **Opus** | A data format other programs read; a wrong crop frame or default list loses edits |
| E2 | Backend: write and read the edit through the sidecar patch path into every sidecar; the XMP cache's edit hash and flag, migration and schema fixture | **Opus** | Migration rules (rule 11), every-sidecar writes, failure paths |
| E3 | Look: TypeScript reference and WebGL2 shader; the loupe shows a saved edit and crop, read-only; the path without WebGL2 | **Opus** | Colour maths and the proof that shader equals reference |
| E4 | Look verification: sample generator, settings fixtures, reference renders, ΔE00 report, thresholds | **Opus** | Judgement in fitting curves to the references |
| E5 | Edit mode with *Light* and *Colour*: panel, sliders, session undo, Done, Cancel, Before, keys, toast, phone and desktop | Sonnet | Follows the mockup with shared components |
| E6 | Crop tab: frame, aspects, ruler, Level line, rotate, the keep-inside constraint | **Opus** | Geometry under rotation and orientation is easy to get subtly wrong |
| E7 | Grid and filmstrip render edited tiles, the cache, the *Edited* mark | Sonnet | Bounded UI work on top of E3's renderer |
| E8 | Copy edit and Paste edit: sheet, next N in the series, grid selection, F2 progress, skips, Undo | Sonnet | Follows the feedback concept and existing bulk patterns |
| E9 | Desktop *Side by side* wipe | Sonnet | Small, isolated UI |
| Later | Vignette; texture, clarity, dehaze; an own Auto; point curve; WB picker; honeycomb presets; *Save edited copy* (own ADR, Opus) | – | After v1 has been used for a while |

No phase suits Haiku: each touches the spec, test-first and e2e rules of this repository.

## Glossary words (added in E0)

- **Edit:** the saved light, colour and crop settings of a picture; the original stays unchanged.
- **Edited:** the mark on a picture that has an edit.
- **Copy edit, Paste edit, Reset edit:** take an edit, put it on other pictures, remove it.
- **Before:** the unedited look, shown while held.

## Out of scope

Developing RAW data, local edits of any kind, export in v1, edit versions, editing in Browse's
protected views (read-only stays read-only), and editing Immich assets (ADR 0041: honeycomb does
not write to Immich).

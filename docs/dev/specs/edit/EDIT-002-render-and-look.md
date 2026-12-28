# EDIT-002 – Rendering and the look

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Rendering, How the look is verified,
  Architecture), ADR 0124; tasks T05 to T09, T20, T21
- Depends on: EDIT-001, IMAGES-001

## Purpose

The edit is drawn in the browser with WebGL2 on the preview the loupe already shows, through a
pipeline of adjustments whose look comes as close to a crs renderer as a single pass on an 8-bit
JPEG allows, and says in numbers how close.

## Behaviour

The preview (IMAGES-001: 1024 px to fit, 4096 px when zoomed) is decoded to linear light, run
through the stages in a fixed order and encoded back to sRGB. Nothing is rendered on the server and
no new image is stored.

The table below is the pipeline of a **rendered file**. A **RAW picture** (EDIT-010) is drawn from
its proxy instead of a preview: the stages 1 to 4 are replaced by the scene-referred head of
EDIT-011 (white balance, highlight reconstruction, camera colour, exposure, highlights and shadows,
profile), Dehaze follows it, and the stages 5 to 11 are the same for both kinds, with the same
formulas. Stage 0 is shared.

| # | Stage | Settings |
|---|---|---|
| 0 | Geometry | crop, angle, orientation |
| 1 | White balance | Temp, Tint |
| 2 | Dehaze | Dehaze |
| 3 | Exposure | Exposure, with a soft shoulder instead of clipping |
| 4 | Highlights, Shadows | Highlights, Shadows |
| 5 | Whites, Blacks | Whites, Blacks |
| 6 | Contrast | Contrast |
| 7 | Texture, Clarity | Texture, Clarity |
| 8 | Sharpening | Sharpening |
| 9 | Vibrance, Saturation | Vibrance, Saturation |
| 10 | Black and white | Black and white |
| 11 | Vignette | Vignette, Midpoint, Feather, on the cropped frame |

Each adjustment is one file with its parameters, its GLSL and a TypeScript reference function of
the same formula; the reference is the truth. The shader, its uniforms, the panel rows and the
fixture list are generated from one ordered registry.

The numbers the stages work with:

- A picture's pixels are sRGB-encoded values from 0 to 1. Decoding, the stages that work on encoded
  values and the final encoding use the one sRGB curve.
- A stage works either on linear light, where a value may pass 1, or on encoded values. The pipeline
  converts between the two and clips to 0 … 1 before and after every stage on encoded values.
- A picture carries its input kind, and the kind picks the head. A kind without a head is refused
  with an error, never drawn with the other kind's head. A scene-referred stage registered for
  rendered pictures is refused when it is registered.
- **Exposure** is a gain of 2 to the power of the slider in linear light. A gain above 1 rolls
  off above 0.8, so that white stays at 1 and nothing clips; a gain of 1 or less has no roll-off, so
  white at −1 becomes 0.5 in linear light.
- **Contrast** is an S-curve on encoded values around the mid-grey 0.46 that keeps black and white in
  place; its exponent is 2 to the power of 0.7 at +100 and of −0.7 at −100.
- **Highlights and Shadows** are one stage on linear light: each pixel is multiplied by 2 to the
  power of `1.6·s·(1 − smoothstep(0, 0.55, m)) + 0.9·h·smoothstep(0.45, 1, m)`, with `s` and `h` the
  sliders from −1 to 1. The mask `m` is 0.35 of the pixel's luminance and 0.65 of the large blurred
  map, both in gamma 1/2.2; the map is first multiplied by the Exposure gain. The stage adds no
  roll-off of its own, so a bright value that Highlights pushes past white clips.
- **Whites and Blacks** are one stage on encoded values: `g + 0.2·w·g³`, then, on that result `g`,
  `g + 0.14·b·(1 − g)⁴` with `1 − g` taken from the result held within 0 … 1.
- **Temp and Tint** of a rendered picture are one stage on linear light. With `t` and `n` the
  sliders from −1 to 1, red is multiplied by `exp(0.4·t + 0.125·n)`, green by `exp(−0.25·n)` and
  blue by `exp(−0.4·t + 0.125·n)`; the pixel is then scaled back to the luminance it had. For a grey
  this is the same as dividing the gains by their luminance; for every pixel it makes a move and its
  opposite cancel.
- **Vibrance and Saturation** are one stage on linear light: a pixel's distance from its luminance
  is multiplied by `(1 + v·(1 − sat))·(1 + s)`, with `v` and `s` the sliders from −1 to 1 and `sat`
  the pixel's `(max − min) / max`; no channel goes below 0.
- **Black and white** replaces the pixel by its luminance (0.2126, 0.7152, 0.0722). With it on,
  Vibrance and Saturation change no pixel.
- **The blurred maps** hold the luminance of the encoded values. They are made on a copy of at most
  480 px on the long edge, each value the mean of the pixels it covers. The small map is a box blur
  of radius 2 of 480, twice; the large one is made on a quarter of that size with radius 5 of 120,
  twice, and so reaches 1/12 of the long edge. The box's width (2 r + 1) is a share of the long
  edge, also where that is a fraction of a pixel. From a long edge of 256 px on, the maps of a
  picture and of the same picture at double size agree within 0.02; below that the copy is too
  coarse to promise it. A stage reads a map at its pixel by bilinear interpolation.
- **Dehaze** works on linear light: each channel becomes `(c − A) / t + A`, held at 0 or above, with
  the transmission `t = 1 − 0.7·d·dark` held within 0.25 … 2.5, `d` the slider from −1 to 1, `A` the
  airlight and `dark` the dark channel. Where `t` is 1 the pixel stays as it is. The airlight goes
  through the white balance stage first, as the pixels did, so haze of the airlight's colour keeps
  its white-balanced colour; a RAW picture has no such stage, and its airlight stays as it is.
- **The airlight and the dark channel** come from the unedited picture, in linear light on the grid
  of the large map. The airlight is the mean colour of the 1 % of that grid (at least 5 places)
  whose lowest channel is the brightest, and at least 0.5 per channel, so a black picture divides by
  no near zero. The dark channel is the lowest channel as a share of the airlight, at most 1, the
  minimum over a box of radius 1 of 120, then a box blur of radius 2 of 120, twice; both widths are
  shares of the long edge. A picture and the same picture at double size agree within 0.02 from a
  long edge of 480 px on, and within 0.1 from 256 px on.
- **Texture and Clarity** are one stage on encoded values that adds
  `1.4·x·(y − small) + 0.9·l·(y − large)·(1 − (2y − 1)²)` to every channel, with `x` and `l` the
  sliders from −1 to 1, `y` the luminance of the encoded source pixel, before every other stage, and
  `small` and `large` the blurred maps. A flat field therefore stays flat whatever the other
  sliders do.
- **Sharpening** adds `1.5·s·(y − n)` to every channel on encoded values, with `s` the slider from 0
  to 1 (150) and `n` the mean of `y` over the four source neighbours. Their distance is 1/1024 of
  the picture's long edge, at least one pixel of the picture drawn; a fraction of a pixel is read by
  linear interpolation, and past the edge the last pixel repeats.
- **Vignette** multiplies linear light by 2 to the power of `k·v·w`, with `v` the slider from −1 to
  1 and `k` 2.5 when it darkens, 1.5 when it brightens. With Midpoint `m` and Feather `f` from 0 to
  1, `w = smoothstep(m·(1 − f), m + f·(1 − m) + 0.25, r)`, where `r` is the distance from the crop's
  centre along the axes of the turned frame, 0 there and 1 at a corner. At Feather 100 Midpoint has
  no effect.
- **Geometry** maps each pixel of the output to its place on the photo: the crop, or in the crop tool
  the whole turned photo, fills the output, and a positive angle turns the photo counter-clockwise
  under the upright frame (EDIT-001). The place is read bilinearly in the encoded values, the edge
  pixel repeats, and a place outside the photo is transparent. Every stage, the blurred maps and the
  neighbours of Sharpening are read at that place, the Vignette at the place in the crop. No crop,
  or an empty one, is the whole picture.
- The reference renderer takes the crop in pixels of the picture it is given. With an output size it
  draws the geometry, with black for a place outside the photo, as its pixels have no transparency.
  Without one it draws the whole picture, and only the Vignette reads the crop. Where every other
  setting is neutral it runs no stage.

**The shader** is one program per input kind, generated from the registry: a new adjustment needs no
change in the renderer.

- It draws an edit source: the pixels, the size of the full oriented picture they show, and the
  blurred maps. Crop and view are in pixels of the full picture, so a smaller preview draws the same
  edit. The maps are made from a copy the browser reduces to 480 px on the long edge, and reach the
  shader as half floats, because 8 bits would show in Texture and Clarity.
- The canvas has the size the view asks for, in device pixels. The renderer knows nothing of
  dragging; the edit screen asks for fewer pixels while a gesture runs.
- The time of a frame runs from the call to the first pixel read back, so the drawing is in it.
- Reading the pixels draws the last picture again first, because the browser may clear a canvas
  after it was shown.
- While the browser has taken the context away, a draw fails with the typed error that editing is
  not available. What was asked for last, the source and the edit, is uploaded and drawn when the
  context comes back.
- A stage whose GLSL does not compile is named in the error.

The constants are the mockup's, the starting values for the fit (task T21).

The look is verified in three layers: the shader against the reference (at most 2 of 255 per
channel), the reference against renders exported once from a crs-aware tool (mean and
95th-percentile ΔE00 per fixture, compared in CIELAB after a 2 px blur at 512 px), and a tolerance
file whose limits only go down. The runbook [`edit-look.md`](../../edit-look.md) says how the exports
are made.

- **The fixtures** are generated from the registry, per input kind: each setting alone at a medium
  value on each side of neutral (half the way to the end, for Exposure one stop), one where it has
  one side; Midpoint and Feather together with a darkening Vignette, without which they change
  nothing; Black and white; a Vignette with Midpoint and Feather both moved; and six combined looks.
  Each fixture edits one of four CC0 sample pictures of 768 px, fixed per setting, so a new
  adjustment brings its fixtures and changes no other reference.
- **The prepared folder** holds per fixture a copy of its sample and a sidecar with the settings. The
  copy carries the same settings inside, because many programs read a sidecar only beside a RAW.
- **Both sides are measured the same way:** the full-size picture in 8 bits is scaled to at most
  512 px on the long edge, each pixel the mean of those it covers, blurred by a Gaussian of 2 px and
  rounded to 8 bits. An export is decoded in the pinned Chromium; the one scale and blur then run on
  the export and on the render. The references are stored after that step, together with the pixels
  of the samples, at most 10 MB per input kind.
- **The 95th percentile** is the smallest difference that at least 95 % of the pixels do not exceed.
- **Nothing is skipped:** a missing reference, sample or limit, a reference of another size, a file
  that is not a picture and a file of no fixture are errors that name the file; a missing one also
  names the runbook. An import stores nothing unless every export is right.
- **The tolerance file** holds the limits per input kind and fixture group. The first import of a
  kind writes the targets below into it. A setting that is in no group's list has the limits of the
  first, the strictest one.

The targets until task T21 reports what is reachable:

| Fixture group | Mean ΔE00 | 95th percentile |
|---|---|---|
| Exposure, Contrast, Whites, Blacks, Saturation, Vibrance, Temp, Tint, Vignette, Black and white | ≤ 3 | ≤ 8 |
| Highlights, Shadows | ≤ 4 | ≤ 10 |
| Texture, Clarity, Dehaze, Sharpening | ≤ 5 | ≤ 12 |
| Combined looks | ≤ 4 | ≤ 10 |

## Acceptance criteria

### EDIT-002.1 – Neutral settings change no pixel

- **Given** a picture and an edit with every setting neutral
- **When** it is rendered by the reference renderer or the shader
- **Then** every pixel equals the input; for a RAW picture the input is its unedited develop
- Status: proven for a rendered picture by the reference renderer (T05) and the shader (T09); open for
  a RAW picture

### EDIT-002.2 – The stages run in the fixed order

- **Given** the registered adjustments
- **When** the shader is built
- **Then** it holds every registered stage once, in the order of the picture's input kind (the table
  above, or the head of EDIT-011 and the shared stages), one uniform per parameter and one for
  black and white
- Status: proven for a rendered picture (T09); a RAW picture is refused until it has a head (R05)

### EDIT-002.3 – Each slider moves in its direction and stays in range

- **Given** a ramp from black to white
- **When** any slider moves from neutral towards either end
- **Then** the result changes monotonically with the slider in the direction its name says, and no
  value leaves 0 … 1; Exposure +1 doubles a linear mid-grey below the shoulder
- Status: proven in the reference renderer for Exposure and Contrast (T05) and for Highlights,
  Shadows, Whites and Blacks (T06), for Temp, Tint, Vibrance and Saturation (T07) and for Texture,
  Clarity, Dehaze, Vignette and Sharpening (T08): Texture, Clarity and Sharpening raise the contrast
  across an edge, Dehaze that of a hazed ramp; the shader runs the same formulas, held to the
  reference by EDIT-002.7 (T09)

### EDIT-002.4 – A slider acts on its own region

- **Given** a 10 % and a 90 % grey
- **When** Shadows is set to +100, or Highlights to −100
- **Then** Shadows lifts the 10 % grey and moves the 90 % grey by less than 1 %, Highlights the
  other way round, and a step edge keeps its contrast without a halo wider than the reach of the
  large blurred map; Whites and Blacks move their end point, and a mid grey by less than a quarter
  of that
- Status: proven in the reference renderer (T06), to which EDIT-002.7 holds the shader (T09); open
  for a RAW picture

### EDIT-002.5 – Colour settings keep what they promise

- **Given** a grey and a colour ramp
- **When** Temp or Tint moves, Saturation is −100, Vibrance moves, or Black and white is on
- **Then** a grey keeps its luminance within 1 % under Temp and Tint, Temp +x then −x is the
  identity within rounding, Saturation −100 equals Black and white, and Vibrance moves a dull
  colour more than a saturated one
- Status: proven in the reference renderer (T07), to which EDIT-002.7 holds the shader (T09); open
  for a RAW picture

### EDIT-002.6 – Effects keep a flat field flat

- **Given** a flat field and a synthetic hazed ramp
- **When** Texture, Clarity, Sharpening, Dehaze or Vignette moves
- **Then** Texture, Clarity and Sharpening leave the flat field flat at any value, Dehaze raises the
  ramp's contrast and never yields a negative value, and Vignette is symmetric, 0 at the centre,
  monotone with the radius, with Midpoint and Feather moving the falloff as named
- Status: proven in the reference renderer (T08), to which EDIT-002.7 holds the shader (T09); open
  for a RAW picture

### EDIT-002.7 – The shader matches the reference

- **Given** six fixed edits and a test picture
- **When** the shader renders them in the pinned Playwright container
- **Then** every pixel is within 2 of 255 per channel of the reference renderer's, for a rendered
  picture and for a proxy
- Status: proven for a rendered picture (T09); open for a proxy (R05)

### EDIT-002.8 – The look is measured against a crs renderer

- **Given** the reference exports of the fixture pictures, one per fixture
- **When** the look test runs
- **Then** each fixture's mean and 95th-percentile ΔE00 are within the limits of
  `tests/fixtures/edit/tolerance.json`; without the reference files the test fails with a message
  that names the runbook, it never skips

### EDIT-002.9 – A new adjustment cannot miss its fixtures

- **Given** a registered adjustment without a reference test or without fixtures
- **When** the tests run
- **Then** a conventions test fails and names it
- Status: proven (T20a)

### EDIT-002.10 – The tolerance only goes down

- **Given** the tolerance file of the previous commit
- **When** a change raises any limit
- **Then** the check fails

### EDIT-002.11 – Dragging stays responsive

- **Given** a slider or the crop frame being dragged
- **When** the preview renders
- **Then** it renders at one device pixel per CSS pixel while dragging and at full resolution on
  release, and the renderer reports the last frame's time for the e2e test to read
- Status: proven for the renderer, which draws the same picture at every canvas size and reports the
  frame's time (T09), and for the edit screen with a slider (T13) and with the crop frame (T14)

### EDIT-002.12 – Without WebGL2 editing says so

- **Given** a browser without WebGL2, or a context that is lost and cannot be restored
- **When** the user opens Edit
- **Then** it says "Editing is not available in this browser." and everything else works as before;
  a context that is lost and restored draws the picture again
- Status: proven for the renderer: the typed error and the restored picture (T09), and for the
  sentence in the edit screen (T13)

## Out of scope

Auto (EDIT-003), thumbnails (EDIT-007), the full-size export render (EDIT-008), colour management
for wide-gamut files and the *Later* adjustments.

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-21 | The pipeline has a head per input kind and a shared tail (ADR 0126, task T00) |
| 2026-12-23 | The reference renderer with Exposure and Contrast (task T05): the numbers the stages work with, the status of EDIT-002.1 and .3 |
| 2026-12-23 | Highlights, Shadows, Whites and Blacks and the blurred luminance maps (task T06): their formulas, the status of EDIT-002.3 and .4 |
| 2026-12-24 | White balance as increments, Vibrance, Saturation and Black and white (task T07): their formulas, the status of EDIT-002.3 and .5 |
| 2026-12-24 | Texture, Clarity, Dehaze, Vignette and Sharpening, the dark channel and the airlight (task T08): their formulas, the status of EDIT-002.3 and .6 |
| 2026-12-24 | The WebGL renderer and the geometry of the reference renderer (task T09): how both place the crop, what a lost context does, the status of EDIT-002.1 to .7, .11 and .12 |
| 2026-12-24 | The edit screen draws with it (task T13): the status of EDIT-002.11 and .12 |
| 2026-12-24 | The crop frame in the edit screen (task T14): the status of EDIT-002.11 |
| 2026-12-24 | The tool of the look comparison, proven on a synthetic fixture (task T20a): the fixtures, how both sides are measured, the errors, the status of EDIT-002.9; the references of .8 follow with the owner's exports (T20b) |

# EDIT-011 – RAW white balance, profile, highlights and lens corrections

- Status: accepted
- Area: edit
- Origin: [RAW develop concept](../raw-develop.md) (The develop, Settings a RAW adds), ADR 0126,
  mockup `docs/dev/mockup/raw-develop/` (`*-colour.png`, `*-recover.png`, `phone-detail.png`,
  `phone-saved.png`); tasks T03, T19, R03, R04, R07, R10 of [the task list](../edit-tasks.md)
- Depends on: EDIT-001, EDIT-002, EDIT-004, EDIT-010

## Purpose

What a developed RAW offers beyond a rendered file: white balance as a temperature, a base look, the
highlights the sensor still holds, and the lens corrections the camera stored.

## Behaviour

A RAW picture is rendered by a scene-referred head in front of the stages EDIT-002 shares with a
rendered file:

| # | Stage | Settings |
|---|---|---|
| R1 | Lens corrections | none: always on, from the values the camera stored in the RAW |
| R2 | White balance | White balance, Temp, Tint |
| R3 | Highlight reconstruction | none: a pixel with a clipped sensor channel fades to neutral |
| R4 | Camera colour to linear sRGB | none |
| R5 | Base exposure | none: the camera's own exposure bias and dynamic range setting |
| R6 | Exposure | Exposure, on scene light |
| R7 | Highlights, Shadows | Highlights, Shadows, on scene light |
| R8 | Profile | Profile: a curve from scene light to display light, then the profile's contrast and saturation |
| – | Noise reduction, in the shared stages before Sharpening | Noise reduction: a luminance smoothing that follows edges |

Settings a RAW picture has in addition to, or instead of, those of EDIT-001:

| Control | Property | Range | Neutral |
|---|---|---|---|
| White balance | `crs:WhiteBalance` | As Shot, Auto, Daylight, Cloudy, Shade, Tungsten, Fluorescent, Flash, Custom | As Shot |
| Temp | `crs:Temperature` | 2000 … 50000 K, step 50 K | the as-shot value |
| Tint | `crs:Tint` | −150 … +150 | the as-shot value |
| Profile | `honeycomb:Profile` | Standard, Neutral, Vivid | Standard |
| Sharpening | `crs:Sharpness` | 0 … 150 | 40 |
| Noise reduction | `crs:LuminanceSmoothing` | 0 … 100 | 0 |

A custom white balance is written with a note of the photo's as-shot values
(`honeycomb:AsShotTemperature`, `honeycomb:AsShotTint`), so a device without the proxy can show the
change (EDIT-012.2). The as-shot values that *Temp* and *Tint* start at, that are written and noted,
and that a custom change is measured from, are snapped to the steps and clamped to the ranges
(EDIT-001), so an unmoved slider is no change. Temperature numbers are comparable to a crs-aware
tool's, not equal; *As Shot* is exact.

Every white balance away from as shot is written with the name `Custom`, a preset too: an edit
holds the two numbers, not the preset's name. On read, `As Shot` wins over numbers beside it, any
other name gives way to the numbers, and a name without numbers reads as As Shot and is named as
unreadable. An unknown profile name reads as Standard and is named as unreadable. The profiles are
honeycomb's own looks; `crs:CameraProfile` and `crs:Look` belong to other programs.

**While the as-shot values are not known** (EDIT-001), a save leaves a note already in the sidecar
as it is. *Temp* and *Tint* at the stand-in, 5500 K and 0, may then be a custom choice or As Shot,
so the save leaves all five properties as they are, and `crs:HasSettings` with them. Removing a
white balance, also by a reset, therefore needs the as-shot values.

## Acceptance criteria

### EDIT-011.1 – As Shot shows the camera's white balance

- **Given** a RAW picture without a white balance edit
- **When** Edit opens
- **Then** *White balance* reads *As Shot*, and *Temp* and *Tint* show the as-shot temperature in
  Kelvin and the as-shot tint

### EDIT-011.2 – A preset sets temperature and tint, As Shot restores

- **Given** a RAW picture open in Edit
- **When** a preset is chosen, and then *As Shot* again
- **Then** with the preset *Temp* and *Tint* take its values and the picture follows; back on *As
  Shot* the picture is pixel for pixel the unedited one

### EDIT-011.3 – Moving Temp or Tint makes it Custom

- **Given** a RAW picture open in Edit
- **When** *Temp* or *Tint* is moved, and then double-clicked or double-tapped
- **Then** *White balance* reads *Custom* after the move, and the double tap returns the slider to
  its as-shot value

### EDIT-011.4 – Warmer is warmer

- **Given** a neutral grey in a RAW picture
- **When** the temperature is raised, or the tint
- **Then** a higher temperature makes the grey warmer (red up, blue down) and a higher tint more
  magenta, monotonically over the whole range

### EDIT-011.5 – One white balance form per input kind

- **Given** a RAW picture
- **When** its edit is saved with a white balance other than As Shot, or with As Shot
- **Then** with another white balance the sidecar holds `crs:WhiteBalance`, `crs:Temperature`,
  `crs:Tint`, `honeycomb:AsShotTemperature` and `honeycomb:AsShotTint`; with As Shot none of the
  five; in both cases no `crs:IncrementalTemperature` and no `crs:IncrementalTint`, and a rendered
  picture is never written with the absolute properties

### EDIT-011.6 – The profile is saved by name

- **Given** a RAW picture
- **When** its edit is saved with the profile Neutral or Vivid, or Standard
- **Then** the sidecar holds `honeycomb:Profile` with the name; Standard writes nothing

### EDIT-011.7 – Another program's profile is kept

- **Given** a sidecar with `crs:CameraProfile` or `crs:Look` from another program
- **When** the picture is edited and saved
- **Then** both are unchanged, byte for byte, and the chip *Edited elsewhere* shows (EDIT-004.19)

### EDIT-011.8 – Highlights come back from the sensor

- **Given** a region the camera's JPEG clips to white but the sensor does not
- **When** *Highlights* is −100
- **Then** the region is not clipped and shows detail: on the public sample's blanket the clipped
  share is below 1 %

### EDIT-011.9 – A clipped pixel is neutral

- **Given** a pixel with a clipped sensor channel
- **When** it is developed at any white balance
- **Then** it is neutral, never magenta or green

### EDIT-011.10 – A RAW starts sharpened, and that is not an edit

- **Given** an unedited RAW picture
- **When** Edit opens and is saved without a change
- **Then** *Sharpening* reads 40 and *Noise reduction* 0, nothing is written and no *Edited* mark
  shows

### EDIT-011.11 – Out-of-range white balance is clamped

- **Given** a sidecar with `crs:Temperature` outside 2000 to 50000 or `crs:Tint` outside −150 to
  +150
- **When** honeycomb reads the edit
- **Then** the value is clamped to the nearest end (EDIT-001.1)

### EDIT-011.12 – An unedited develop is as bright as the camera's JPEG

- **Given** an X-T5 RAF shot at the camera's dynamic range 100 %, 200 % or 400 %
- **When** it is developed without an edit
- **Then** its mean brightness is that of the camera's JPEG within the tolerance of the fixture

### EDIT-011.13 – Lens corrections follow the camera

- **Given** a RAF with the camera's lens correction values, and one without
- **When** each is developed
- **Then** the first is corrected for distortion and vignetting and aligns with the camera's JPEG
  within 2 px at the proxy's size; the second is developed uncorrected; neither shows a setting for
  it

### EDIT-011.14 – Noise reduction quiets flat areas and keeps edges

- **Given** a RAW picture with a noisy flat patch and a step edge
- **When** *Noise reduction* moves from 0 to 100
- **Then** at 0 no pixel changes; the patch's standard deviation falls monotonically with the slider
  and its mean stays within 1 %; the edge keeps at least 90 % of its contrast; a value away from 0
  is saved as `crs:LuminanceSmoothing`

## Out of scope

A white balance picker, colour noise reduction, colour reconstruction in clipped highlights, a look
fitted from the user's own pairs (*Camera look*), the camera maker's film simulations, vendor
profiles and third-party LUTs, a lens profile database, and local edits.

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the RAW develop concept and ADR 0126 (task T00) |
| 2026-12-23 | The as-shot values are on the slider steps (follow-up of T01) |
| 2026-12-23 | Task T03: .11, and the serialisation of .5 and .6; R07 completes those two |
| 2026-12-24 | Task T19: .7, another program's camera profile and look are kept and named |

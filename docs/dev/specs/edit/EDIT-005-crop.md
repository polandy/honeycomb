# EDIT-005 – Crop, straighten, turn and flip

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Geometry, The flow), ADR 0124, mockup
  `docs/dev/mockup/minimal-edit/` (`*-crop.png`); tasks T02, T14
- Depends on: EDIT-001, EDIT-004, LOUPE-004

## Purpose

Crop, straighten, turn and flip the picture inside Edit with one thumb, as in the reference editor:
the frame stays upright and the photo turns under it.

## Behaviour

The crop is a rectangle that stays upright on the screen while the photo turns under it:
`{cx, cy, w, h}` in pixels of the oriented photo relative to its centre, plus the angle. It is
valid when the turned rectangle lies inside the photo:

```text
ex = (w·|cos θ| + h·|sin θ|) / 2      |cx| + ex ≤ W / 2
ey = (w·|sin θ| + h·|cos θ|) / 2      |cy| + ey ≤ H / 2
```

In the sidecar it is the two opposite corners of the turned rectangle as fractions of the oriented
photo and `CropAngle` in degrees (EDIT-001). The Crop tool has eight handles, moves by dragging
inside the frame, aspect chips (Free, Original, 1:1, 4:3, 3:2, 16:9, and a swap of the
orientation), a Straighten slider (−45° … +45° in 0.1° steps), Left, Right, Flip and Reset crop.
The rest of the photo is dimmed, not hidden.

A drag is measured from the frame it started with and in screen directions, so it reads the same on
a straightened photo. A dragged handle moves only its sides and keeps them at least 48 pixels of the
photo apart. With an aspect chip picked the frame keeps that aspect: a corner follows the pointer
sideways, an edge grows the other way evenly on both sides, and the minimum holds for the shorter
side. At the photo's edge the dragged frame stops on the straight way towards the pointer. A frame
moved by its inside slides along the edge instead.

## Acceptance criteria

### EDIT-005.1 – A handle stops at the photo's edge

- **Given** the crop tool
- **When** the user drags a corner or an edge handle far outside the photo
- **Then** the frame stops at the photo's edge and stays valid; it never gets smaller than the
  minimum size

### EDIT-005.2 – Moving the frame stays inside

- **Given** a crop smaller than the photo
- **When** the user drags inside the frame
- **Then** the frame moves and stops where the next step would leave the photo

### EDIT-005.3 – An aspect chip fits the frame

- **Given** the crop tool
- **When** the user picks an aspect chip or the orientation swap
- **Then** the frame takes that aspect, as large as fits at the current angle, and stays valid

### EDIT-005.4 – Straighten keeps the shape

- **Given** a crop
- **When** the user moves Straighten
- **Then** the photo turns under the upright frame, the frame keeps its aspect and shrinks just
  enough to stay valid, at ±45° too

### EDIT-005.5 – Turn and flip

- **Given** the crop tool
- **When** the user taps Left, Right or Flip
- **Then** the photo turns a quarter or flips, the crop follows, turning four times or flipping
  twice returns to the start, and the save writes `tiff:Orientation` as LOUPE-004 does
  (EDIT-001.12)

### EDIT-005.6 – Reset crop

- **Given** a crop with an angle
- **When** the user taps *Reset crop*
- **Then** the crop and the angle return to none as one undo step; turn and flip stay

### EDIT-005.7 – The crop is saved and shown everywhere

- **Given** a dragged corner and a straightened angle
- **When** the user taps *Done*
- **Then** the sidecar holds the crop in the convention pinned by EDIT-001.13, and the loupe, the
  grid tile and the filmstrip thumbnail show the cropped picture

### EDIT-005.8 – Usable with one thumb and with keys

- **Given** the crop tool on a touch screen, or with a handle focused by keyboard
- **When** the user works the handles
- **Then** each handle is at least 44 px on a coarse pointer and has an accessible name, and a
  focused handle moves with the arrow keys

### EDIT-005.9 – Two fingers belong to the frame

- **Given** the crop tool open
- **When** the user taps the photo with two fingers
- **Then** the info overlay does not change (EDIT-009)

## Out of scope

Straighten by drawing a line, auto straighten, perspective and lens corrections.

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-23 | The maths of .1 to .5 (T02): valid, fit, aspect frame, drag, turn, flip, fractions |
| 2026-12-23 | The tool, the orientation write and the proof of the criteria come with T14 |
| 2026-12-24 | .7: the grid tile and the filmstrip thumbnail show the crop (task T18, EDIT-007) |

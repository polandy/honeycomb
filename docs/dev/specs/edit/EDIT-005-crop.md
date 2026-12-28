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

In the sidecar it is the two opposite corners of the turned rectangle as fractions of the stored
photo, before `tiff:Orientation`, and `CropAngle` in degrees (EDIT-001). So a turn or a flip changes
no crop value of the sidecar. The Crop tool has eight handles, moves by dragging
inside the frame, aspect chips (Free, Original, 1:1, 4:3, 3:2, 16:9, and a swap of the
orientation), a Straighten slider (−45° … +45° in 0.1° steps), Left, Right, Flip and Reset crop.
In the side panel the chips wrap into a second row, so every one shows without scrolling, on a tablet
held sideways too; in the sheet they stay one row, which scrolls (.10).
The tool shows the whole photo and dims what lies outside the frame to 40 %, by laying the stage's
own colour over it at 60 %; every other tool, and the loupe, show the photo cropped. A grid of
thirds shows while a gesture runs. The whole photo at no angle is saved as no crop, and there is no
separate apply: *Done* saves the frame with the edit.

A press becomes a drag after 4 px, which the drag leaves out. A drag is measured from the frame it
started with and in screen directions, so it reads the same on a straightened photo. A dragged
handle moves only its sides and keeps them at least 48 pixels of the photo apart. A free corner
moves its two sides one after the other, so a side at the photo's edge does not hold the other one.
With an aspect chip picked the frame keeps that aspect: a corner follows the pointer sideways, an
edge grows the other way evenly on both sides, and the minimum holds for the shorter side. At the
photo's edge the dragged frame stops on the straight way towards the pointer. A frame moved by its
inside slides along the edge instead. A drag outside the frame does nothing.

**The chips.** A chip gives the frame the way round it has now, lying or upright, and a square frame
the photo's; *Original* gives the photo's own shape. *Free* leaves the frame as it is and unlocks
it. The swap turns the shape of any frame, a free one too. When an undo gives the frame another
shape than the picked chip's, *Free* shows as picked again; *Reset crop* and another photo also
start with *Free*.

**Straighten.** One run of the slider measures from the frame it began with, so the way back to 0
gives that frame its size again, also over several gestures, until something else changes the crop.

**Turn and flip.** They show at once, turned on the screen without loading the photo again, and are
written with the edit: *Done* saves the crop and `tiff:Orientation` in one save per sidecar, and
*Cancel* writes neither. Each is one undo step with the crop it turned. *Reset crop* and *Reset
edit* leave the turn and the flip alone. Undoing or redoing a saved edit writes the orientation only
if that edit changed it: an edit that did not leaves a later turn of the loupe alone, one that did
writes its own orientation over it (LOUPE-004).

**Keys and targets.** The handles come in the tab order clockwise from the top left. An arrow key
moves a focused handle 1 % of the photo's long edge, with Shift 5 %, and each press is one undo
step. With an aspect locked, up and down also move a corner, along its diagonal. The target of a
handle is 44 px and reaches 12 px outside the frame; around a frame too small for three targets a
side they move outwards, so none covers another. The tool leaves 28 px around the photo, so every
target keeps 16 px from the screen's edge, where the browser takes a swipe. One finger works the
frame and never pans the photo; two fingers zoom the photo under the frame.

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

### EDIT-005.10 – Every aspect chip shows in the side panel

- **Given** the crop tool with its side panel
- **When** the chips do not fit in one row
- **Then** they wrap, and all six lie inside the panel without scrolling

## Out of scope

Straighten by drawing a line, auto straighten, perspective and lens corrections.

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-23 | The maths of .1 to .5 (T02): valid, fit, aspect frame, drag, turn, flip, fractions |
| 2026-12-23 | The tool, the orientation write and the proof of the criteria come with T14 |
| 2026-12-24 | The tool in Edit (T14): .1 to .6, .8, and .7 for the sidecar and the loupe; the chips, Straighten's way back, what a turn writes, the keys and the targets; the crop fractions are of the stored photo |
| 2026-12-24 | .7: the grid tile and the filmstrip thumbnail show the crop (task T18, EDIT-007) |
| 2026-12-25 | A two-finger tap in the crop tool leaves the info overlay as it is (.9; task T30) |
| 2026-12-26 | The chips wrap in the side panel (.10; task 776) |

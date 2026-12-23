# EDIT-006 – Copy settings, Paste settings and Copy to next

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Copy settings, decisions 43 to 49), mockup
  `docs/dev/mockup/minimal-edit/` (`*-copy.png`, `*-copy-light.png`); tasks T11, T16
- Depends on: EDIT-001, EDIT-004, EDIT-005, APP-005, GRID-003

## Purpose

The fastest way through a series shot in the same light: choose once which settings travel, then
carry them to the next picture with one tap or to a selection as one job.

## Behaviour

*Copy settings* (`Shift+C`; the rail on a wide screen, the ⋮ menu of Edit on a phone) opens a
dialog: a bottom sheet below 600 px, a centred dialog from 600 px. The header has close (X) left,
the title, and a round confirm button with a check right; a line below names the source photo. A
*Select* menu offers *All*, *Modified* (the settings away from neutral on this photo) and *None*,
and shows *Custom* when the checkboxes match no preset. One row per group has a checkbox in three
states, the count of checked settings (`5/6`) and a chevron that opens the group's settings, each
with its own checkbox and its value; a back arrow returns.

| Group | Settings | Checked by default |
|---|---|---|
| Crop | Crop frame, Straighten | no |
| Light | Exposure, Contrast, Highlights, Shadows, Whites, Blacks | yes |
| Colour | Temp, Tint, Vibrance, Saturation, Black and white | yes |
| Effects | Texture, Clarity, Dehaze, Vignette (with Midpoint and Feather) | yes |
| Detail | Sharpening; for a RAW picture also Noise reduction. A group of one setting is a plain row without count and chevron | yes |
| Geometry | Rotate, Flip | no |
| Profile (RAW picture only) | Profile | yes |

For a RAW picture the Colour group holds its white balance (White balance, Temp, Tint as one
setting) in place of the increments.

*All* and *None* also set the settings only the other input kind has, so they hold when the next
picture is of the other kind. *Modified* counts a setting as changed against this photo's own
neutral (for a RAW picture its as-shot white balance and Sharpening 40); *Crop frame* counts when
the photo has a crop, *Straighten* when its angle is not 0. Rotate and Flip are not settings of the
edit but of the picture's orientation, so *Modified* never checks them.

*Crop frame* and *Straighten* are pasted each on its own: the target keeps its angle or its frame
where that one is unchecked. A checked setting of a photo without a crop clears the target's frame
or angle.

The selection is remembered per user in the view state (ADR 0019).

## Acceptance criteria

### EDIT-006.1 – The dialog opens as it was left

- **Given** a user who has never copied settings, or one who changed the selection before
- **When** the dialog opens
- **Then** it shows the defaults of the table above, or the remembered selection; the rows read
  their counts (Light `6/6`, Crop `0/2`) and the source photo's name

### EDIT-006.2 – A group row checks or clears the group

- **Given** the dialog
- **When** the user taps a group row or its box
- **Then** every setting of the group is checked, or all cleared; a group with some checked shows
  the mixed state (`aria-checked="mixed"`)

### EDIT-006.3 – The chevron opens the group's settings

- **Given** the dialog
- **When** the user opens a group with its chevron, unchecks some settings and goes back
- **Then** the group shows each setting with its checkbox and its value on this photo, and back on
  the first level the group's count and state follow (Light `1/6`, mixed)

### EDIT-006.4 – Select presets

- **Given** the dialog
- **When** the user picks *All*, *Modified* or *None*
- **Then** All checks every setting, Modified exactly those away from neutral on this photo (None on
  an unedited photo), None clears all; a selection that matches no preset shows *Custom*

### EDIT-006.5 – Confirm copies the checked settings

- **Given** the dialog with settings checked
- **When** the user taps the confirm button or presses `Enter`
- **Then** the checked settings are copied, the dialog closes, the selection is remembered, and a
  toast says "Copied N settings from {name}"

### EDIT-006.6 – Nothing checked, nothing copied

- **Given** the dialog with nothing checked
- **When** the user taps the confirm button
- **Then** it is dimmed and `aria-disabled`, its tooltip says "Check at least one setting to copy",
  and nothing is copied

### EDIT-006.7 – Keys in the dialog

- **Given** the dialog with a row focused
- **When** the user presses `Space`, `Enter` or `Esc`
- **Then** Space toggles the row, Enter confirms, and Esc or the X closes without copying

### EDIT-006.8 – Paste applies exactly the checked settings

- **Given** copied settings and a target picture with its own settings
- **When** the user pastes (`Shift+V` or *Paste settings*)
- **Then** every checked setting takes the copied value, also a neutral one, and every other
  setting of the target stays as it was; the paste is one undo step and its toast says
  "Pasted N settings" with *Undo*; between a RAW and a rendered picture EDIT-012.3 narrows this

### EDIT-006.9 – A pasted crop fits the target

- **Given** a copied crop and a target of another shape or orientation
- **When** the user pastes or copies to next with Crop checked
- **Then** the crop travels as a share of the photo and is fitted into the target, so it is valid;
  Rotate and Flip are applied as they are; Vignette carries Midpoint and Feather

### EDIT-006.10 – Copy to next opens no dialog

- **Given** a picture in Edit or the loupe and a remembered selection
- **When** the user taps *Copy to next*
- **Then** the checked settings of the shown picture go to the next picture of the view without a
  dialog and are saved into all its sidecars, as one undo step with a toast and *Undo*. When there
  is no next picture, or Edit is not offered on it (EDIT-004.2), *Copy to next* is dimmed and
  `aria-disabled`, its tooltip says why, and nothing is written. On a video there is no *Copy
  settings*, *Paste settings* or *Copy to next*, and their keys do nothing

### EDIT-006.11 – Paste before a copy is dimmed

- **Given** nothing copied yet in this session
- **When** the user looks at *Paste settings*
- **Then** it is dimmed and `aria-disabled`, its tooltip says "Copy settings first", and a tap does
  nothing

### EDIT-006.12 – Paste on a selection is a job

- **Given** a grid selection of pictures, some of them read only or videos
- **When** the user pastes settings onto it
- **Then** it runs as a job with progress and *Stop* (APP-005, level F2); the tiles change as the
  job reaches them, and the end report lists the written, the skipped (read only, or a video, which
  has no edit) and the failed
  pictures; *Stop* ends after the picture in flight and says how many were done

### EDIT-006.13 – The phone loupe keeps its title row

- **Given** the loupe on a phone
- **When** it shows
- **Then** it has no *Copy settings* button; copy and paste live in the ⋮ menu of Edit, and
  `Shift+C` works wherever a keyboard is attached

## Out of scope

Presets, Optics, Masking and Healing groups (honeycomb has none), and copying between
users.

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-21 | The Profile group of a RAW picture; paste between input kinds is EDIT-012.3 and .4 (ADR 0126, task T00) |
| 2026-12-22 | Paste on a selection skips a video (.12); *Copy to next* never writes to one and copy and paste are not offered on it (.10, ADR 0125) |
| 2026-12-23 | The selection and paste logic of .4, .8 and .9 (T11); the dialog, the toasts and Rotate and Flip come with T16. Noise reduction is in Detail |

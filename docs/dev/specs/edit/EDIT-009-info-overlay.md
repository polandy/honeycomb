# EDIT-009 – Info overlay

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Info overlay, decisions 55 to 59), mockup
  `docs/dev/mockup/minimal-edit/` (`*-info-histogram.png`, `*-info-details.png`); tasks T29,
  T30
- Depends on: LOUPE-001, LOUPE-003, EDIT-004, KEYS-001, APP-002

## Purpose

A glance at the histogram or the photo's details over the photo, in the loupe and in Edit, without
opening the Info panel.

## Behaviour

An overlay at the top left of the photo with three states, stepped **histogram, details, off**; it
starts off. The histogram is a small translucent panel with the red, green and blue curves on 64
bins over each other, scaled to the peak without the two end bins, counted on a render of at most
256 px of the picture as shown. The details are plain white text with a soft shadow, no panel:
position and state ("6 of 8 | Original" or "Edited"), the file name, the date and time taken, the
flag in the glossary's words and the star rating. It is stepped by a two-finger tap on the photo,
`Shift+I` (`I` stays the Info panel) or the ⓘ button in the title row; on a phone the button is in
the ⋮ menu, in the loupe and in Edit. The state is kept per user in the view state (ADR 0019). A
two-finger tap is not half of a double-tap: a tap before it and a tap after it do not pair.

- **Place:** the overlay belongs to the screen and does not move or scale with the photo. It is at the
  photo area's top left; up to 520 px wide it starts lower, below the *Edited elsewhere* chip and
  the message pill that lie along that edge.
- **Button:** its icon is an i in a photo's frame, as the round ⓘ beside it opens the Info panel. On
  a phone (up to 520 px in the loupe) the ⋮ entry has the same name, *Photo info overlay*, so the
  loupe's name and status line keep their room (LOUPE-001.42).
- **Split view:** the histogram counts the edited picture on both sides of the divider.
- **Loading:** the histogram is an empty panel of its full size until the shown photo is counted. A
  picture the browser may not read, such as one from another server, has no histogram.
- **Edited or Original:** in Edit the word follows the open edit, saved or not.
- **Stars:** a photo without stars shows only its flag.
- **Place in the listing:** where an Immich photo's place is not known, the first line gives only
  the number of photos ("1,200 photos | Original").

## Acceptance criteria

### EDIT-009.1 – The overlay steps through its states

- **Given** the loupe with the overlay off
- **When** the user presses `Shift+I` three times
- **Then** it shows the histogram, then the details, then nothing; an unknown stored state reads as
  off

### EDIT-009.2 – The button and the menu step it

- **Given** the loupe or Edit
- **When** the user taps the ⓘ button, or on a phone the ⋮ menu's entry
- **Then** the state steps as with `Shift+I`; the button is `aria-pressed` while a state is on and
  has a tooltip with its key

### EDIT-009.3 – A two-finger tap steps it, a pinch does not

- **Given** the loupe or Edit on a touch screen
- **When** two fingers go down and up within 350 ms and neither moves more than 12 px
- **Then** the state steps; at 351 ms, with 13 px of travel, as a pinch or pan, with one finger or
  with three fingers it does not; in the crop tool it never does (EDIT-005.9)

### EDIT-009.4 – The histogram shows the picture as shown

- **Given** the histogram on in Edit
- **When** the user drags Exposure, or holds Before
- **Then** the histogram follows the edited picture with each rendered frame, and shows the
  original while Before is held; it reads a small sample and costs no extra full-size render. A
  video has no histogram (ADR 0125): in that state nothing is drawn over it, and the details state
  reads as for a photo

### EDIT-009.5 – The histogram is counted right

- **Given** a pure red picture, an empty one, and one with clipped highlights
- **When** the histogram is counted
- **Then** only the red curve's last bin is filled for the first, the second gives zeros without
  dividing by zero, and the third's end bins do not flatten the rest

### EDIT-009.6 – The details of the shown photo

- **Given** the details on
- **When** the loupe shows a photo, edited or not, of any flag and rating, with or without a
  capture time
- **Then** the lines read its position and state ("10 of 12 | Edited"), its file name, its date and
  time taken (none without a capture time), its flag (Picked, Rejected, Unflagged) and its stars

### EDIT-009.7 – The state stays

- **Given** the details on
- **When** the user steps to the next photo, enters or leaves Edit, or reloads the page
- **Then** the overlay stays in the details state and shows the new photo's details without another
  key; the state is written to the view state once per change

### EDIT-009.8 – The overlay never takes a tap

- **Given** the overlay on
- **When** the user taps, swipes or pinches the photo under it
- **Then** the photo gets the gesture as without the overlay; the split view's *Before* label moves
  to the bottom while the overlay is on

## Out of scope

The Info panel (`I`) and the grid's tile info, which stay as they are; a luminance curve in the
histogram (Later).

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-22 | A video has no histogram (.4, ADR 0125) |
| 2026-12-24 | The logic is in place: the RGB histogram, the states and their order, the detail lines and the two-finger tap (.1, .3, .5, .6; task T29) |
| 2026-12-25 | The overlay shows in the loupe and in Edit: its place, the button and the ⋮ entry, the sampled histogram, the stored state and the moved *Before* label (.1 to .8; task T30) |

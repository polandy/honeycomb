# EDIT-004 – Edit in the loupe

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (What the owner gets, The flow, Tooltips),
  ADR 0124, mockup `docs/dev/mockup/minimal-edit/` (`phone-*.png`, `desktop-*.png`); build steps
  T12, T13, T15, T19
- Depends on: EDIT-001, EDIT-002, LOUPE-001, LOUPE-002, XMP-008, KEYS-001, APP-002, APP-005

## Purpose

Open, change, compare, save and cancel the edit of the shown picture without leaving the culling
flow, with the sliders, ranges and behaviour the owner knows from their mobile editor.

## Behaviour

*Edit* sits in the loupe's action bar between Reject and Pick, key `Shift+E`. It opens a sibling
screen of the loupe. From 900 px wide a 340 px side panel shows the groups Light, Colour, Effects,
Detail as an accordion with a tool rail (Adjust, Crop, Copy settings, Paste settings, Copy to next,
Reset, What is saved, Export); below 900 px a bottom sheet of fixed height has the tabs Auto,
Light, Colour, Effects, Detail, Crop and shows one group, with Copy settings, Paste settings,
Copy to next and the info overlay in the ⋮ menu. Rows of the *Later* list are shown disabled with
a *Later* chip.

In the side panel *Light* is open at first and more than one group may be open; *Auto*, a button with
a wand icon, stands in its header. In the sheet *Auto* is a button beside the tabs and never the
selected one, and the *Crop* tab is there once the crop tools are (EDIT-005).

A slider is one row of 44 px that is a target as a whole: its name and its value stand above a track
as wide as the row, plain in the same colours for every slider. A mostly horizontal drag from
anywhere on the row moves the value from where it is; a press alone changes nothing, so a double tap
is one undo step, and a vertical move scrolls. `Home` and `End` go to the ends of the range.
*Midpoint* and *Feather* show, and count for the dot, only while *Vignette* is not 0. While a save
runs every control that changes the edit is `aria-disabled`, stays focusable and says *Saving…*; the
values stay readable, and the tabs and group headers still work.

| Group | Settings |
|---|---|
| Light | Exposure, Contrast, Highlights, Shadows, Whites, Blacks |
| Colour | Temp, Tint, Vibrance, Saturation, Black and white |
| Effects | Texture, Clarity, Dehaze, Vignette with Midpoint and Feather |
| Detail | Sharpening |

A RAW picture (EDIT-010) shows the chip *RAW* and has, in Colour, a *White balance* list above Temp
and Tint and a *Profile* list, and in Detail *Noise reduction* (EDIT-011). *White balance* offers
*As Shot*, and *Custom* only while that is the state; the presets join it with their values
(EDIT-011.2). The Kelvin track gives three quarters of its width to the range below 10000 K.

Keys inside Edit: `A` Auto, hold `Y` Before, `Shift+C` Copy settings, `Shift+V` Paste settings,
`Shift+I` the info overlay, `Shift+S` Export, `Ctrl+Z` and `Ctrl+Shift+Z`, `Enter` or `Esc` Done,
the arrows for the next picture. The shortcut sheet lists them.

## Acceptance criteria

### EDIT-004.1 – Edit opens from the loupe

- **Given** a rateable picture in the loupe
- **When** the user taps *Edit* or presses `Shift+E`
- **Then** the edit screen opens on that picture with its saved edit on the sliders

### EDIT-004.2 – Edit is not offered where nothing may be written

- **Given** a read-only picture (XMP-008), a picture in Browse's protected views, an Immich
  asset, or a video (LISTING-002.12)
- **When** the loupe shows it
- **Then** there is no *Edit* and `Shift+E` does nothing

### EDIT-004.3 – The layout follows the width

- **Given** the edit screen
- **When** the viewport is 900 px wide or more, or less
- **Then** it shows the side panel with the accordion and the tool rail, or the bottom sheet of
  fixed height with one group and tabs carrying `aria-selected`; changing the group never moves the
  photo, and there is no horizontal scroll at 427 px

### EDIT-004.4 – One row per setting

- **Given** the edit screen
- **When** a group shows
- **Then** it has one row per setting of the table above in that order, and the *Later* rows are
  disabled with a *Later* chip

### EDIT-004.5 – Sliders move by drag and by key

- **Given** a focused slider
- **When** the user drags it, presses an arrow key or Shift with an arrow key
- **Then** the value moves by the drag, by one step, or by ten steps; its fill grows from the
  neutral point, and the value reads as the editor shows it (`+0.65`, `−12`)

### EDIT-004.6 – A double tap sets a slider back

- **Given** a slider away from neutral
- **When** the user double-clicks or double-taps it
- **Then** it returns to its neutral value as one undo step

### EDIT-004.7 – A changed group carries a dot

- **Given** a group or tab with a setting away from neutral
- **When** the panel or sheet shows
- **Then** that group or tab shows a dot, and the others none

### EDIT-004.8 – Undo and redo inside the edit

- **Given** an open edit
- **When** the user drags a slider, runs Auto, pastes or resets, then presses `Ctrl+Z` and
  `Ctrl+Shift+Z`
- **Then** each drag, Auto, paste and reset is one step, a drag that ends where it began adds none,
  a new change after an undo clears redo, and the oldest step goes beyond 50

### EDIT-004.9 – Done, Enter and Esc save

- **Given** an open edit with changes
- **When** the user taps *Done* or presses `Enter` or `Esc`
- **Then** the edit is saved into every sidecar of the picture (EDIT-001.6), the loupe returns and
  shows the edited picture, and a toast says "Edit saved" with *Undo*

### EDIT-004.10 – Cancel discards

- **Given** an open edit with changes
- **When** the user taps *Cancel*
- **Then** nothing is written and the loupe shows the edit as it was saved before

### EDIT-004.11 – Stepping on saves and stays in Edit

- **Given** an open edit with changes
- **When** the user steps to the next or previous picture, by arrow key or button
- **Then** the edit is saved and the edit screen shows the next picture with its own saved edit;
  leaving the edit screen by navigation saves too. Onto a picture where Edit is not offered (.2),
  a video for one, the edit is saved, Edit closes and the loupe shows that picture

### EDIT-004.12 – A failed save keeps the edit open

- **Given** an open edit whose save fails
- **When** the user taps *Done*
- **Then** the edit screen stays open with the changes, and a message says in the user's words what
  failed (APP-005)

### EDIT-004.13 – A saved edit can be undone in the cull

- **Given** an edit saved with *Done*
- **When** the user presses `Ctrl+Z` in the loupe or taps the toast's *Undo*
- **Then** the picture's sidecars return to their previous content and the loupe shows the previous
  edit

### EDIT-004.14 – Reset edit

- **Given** an open edit
- **When** the user taps *Reset*
- **Then** every setting returns to neutral and the crop to none as one undo step, and on save
  EDIT-001.11 holds

### EDIT-004.15 – Hold for Before

- **Given** an open edit
- **When** the user holds `Y`, holds the *Before* button, or long-presses the photo without moving
- **Then** the unedited look (for a RAW picture its unedited develop) shows with the same crop while
  held, and the edit returns on release;
  pinch and pan still work while nothing is held

### EDIT-004.16 – The split view

- **Given** an open edit
- **When** the user turns on the split view and drags the divider
- **Then** the left of the divider shows the unedited pixels and the right the edited ones, aligned
  pixel for pixel because Before keeps the crop

### EDIT-004.17 – What is saved

- **Given** an open edit
- **When** the user opens *What is saved*
- **Then** it lists the `crs:` lines the save would write for the current edit

### EDIT-004.18 – A RAW member gets the white balance note (removed)

Removed on 2026-12-21: a picture with a RAW of a supported camera is developed from the RAW and
shows the chip *RAW* (EDIT-010.1), so the note would be untrue for it.

### EDIT-004.19 – Settings from elsewhere are named

- **Given** a picture whose sidecar holds foreign settings (EDIT-001.10)
- **When** the loupe or the edit screen shows it
- **Then** it carries the chip *Edited elsewhere* and the note "Some settings from another program
  are not shown here.", and *Edit* stays enabled; a sidecar with only tool defaults shows no chip

### EDIT-004.20 – The edited picture is marked in the loupe

- **Given** a picture with an edit
- **When** the loupe shows it
- **Then** its title row carries the *Edited* chip, and its info sheet says "Other programs may show
  this photo without the edit."

### EDIT-004.21 – Every editing control has a tooltip

- **Given** the edit screen, its panel, sheet, rail and menus
- **When** the user hovers a control for 400 ms, focuses it with Tab, or long-presses it on touch
- **Then** the shared tooltip (APP-002) names it and its key, none uses the native `title`; the
  *Before* button, the sliders and the crop handles show it on hover and focus only, and a control
  that cannot run is `aria-disabled` and says why

## Out of scope

The crop tool (EDIT-005), Copy and Paste (EDIT-006), thumbnails (EDIT-007), Export (EDIT-008), the
info overlay (EDIT-009), editing Immich assets (ADR 0041), editing in Browse's protected views, and
editing a video: a video has no edit and no input kind (ADR 0125).

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-21 | RAW rows and the *RAW* chip; EDIT-004.18 removed, Before for a RAW picture (ADR 0126, task T00) |
| 2026-12-22 | Edit is not offered on a video (.2, ADR 0125); stepping onto such a picture closes Edit (.11) |
| 2026-12-23 | The undo and redo logic of .8 (T11); the keys and the screen come with T13 |
| 2026-12-24 | The panel and the sheet as components (T12): the layouts of .3, and .4 to .7; the switch between them by width and the real-render proof come with T13 |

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

*Edit*, key `Shift+E`, is the one button the loupe gets. Its large flag buttons run *Pick*,
*Unflag*, *Edit*, *Reject*, and *Edit* is as neutral as *Unflag*; on a screen narrower than 400 px
it shows only its glyph and keeps its name for a screen reader, and the flags sit closer, so that
their words fit in a wide font too. In landscape it stands to the right
of *Unflag*, as high, and *Unflag* stays in the middle. On a photo without *Edit* (.2), a video for
one, its place among the flag buttons stays empty, so no button moves while the user pages; search
results and Immich, which offer no *Edit* at all, have no such place. Where the user hid the flag
buttons it comes first in the row of the other controls. The reject-first bar never changes: there
*Edit* is the first entry of the ⋮ menu.

*Edit* opens a sibling screen of the loupe, which stays behind it, hidden and inert. The controls
named below show once they work; until then none of them stands there disabled. From 900 px wide a
340 px side panel shows the groups Light, Colour, Effects, Detail as an accordion with a tool rail
(Adjust, Before, Split view, Crop, Copy settings, Paste settings, Copy to next, Reset, What is
saved, Export); below
900 px a bottom sheet of fixed height has the tabs Auto, Light, Colour, Effects, Detail, Crop and
shows one group, with Copy settings, Paste settings, Copy to next and the info overlay in the ⋮
menu. Rows of the *Later* list are shown disabled with a *Later* chip.
The entries of the ⋮ menu carry the shared tooltip too, which shows above the menu: *Reset edit* says
there why it cannot run while the photo loads or a save runs.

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

- **The photo.** The canvas draws the loupe's own tiers, the small one first and the sharp one when
  it loaded; a tier that arrives keeps the sliders and redraws without a flash. It has at most as
  many device pixels as the photo. Pinch and drag zoom and pan as in the loupe; a swipe does not
  page. A preview larger than the device's textures leaves the smaller one in place, for *Auto* and
  in the loupe too.
- **Edited, and edited elsewhere.** The chips are text with a glyph (sliders for *Edited*, angle
  brackets for *Edited elsewhere*), not buttons, in the order name, *Edited*, *Edited elsewhere*.
  The loupe shows both; Edit's title row shows *Edited elsewhere* only. *Edited elsewhere* can be
  focused and tapped for its note. In the loupe they give way
  as LOUPE-001.51 says; in Edit's title row narrower than 1100 px, and on a phone, they show their
  glyph and keep their name; the photo's name is shortened before the path or a button gives way.
  Up to 520 px wide Edit's title row has no room beside its buttons, so its chip hangs under the
  row, over the photo, and moves nothing. The info sheet and *What is saved* state the note as a
  line; *What is saved* lists the foreign properties, as the file names them, under *Kept as they
  are*. The grid shows nothing for them. A sidecar that cannot be read gives no chip; where Edit is
  not offered (.2) the chips still show.
- **Waiting and failing.** Until the photo is drawn its preview shows, with a progress line once that
  takes longer than an instant (APP-005), and the sliders are `aria-disabled`. A photo that does not
  load says "This photo could not be loaded." with *Try again* and *Cancel*. Without WebGL2, or when
  the browser takes the context away, only *Cancel* stays beside "Editing is not available in this
  browser.", and `Enter` and `Esc` leave as they do elsewhere. "No connection. Your changes are still
  here." shows only when the device itself is offline; a server that refuses or does not answer is
  named as such.
- **Before.** *Before* shows the unedited render of the picture's own source in the same crop,
  turn and flip, with Black and white off. `Y` is held, the *Before* button is held (pointer,
  `Space` or `Enter`), or the photo is pressed for 500 ms without moving 10 px. Release, a cancelled
  pointer, a lost window focus and a second finger end it; a repeating key does not flicker. A drag
  or a pinch never starts it, and a held photo does not pan.
- **Split view.** A button switches it on and off. The divider is a slider with a 2 px line and a
  44 px hit area, moved by drag, by the arrow keys (2 %, with `Shift` 10 %) and `Home` and `End`.
  The left half as the user sees it is the unedited one, also on a photo turned or flipped in Edit.
  Its place is a share of the photo at fit, so it stays on the screen while the photo zooms or pans;
  it starts in the middle each time the split is switched on, stays on when the user steps to another
  picture and is gone when Edit closes. *Before* and *After* label the halves at their top. While
  *Before* is held the whole photo shows unedited and the divider is out of sight; a focused divider
  keeps the focus. Neither *Before* nor the
  split changes the edit, adds an undo step or writes.
- **Where the two buttons stand.** From 900 px wide in the tool rail, below that as two icons in the
  bottom corner of the photo's area. The crop tool offers neither: `Y` and a press on the
  photo do nothing there, the rail keeps their room empty so that no button moves, and a split that
  was on is back where it was after it. While the photo loads both are `aria-disabled` and say so;
  while a save runs they work.
- **The loupe afterwards.** An edited photo is drawn in its image's place, size and turn. Until the
  first frame that place stays blank in the edit's shape, never the unedited photo; that needs an edit
  the cached sidecar states. A photo whose edit this browser cannot draw shows without it. The loupe
  and the series viewer read the edits of the shown photo and of the two beside it whenever the shown
  photo changes.
- **Moving on.** A step that saved says "Edit saved" without *Undo*, which would act on a photo no
  longer shown; the history keeps the step. The filmstrip stands under the photo on a wide screen,
  without its pin, and a tap on it steps; a tap on the open photo does nothing. *Adjust* in the rail
  takes the focus to the sliders. Closing or reloading the page with an unsaved change asks first
  (XMP-008.19), and a running save counts as a pending write.

- **Undo of a saved edit** takes back what that save changed in each sidecar, and nothing else. A
  property, a namespace declaration or an orientation the save added is gone again, and one it
  changed or removed has its old value. While nobody wrote to the sidecar since, it gets its old
  bytes back. After another write, only what still stands as the save left it is taken back: a
  rating, a tag, a turn made in the loupe or a setting changed elsewhere stays, and the loupe
  shows what the sidecars then state. `crs:HasSettings`, `crs:ProcessVersion` and `crs:Version`
  stay while a setting that came after the save needs them. Redo takes the undo back by the same
  rule. This holds for each sidecar of a pair on its own, so two that differed before differ
  again, and the newest one decides (XMP-003.59); and for a paste (EDIT-006). When some photos of
  a step fail, *Try again* goes to those alone, and a redo leaves a photo alone whose undo changed
  nothing: neither its sidecars nor its turn are touched. A step remembers what its save did until
  the page is closed.
- **An undo that cannot write a sidecar.** One that another process holds locked is tried again up
  to three times, half a second apart, while the undo counts as a pending write; a redo does the
  same. A sidecar that still keeps the edit is named with the reason, and the undo stays
  available: by *Try again* in the message, which stays until it is closed or another replaces it,
  and by `Ctrl+Z`, where the step goes back to its place among the others. An undo of an older
  edit of the same photo that waited behind it then changes nothing and goes back too, and an edit
  saved meanwhile is written after it. Undoing or redoing the step again closes the message. A
  save the server failed on or did not answer may have written, so its undo looks at that sidecar
  too; where that save was to create the sidecar, its undo leaves one without the edit, as after
  any save that created one.
- **A sidecar the save created** stays, as everywhere: undo never deletes a sidecar. It keeps the
  decision, the tags and the orientation it was created with (EDIT-001.7) and what was written
  since; of the edit nothing stays, and a turn of that save is turned back.

A RAW picture (EDIT-010) shows the chip *RAW* and has, in Colour, a *White balance* list above Temp
and Tint and a *Profile* list, and in Detail *Noise reduction* (EDIT-011). *White balance* offers
*As Shot*, and *Custom* only while that is the state; the presets join it with their values
(EDIT-011.2). The Kelvin track gives three quarters of its width to the range below 10000 K.

Keys inside Edit: `A` Auto, hold `Y` Before, `Shift+C` Copy settings, `Shift+V` Paste settings,
`Shift+I` the info overlay, `Shift+S` Export, `Z` fit or 100 %, `Ctrl+Z` and `Ctrl+Shift+Z`,
`Enter` or `Esc` Done, the arrows for the next picture. On a focused slider the arrows move it,
`Enter` on a focused button presses that button, and `Esc` first closes an open tooltip, menu or
dialog. The shortcut sheet lists the keys that work, except over an Immich source, which has no
Edit.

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
- **Then** each of the picture's sidecars returns to its previous content, byte for byte while
  nobody wrote to it since, else without the edit alone, and the loupe shows the previous edit;
  redo and another undo do the same, and a sidecar the save created stays without the edit

### EDIT-004.14 – Reset edit

- **Given** an open edit
- **When** the user taps *Reset*
- **Then** every setting returns to neutral and the crop to none as one undo step, and on save
  EDIT-001.11 holds

### EDIT-004.15 – Hold for Before

- **Given** an open edit
- **When** the user holds `Y`, holds the *Before* button, or long-presses the photo without moving
- **Then** the unedited look (for a RAW picture its unedited develop) shows with the same crop while
  held, and the edit returns on release, on a cancelled pointer, on a lost window focus and on a
  second finger; pinch and pan still work while nothing is held, and nothing is written

### EDIT-004.16 – The split view

- **Given** an open edit
- **When** the user turns on the split view and drags the divider
- **Then** the left of the divider shows the unedited pixels and the right the edited ones, aligned
  pixel for pixel because Before keeps the crop; the divider moves by drag and by the arrow keys,
  stays on the screen while the photo zooms or pans, and nothing is written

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
  are not shown here.", which the chip's tooltip, the info sheet and *What is saved* say, and *Edit*
  stays enabled; a sidecar with only tool defaults shows no chip

### EDIT-004.20 – The edited picture is marked in the loupe

- **Given** a picture with an edit
- **When** the loupe shows it
- **Then** its title row carries the *Edited* chip, and its info sheet says "Other programs may show
  this photo without the edit."

### EDIT-004.21 – Every editing control has a tooltip

- **Given** the edit screen, its panel, sheet, rail and menus
- **When** the user hovers a control for 400 ms, focuses it with Tab, or long-presses it on touch
- **Then** the shared tooltip (APP-002) names it and its key, none uses the native `title`; the
  *Before* button, the split divider, the sliders and the crop handles show it on hover and focus
  only, and a control that cannot run is `aria-disabled` and says why

### EDIT-004.22 – An undo that leaves a sidecar with the edit says so

- **Given** a saved edit of a picture, one of whose sidecars is locked, changes under every write,
  cannot be written, or was written by a save the server answered as failed
- **When** the user undoes the edit
- **Then** a locked sidecar is tried again up to three times; when it is free by then nothing is
  said; a sidecar that still keeps the edit is named with the reason, several in the message's
  *Details*; the step is back in its place for `Ctrl+Z`, an older edit of the photo undone right
  after it stays until it is taken back, and *Try again* takes back what is left; a sidecar the
  failed save had written or created after all is taken back like the others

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
| 2026-12-24 | The chips, the note and the info sheet line (task T19): .19, .20, for rendered pictures |
| 2026-12-24 | The screen in the loupe (T13): .1, .2, .9 to .14, .17, .21 and the switch of .3; where *Edit* stands, the `Z` key, and what shows while a photo waits or fails |
| 2026-12-24 | *Before* and the split view (T15): .15 for a rendered picture (the unedited develop of a RAW comes with R07), .16 |
| 2026-12-26 | Undo of a saved edit takes back exactly what the save changed in each sidecar (.13) |
| 2026-12-29 | An undo tries a locked sidecar again, names one it could not write back and stays available for it (.22) |

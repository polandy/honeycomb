# LOUPE-001 – Loupe

- Status: implemented
- Area: loupe
- Origin: plan.md M3.1, Loupe layout, Tap zones, Image delivery & performance; decisions.md 2026-11-10
- Depends on: GRID-001, IMAGES-001, SETTINGS-001

## Purpose

The loupe shows one picture full screen so the user can judge it, page through the pictures the
grid shows, and zoom in on a detail, by touch, mouse or keyboard.

## Behaviour

The loupe opens from the grid on one picture and pages through a snapshot of the grid's view taken
when it opens, so a decision that hides a picture does not shift it; once the loupe leaves a
picture the filters no longer let through, it drops out of the snapshot (LOUPE-001.22). It covers
the whole page, the Nextcloud header included, until the user shows the Nextcloud navigation
above it.

The photo area has three tap zones: a tap on the left 30 % goes to the previous picture, on the
right 30 % to the next, on the middle 40 % it shows or hides the overlays; a double-tap in the
middle toggles the chrome-free mode. Only a short, still touch is a tap. While zoomed, and for a
mouse click, the whole area is the middle. A sideways drag pages once it passes 22 % of the width,
or on a quick flick.

| Key | Action |
|---|---|
| `←` `→` `↑` `↓`, `Home` `End` | previous, next, first, last picture |
| `Esc`, `G` | back to the grid |
| `Z`, `Ctrl+=`, `Ctrl+-` | zoom to 100 %, zoom in, zoom out |
| `Tab` (on the loupe), double-tap | chrome-free mode |
| `F` | browser fullscreen |
| `I` | info panel |
| `N` | compare the shown picture's series (LOUPE-001.25) |
| `Shift+E` | edit the shown picture (EDIT-004.1) |

The title row's *Fit / 100 %*, *Move*, *Info* and *Fullscreen* are icon buttons on a transparent
fill, pressed while zoomed, open or on; the position count never wraps.

The overlays (title row, filmstrip, rating row) hide when idle after the last touch, unless a
control has keyboard focus; a mouse move or a middle tap shows them. The filmstrip is a slim dark
band of square photos edge to edge that keeps the shown picture in its middle. The settings *Pin
the filmstrip* and *Pin the rating row* keep either one below the photo instead of over it, never
idle; the pin toggle at the filmstrip's end switches *Pin the filmstrip* in landscape. The loupe
loads the shown picture first, then 3 neighbours ahead and 2 behind, nearest first, so the next
picture shows without a request. The info panel lists the picture's file facts, its decision and
its tags (TAGS-004) in compact rows; its width can be dragged. The panel's width
and the Nextcloud navigation choice are kept in the browser; whether the panel is open and whether
the gesture guide was dismissed are kept per user on the server (LOUPE-003).

- **Edited pictures (EDIT-004).** A picture with an edit is drawn with it, in the place, size and
  turn its image has. Edit opens over the loupe, which keeps its picture and zoom behind it, and
  closing it gives the focus back to *Edit*.
  Its filmstrip thumbnail shows the edit too, with a 16 px *Edited* mark in the top corner at the
  inline end, above the flag mark, and is named "⟨name⟩, edited" (EDIT-007).
- **Browse and results (ADR 0092).** Past the last picture the loupe shows the end card of
  BROWSE-003 when the open folder is one folder of the tree. Over search
  results the position reads "⟨i⟩ / ⟨n⟩ results", the subtitle names the photo's folder and
  *Show in folder* opens it (SEARCH-003).

## Acceptance criteria

### LOUPE-001.1 – Opens on the grid's picture

- **Given** the grid shows pictures
- **When** the user opens one (a tap or `E`)
- **Then** the loupe opens as a focused modal dialog on that picture, over the pictures the grid
  shows, attached to the page body so no Nextcloud bar covers it

### LOUPE-001.2 – Closes back to the grid

- **Given** the loupe is open and was paged
- **When** the user presses `Esc`, `G` or the close button
- **Then** the loupe closes and the grid focuses the last shown picture

### LOUPE-001.3 – Pages by keys and buttons, never past an end

- **Given** the loupe shows a picture
- **When** the user presses an arrow key, `Home` or `End`, or *Previous* or *Next*
- **Then** it shows the previous, next, first or last picture; on the first picture the key does
  nothing and *Previous* is not shown; on the last picture Right Arrow shows the end card when the
  open folder is one folder of the tree, or may be one while the tree is read (LOUPE-001.37), else it
  does nothing, and *Next* is not shown

### LOUPE-001.4 – Tap zones

- **Given** the loupe is fitted and touched
- **When** the user taps the left 30 %, the right 30 % or the middle 40 % of the photo area
- **Then** it shows the previous picture, the next picture, or shows or hides the overlays; an
  outer tap pages at once, so two quick taps page twice, and a filmstrip tap shows that picture

### LOUPE-001.5 – Only a short, still touch is a tap

- **Given** the user touches the photo area
- **When** the touch is a long press, or the browser cancels it
- **Then** nothing happens

### LOUPE-001.6 – Paging by a drag

- **Given** the loupe is fitted
- **When** the user drags sideways past 22 % of the width, or flicks quickly
- **Then** the photo follows the finger and pages; a short slow drag or a cancelled one settles
  back on the same picture

### LOUPE-001.7 – Zoom to 100 %

- **Given** the loupe shows a fitted picture
- **When** the user presses `Z` or the zoom button, or pinches with two fingers
- **Then** the photo zooms to 100 % (one image pixel per device pixel) at that point (the key and
  the button on the focus tile of a photo with a quality value, SERIES-007.7, else the middle) and
  loads the full image; the same again fits it, and a pinch below the threshold snaps back to fit

### LOUPE-001.8 – Zoomed, the zones are off

- **Given** the photo is zoomed in
- **When** the user drags or taps
- **Then** a drag pans the photo within its edges instead of paging, a tap acts as the middle,
  and another picture is shown fitted again

### LOUPE-001.9 – Browser zoom keys

- **Given** the loupe is open
- **When** the user presses `Ctrl+=` or `Ctrl+-`
- **Then** `Ctrl+=` zooms in only while fitted and `Ctrl+-` out only while zoomed; otherwise the
  browser keeps the key

### LOUPE-001.10 – Chrome-free mode and fullscreen

- **Given** the loupe has focus
- **When** the user presses `Tab` on the loupe itself, double-taps the middle, or presses `F`
- **Then** `Tab` and the double-tap toggle the chrome-free mode, `Tab` on a focused control moves
  the focus instead, and `F` toggles browser fullscreen
- **Given** the browser can show an element fullscreen (`fullscreenEnabled`, or
  `webkitFullscreenEnabled` on iPad Safari)
- **When** the user taps the *Fullscreen* icon button of the title row
- **Then** the loupe enters or leaves fullscreen and the button follows the browser's state, also
  when Escape leaves it; where the browser cannot (iPhone Safari) the button is not shown, and
  deciding and the one shown photo work as outside fullscreen

### LOUPE-001.11 – Overlays idle

- **Given** the overlays are shown
- **When** no touch follows for the idle time
- **Then** they hide, unless a control has keyboard focus; a mouse move or a middle tap shows them

### LOUPE-001.12 – Prefetch

- **Given** the loupe opens or pages to a picture
- **When** it loads images
- **Then** it shows the grid tier until the loupe tier loads, loads 3 neighbours ahead and 2
  behind, nearest first, each once, retries a failed one on the next page, and shows a
  prefetched 24 MP neighbour without a new request, within 100 ms of the key press: the
  neighbour's slide holds its loaded loupe tier before the press, and paging shows that image
  unchanged (asserted in e2e; the time is reported)
- The stage's `data-decoded` counts the sources that have decoded, raised in the render that
  swaps the slides to them, so a test waits for the neighbours instead of their requests

### LOUPE-001.13 – Info panel and filmstrip

- **Given** the loupe is open
- **When** the user presses `I` or the info toggle, drags the divider or uses its arrow keys, or
  presses the filmstrip toggle
- **Then** the info panel opens beside the photo with the file facts, decision and tags, at the
  dragged width within its limits; open state and width are kept for the
  next visit (not for the bottom sheet,
  LOUPE-001.50); the filmstrip shows the pictures around the shown one, all at full opacity with
  the shown one marked by its border, or hides

### LOUPE-001.14 – Nextcloud navigation

- **Given** the loupe covers the Nextcloud navigation
- **When** the user presses the navigation toggle
- **Then** the Nextcloud navigation shows above the loupe, and the next loupe opens below it too

### LOUPE-001.15 – Gesture guide on first opening

- **Given** the user has never dismissed the gesture guide
- **When** the loupe opens
- **Then** the guide lists the decision swipes, paging gestures, tap zones with their sketch,
  pinch, double-tap and keys, above the overlays, with *Got it* focused; after *Got it* it never
  shows again

### LOUPE-001.16 – Without site data

- **Given** the browser blocks site data
- **When** the user opens the loupe, the info panel or the navigation toggle
- **Then** they work for this visit with their defaults

### LOUPE-001.17 – Reduced motion

- **Given** the browser asks for reduced motion
- **When** the loupe pages
- **Then** it shows the next picture without a transition

## Out of scope

Decisions in the loupe: LOUPE-002. The key map and the shortcut sheet: KEYS-001. Image tiers:
IMAGES-001.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M3.1 (#45–#48) |
| 2026-11-10 | The info panel's open state and the dismissed gesture guide moved to the server (LOUPE-003) |
| 2026-11-10 | LOUPE-001.17 closed by a guard test; the loupe has no transition |
| 2026-12-20 | LOUPE-001.44: the copies and similar chip, `S` and *More › Copies and similar…* (concept step L3) |
| 2026-11-12 | .21 the info panel is a bottom sheet at 520 px and below (UX H4) |
| 2026-12-04 | .21 the bottom sheet in portrait too, so the panel never takes a third of a tablet's width (review 2026-12-02 D6) |
| 2026-12-04 | The info sheet sits above the filmstrip's series badges (.30; review 2026-12-02 U10) |
| 2026-12-05 | The loupe is dark grey, the header holds a More menu, file names break at dots, Written to only where it differs (.31–.34; review 2026-12-02 D5) |
| 2026-12-06 | LOUPE-001.35: a one-row header at 520 px or less, fullscreen and navigation in More (#201) |
| 2026-12-17 | LOUPE-001.29, .35, .36, .40, .42: on a phone the header is a 44 px control row and a 28 px status line (owner, mockup variant A) |
| 2026-12-08 | LOUPE-001.36: the file kind chip in the title row and a mini marker per filmstrip thumbnail |
| 2026-11-12 | .20 a pinned filmstrip also keeps the title row above the photo (UX H5) |
| 2026-11-12 | .13 the filmstrip shows what fits; .19 its Lightroom-like look, .20 pinned filmstrip and rating row |
| 2026-11-13 | .24 the gesture guide orders keys and gestures by pointer type (UX M8) |
| 2026-11-12 | .20 a pin toggle in the title row; .22 a picture the filters hide leaves the loupe (owner, iPad) |
| 2026-11-12 | .20 the pin toggle moved from the title row to the filmstrip's end (owner, iPad) |
| 2026-11-13 | .13 the info panel drops its *Preloading* section; .23 compact rows (UX M6) |
| 2026-11-13 | .19 the filmstrip starts at its left edge and stops at its right one (UX L7) |
| 2026-11-14 | .25 the series chip and `N` open the compare on the shown series; .19 the frame's tab shows (series concept step 8) |
| 2026-11-14 | .26 the first-series hint under the series chip (series concept step 11) |
| 2026-11-19 | .25 the series chip is named by the text it shows (APP-001.15) |
| 2026-11-20 | .7 the key and the button zoom onto the focus tile of a photo with a quality value (SERIES-007, M11 PR 3) |
| 2026-11-20 | .12 the stage's `data-decoded` counts the decoded sources, for the e2e budget to wait on |
| 2026-11-25 | .19 the frame's tab is a column before its first photo; the strip grows no band above the photos (owner, iPad) |
| 2026-11-25 | .19 a rejected photo between two photos of a series stays inside its frame, so a series is not shown as two (owner, iPad) |
| 2026-11-26 | .26 the first-series hint names `Shift+P` for *Pick this, reject the rest* (owner, KEYS-001.13) |
| 2026-11-28 | .12 e2e asserts that paging shows the neighbour's loaded image unchanged, not the 100 ms on a wall clock |
| 2026-11-29 | .29 the title row wraps and keeps the picture's name visible on a phone |
| 2026-12-08 | End card past the last picture; the loupe over search results (LOUPE-001.37–.38, ADR 0092) |
| 2026-12-08 | LOUPE-001.37 shipped; LOUPE-001.3 stops at the last picture only outside one folder of the tree (B3) |
| 2026-12-09 | LOUPE-001.37: the end card stays while the pictures come again unchanged |
| 2026-12-09 | The More menu offers *Download this photo* (DOWNLOAD-001.13) |
| 2026-12-12 | LOUPE-001.41 proposed (pending owner approval): a context line under the title row (`docs/dev/plans/loupe-context-concept.md`) |
| 2026-12-13 | LOUPE-001.41 shipped: the owner approved option A; the context line under the title row, the state pill, the phone fold |
| 2026-12-14 | LOUPE-001.41: the source moves into the title row (owner approved variant A of the compact header, 2026-12-13); .42 the header is one row of 44 px on touch, 42 px with a mouse; .43 nothing covers *Close* or the name |
| 2026-12-16 | LOUPE-001.41: one tap on the name or the "…" toggles the sheet exactly once; the same path handed again keeps it open |
| 2026-12-12 | LOUPE-001.40 shipped: the title row shows the position and "n rejected · n picked" (`docs/dev/plans/reject-first-concept.md`) |
| 2026-12-17 | LOUPE-001.35, .42: every button of the title row is 44 px high on touch |
| 2026-12-21 | The loupe plays a video with native controls (.45, ADR 0125) |
| 2026-12-23 | .45: a video takes no part in lookalikes (ADR 0125) |
| 2026-12-22 | .29, .35, .40, .41: on a phone the name keeps at least 2.5 em (was 9 em), the mode label's icon joins the title row, and above 520 px the flags turn into icons when the row is short (#1004) |
| 2026-12-24 | An edited picture is drawn with its edit, `Shift+E` opens Edit; .31: *Edit* in the More menu (EDIT-004, task T13) |
| 2026-12-24 | The filmstrip shows edits and the *Edited* mark (EDIT-007, task T18) |
| 2026-12-25 | LOUPE-001.46: the loupe marks when the first-series hint is decided, for the browser tests |
| 2026-12-25 | LOUPE-001.47: a filmstrip thumbnail that cannot load shows the grid's fallback, a video's with its play mark |
| 2026-12-26 | LOUPE-001.3, .37: the end card shows at once while the folder tree is read (BROWSE-003.29) |
| 2026-12-29 | LOUPE-001.48: the info sheet gives way to the end card |
| 2026-12-29 | LOUPE-001.50: the info sheet starts closed and leaves the remembered state alone (0.23.0 acceptance) |
| 2026-12-29 | LOUPE-001.49: a zoom pressed before the stage has a size is kept, and a new size keeps the zoom |
| 2026-12-30 | LOUPE-001.51: the title row stays one line and cuts no button, by measuring it, and runs over the info panel where it has no room beside it; .40, .41 and .44 give way in its order (0.24.0 acceptance) |
| 2026-12-31 | LOUPE-001.51: the flag counts and the decided count keep the room of the total above 520 px, so a decision that adds a digit moves no button; a rejection that takes the shown photo out of its series still may |

### LOUPE-001.18 – One photo in view

- **Given** the loupe or the series viewer shows a picture, at any width or in browser fullscreen
- **When** its neighbours are loaded
- **Then** only that photo is in view: each neighbour waits one full stage width aside, hidden,
  and shows only while a drag moves it in; a photo turned by its EXIF orientation is fitted
  upright
- Each fit of the photos to the stage's size, the first and every one after the size changes, ends by
  raising the stage's `data-fit-seq` by one in the same render, so a test waits for the next value
  instead of polling

### LOUPE-001.19 – Filmstrip

- **Given** the filmstrip shows
- **When** the loupe shows a picture, or the user scrolls the strip
- **Then** the strip is one slim dark band of square photos edge to edge, the shown one marked by a
  3 px white ring with a 1 px black inner edge and never dimmed, every other rejected one dimmed to
  45 %, starting at the strip's left edge and scrolled to keep the shown one in the middle once it
  gets there, never past the last photo; it renders only the photos in view and a few beyond, and a
  scroll shows others without paging. A series (SERIES-001) gets one 2 px primary frame with 8 px
  corners around each run of its photos in the strip, the shown photo's ring inside it; a series
  counts its photos that are not rejected, decided or not, and fewer than two end it; a rejected
  photo between two of its photos stays inside the frame, dimmed, so one series is one frame and
  the frame shows what *Pick this, reject the rest* acts on, while a rejected photo at its start or
  end stays outside. A run split off by the sort or a filter gets its own frame. A frame
  carries a "⧉ N" tab at its start, N the series' whole count, which opens the compare on that
  series as the series chip does (LOUPE-001.25), with the shown picture active while it is in that
  series, else the frame's first; the tab is a 44 px wide column as high as the photos inside the
  frame before its first photo, with any pointer, so it covers none of them and the frame hugs the
  photo row: the strip is never higher than its photos

### LOUPE-001.20 – Pinned filmstrip and rating row

- **Given** the loupe is wider than tall
- **When** *Pin the filmstrip* or *Pin the rating row* is on (SETTINGS-001), or the user presses
  the pin toggle at the filmstrip's end, beside its photos, shown in landscape
- **Then** that one stays below the photo, the rating row below the filmstrip, and never idles;
  with the filmstrip pinned the title row stays above the photo too and never idles, so the photo
  fits the space between the two; one not pinned floats over the photo and idles as before; one
  photo stays in view (LOUPE-001.18), and the chrome-free mode still hides both

### LOUPE-001.21 – Info panel as a bottom sheet on a phone and a tablet in portrait

- **Given** the loupe is open and the viewport is 520 px wide or narrower, or in portrait
  (taller than wide), such as an iPad at 820 × 1180
- **When** the info panel is open
- **Then** it shows as a bottom sheet over the action bar at the full width, without the divider,
  and the photo keeps the full width; it is at most 45 % of the height and scrolls beyond; in
  landscape wider than 520 px the side panel stays

### LOUPE-001.22 – A hidden picture leaves the loupe

- **Given** the loupe is open and the user decides a picture so the filters no longer let it
  through, such as a reject while *Rejected* is not pressed
- **When** the loupe shows another picture
- **Then** the decided picture leaves the filmstrip and the "x of y" count; while it is shown it
  stays, so the decision does not shift the photo, and a decision that cannot be saved brings it
  back

### LOUPE-001.23 – Compact info panel

- **Given** the info panel is open
- **When** it shows a picture
- **Then** its rows are 32 px apart with each label left-aligned in the muted colour; the
  *Sidecars* row names each sidecar once by its file name; an empty value (no sidecar, rating,
  colour label or tag) shows "—"

### LOUPE-001.24 – Gesture guide by pointer type

- **Given** the gesture guide shows
- **When** the device's primary pointer is fine, such as a mouse
- **Then** the *Keys* section comes first, its keys in two columns, each key cap beside its
  action, and the *Gestures* section follows; with a coarse pointer, such as a finger, the
  *Gestures* section comes first; the tap-zone sketch lines up with the text of its line

### LOUPE-001.25 – Series chip and `N`

- **Given** the loupe shows a picture of a series (SERIES-001), the series counting its pictures
  that are not rejected, decided or not
- **When** the title row shows
- **Then** a series chip follows the position count: "⧉ 2/5" on a phone, "⧉ Series 2/5"
  otherwise, the shown picture's place and the series' count, labelled "Series 2/5: compare"
  so the name holds the text it shows, a honey outline never filled, 44 px high (34 px with a
  fine pointer), its tooltip naming `N`; a tap on it or `N` opens the series compare on this
  series with the shown picture active (SERIES-001.24); a picture outside any series shows no
  chip and `N` does nothing

### LOUPE-001.26 – First-series hint

- **Given** the user has never dismissed the first-series hint and the gesture guide does not show
- **When** the loupe shows a picture of a series (LOUPE-001.25)
- **Then** a hint card under the series chip reads "This photo is part of a series of 5. ⧉ or N
  compares them; Shift+P picks this one and rejects the rest." with *Got it*, and the chip gets a
  honey pulse that runs twice, none under `prefers-reduced-motion`; the card keeps
  the focus on the loupe and hides at a picture outside any series until the next one; *Got it*,
  `Esc`, the chip, `N`, the filmstrip frame's tab or *Pick this, reject the rest*
  (`Shift+P`) dismiss it for good
  (LOUPE-003), *Got it* giving the keys back to the loupe, and `Esc` then not closing the loupe

### LOUPE-001.27 – A waiting picture shows the *Not saved yet* ring

- **Given** the loupe shows the waiting picture (XMP-003.28)
- **When** the title row shows
- **Then** a ring in the text colour follows the picture's name, never over the photo, with the
  label *Not saved yet* for screen readers; it goes when the write starts, and at another
  picture it shows only if that one is the waiting picture

### LOUPE-001.28 – A RAW-only picture says its 100 % view is the embedded preview

- **Given** the loupe shows a picture with a RAW member and no rendered member
- **When** the photo is zoomed to 100 % (LOUPE-001.7)
- **Then** the title row shows the short note *Embedded preview* after the name, because honeycomb
  culls with the preview the camera stored in the RAW, not a full development of it; fitted, or at a
  picture with a rendered member, no note shows; in a title row without room for the words the note
  is an icon of that name, whose tooltip opens on hover, tap and keyboard focus (LOUPE-001.51), and
  zooming moves neither the row, nor the info panel, nor above 520 px a button after the name and
  the path

### LOUPE-001.29 – The picture's name keeps room on a phone

- **Given** the loupe shows a picture on a phone (390 or 427 px wide)
- **When** the title row shows
- **Then** the picture's name is visible, never squeezed to no width: it keeps at least 2.5 em,
  with or without a series chip (at 360 px too), its end shown, while every control stays inside
  the row (the control row of LOUPE-001.35 at 520 px or less; wider, the row wraps its buttons
  last)

### LOUPE-001.30 – The info sheet covers the series badges on a phone

- **Given** the loupe on a phone with the info sheet open over a filmstrip with series badges
- **When** the sheet and a badge overlap
- **Then** the sheet is on top: no badge or filmstrip mark draws over it

### LOUPE-001.31 – The header keeps the rare actions in a More menu

- **Given** the loupe shows a picture
- **When** the title row shows
- **Then** it spans the full width and ends in a *More* menu holding *Move this photo* (only where
  the picture can be moved), and the toggles *Filmstrip* and *Show flag buttons*; the toggles are
  checkboxes that show their state, and the header has no buttons of their own for them; with the
  reject-first controls (LOUPE-002.21, .22) *Edit* is the menu's first entry

### LOUPE-001.32 – File names break only at dots

- **Given** the info panel shows a long file name (Name, Sidecars, Written to)
- **When** it does not fit the panel's width
- **Then** the name wraps only after a dot, never inside a word

### LOUPE-001.33 – Written to only where it differs from Sidecars

- **Given** the info panel of a picture with tags
- **When** the files the tags go to are the sidecars the picture already has
- **Then** the *Written to* row is omitted; it shows where they differ, or where the folder is
  read only

### LOUPE-001.34 – The loupe is dark grey in every theme

- **Given** any Nextcloud theme, light or dark
- **When** the loupe is open
- **Then** its stage, header, filmstrip and info panel use a dark neutral grey with light text
  (contrast at least 4.5:1), so a photo's colours read true

### LOUPE-001.35 – The header is two lines on a phone

- **Given** the loupe on a window of 520 px or less, such as a 412 px phone
- **When** the title row shows
- **Then** it takes two lines with nothing leaving the viewport: line 1, 44 px high, its buttons
  at least 44 px high on touch, holds *Close*, the mode label's icon (BROWSE-002.18), the
  picture's name (middle cut, its end kept; it
  opens the path sheet, LOUPE-001.41), the series
  chip, *Zoom*, *Info* and *More*; line 2, 28 px high and without a control, is the status line
  (LOUPE-001.36, .40), which also holds the *Not saved yet* ring (LOUPE-001.27) and the
  *Embedded preview* note (LOUPE-001.28), the note cut with an ellipsis before it costs a fallback;
  *Fullscreen* and *Nextcloud navigation* move into the More menu as checkable
  entries and leave the row
- **And** above 520 px the title row has no line 2; the loupe stays dark in both themes

### LOUPE-001.36 – The file kind shows in the title row and the filmstrip

- **Given** a folder set with a pair, a RAW only and a JPEG only, on a desktop and on a 412 px
  phone, in the light and the dark theme
- **When** the loupe shows each of them with the filmstrip open
- **Then** the title row shows the file kind chip of the grid (GRID-001.4) right of the name, on a
  phone first on line 2 (LOUPE-001.35), and each filmstrip thumbnail carries two small
  squares in the chip's pattern: dark for a RAW, white for a rendered file, a dashed outline for a
  missing member; a folder set without any RAW shows neither (GRID-001.28), and an Immich source
  neither

### LOUPE-001.37 – Past the last picture the end card shows

- **Given** the loupe on the last picture of a folder with a next folder
- **When** the user presses Right Arrow
- **Then** the end card of BROWSE-003.1 shows over the picture, and stays while the loupe's
  pictures come again unchanged, as after a sidecar read; it hides when they change; while the
  folder tree is read it shows at once and stays when the answer comes (BROWSE-003.29)

### LOUPE-001.38 – Over search results the loupe counts results

- **Given** the results of a finished search with 52 photos
- **When** the user opens the 7th
- **Then** the position reads "7 / 52 results", the subtitle names the photo's folder and the
  title row holds *Show in folder*, in its More menu where it has no room (LOUPE-001.51)

### LOUPE-001.39 – A photo without a preview shows its original, else a fallback

- **Given** a photo whose preview tiers the server cannot render, such as a 10,000 × 14,000 px JPEG
- **When** the loupe shows it
- **Then** the stage shows the full image in their place, which for a JPEG, PNG, WebP or GIF is
  the file itself; when that fails too, the stage shows a broken-image glyph, the picture's name,
  its file type and *No preview*, and the loupe's keys, paging and decisions work as for any photo

### LOUPE-001.40 – The title row shows the position and the flags set

- **Given** the loupe in *Cull*
  (whatever the flag buttons' layout) on photo 37 of 120, of which 22 are rejected and 1 is picked
- **When** it shows
- **Then** the title row reads "37 of 120" and "22 rejected · 1 picked", on a phone on line 2
  (LOUPE-001.35), and no "x of y decided" shows in the loupe
- **And** the position counts the view the loupe pages (a filtered view of 5 reads "3 of 5"), the flag
  counts the open folder set whatever the filters hide; with none rejected or picked it reads
  "0 rejected · 0 picked", and numbers are tabular and grouped ("1,234 rejected")
- **And** at 520 px or less line 2 reads, left to right, the file kind chip, the position, the
  flags, "All decided" when every photo of the folder set is flagged, and the save state at the end
  with the word "Saved"; the position never gets cut: where line 2 has no room, the flags fall back
  to a flag icon with its number each, and then the save state to its icon alone,
  and last the place to its number without the total, which a screen reader still gets
  (`src/logic/loupe-status-fit.ts`); "1,234 of 5,678" with 1,200 rejected and 1,034 picked fits
  without a cut; *Browse*, the search results (LOUPE-001.38) and a source that pages
  (IMMICH-002.9) show no flags
- **And** above 520 px, where the row would take a second line, the flags turn into the same icons,
  stacked under the position, the first step of LOUPE-001.51

### LOUPE-001.41 – The title row shows where the photo comes from

- **Given** the loupe shows a photo opened from a folder of *Browse* or *Folders*, a filtered
  folder grid, a series, an Immich year, month or album, or the search results
- **When** the title row shows
- **Then** the title row itself, with no row of its own under it, reads *Close*, the photo's
  name, a muted "·", the path as segments from the library root (for example
  `Photos › 2026 › 2026-07-18_Dolomiten-…ugio-Lavaredo`: earlier segments muted at 13 px, the last
  one bold in the main text colour, "›" at half opacity) and the folder state, then the file kind
  chip, the position and the buttons as before (LOUPE-001.36, .40); an active filter is the last
  segment (*Filter: Rejected*, *Filter: ≥ 3★*, or *Filters (2)* for several), *Library* stands
  where the open set has no one folder, `Immich › 2014 › July 2014` or `Immich › Albums › <album>`
  over Immich, and `Results “dolo” › …` with the result's folder over the search results, which
  replaces the folder subtitle there; a series stays on its chip and is not repeated
- **And** the open folder's state shows after the path as *Open* or *✓ Done* where the folder has
  one (*Browse*, *Folders*, *Recent*); Immich and the search results show none
- **And** the row stays one line, measured at the sizes LOUPE-001.51 lists: when it is short, the
  earlier segments shrink behind an ellipsis first, then the last segment is cut in the middle so
  its last 14 characters stay whole, then the name is cut in the middle so its end stays; the name
  keeps at least 6em, 2.5em as the last step of LOUPE-001.51 and at 520 px or less, and never sits
  under *Close*; a segment that takes taps keeps a whole 44 px target, so where one no longer fits
  the earliest levels leave the row, a "…" in their place opens the sheet with every level and the
  state, where not even the last level fits only the "…" stays, and where not even the "…" fits the
  row shows no path and the name opens the sheet as on a phone
- **And** each segment takes taps over the row's full height (44 px on touch, 34 px with a mouse)
  and leads to its level: a folder opens in *Browse*, the open folder, the filter, the results,
  the album or the month go back to the grid the loupe opened from, *Library* to *Folders*,
  *Immich* to the library (from an album) or its whole time, a year to that year
- **And** at 520 px or less the row shows no path and no state: the name is a button that opens
  a sheet with every level, each tappable as above, and the state; nothing of the path needs a
  hover (design concept §5.4)
- **And** one tap on the name or the "…" opens or closes the sheet exactly once, and the opener
  reads its state as expanded or collapsed; the sheet closes by itself only when the photo's path
  changes, by a label or a level it leads to, not when the loupe hands the same path again on an
  unrelated update, which neither closes the sheet nor lets the "…" leave the row

### LOUPE-001.42 – The header is one row of the toolbar height, two on a phone

- **Given** the loupe in the reject-first layout with the header pinned, on an iPad in landscape
  (1180 × 820, 1133 × 744 or 1366 × 1024) or portrait (820 × 1180), a 390 × 844 phone, all with
  touch, or a 1440 × 900 desktop with a mouse
- **When** it shows a photo
- **Then** the area above the photo is the title row alone, one line high: 44 px on touch
  (`--honeycomb-toolbar-height`, no padding above or below its 44 px buttons, each of *Close*,
  the name, *Zoom*, *Info*, *More* and the series chip at least 44 px high) and 42 px with a
  mouse (34 px buttons and 4 px padding); the photo area is 776, 700, 980, 888, 412 and 786 px
  high, 68 px more than before on touch and 60 px with a mouse
- **And** on a phone (520 px or less) the area above the photo is 72 px: the 44 px row and the 28 px
  line 2 of LOUPE-001.35, so the photo area is 28 px less (412 px at 390 × 844)
- **And** no other status line, context line or strip takes height between the header and the
  photo (LOUPE-002.26)

### LOUPE-001.43 – Nothing covers Close or the name

- **Given** the loupe with a long name and a path of four or more levels, also in fullscreen with
  *Nextcloud navigation* on
- **When** the title row shows
- **Then** *Close*, the name, the path, the state, the position and each button lie inside the
  row and none overlaps another, and a tap at the centre of *Close* or on the name's first 20 px
  reaches *Close* or the name: nothing of Nextcloud's own navigation toggle is painted or
  tappable over the row, whose *Nextcloud navigation* button stays the way to switch it

### LOUPE-001.44 – The title row shows the copies and similar photos of the photo

- **Given** the loupe of a source that looks up (a folder source; not an Immich source) shows a
  photo, with the look-up of LOUPE-005
- **When** the photo has been shown for 400 ms and the server answers
- **Then** a chip in the title row shows the answer: *Checking…* with a spinner while the
  request is under way, then *3 copies · 6 similar*, *1 copy* or *6 similar* (the shown photo is
  not its own copy); with nothing found a quiet icon named "No copies or similar photos"
- **And** the chip's name is "Copies and similar: 3 copies, 6 similar photos", it carries
  `aria-busy` while it checks, and a status region says the result once when it arrives (a found
  count or the failure; the quiet none-found icon is not spoken, so paging through plain photos
  stays silent)
- **And** the chip has a slot of 148 px from the moment the photo shows, so the answer moves
  nothing and the title row never wraps because of it; in a title row without room for its words
  (LOUPE-001.51) the slot is an icon of the button height and the words are in the name only; on a
  phone (520 px or less) the chip sits in the 28 px line 2 of LOUPE-001.35 and is 28 px high, so
  the row keeps the name its 5 em beside the series chip; the chip's 40 px may turn the flags of
  line 2 into icons on a 360 px phone (LOUPE-001.40)
- **And** `S` and *More › Copies and similar…* open the same group as a tap on the chip: the group
  view of LOUPE-005.6

- **Given** the look-up failed
- **When** the chip shows
- **Then** it reads *Check failed* (in words, with a warning icon; without room for the words the icon
  alone, never leaving the row, the words in its name), and a tap asks again at once
  instead of opening the group

### LOUPE-001.45 – The loupe plays a video with native controls

- **Given** the loupe on a video
- **When** it opens, and the user pages to the next picture and back
- **Then** it shows the browser's `<video>`, which plays the file from its WebDAV URL under the
  user's files so the browser's range requests work, with native controls, `playsinline` and
  `preload="metadata"`,
  the preview frame as its poster, and never starts playing by itself (no autoplay, so no sound
  without a tap); leaving the video pauses it; there is no zoom, pan or rotation on a video;
  Pick, Reject, stars and colour label work as on a photo (LOUPE-002) and persist in the sidecar
  (XMP-001.38); a file the browser cannot play shows the notice "This browser can't play this
  video." and keeps every decision key; no lookalike lookup, chip, key or menu entry on a video

### LOUPE-001.46 – The loupe marks when the first-series hint is decided

- **Given** the loupe shows a photo
- **When** the view state is read and either the first-series hint was dismissed for good, or the
  gesture guide does not show and the series are known: the stored series have answered, no visual
  hash is still to be computed and no sidecar is still read
- **Then** the loupe's root carries `data-series-hint`, `open` where the hint of LOUPE-001.26 shows
  and `none` where it does not; before that it carries no such attribute, also while a hint already
  shows. The browser tests wait for it, as for APP-001.27

### LOUPE-001.47 – A filmstrip thumbnail that cannot load shows the fallback

- **Given** the filmstrip holds a photo and a video whose previews cannot be loaded
- **When** their thumbnails fail
- **Then** each shows the grid's fallback in the thumbnail's size, never the browser's broken-image
  icon: the glyph and the file type, at least 12 px and above the flag mark, without the name and
  the words *No preview*; the video's also has the grid's play mark, at the bottom left and without
  a duration. The strip's layout does not move, and the file kind squares, the flag mark and the
  series frame stay on top. A picture that loads shows no fallback; a tap on the thumbnail, or a
  changed file, asks for the preview again

### LOUPE-001.48 – The info sheet gives way to the end card

- **Given** the info panel is open and it shows as a bottom sheet (LOUPE-001.21)
- **When** the end card shows (BROWSE-003, SEARCH-003.16)
- **Then** the sheet is not shown, so every button of the card can be pressed and the card does not
  move; the panel stays open, and leaving the card (*Back to the last photo*, or paging back) shows
  it again. The side panel of a wider screen stays where it is, under the card

### LOUPE-001.49 – The zoom outlasts a stage that still settles

- **Given** the loupe or the series viewer has just opened and its stage has no size yet
- **When** the user zooms by the key or the button
- **Then** the photo zooms to 100 % as in LOUPE-001.7 as soon as the stage has a size; the same
  again before that takes it back, and so does another picture, except in the series viewer
  (SERIES-002.3)
- **When** the photo is zoomed and the stage changes its size, or the loaded image has another
  aspect than the listing said
- **Then** the zoom keeps its percentage and its spot, within the photo's edges, also during a drag
  or a pinch. In the series viewer these are those of the photo last zoomed or pinched, so
  paging back shows them again (SERIES-002.3); a drag on another photo moves only the spot. A zoom
  that would show the photo smaller than fitted fits it, and a stage that is hidden for a while
  changes nothing
- **When** the zoomed photo leaves the list and another one takes its place (.22)
- **Then** that one is shown fitted (.8), in the series viewer at the same zoom (SERIES-002.3)

### LOUPE-001.50 – The info sheet starts closed

- **Given** the info panel shows as a bottom sheet (LOUPE-001.21) and the remembered open state is
  *open*
- **When** the loupe opens
- **Then** the sheet is closed and the action bar is free
- **When** the user opens or closes the sheet (`I`, the info toggle)
- **Then** it opens or closes, stays so while paging, and the remembered state does not change
- **When** the viewport turns from the side panel to the sheet while the loupe is open
- **Then** the sheet is closed
- **When** the viewport turns from the sheet to the side panel
- **Then** the side panel shows as remembered (LOUPE-001.13)

### LOUPE-001.51 – No button of the title row is cut

- **Given** the loupe on the last of 1,500 photos, a RAW+JPEG pair of a series with copies or similar
  photos, opened from a folder with a long name in *Browse* or *Cull*, or from the search results,
  which show neither chip, in English or with longer German words
- **When** the window is 1440, 1280 or 521 px wide with a mouse, or 1180 × 820, 1080 × 810,
  1024 × 768, 952 × 427, 820 × 1180, 744 × 1133, 412 × 915, 390 × 844 or 360 × 740 on touch, the info
  panel open or closed, the photo with or without the chips *Edited* and *Edited elsewhere* (EDIT-004)
- **Then** each button, the name, the edit chips, the file kind, the position and, where it shows, the
  folder state lie whole inside the row, none over another, all buttons on one line, and the page does
  not scroll sideways
- **And** the path gives way first: a level that has no room for its own end leaves the row, never
  running under the state beside it; with the last level the state leaves too, and the sheet holds
  both (LOUPE-001.41)
- **And** above 520 px a row that would still take a second line, or whose edit chips would run under
  the next part, gives up, one after the other and only as far as it needs, measured anew at every
  change of its width or content:
  1. the words of the *Embedded preview* note, then an icon, whose room a RAW-only photo keeps while
     it is not zoomed, so zooming takes no other step (LOUPE-001.28)
  2. the words of the flags (LOUPE-001.40)
  3. the word of the save state
  4. the words of the edit chips
  5. the words of the copies chip (LOUPE-001.44)
  6. the word of the series chip
  7. the button *Show in folder*, then an entry of the More menu
  8. the buttons *Fullscreen* and *Nextcloud navigation*, then entries of the More menu as on a phone
     (LOUPE-001.35)
  9. the buttons *Photo info overlay* and *Export*, then entries of the More menu as on a phone
     (EDIT-008.1, EDIT-009.2)
  10. the total of the place, so "1,234 of 1,500" reads "1,234", and the flags; a screen reader still
     gets both whole
  11. the copies chip, whose entry the More menu has; a failed look-up stays as its warning icon,
      where a tap asks again (LOUPE-001.44)
  12. the file kind, which the files in the info panel show
  13. the edit chips, whose notes the info panel has
  14. the name beyond 2.5em
- **And** up to 520 px only the edit chips leave the row, where they do not fit beside the name
- **And** a button that leaves the row while it has the keyboard focus hands it to *More*
- **And** the path is fitted too when a phone that opened the loupe turns to landscape
- **And** where the row beside the open info panel would still wrap after all 14 steps, it runs over
  the panel, which starts below the row's measured height, and gives way anew from step 1 at that
  width; beside a panel it fits, it stays: measured with the panel open on touch at 907 × 800,
  901 × 700, 844 × 390, 812 × 375, 740 × 360, 667 × 375 and 640 × 360, and with a mouse at the last
  five, in *Browse* and *Cull*
- **And** in a landscape window narrower than 640 px (measured at 600, 568, 560 and 521 px) the row
  may still take a second line; the panel starts below that too, so the row never covers it
- **And** a change of the row over the panel, such as another flag, leaves the panel's scroll position
- **And** saving a decision moves no button of the row, neither while it waits or is written nor after:
  above 520 px the *Not saved yet* ring (LOUPE-001.27) and the longest wording of the save state keep
  their room, and the rejected, the picked and the decided count (BROWSE-002.18) each keep the room
  of the folder set's total, so a count that gains a digit (999 to 1,000) takes no more; at 520 px or
  less the counts keep no such room, so a digit more can turn the flags into icons or the save state
  into its icon (LOUPE-001.40), and the save state and the copies chip keep to the end of line 2
- **But** a decision that takes the shown photo out of its series or back into it changes the row's
  content, and buttons may move: a rejected photo is in no series, so its series chip
  (LOUPE-001.25) leaves the row, and comes back when the rejection is lifted. This shows only while
  the loupe stays on the photo: *Auto-advance* is off or no undecided photo follows, or the decision
  lifts the rejection. Above 520 px the row is then measured anew, so parts may also return or give
  way, and beside an open info panel the row may move between over the panel and beside it

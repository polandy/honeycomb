# SERIES-010 – Compare two photos

- Status: implemented
- Area: series
- Origin: mockup `docs/dev/mockup/compare/index.html` (owner approval 2026-12-10), phase 1
- Depends on: SERIES-001, LOUPE-001, DECISIONS-001, GRID-003

## Purpose

"Which of these two is better?" is answered at pixel level: two photos side by side, one zoom and
pan for both, a blink and a wipe, the decisions right there, and in winner mode the next candidate
of the series sliding in beside the keeper. It is a mode of the series compare, not a second
viewer.

## Behaviour

- **Ways in.** *Compare* in the selection bar, enabled for exactly two selected pictures (any two,
  also of different series); *Compare 2 photos* in the series compare dialog, which opens the
  first two pictures of the shown series and queues the rest; *Compare with …* in the loupe's
  more menu of a series photo, one entry per other picture of its series. The head row says
  *Compare 2 photos* and where it came from: "From a selection of 2", "From the series compare ·
  series 2 of 5" or "From the loupe".
- **A and B.** A is the picture with the earlier capture time; from the loupe, the loupe's
  picture. *Swap* (`S`) exchanges them, their views and the active side for as long as the view
  is open; the status says "Swapped: IMG_2 is A."
- **Layout.** Side by side on a wide screen; stacked, A on top, when the dialog is narrower than
  560 px or taller than wide. Below 560 px the EXIF table starts hidden.
- **Views.** *Side by side*, *Blink* and *Wipe*; `V` cycles them, `Esc` returns to side by side
  and a second `Esc` closes. Blink shows one photo, named by a large A or B; `Space` or *Show B*
  shows the other in the same place. Wipe shows A left and B right of a handle (a slider, 0 to
  100); dragging it or `←` `→` on it move it by 2 %, with `Shift` by 10 %.
- **Zoom.** *Fit*, *100 %* and *200 %*; `Z` cycles Fit, 100 %, 200 %, skipping a level a small photo
  already passes at Fit. 100 % is one image pixel on one device pixel. The wheel and a trackpad
  pinch zoom continuously at the pointer, up to 400 %; `+` and `-` zoom by 1.25 at the centre. A
  click (mouse) or double tap (touch) zooms to 100 % at that point, and again returns to Fit. Two
  fingers pinch and pan; a drag pans; the arrow keys pan by 80 px, with `Shift` 320 px. A zoomed
  photo never leaves an edge uncovered and is centred where smaller than its pane; Fit centres it.
  The chip says "Fit · 23 %" or "100 %", "Preview 100 %" for a picture shown from the RAW's embedded
  preview. From 100 % pixels are shown unsmoothed. Fit shows the grid's large preview; the full
  image loads once a zoom passes 150 % of Fit.
- **Linked.** At the start a zoom or pan of either photo moves both, at the same image point.
  *Unlinked* (`L`) moves only the photo under the gesture (in blink the shown one, in wipe the
  side of the pointer), to align shifted burst frames. Linking again keeps the offset; where the
  zoom levels differ, B takes A's view. Fit drops the offset.
- **Position navigator.** A zoomed photo shows a small copy with the visible rectangle at its
  bottom right; a drag in it moves the view, both when linked.
- **Deciding.** Each photo's caption names it ("A · IMG_1") and its pair kind, with *Pick*,
  *Unflag* and *Reject* (labelled "Pick A" and so on). `P` `U` `X` decide the active photo,
  marked with a frame; `Tab`, a press or focus on a photo makes it active, in blink the shown one.
  A decision is written at once and can be undone (`Ctrl+Z`, *Undo*).
- **Winner mode** (`W`, off by default, remembered per user) needs a queue: without one it stays
  off and says "Winner mode needs a series with more candidates; this pair has none." *Pick*
  keeps the photo, rejects the other one if it is still undecided, and slides the next candidate
  in on the other side; *Reject* sends the photo away and slides the next candidate in on its
  side. *Next candidate* (`N`) replaces the photo opposite the active one without deciding; it
  reads "Next candidate: IMG_4 · 2 left", or "No candidate left". With no candidate left the
  status says "No candidate is left: the series is decided." Undo restores the flags and the pair.
- **Info** (`I`): Time, Exposure, Aperture, ISO, Focal length and Camera of both photos; a row
  that differs is bold on a honey background and marked ≠ ("differs" for screen readers).
- **Histogram** (`H`): a luminance histogram of 64 bins per photo with the share of clipped
  highlights and shadows. **Clipping** (`C`) tints clipped highlights red and shadows blue. Both
  come from the grid's large preview, once per photo.
- **Shortcuts.** `?` or `Ctrl+/` lists the keys in a dialog. Every function has a button.
- **Closing.** ✕ or `Esc` in side by side: back to the series compare dialog when it came from
  there, to the loupe on A when it came from the loupe, else to the grid.
- **Phase 2**, not here: focus peaking, the sharper hint and the jump to faces and eyes.
- **Replaces** the series compare's *100 % crop* (SERIES-001.26): its linked 100 % is this view.

## Decisions (owner, 2026-12-10)

| Question | Answer |
|---|---|
| `Space` is Fit in the loupe | Blink in this view only; Fit moves to `Z` and the Fit button |
| Does Pick in winner mode reject the other? | Only if undecided, with a message and Undo; winner mode off by default, remembered per user |
| Linked at the start? | Linked; Fit drops the offset |
| Which photo is A? | The earlier capture time; swap lasts for the open view |
| More than two photos? | No; the series dialog shows all, winner mode walks the rest |
| 100 % of what? | Device pixels |
| A selection of two from different series? | Allowed, winner mode stays off (no queue) |
| Does the view replace the 100 % crop? | Yes |

## Acceptance criteria

### SERIES-010.1 – Linked zoom keeps the same image point under the pointer in both photos

- **Given** two photos linked at Fit
- **When** the user zooms at a point of one
- **Then** both zoom to the same level, the image point under the pointer stays put, a pan moves
  both by the same amount, and no edge is left uncovered

### SERIES-010.2 – Unlinked gestures move one photo, linking again keeps the offset

- **Given** two linked photos
- **When** the user unlinks, pans one and links again
- **Then** only the touched photo moved (in blink the shown one, in wipe the side of the pointer);
  after linking both move together with the offset kept, B taking A's view where the zoom levels
  differ, and Fit drops the offset

### SERIES-010.3 – Zoom steps, cycle and 100 % in device pixels

- **Given** a photo at Fit on a screen with 2 device pixels per CSS pixel
- **When** the user presses `Z` three times, or *100 %*
- **Then** the zoom goes Fit, 100 % (half a CSS pixel per image pixel), 200 %, Fit; the wheel stops
  at 400 % and never goes below Fit

### SERIES-010.4 – Pick, Unflag and Reject per side

- **Given** the compare of two pictures
- **When** the user presses *Reject B*, or `P` with A active
- **Then** that picture gets the flag, written at once with Undo; `Tab` moves the active side, in
  blink the shown photo is the active one

### SERIES-010.5 – Winner mode: Pick keeps the photo, the next candidate slides in

- **Given** winner mode on a pair from a series of five, B undecided
- **When** the user picks A
- **Then** A is picked and B rejected in one undo step, the series' third picture takes B's place
  and the queue holds two; a decided B is not rejected

### SERIES-010.6 – Winner mode: Reject and Next candidate

- **Given** winner mode with a queue
- **When** the user rejects A, or presses *Next candidate* with A active
- **Then** a reject brings the next candidate in as A; *Next candidate* replaces B without
  deciding; with no candidate left the status says the series is decided

### SERIES-010.7 – Winner mode needs a queue and is remembered

- **Given** a pair from a selection, without a queue
- **When** the user presses `W`
- **Then** winner mode stays off and the status says why; on a pair with a queue it turns on and
  the setting is kept for the next compare

### SERIES-010.8 – Undo restores the flags and the pair

- **Given** a winner mode Pick that slid a candidate in
- **When** the user presses `Ctrl+Z`
- **Then** the flags and the pair are as before the Pick

### SERIES-010.9 – Swap

- **Given** a pair A, B with A active and the wipe at 30 %
- **When** the user presses `S`
- **Then** B is A with its view, the other side is active, the wipe is at 70 % and the status says
  "Swapped: IMG_2 is A."

### SERIES-010.10 – Views: blink and wipe

- **Given** the compare side by side
- **When** the user presses `Space`, `V` and `Esc`
- **Then** `Space` enters blink on the active photo and then flips; `V` goes to the next view;
  `Esc` returns to side by side, and a second `Esc` closes

### SERIES-010.11 – EXIF differences

- **Given** two pictures with different exposure times and the same ISO
- **When** the info table shows
- **Then** the Exposure row is marked as differing, the ISO row is not, and unknown values read "—"

### SERIES-010.12 – Histogram and clipping

- **Given** a preview with pixels at 255 and 0
- **When** the histogram is computed
- **Then** 64 bins count the luminance, and the shares of highlights (250 and up) and shadows (7
  and below) are given in percent; the clipping overlay tints exactly those pixels

### SERIES-010.13 – Three ways in

- **Given** a grid with a series
- **When** the user selects two pictures and presses *Compare*, presses *Compare 2 photos* in the
  series compare, or picks *Compare with …* in the loupe
- **Then** the compare opens on those two, A by capture time (the loupe's picture from the loupe),
  the head row naming the way in, and closing returns where it came from; *Compare* is disabled
  unless exactly two are selected

### SERIES-010.14 – Narrow and phone layout

- **Given** a 412 px wide phone
- **When** the compare opens
- **Then** the photos are stacked with A on top, the info table starts hidden, the toolbar wraps
  without scrolling sideways and every button is at least 44 px high

### SERIES-010.15 – Keyboard shortcuts list

- **Given** the compare
- **When** the user presses `?`
- **Then** a dialog lists its keys, saying that `Space` is Blink and `Z` is Fit here; `Esc` or `?`
  closes it without closing the compare

## Out of scope

Focus peaking, the sharper hint and the jump to faces and eyes (phase 2). The series compare
dialog itself: SERIES-001.

## History

| Date | Change |
|---|---|
| 2026-12-10 | Created with phase 1 of the owner-approved mockup; replaces the series compare's *100 % crop*. |

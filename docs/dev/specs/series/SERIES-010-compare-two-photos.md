# SERIES-010 – Compare two photos

- Status: implemented
- Area: series
- Origin: mockup `docs/dev/mockup/compare/index.html` (owner approval 2026-12-10), phases 1 and 2;
  ADR 0095, ADR 0096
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
  more menu of a series photo, one entry per other picture of its series. The *More* menu says
  *Compare 2 photos* and where it came from: "From a selection of 2", "From the series compare ·
  series 2 of 5" or "From the loupe".
- **A and B.** A is the picture with the earlier capture time; from the loupe, the loupe's
  picture. *Swap* (`S`) exchanges them, their views and the active side for as long as the view
  is open; the status says "Swapped: IMG_2 is A."
- **Header.** One toolbar row of 44 px (42 px with a mouse) above the photos: *Close*, the view
  segment (*Side by side*, *Blink*, *Wipe*), the zoom step, *Linked* and *More*; desktop and phone
  landscape use the same row, with words where there is room. *More* holds the title, the origin,
  *Keyboard shortcuts* and the tools (*Histogram*, *Clipping*, *Peaking*, *Sharper hint*, *Winner
  mode*, *Info*, *Face*, *Eyes*), each with its key. The status floats over the bottom edge of the
  stage and takes no height (as LOUPE-002.26); *Swap* and *Undo* sit with the decision rows.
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
  The zoom step button steps Fit, 100 %, 200 % like `Z` and names the active photo's step. Each
  photo's chip says "Fit · 23 %" or "100 %", "Preview 100 %" for a picture shown from the RAW's embedded
  preview. From 100 % pixels are shown unsmoothed. Fit shows the grid's large preview; the full
  image loads once a zoom passes 150 % of Fit. An edited photo (EDIT-007) is drawn as in the
  loupe, from at most the loupe's preview tier, so it never loads the full image.
- **Linked.** At the start a zoom or pan of either photo moves both, at the same image point.
  *Unlinked* (`L`) moves only the photo under the gesture (in blink the shown one, in wipe the
  side of the pointer), to align shifted burst frames. Linking again keeps the offset; where the
  zoom levels differ, B takes A's view. Fit drops the offset.
- **Position navigator.** A zoomed photo shows a small copy with the visible rectangle at its
  bottom right; a drag in it moves the view, both when linked.
- **Deciding.** Each photo's caption names it ("A · IMG_1") and its pair kind, with *Pick*,
  *Unflag* and *Reject* (labelled "Pick A" and so on), at least 44 px
  (`--default-clickable-area`). `P` `U` `X` decide the active photo, marked with a frame;
  `Tab`, a press or focus on a photo makes it active, in blink the shown one.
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
- **Shortcuts.** `?` or `Ctrl+/` lists the keys in a dialog, the phase 2 keys `Shift F`, `J` and
  `Shift J` too. Every function has a button.
- **Closing.** ✕ or `Esc` in side by side: back to the series compare dialog when it came from
  there, to the loupe on A when it came from the loupe, else to the grid.
- **Focus peaking** (`Shift F`, *Peaking*) tints the edges of each photo's visible part. A worker
  draws the visible part of the full image, at most at the pane's size in device pixels, and marks
  each pixel whose 3×3 Sobel magnitude `|gx| + |gy|` on the grey values exceeds 90. A zoom or pan
  measures the new visible part; the answer to an older view is replaced, never shown over a newer
  one (ADR 0095).
- **Sharper hint** (*Sharper hint*) measures both visible parts with the sharpness measure of
  SERIES-006 and puts "Sharper +12 %" on the caption of the sharper photo, at least 5 % ahead, or
  "Sharper" when the other measures 0; closer, the status says "About as sharp in the visible
  part."
- **Skipped** for a RAW-only picture whose embedded preview has fewer than 2 MP: no peaking and no
  hint value for it; its caption says "No peaking: preview 0.2 MP" and the hint names nothing.
- **Faces** come from the face regions (`mwg-rs` type `Face`) in the picture's sidecar, else in its
  JPEG's embedded XMP, read only (ADR 0096). `J` (*Face*) zooms both photos to the next face,
  `Shift J` (*Eyes*) to the next face's eyes: the band from 20 % to 55 % of the face box's height.
  Faces go in reading order, rows top down and left to right in a row. Each side shows its own face
  of that number, a side with fewer faces the leader's box; the leader is A, or B when A has none.
  The box fills 80 % of the pane, never below Fit nor above 400 %. The status says "Face 1 of 2, in
  both photos (100 %).", or "in photo A only" when only the leader has that face. Without face
  regions in either photo *Face* and *Eyes* are disabled and say "No face regions in these photos' XMP."
- **Replaces** the series compare's *100 % crop* (SERIES-001.26): its linked 100 % is this view.

## Decisions (owner, 2026-12-10)

| Question | Answer |
|---|---|
| `Space` is Next in the loupe | Blink in this view only; Fit is on `Z` and the Fit button |
| Does Pick in winner mode reject the other? | Only if undecided, with a message and Undo; winner mode off by default, remembered per user |
| Linked at the start? | Linked; Fit drops the offset |
| Which photo is A? | The earlier capture time; swap lasts for the open view |
| More than two photos? | No; the series dialog shows all, winner mode walks the rest |
| 100 % of what? | Device pixels |
| A selection of two from different series? | Allowed, winner mode stays off (no queue) |
| Does the view replace the 100 % crop? | Yes |

## Decisions (self, 2026-12-10)

| Question | Answer |
|---|---|
| Where do face boxes come from? | MWG face regions in the XMP (ADR 0096); the compare runs on Nextcloud files, which Immich's boxes do not reach, and a detector is a large new dependency |
| How are peaking and the hint computed? | In a worker on the visible part of the full image at screen size, Sobel for the mask, the SERIES-006 measure for the hint (ADR 0095) |
| Does the hint need peaking on? | No; each has its own button, both use the same worker answer |
| The mockup's *Faces* overlay? | Not built: the task names the jump only |
| Sidecar without faces? | The JPEG's embedded XMP is read too: a sidecar often holds only the flag |
| A face only one photo has? | The status names it: "in photo A only" |
| A failed peaking or face read? | The status says so in a sentence, the error goes to the log |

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
- **And** the grid's ⋯ menu offers *Compare 2 photos* next to *Compare series* while exactly two
  are selected (disabled otherwise); in the selection bar *Compare* is the third from last and
  moves into *More* when the row is short (GRID-003.22)

### SERIES-010.14 – Narrow and phone layout

- **Given** a 412 px wide phone
- **When** the compare opens
- **Then** the photos are stacked with A on top, the info table starts hidden, the toolbar is one row
  without scrolling sideways, every control is at least 44 px high and the photos get at least 70 %
  of the viewport's height

### SERIES-010.15 – Keyboard shortcuts list

- **Given** the compare
- **When** the user presses `?`
- **Then** a dialog lists its keys, saying that `Space` is Blink and `Z` is Fit here; `Esc` or `?`
  closes it without closing the compare

### SERIES-010.16 – Focus peaking marks the edges of the visible part

- **Given** a grey image with a vertical step from 0 to 255, and a flat one
- **When** the edge mask is computed
- **Then** exactly the pixels beside the step are marked, the border pixels never, the share is the
  marked pixels over all, and the flat image has none

### SERIES-010.17 – Only the visible part, at most at screen size, latest view wins

- **Given** a 6000 px wide photo zoomed so a tenth of it shows in a pane of 800 device pixels
- **When** peaking runs
- **Then** the worker draws that tenth, 600 px, scaled to at most 800 px, and at Fit the whole photo
  at the displayed size; an answer for a view that changed meanwhile triggers the newer view

### SERIES-010.18 – The sharper hint

- **Given** two measured visible parts
- **When** one measures at least 5 % more than the other
- **Then** its caption says "Sharper +N %" with N the rounded percentage it is ahead; closer the
  status says "About as sharp in the visible part."; a missing value shows nothing

### SERIES-010.19 – Peaking skips a small RAW preview

- **Given** a RAW-only picture whose embedded preview has fewer than 2,000,000 pixels
- **When** peaking or the hint is on
- **Then** that side has no mask and no value, its caption says "No peaking: preview 0.2 MP", and a
  JPEG of the same size is measured

### SERIES-010.20 – Face regions from the XMP

- **Given** a sidecar with MWG regions of type Face, Pet and Face in another unit
- **When** the compare reads its faces
- **Then** only the normalized faces count, turned from centre to corner and kept inside the photo;
  without faces in a sidecar the JPEG's embedded XMP is read; a failed or empty read gives none

### SERIES-010.21 – Face and eye jump order

- **Given** faces at the right, the left and below
- **When** the user presses `J` three times and then `Shift J`
- **Then** both photos go to the left face, the right one, the one below, and to the eyes of the
  first face; with no faces in either photo the buttons are disabled

### SERIES-010.22 – *Compare* is reachable while it can run

- **Given** the selection bar at any width (GRID-003.22)
- **When** exactly two pictures are selected
- **Then** *Compare* is enabled, in the bar or, where the row is short, in the *More* menu
- **When** one or three pictures are selected
- **Then** *Compare* is disabled, its name still "Compare" for assistive technology

### SERIES-010.23 – One toolbar row

- **Given** the compare at 412 × 915, 390 × 844 or desktop 1440 × 900
- **When** it opens
- **Then** *Close*, the view segment, the zoom step, *Linked* and *More* share one row; the title,
  the origin, *Keyboard shortcuts*, *Winner mode*, *Info*, *Histogram*, *Clipping*, *Peaking*,
  *Sharper hint*, *Face* and *Eyes* are in *More*, which runs each; every key is unchanged

### SERIES-010.24 – The zoom value labels each photo

- **Given** the compare at Fit
- **When** the user steps the zoom step button
- **Then** it goes Fit, 100 %, 200 %, Fit like `Z`, and each photo carries its own chip ("Fit · 23 %")

### SERIES-010.25 – The status floats over the stage

- **Given** a status such as "Swapped: IMG_2 is A."
- **When** it shows
- **Then** it is a pill over the stage's bottom edge, announced politely, and the photos keep their
  height

### SERIES-010.26 – Swap and Undo beside the decisions

- **Given** the compare on a phone
- **When** the user looks for *Swap*, *Undo* and *Next candidate*
- **Then** they sit in the row of the decision buttons, each at least 44 px, and *Pick*, *Unflag*
  and *Reject* are at least 44 px

### SERIES-010.27 – The photos get at least 70 % of a phone's height

- **Given** a phone of 412 × 915 or 390 × 844
- **When** the compare opens with the info table hidden
- **Then** the photo stage is at least 70 % of the viewport's height and every control is at
  least 44 px high

## Out of scope

Hiding the chrome on a tap and a bottom sheet for the controls (owner, 2026-12-14). The mockup's
*Faces* overlay, face detection on the device and Immich's face boxes (ADR 0096). The
series compare dialog itself: SERIES-001.

## History

| Date | Change |
|---|---|
| 2026-12-10 | Created with phase 1 of the owner-approved mockup; replaces the series compare's *100 % crop*. |
| 2026-12-10 | Phase 2: focus peaking, the sharper hint and the face and eye jump (.16–.21). |
| 2026-12-10 | .22: *Compare* is icon-only at 480 px and below. |
| 2026-12-14 | .22 and .13: the word stays while two are selected, and ⋯ offers *Compare 2 photos* (#415, owner could not find it on a phone). |
| 2026-12-14 | Compact header, variant B of `docs/dev/mockup/compare-header/` (owner approval): .23–.27, .14 and the head row changed. |
| 2026-12-25 | An edited photo is drawn from the preview tiers, peaking and the face jump follow its crop and turn (EDIT-007.2). |

# LOUPE-002 – Decisions in the loupe

- Status: implemented
- Area: loupe
- Origin: plan.md M3.2, Culling workflow 1 and 5, Loupe layout, Flag buttons and vi keys, Q6, Q7
- Depends on: LOUPE-001, DECISIONS-001, KEYS-001, SETTINGS-001

## Purpose

The user picks, rejects, rates and labels the shown picture without leaving the loupe, and moves
on to the next undecided picture, with an undo for every decision.

## Behaviour

The large flag buttons *Pick*, *Reject* and *Unflag* decide the shown picture. A pick or reject
moves on to the next undecided picture after the shown one (auto-advance); a rating, a colour
label, *Keep RAW* or *Unflag* stays. A swipe up picks and a swipe down rejects by default;
*Settings › Loupe gestures* sets each direction to Pick, Reject or Nothing and turns auto-advance
off. While the photo lifts, a hint over it names the flag the release sets, fading in with the
distance and filled once the release decides. The flag buttons can be hidden by their toggle or
`B`. Each decision shows the undo toast (e.g. "Rejected IMG_0001 · Undo"). While the shown photo
is in a series, the rating row ends with *Pick this, reject the rest* (`Shift+P`), which picks it,
rejects the rest of its series as one undo step and moves on to the first photo after the series.

- **Reject first (LOUPE-002.21–.30).** In the *Cull* view, with *Flag buttons* at *Reject and
  Next*, the loupe shows the bar *Undo*, *Reject*, *Next* under the rating row, *Pick* as a toggle
  at the rating row's end and a status line floating at the photo's top edge in place of the
  toast per flag; in landscape on touch the same controls sit at the edges (.22), mirrored for
  the left hand (.32).
- **Views (ADR 0092).** Auto-advance and the vertical swipe act in the *Cull* view only. In
  *Browse* and over search results the loupe stays on the photo after a decision, and a vertical
  swipe decides nothing and shows the toast "Swipe up/down decides only in the Cull view. Use
  the buttons below." (BROWSE-002).

## Acceptance criteria

### LOUPE-002.1 – Flag buttons decide and move on

- **Given** auto-advance is on and an undecided picture follows the shown one
- **When** the user presses *Pick* or *Reject*
- **Then** the shown picture gets that flag and the loupe shows the next undecided picture

### LOUPE-002.2 – Other decisions stay

- **Given** the loupe shows a picture
- **When** the user sets a rating, a colour label, *Keep RAW* or *Unflag*
- **Then** the picture gets it and the loupe stays on it

### LOUPE-002.3 – No undecided picture follows

- **Given** no undecided picture follows the shown one
- **When** the user picks or rejects it
- **Then** the loupe stays, and says so when this decided the last undecided picture

### LOUPE-002.4 – Swipe to decide

- **Given** the default gesture setting and a fitted photo
- **When** the user drags up or down far enough, or flicks vertically
- **Then** the photo lifts with the finger, a swipe up picks and a swipe down rejects; a slow
  short drag or a cancelled one settles back without a decision

### LOUPE-002.5 – Settings for swipes and auto-advance

- **Given** the gesture setting maps a direction to another flag or to nothing, or auto-advance
  is off
- **When** the user swipes or flags
- **Then** the swipe sets the flag the setting gives, or nothing; with auto-advance off the loupe
  stays on the picture

### LOUPE-002.6 – Hide the flag buttons

- **Given** the flag buttons are shown
- **When** the user presses their toggle or `B`
- **Then** they hide, the choice is kept for the next visit, and a message says how to decide
  and how to show them again (the swipes that decide and the toggle, or the key `B`); the
  decision keys keep working

### LOUPE-002.7 – Chrome-free mode hides the decision controls

- **Given** the loupe shows its decision controls
- **When** the chrome-free mode is on
- **Then** the flag buttons and the rating row are hidden

### LOUPE-002.8 – Undo toast

- **Given** a decision in the loupe changed a picture
- **When** it is made
- **Then** a toast says what changed and offers *Undo*, at the top in the loupe (below the status
  line where that shows, LOUPE-002.36), without taking the focus; *Undo* puts the earlier state back
  and says so, then the toast goes away

### LOUPE-002.9 – Undo only the latest, once

- **Given** two decisions were made
- **When** the user presses *Undo* on the toast
- **Then** only the latest is undone, once; a decision that changes nothing shows no toast

### LOUPE-002.10 – Undo the server refuses (removed)

The cull stores no decisions in the database any more (ADR 0032, XMP-006.7); a failed sidecar
write of an undo is reported (XMP-003.13).

### LOUPE-002.11 – Flag buttons at the side edges in landscape

- **Given** the loupe is wider than tall
- **When** the flag buttons show
- **Then** *Pick* floats at the left edge and *Reject* at the right, each with its word below its
  icon, and *Unflag* centred at the bottom of the photo just above the filmstrip, its word beside
  its icon; the photo fills the loupe and no flag button overlaps the filmstrip, on a phone too;
  in portrait they form a row below the photo, *Pick* at the left, *Unflag* in the middle and
  *Reject* at the right (owner decision, 2026-11-13); *Edit* (EDIT-004) stands between *Unflag* and
  *Reject* in portrait and to the right of *Unflag* in landscape, where *Unflag* stays centred

### LOUPE-002.18 – A read-only picture greys its controls

- **Given** the loupe on a read-only picture (XMP-008), then on a rateable one
- **When** it shows each
- **Then** on the first the pick, reject, stars, colour label, *Keep RAW* and *Tags* controls are
  disabled, the swipes and decision keys change nothing, and the info panel says *Read only: you
  may not change this folder*; on the second all of them act as before

### LOUPE-002.36 – The toast stands clear of the status line

- **Given** the loupe with its status line (LOUPE-002.26), at any width, with the filmstrip pinned
  or not and the info panel open or not
- **When** a toast shows, such as the undo toast of a rating, and a flag then writes the status line
- **Then** the toast stands below the status line's pill, also below the Nextcloud navigation where
  that shows, so both messages are readable and inside the window; its *Undo* stays reachable for
  the toast's whole time, and nothing else in the loupe moves when either one comes or goes
- **And** while Edit covers the loupe, the toast keeps the loupe's top place
- **And** the loupe bar's buttons stay inside a narrow window with a mouse too

### LOUPE-002.37 – The double tap that opens the loupe decides nothing

- **Given** a grid tile under the place where the loupe shows *Pick*, *Reject* or any other control,
  in *Cull*, *Browse*, the search results or Immich, by touch or mouse
- **When** the user double-taps the tile: the first tap opens the loupe, the second lands in it
- **Then** the second tap does nothing: no flag, no paging, no zoom, no button, no moved focus
- **And** the second tap is the first one after the opening, less than 320 ms after the opening tap
  and less than 40 px from it, the same measure as every double-tap of the app; both times are the
  browser's input times, so a slow page changes nothing. The window is needed because the browser
  sends the second tap to the loupe as a complete tap of its own, which only its time and place tell
  from a deliberate one
- **And** a finger that joins the ignored tap is ignored with it until all fingers are up, so a pinch
  right after the opening neither swipes, pages nor zooms
- **And** every other tap acts at once, the first one in the loupe included: a tap elsewhere, a later
  tap, the tap after the ignored one, and a key press on a control
- **And** the same holds for the series compare, the two-photo compare and the series viewer

## Out of scope

Decision keys (`P`, `X`, `U`, digits, `[`, `]`): KEYS-001. Storage of decisions: DECISIONS-001.
Delete from the loupe: DELETE-002.

### LOUPE-002.12 – Focus or a press holds the toast

- **Given** the undo toast is shown
- **When** the focus is inside it or a pointer is pressed on it
- **Then** its timer stops; once both have ended it runs its full time again (WCAG 2.2.1);
  hover does not hold it

### LOUPE-002.13 – A pressed flag is readable

- **Given** a picture is picked or rejected
- **When** its flag button or flag mark shows
- **Then** it is filled with the app's *Pick* or *Reject* colour and its icon and word are white,
  at least 4.5:1 against the fill, in the light and the dark theme (UX review H1); a pressed
  *Unflag* is filled the same way in the app's neutral *Unflag* colour, its border as thin as the
  other two

### LOUPE-002.14 – Swipe hint

- **Given** a fitted photo
- **When** the user lifts it up or down
- **Then** a hint over the photo names the flag the release would set (*Pick* or *Reject* by the
  gesture setting), faint and fading in with the distance while the release would settle back,
  filled with that flag's colour once the release decides, by distance or flick, by the same rule
  as the release; no hint shows for a direction set to Nothing, at rest, or once the photo settles
  back or the swipe decided

### LOUPE-002.15 – Pick this, reject the rest

- **Given** the shown picture is in a series (SERIES-001)
- **When** the user presses *Pick this, reject the rest* at the end of the rating row, or
  `Shift+P`
- **Then** the shown picture is picked and every other picture of its series rejected, as one undo
  step with the toast "Picked 1, rejected 2 · Undo"; the loupe shows the first
  picture after the series' last in its order, the picked one when none follows; the button is
  secondary beside the large flag buttons, on a line of its own in portrait and on the rating row's
  line in landscape, so the row stays above the filmstrip; its tooltip names `Shift+P`, it stays
  while the flag buttons are hidden, and outside a series there is no button and `Shift+P`
  only gives a short hint (KEYS-001.13)

### LOUPE-002.16 – Reject the other N in the undo toast

- **Given** the user picked the shown picture by *Pick*, `P` or a swipe, and its
  series (SERIES-001) still has another unflagged picture
- **When** the toast "Picked IMG_0002" shows
- **Then** it offers **Reject the other 2** before *Undo*, N counting the series' other pictures
  that are not rejected; a tap picks the picture and rejects them as one undo step with the toast
  "Picked 1, rejected 2 · Undo", as *Pick this, reject the rest* does, and the loupe
  lands on the first picture after the series only while it still shows a picture of that series,
  else it stays; its tooltip names `Shift+P`; a plain *Pick* never rejects the others by itself,
  and no other decision, nor a pick in the grid or on a compare card, offers it; under the bar of
  LOUPE-002.21 a flag shows no toast and so no offer, and the series slot offers *Pick this,
  reject the rest*

### LOUPE-002.17 – Toast buttons stay readable

- **Given** the undo toast shows *Undo* or *Reject the other N*
- **When** the pointer rests on a button or the keyboard focuses it
- **Then** the button stays transparent with its light text, as in the mockup; the pointer
  underlines its word and the focus draws an outline in that light colour, so neither turns
  unreadable under Nextcloud's own button hover

### LOUPE-002.19 – Browse stays on the photo after a decision

- **Given** *Browse* with *Auto-advance* on and the loupe on the 4th of 10 undecided photos
- **When** the user presses *Pick*
- **Then** the 4th is picked and the loupe still shows it

### LOUPE-002.20 – A vertical swipe in Browse does not decide

- **Given** the loupe in *Browse* on a touch screen
- **When** the user swipes up
- **Then** the photo keeps its flag and the toast reads "Swipe up/down decides only in the Cull view.
  Use the buttons below."

### LOUPE-002.21 – The bar holds Undo, Reject and Next

- **Given** the loupe in *Cull* in portrait, or with a fine pointer, and *Flag buttons* set to
  *Reject and Next* (the default, SETTINGS-001.40)
- **When** it shows a photo
- **Then** one bar under the rating row holds *Undo*, *Reject* and *Next* in this order, each at
  least 44 px high, *Reject* and *Next* of equal width; it replaces the row *Pick*, *Unflag*,
  *Reject* of LOUPE-002.11, and with a fine pointer it is centred and its buttons show `X` and
  the key of *Next* (`Space`); *Browse*, the search results, the
  Immich loupe and the setting *Pick, Unflag, Reject* keep the row, and in landscape with a coarse
  pointer the controls sit at the edges (LOUPE-002.22)

### LOUPE-002.22 – In landscape on touch the controls sit at the edges

- **Given** the same loupe in landscape with a coarse pointer
- **When** it shows a photo
- **Then** *Reject* sits above *Next* at the right edge and *Pick* above *Undo* at the left edge,
  in the lower half of the photo, and no bar shows; the stacks sit above the rating row and the
  filmstrip and below the title row, also on a phone, the status line stays at the photo's top
  edge, and turning the device switches between the bar and the edges on the same photo, undo
  state and status line

### LOUPE-002.23 – Pick is a toggle in the rating row

- **Given** the bar of LOUPE-002.21
- **When** the loupe shows a photo
- **Then** the rating row ends with a *Pick* toggle of at least 44 px that is pressed
  (`aria-pressed`) while the photo is picked; pressing it picks or unflags as `P` does, and there
  is no *Unflag* button: *Reject* on a rejected photo and *Pick* on a picked one unflag it

### LOUPE-002.24 – Next shows the next photo and writes nothing

- **Given** the loupe on a photo that another photo follows in the view
- **When** the user presses *Next*
- **Then** the loupe shows the next photo of the view, whatever its flag, and no flag, sidecar or
  counter changes

### LOUPE-002.25 – Undo takes back the latest step and shows its photo

- **Given** IMG_0001 was rejected and the loupe went on to IMG_0002
- **When** the user presses *Undo*
- **Then** IMG_0001 is unflagged and shown again, and `Ctrl+Z` in the loupe does the same
  (KEYS-001.10); a further press
  takes back the step before; with no step to take back *Undo* is disabled and keeps its place

### LOUPE-002.26 – The status line replaces the toast for a flag

- **Given** the bar of LOUPE-002.21
- **When** the user picks, rejects or unflags IMG_0001 in the loupe
- **Then** the status line reads "Rejected IMG_0001", "Picked IMG_0001" or "Unflagged IMG_0001"
  in a polite live region, and no toast shows; *Undo* afterwards reads "Undid: Rejected
  IMG_0001"; the first reject's hint (LOUPE-003.9) shows as a toast of its own without *Undo*,
  and a rating, a label or a tag keeps its undo toast
- **And** the status line is a pill floating over the photo's top edge, centred 8 px below the
  header (on a phone below its line 2, LOUPE-001.35): white 13 px text on
  `--honeycomb-photo-shade`, 28 px high; it reserves no height, so a message
  never moves the photo or a control, and without a message nothing of it shows; a failed message
  is set off as an error and its *Try again* takes taps over 44 px on touch

### LOUPE-002.27 – No control moves after an action

- **Given** the loupe with the bar, on a photo in a series and then on one outside
- **When** the user rejects, picks, goes on, undoes, or the photo changes
- **Then** *Undo*, *Reject*, *Next* and *Pick* keep their position and size: the rating row
  reserves the slot of the series action on every photo, and a disabled control keeps its place

### LOUPE-002.28 – Reject waits for the photo

- **Given** the loupe has gone on to a photo none of whose preview tiers has painted yet
- **When** the user presses `X`
- **Then** nothing is rejected; once a tier has painted the press works; *Next* works either way
  (a click on *Reject* waits instead, LOUPE-002.35)

### LOUPE-002.29 – A flag that is not saved stays on the photo

- **Given** the save of a reject of IMG_0001 fails
- **When** the answer arrives
- **Then** IMG_0001 keeps its former flag, the loupe shows IMG_0001, and the status line reads
  "Not saved: IMG_0001" with *Try again*, which repeats the reject

### LOUPE-002.30 – Reject or Next on the last photo opens the end card

- **Given** the loupe in *Cull* on the last photo of the view
- **When** the user presses *Next*, or rejects or picks the photo
- **Then** the end card (BROWSE-003.1; its three counts are BROWSE-003.18) shows over the photo
  with its buttons inside the card; *Reject*, *Next* and *Pick* are disabled in place, and *Undo*
  stays enabled and returns to the photo of the step it takes back; where the loupe offers no end
  card (a folder set, BROWSE-003.19) it stays on the last photo
- **And** in landscape on touch the card keeps clear of the edges, so *Undo* there stays in reach

### LOUPE-002.31 – An empty view keeps the bar

- **Given** the loupe in *Cull*
- **When** the last photo of the view leaves it (deleted, moved), or a folder step lands on a
  folder whose view shows no photo
- **Then** the loupe stays; where the photo was it reads "No photos in this folder" and
  "Nothing to cull here. The controls stay in place and are off." with *Back to the grid*; it
  counts "0 photos", and the bar, or the edges, stay in place with every control but *Undo*
  disabled; the decision keys change nothing
- **And** a photo that *Undo* or a failed save brings back into the view shows in place; in
  *Browse* and over search results the loupe closes instead

### LOUPE-002.32 – Mirrored controls

- **Given** *Mirror the loupe controls* is on (SETTINGS-001.41)
- **When** the loupe shows the bar or the edges
- **Then** the bar reads *Next*, *Reject*, *Undo* from the left, and in landscape *Next* and
  *Reject* sit at the left edge, *Pick* and *Undo* at the right

### LOUPE-002.33 – Reject the rest without a pick

- **Given** the loupe on a photo of a series of 5 whose other photos are unflagged
- **When** the user presses *Reject the rest* in the rating row's series slot
- **Then** the other 4 are rejected, the shown photo stays unflagged, the status line reads
  "Rejected 4 photos", the loupe lands on the first photo after the series, and one *Undo* takes
  all 4 back; *Pick this, reject the rest* (LOUPE-002.15) stays beside it, in the same reserved
  slot, so nothing in the bar moves; a member that is picked stays picked and one already
  rejected stays so, neither counted; a read-only member is reported and the others are rejected;
  when no photo follows the series the loupe stays on the shown one; it has no key

### LOUPE-002.34 – A tap on an idle loupe decides

- **Given** the loupe on touch, in or outside browser fullscreen, with its overlays idle
  (LOUPE-001.11) and *Pick*, *Reject*, *Next* or *Undo* shown at the edges, in the bar or in the
  pinned rating row
- **When** the user taps the control, quickly or slowly
- **Then** that one tap decides, goes on or undoes at once, exactly as with the overlays shown, and
  only then the overlays show; a finger going down on a control never shows them, as iPad Safari
  takes a tap that shows hidden content as a hover and drops its click

### LOUPE-002.35 – A click on Reject before the photo painted waits for it

- **Given** the loupe has just opened, or gone on, to a photo none of whose preview tiers has
  painted yet
- **When** the user clicks or taps *Reject*
- **Then** the click is kept, not dropped: once a tier has painted, the photo is rejected once;
  going on to another photo first drops it; `X` is still ignored until then (LOUPE-002.28)

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M3.2 (#49) and M4.3 settings (#54) |
| 2026-11-10 | .12 focus or a press holds the toast (UX review L4) |
| 2026-11-12 | .6 the decision keys keep working with the flag buttons hidden |
| 2026-11-12 | .13 a pressed flag is readable (UX review H1) |
| 2026-11-12 | .11 *Unflag* between *Pick* and *Reject* in portrait (owner, iPad) |
| 2026-11-12 | .14 swipe hint; .13 a pressed *Unflag* is filled, not outlined (owner, iPad) |
| 2026-11-13 | .11 *Unflag* at the right edge carries its word (UX review L5) |
| 2026-11-14 | .11 *Unflag* bottom centre above the filmstrip in landscape (owner decision 2) |
| 2026-11-14 | .15 *Pick this, reject the rest* in the loupe (concept step 9) |
| 2026-11-14 | .16 *Reject the other N* in the undo toast (concept step 10) |
| 2026-11-14 | .17 toast buttons stay readable on hover and focus |
| 2026-11-19 | ADR 0040: a read-only picture greys its controls in the loupe (.18 gap) |
| 2026-11-19 | M8 PR 6: a read-only picture greys its controls in the loupe (.18 implemented) |
| 2026-11-26 | *Pick this, reject the rest* is `Shift+P` instead of `Shift+K`, its toast "Picked 1, rejected N" (owner, KEYS-001.13) |
| 2026-12-08 | Auto-advance and the swipe act in the *Cull* view only (LOUPE-002.19–.20, ADR 0092) |
| 2026-12-12 | Reject-first, owner approved option A: the bar *Undo*, *Reject*, *Next*, the edges, *Pick* in the rating row, the status line in place of the toast, the end and error states (LOUPE-002.21–.33, gaps; `docs/dev/plans/reject-first-concept.md`) |
| 2026-12-12 | R2: the bar *Undo*, *Reject*, *Next*, the *Pick* toggle, the status line, the reserved series slot and the loading, not-saved and last-photo states (LOUPE-002.21, .23–.30 implemented; .31 stays a gap) |
| 2026-12-12 | R3: the controls at the edges in landscape on touch and *Mirror the loupe controls* (.22, .32 implemented) |
| 2026-12-12 | R7: *Reject the rest* without a pick in the series slot (.33 implemented) |
| 2026-12-14 | .26 the status line floats as a pill over the photo's top edge and reserves no height; the grey band under the title row goes (compact loupe header, LOUPE-001.42) |
| 2026-12-13 | .34 a tap on an idle loupe decides, the overlays show only after it (owner, iPad fullscreen) |
| 2026-12-16 | .35 a click on *Reject* before the photo painted waits for the paint instead of being dropped (0.13.0 acceptance) |
| 2026-12-17 | .25 `Ctrl+Z` in the loupe returns to the undone photo as *Undo* does |
| 2026-12-24 | .11 *Edit* beside *Unflag* (EDIT-004, task T13) |
| 2026-12-25 | .36 the toast stands below the status line instead of covering it (0.20.0 acceptance); the bar fits a narrow window with a mouse |
| 2026-12-29 | .31 the loupe stays with its bar on an empty view; .30 the end card leaves the edges clear |
| 2026-12-30 | .37 the second tap of the double tap that opens the loupe decides nothing (0.24.0 acceptance) |

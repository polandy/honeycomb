# GRID-003 – Selection mode and bulk decisions

- Status: implemented
- Area: grid
- Origin: `docs/dev/plan.md` M2.6, Grid, filters and sort item 4; Q10
- Depends on: GRID-001, DECISIONS-001

## Purpose

Selection mode lets the user rate, label, flag or mark *Keep RAW* many pictures in one step, by
touch as well as with a mouse or keyboard.

## Behaviour

- *Select* in the toolbar enters and *Done* leaves selection mode; a long-press on a tile enters
  it and selects that tile. Ctrl- or Cmd-click enters it too; Shift-click selects the range from
  the anchor.
- Dragging on after the long-press, without lifting the finger, selects the range in grid order
  from the pressed tile to the tile under the finger; dragging back removes what this drag added,
  never what was selected before it. Near the top or bottom edge the grid scrolls on by itself,
  faster the closer the finger is to the edge. While the drag lasts the grid does not scroll by
  the finger; a swipe that starts without a long-press scrolls as before.
- In selection mode a tap, Enter or Space toggles a tile. Selected tiles are marked with a 3 px
  accent ring and a slight darkening; the selection check shows only in selection mode. The
  selection row counts the selection; its menu offers *Select all (filtered)* (the shown pictures)
  and *None*.
- The action bar shows rating, colour label, flag and *Keep RAW*; a control is pressed where every
  selected picture shares the value. It is disabled while nothing is selected. *Keep RAW* acts on
  pairs only and is disabled, with a reason, without one.
- The action bar is always one row (GRID-003.22): *Pick*, *Unflag*, *Reject*, rating, colour
  label, *Keep RAW*, *Tags*, *Download*, *Move…*, *Copy…*, *Delete…*, *Series…*, *Compare* and *Remove
  RAWs…*, by how often they are used. What does not fit moves into a *More* menu, the least used
  first. *Paste settings* (EDIT-006.12) and *Export* (EDIT-008.16) stand first in *More* at every
  width, so the menu is always there but over search results.
- On a selection with read-only pictures (XMP-008) every control stays enabled; the step changes
  the rateable ones and reports the others. A selection of read-only pictures only disables the
  rating, colour label, flag, *Keep RAW* and *Tags* controls (.16).
- A change writes the whole new decision of every member of each changed picture; a picture the
  change leaves as it is sends nothing. A failed sidecar write is reported (XMP-003.13).
- A picture the user rejects stays in the view, dimmed, and in the selection until another folder
  set opens (GRID-002.14); the selection keeps only shown pictures.
- **Search results (ADR 0092).** Selection mode over search results offers flags, rating, colour
  label and tags, but no *Move* or *Delete* (SEARCH-005).

## Acceptance criteria

### GRID-003.1 – Enter and leave

- **Given** the grid
- **When** the user presses *Select*, then *Done*
- **Then** selection mode starts with the action bar, disabled until something is selected, and
  ends

### GRID-003.2 – Long-press selects

- **Given** the grid outside selection mode
- **When** a finger stays on a tile long enough
- **Then** selection mode starts with that tile selected and the click that follows is swallowed;
  lifting the finger early, moving more than 10 px, a cancelled pointer or a secondary button
  select nothing

### GRID-003.3 – Toggle and range

- **Given** selection mode, or a Ctrl- or Cmd-click outside it
- **When** the user taps a tile or Shift-clicks another
- **Then** the tile toggles and becomes the anchor, and Shift selects the range from the anchor
  (or toggles when there is none)

### GRID-003.4 – Select all, none, done

- **Given** selection mode
- **When** the user chooses *Select all*, *Select none* or *Done*, in the toolbar or by key
- **Then** every shown picture, none, or selection mode ends

### GRID-003.5 – Bulk decision on every member

- **Given** selected pictures
- **When** the user sets a rating, colour label or flag
- **Then** every member of each picture gets the whole new decision, it is stored and shown, and
  survives a reload; pictures that may not be written are left as they are and reported in the
  toast (XMP-008.9)

### GRID-003.6 – Shared values pressed

- **Given** a selection
- **When** the action bar renders
- **Then** a control is pressed where every selected picture shares the value, and none where
  they differ; the colour palette sets a label or none and closes, Escape closes it unchanged

### GRID-003.7 – Keep RAW on pairs only

- **Given** a selection with and without pairs
- **When** the user marks *Keep RAW*
- **Then** only the pairs change; it marks unless every pair has it; without a pair it is
  disabled and says why

### GRID-003.8 – The selection follows the view

- **Given** selected pictures
- **When** one is rejected in the default filter, or another folder set opens
- **Then** the rejected one stays shown and selected; on another folder set the selection ends; the
  selection keeps only shown pictures

### GRID-003.9 – A refused save is reverted (removed)

The cull stores no decisions in the database any more (ADR 0032, XMP-006.7); a failed sidecar
write is reported (XMP-003.13).

### GRID-003.10 – No change sends nothing

- **Given** a bulk change that alters no picture
- **When** the user applies it
- **Then** nothing is written; a change made before the stored decisions arrived is kept

### GRID-003.11 – Drag selects a range

- **Given** a long-press on a tile, inside or outside selection mode
- **When** the finger drags on across or down the grid
- **Then** every tile from the pressed one to the one under the finger in grid order is
  selected, with the pressed tile as the anchor; dragging back deselects only what this drag
  added; a point in a gap or beside a row's last tile counts as the tile before it, one on a
  folder header keeps the range as it is

### GRID-003.12 – Auto-scroll at the edge

- **Given** a drag after a long-press
- **When** the finger stays within 48 px of the grid's top or bottom edge
- **Then** the grid scrolls towards that edge every frame, up to 16 px a frame at the edge
  itself, and extends the range to the tile now under the finger; it stops at the end of the
  grid, when the finger leaves the edge or lifts

### GRID-003.13 – The drag owns the finger

- **Given** a drag after a long-press
- **When** the finger moves
- **Then** the browser does not scroll the grid, and the pressed tile stays rendered while the
  drag lasts even when it scrolls far out of view; without a long-press the finger scrolls

### GRID-003.14 – Flags, Move and Delete stay in the bar

- **Given** selection mode at any width
- **When** the action bar renders
- **Then** *Pick*, *Reject* and *Delete…* are in the bar with one tap, never in *More*; the bar
  never wraps (GRID-003.22)

### GRID-003.15 – One flag button order

- **Given** the action bar's flag buttons
- **When** they render, in the grid, the loupe, the series viewer or a series compare card
- **Then** they run *Pick*, *Unflag*, *Reject* from left to right, so a hand learns one order
  (owner decision, 2026-11-13)

### GRID-003.16 – A read-only selection greys the controls

- **Given** selection mode with two read-only pictures selected, then one rateable picture added
- **When** the action bar shows
- **Then** rating, colour label, flag, *Keep RAW* and *Tags* are disabled with the reason *Read
  only*, *Move* and *Delete* are not; with the rateable one added they are enabled again, and a
  step changes that one alone (XMP-008.14)

### GRID-003.17 – Flag buttons keep their colour and gain a label on a wide screen

- **Given** the action bar's flag buttons
- **When** they render
- **Then** *Pick* is green, *Reject* red and *Unflag* neutral, pressed or not, besides the icon's
  shape; each button carries its text label where the row has room (GRID-003.22); with a coarse
  pointer every button is at least 44 × 44 px (GRID-001.19)

### GRID-003.18 – A selected tile carries a ring and a slight darkening

- **Given** selection mode with a tile selected
- **When** the grid renders
- **Then** the tile has a 3 px accent ring and a slight darkening, an unselected one neither, so
  the selection reads on a bright picture and in the dark theme

### GRID-003.19 – Selection mode folds the filter panel, Escape closes it

- **Given** an open cull with the filter panel expanded
- **When** selection mode starts
- **Then** the filter panel is collapsed, so the grid keeps the room beside the selection bars
- **When** the user opens the filter panel in selection mode and presses `Esc`
- **Then** the panel closes and selection mode stays; the next `Esc` leaves selection mode

### GRID-003.20 – The selection row takes the filter row's slot

- **Given** selection mode at any width
- **When** it starts and when it ends
- **Then** the selection row stands in the view row's slot (the counter, the flag filter and
  *Filters* give way) at the same height, so the grid does not move (stable layout, ADR 0100)
- **And** the row holds the count, whose menu offers *Select all (filtered)* and *None*, a *Filters*
  button that opens the filter panel, and *Done*
- **And** on a phone of 412 px the header takes two rows and at most 130 px

### GRID-003.21 – Selection over search results offers no file actions

- **Given** the results of a search
- **When** the user enters selection mode and selects 3 photos
- **Then** the bar offers the flags, rating, colour label, tags and *Download* (DOWNLOAD-001),
  and no *Move* or *Delete*

### GRID-003.22 – One action row, the rest in More

- **Given** selection mode at any width
- **When** the action bar renders
- **Then** it is one row, ordered *Pick*, *Unflag*, *Reject*, rating, colour label, *Keep RAW*,
  *Tags*, *Download*, *Move…*, *Delete…*, *Series…*, *Compare*, *Remove RAWs…*
- **And** as the row narrows the text of the buttons drops first (icon only, the name stays for a
  screen reader), then the six stars fold into one rating button that opens 0–5, then the rarest
  actions move into the *More* menu, which always holds *Paste settings* (EDIT-006.12) and
  *Export* (EDIT-008.16) but over search results, last of the order first; *Pick*, *Unflag*,
  *Reject*, the rating and *Delete…* never move
- **And** tap targets are 44 px with a touch pointer and 34 px with a mouse (every button of the
  bar, the *Nextcloud* ones too, at 412 × 915, 820 × 1180 and 1180 × 820), the safe areas stay
  clear, and the keyboard shortcuts are unchanged
- **And** at 1180 × 820 the grid holds about two thirds of the page height with a selection
  (owner decision 2026-12-15, mockup variant B)

## Out of scope

Selection keys in detail (KEYS-001), deleting a selection (DELETE-002).

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M2.6 (#44) |
| 2026-11-12 | Drag selection after a long-press, with auto-scroll at the edges (.11–.13) |
| 2026-11-13 | Flags, *Move* and *Delete* first when the action bar wraps, UX L6 (.14) |
| 2026-11-14 | One flag button order *Pick*, *Unflag*, *Reject* (.15, owner decision 2) |
| 2026-11-15 | *Series…* follows the decisions after *Tags*, wrapping on a narrow tablet; one row from about 1040 px (.14, #185 PR 4) |
| 2026-11-18 | A bulk decision leaves locked pictures out and reports them (.5, XMP-008.9) |
| 2026-12-14 | GRID-003.20: *Compare* keeps its text on a phone while two photos are selected (#415) |
| 2026-11-19 | ADR 0040: a selection of read-only pictures greys the controls (.16 gap) |
| 2026-11-19 | M8 PR 6: a read-only selection greys the controls (.16 implemented) |
| 2026-12-04 | A rejected picture stays in the selection (.8; review 2026-12-02 U5) |
| 2026-12-04 | Review 2026-12-02 U8: flag button colours and labels from 1200 px (.17) |
| 2026-12-05 | The ring and darkening of a selected tile get their own criterion (.18) |
| 2026-12-05 | GRID-003.19: selection mode folds the filter panel and Escape closes it first (#128) |
| 2026-12-06 | GRID-003.20: a compact select mode on a phone, three bar rows, a two-row header (#201) |
| 2026-12-08 | Selection over search results has no file actions (GRID-003.21, ADR 0092) |
| 2026-12-09 | GRID-003.21 implemented: selection over search results (#282) |
| 2026-12-15 | The selection row takes the view row's slot at every width, one action row with a *More* menu (.14, .17, .20, .22; honeycomb-433) |
| 2026-12-09 | The bar has *Download* after *Series…*, icon only on a phone (DOWNLOAD-001.12, honeycomb-305) |
| 2026-12-24 | *Paste settings* stands in *More* at every width (.22, EDIT-006.12, task T16) |
| 2026-12-25 | *Export* stands in *More* after *Paste settings* (.22, EDIT-008.16, task T27) |

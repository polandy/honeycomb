# KEYS-001 – Key map, undo, redo and the shortcut sheet

- Status: implemented
- Area: keys
- Origin: plan.md M3.3, Keyboard shortcuts, Flag buttons and vi keys, Q5, Q12
  docs/user/keyboard-shortcuts.md
- Depends on: GRID-001, GRID-003, LOUPE-001, DECISIONS-001, SETTINGS-001

## Purpose

One key map drives the grid and the loupe, so every key means the same everywhere; every
decision can be undone and redone, and the shortcut sheet lists every key.

## Behaviour

The key map holds only keys that work. The screen that is open owns the keys: the loupe while it
is open, otherwise the grid; the folder picker and open dialogs take them all. Decision keys act
on the loupe's picture, the grid's focused picture, or the selection in selection mode.

| Keys | Action |
|---|---|
| `P` (`` ` ``), `X`, `U` | pick, reject, unflag |
| `0`–`5`, `[` `]` | rating, step the rating |
| `6`–`9` | red, yellow, green, blue label |
| `R` | Keep RAW |
| `T` | tag entry (TAGS-003) |
| `Shift+E` | *Edit* the loupe's photo (EDIT-004.1); inside Edit only the keys of EDIT-004 act |
| `Y` (held, inside Edit) | *Before*: the unedited photo while the key is down (EDIT-004.15) |
| `Shift+C`, `Shift+V` | *Copy settings*, *Paste settings* in the loupe and inside Edit (EDIT-006); nothing in the grid |
| `Shift+S` | *Export* the photo in the loupe and inside Edit (EDIT-008.1); nothing in the grid |
| `Shift+I` | step the info overlay in the loupe and inside Edit (EDIT-009); nothing in the grid; `I` stays the info panel |
| `C` | *Copy…* the loupe's photo, the selection or the focused tile (MOVE-006.26) |
| `Shift` + a decision key but `P`, or `Caps Lock` on | decide and go to the next picture |
| `Shift+P` | *Pick this, reject the rest* of the picture's series (KEYS-001.13) |
| `Ctrl+Z`, `Ctrl+Shift+Z` | undo, redo |
| `?`, `Ctrl+/` | open, close the shortcut sheet |
| `h` `j` `k` `l`, `g g`, `G` | with *Vi keys* on: move, first, last |
| `V` | switch between the *Browse* and the *Cull* view, in grid and loupe (KEYS-001.21) |
| `/` | search field; from *Folders* opens *Browse* with it (KEYS-001.14) |
| `\` | filter bar, with and without *Vi keys* (KEYS-001.15) |
| `,` `.` (`<` `>`) | rotate left, right by a quarter turn (LOUPE-004) |

- **Browse and search (ADR 0092).** `/` focuses the search field from anywhere on the cull page
  and, from *Folders*, opens *Browse* with the field focused; with *Vi keys* too, so the filter
  bar is `\` with and without them. `Esc` closes, in this order, an open menu, drawer, sheet or
  panel, the filter bar, selection mode, then stops a running search, then closes the search; in
  the loupe it first closes the loupe, and `/` does nothing there. In the search field `Esc` stops a
  running search, else closes it, and `Down` moves to the results (SEARCH-003.10). `Alt+Down`
  and `Alt+Up` open the next and the previous folder, `Alt+Shift+Down` marks the folder done
  and opens the next (BROWSE-003). Deciding and advancing with `Shift` or `Caps Lock` works the
  same in both views; `Caps Lock` is read from the key event's state, so it counts for digits too.

## Acceptance criteria

### KEYS-001.1 – One key map

- **Given** the key map
- **When** the shortcut sheet or the user doc lists it
- **Then** every action appears once, every key of the key map is in the sheet under its group
  and in `docs/user/keyboard-shortcuts.md`

### KEYS-001.2 – Flag keys

- **Given** a picture is shown or focused
- **When** the user presses `P`, `` ` ``, `X` or `U`
- **Then** it is picked, rejected or unflagged without advancing, except where auto-advance in
  the loupe moves on as a flag button does

### KEYS-001.3 – Rating, label and Keep RAW keys

- **Given** a picture is shown or focused
- **When** the user presses a digit, `Shift` and a digit key whatever the layout prints, `[` or
  `]`, or `R`
- **Then** `0`–`5` set the rating, `[` `]` step it within 0 to 5 (a mixed rating starts at 0),
  `6`–`9` set the colour label, and `R` toggles Keep RAW and never advances

### KEYS-001.4 – Advance by Shift or Caps Lock

- **Given** a decision key other than `P` is pressed with `Shift`, or `Caps Lock` is on
- **When** the decision is made
- **Then** the view goes to the next picture, unless the decision already moved it or, in the
  grid, the picture left the view (a rejected picture stays, GRID-002.14); on the last picture it stays

### KEYS-001.5 – Keys in the grid

- **Given** the grid is open
- **When** the user presses a decision key, the arrows, `Home`, `End`, `E`, `Tab`, `\`,
  `Ctrl+L`, `Ctrl+D`, `Esc` or `F`
- **Then** the focused picture is decided and the toast says so, the focus moves, `E` opens the
  loupe, `Tab` hides the toolbar and filter bar, `\` toggles the filter bar, `Ctrl+L` turns the
  filters off and on again, `Ctrl+D` selects none, `Esc` closes the filter bar, else leaves
  selection mode, `F` toggles browser fullscreen

### KEYS-001.6 – Keys on a selection

- **Given** selection mode is on
- **When** the user presses a decision key
- **Then** every selected picture is decided, a rating step starts from the rating they share;
  with nothing selected nothing happens

### KEYS-001.7 – Vi keys

- **Given** *Settings › Keyboard › Vi keys* is on
- **When** the user presses `h` `j` `k` `l`, `g g` or `G`
- **Then** they move like the arrows and go to the first and last picture (`/` and `\`:
  KEYS-001.15); the first `g` waits without a timeout, any other key drops it
  and acts as usual; the plain arrows keep working

### KEYS-001.8 – Keys that are not the app's

- **Given** a key event
- **When** it is typed into a field, a modal dialog (an `aria-modal` element that is not a screen
  with `data-hotkeys-screen`, e.g. a toast's *Details*) is open, already handled, has a modifier
  the map does not name, is a lone modifier, is part of an input method composition, is
  `Tab` or `Space` on a focused control, or is the repeat of a held key other than an arrow or a
  zoom key (`Ctrl+=`, `Ctrl+-`)
- **Then** the app does nothing and leaves the default; it prevents the default only for a key
  it handled, and a held key it does not repeat runs once

### KEYS-001.9 – The open screen owns the keys

- **Given** the loupe, the folder picker or the shortcut sheet is open
- **When** the user presses a key
- **Then** the loupe takes the keys but undo, and keeps the grid's selection keys away; the
  folder picker takes every key; the shortcut sheet keeps the other keys away

### KEYS-001.10 – Undo and redo

- **Given** decisions were made
- **When** the user presses `Ctrl+Z` or `Ctrl+Shift+Z`
- **Then** the latest step is undone or redone, stored on the server, and the toast says so;
  with nothing to undo or redo nothing happens; a step whose pictures were all deleted since is
  skipped; a saved edit is a step of the same history (EDIT-004.13), while an open edit has its own

### KEYS-001.11 – Undo history

- **Given** the undo history
- **When** a decision changes pictures
- **Then** the step names the pictures it changed (only pairs for Keep RAW), a change that alters
  nothing adds no step, the history keeps the 50 most recent steps, and a new decision or a new
  cull clears redo

### KEYS-001.12 – Shortcut sheet

- **Given** the grid, the loupe or the empty screen before a cull
- **When** the user presses `?`
- **Then** the sheet opens (inside the loupe while it is open) and lists every key, a range as
  "from – to" and `Ctrl` as `⌘` on a Mac, every group in one table so the descriptions start at
  the same x; `Ctrl+/`, *Close* or the dialog's close closes it

### KEYS-001.13 – Pick this, reject the rest by Shift+P

- **Given** the loupe's picture, the grid's focused picture or the series compare's active picture
  is in a series
- **When** the user presses `Shift+P`, with or without `Caps Lock`
- **Then** that picture is picked and every other picture of its series rejected, a picked one
  too, through the same flag write as `P` and `X`, as one undo step that puts back every earlier
  flag; the toast reads "Picked 1, rejected N", N counting the pictures not rejected before, with
  *Undo*; a write that fails takes back only its picture and counts it as not saved
- **Given** the picture is in no series
- **When** the user presses `Shift+P`
- **Then** no flag changes and a toast says "Not in a series · Shift+P picks a photo and rejects
  the rest of its series"; `Shift+K` does nothing

### KEYS-001.14 – `/` focuses the search field

- **Given** the grid of the cull page with a photo focused
- **When** the user presses `/`
- **Then** the search field has the focus and holds no character; on *Folders* the same key opens
  *Browse* with the field focused

### KEYS-001.15 – With vi keys `/` searches too

- **Given** *Vi keys* on and the filter bar closed
- **When** the user presses `/`, then `Esc`, then `\`
- **Then** `/` focuses the search field and leaves the filter bar closed, and `\` opens the filter bar

### KEYS-001.16 – Esc closes the innermost first

- **Given** the filter bar open over the grid or the search results, and a search running
- **When** the user presses `Esc` three times
- **Then** the first closes the filter bar, the second stops the search, the third closes the search

### KEYS-001.17 – Alt+Down and Alt+Up step folders

- **Given** the grid of a folder with a previous and a next folder
- **When** the user presses `Alt+Down`, then `?`
- **Then** the next folder opens, and the shortcut sheet lists "Previous folder" and "Next folder"
  under *Views and photos*

### KEYS-001.18 – Caps Lock advances after a digit

- **Given** `Caps Lock` on and the 4th of 10 photos focused in the grid
- **When** the user presses `3`
- **Then** the 4th is rated 3 and the 5th is focused

### KEYS-001.19 – One press is one decision

- **Given** a photo, or a selection, with a decision key or control in reach
- **When** the user presses it once: the key, a click or a tap of any length
- **Then** the decision is made by that press; no press only moves the focus or shows a tooltip

### KEYS-001.20 – Space goes on, Shift+Space goes back

- **Given** the loupe or the series viewer, with the focus on no button
- **When** the user presses `Space`, then `Shift+Space`
- **Then** it shows the next photo as Right Arrow does, then the previous one as Left Arrow does;
  in the grid, with the focus on no tile, they move the focus the same way; `Space` no longer
  switches between fit and 100 %, which stays on `Z`, and the shortcut sheet and
  `docs/user/keyboard-shortcuts.md` say so

### KEYS-001.21 – V switches the view

- **Given** the grid or the loupe of a folder set, in either key profile
- **When** the user presses `V`
- **Then** the other view shows as by its navigation entry (BROWSE-002.2, .17), with Caps Lock on
  too; over search results, under the loupe's group view, in an Immich grid and in the series
  compare `V` does nothing

### KEYS-001.22 – Nextcloud's own keys take none from the app

- **Given** a part of Nextcloud that listens for a key of the app and prevents its default, as the
  notifications menu does with `Esc`, loaded before or after the app
- **When** the user presses the key on a screen, in a dialog with keys of its own or in Edit
- **Then** the app acts on it, whichever was loaded first: the app listens on the document, which
  hears a key before the window, where Nextcloud listens

## Out of scope

What each decision does to the loupe: LOUPE-002. Delete keys: DELETE-002. Selection keys
(`Ctrl+A`): GRID-003.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M3.3 (#50) and M4.3 vi keys setting (#54) |
| 2026-11-13 | `T` opens the tag entry (TAGS-003) |
| 2026-11-13 | The sheet is one table with a shared key column (UX L1) |
| 2026-11-26 | `Shift+P` is *Pick this, reject the rest*, everywhere, instead of pick and advance; `Shift+K` goes (KEYS-001.13) |
| 2026-12-05 | `Esc` closes an open filter bar before it leaves selection mode (KEYS-001.5) |
| 2026-12-08 | `/` searches, `Esc` order with the search, `Alt+Up`/`Alt+Down`, `Caps Lock` with digits (KEYS-001.14–.18, ADR 0092) |
| 2026-12-08 | KEYS-001.17 shipped; the folder keys stand under *Views and photos*, the sheet names Shift and Caps Lock as decide and advance (B3) |
| 2026-12-08 | `Alt+Shift+Down` marks the folder done and opens the next (BROWSE-003.14, honeycomb-301) |
| 2026-12-09 | `/` searches from the grid and from *Folders*, with and without vi keys; `Esc` stops, then closes the search; the sheet lists `/` as *Search* (KEYS-001.14–.16) |
| 2026-12-09 | `D` downloads the loupe's photo, the selection or the focused tile (DOWNLOAD-001.14, honeycomb-305) |
| 2026-12-09 | One press is one decision, whatever its length (KEYS-001.19, APP-002.10, honeycomb-317) |
| 2026-12-12 | Reject-first: `Space` is *Next* and `Shift+Space` goes back in the loupe; fit and 100 % stay on `Z` (KEYS-001.20; owner 2026-12-12) |
| 2026-12-12 | `,` `.` rotate the shown photo left and right (LOUPE-004, honeycomb-353) |
| 2026-12-16 | `C` opens *Copy…* on the loupe's photo, the selection or the focused tile (MOVE-006.26) |
| 2026-12-22 | `V` switches between Browse and Cull (KEYS-001.21, honeycomb-603) |
| 2026-12-24 | `Shift+E` opens Edit; its keys are a group of the sheet, and a saved edit is an undo step (EDIT-004, task T13) |
| 2026-12-24 | Held `Y` inside Edit shows *Before* (EDIT-004.15, task T15) |
| 2026-12-24 | `Shift+C` and `Shift+V` copy and paste settings in the loupe and in Edit (EDIT-006, task T16) |
| 2026-12-25 | `Shift+S` exports a copy from the loupe and from Edit (EDIT-008.1, task T25) |
| 2026-12-25 | `Shift+I` steps the info overlay in the loupe and in Edit (EDIT-009, task T30) |
| 2026-12-26 | Nextcloud's own `Esc` hotkey no longer takes the key from the app (KEYS-001.22, honeycomb-761) |
| 2026-12-29 | `Caps Lock` with a digit is proven in the grid (KEYS-001.18) |
| 2026-12-29 | `\`, `Ctrl+L`, `/` and `Esc` on the filter bar work over the search results too (KEYS-001.16) |

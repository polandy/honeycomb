# APP-002 – Tooltip

- Status: implemented
- Area: app
- Origin: plan.md Shared UI components, Tooltip; glossary *tooltip*; mockup `tip`, `bindTips`
- Depends on: KEYS-001, GRID-003

## Purpose

Icon-only controls name themselves only to screen readers, and a key shows nowhere on the page. The
tooltip shows every user what a control does, which key does the same and why it cannot run now, in
one bubble shared by the whole app.

## Behaviour

One bubble (`role="tooltip"`) serves the app. A control opts in with `data-tip`, its label in the
glossary's words, and `data-tip-key`, a key cap taken from the key map (KEYS-001), so a tooltip
never names a key the app does not use; `tip(label, key)` writes both. Every control opts in, one
with a visible label too (APP-002.15); a text field keeps its visible label and gets none. The
native `title` is not used, and the lint rule `no-native-title` fails on one. The bubble shows the
label and the key, and an arrow that points at the control. The key is the one of the standard key
map, also while the vi keys are on; a control that acts on one card of several names it only on the
card the key acts on (LOUPE-005.13).

A control that cannot run now uses `blockedTip(label, reason)`: "label: reason", `aria-disabled` and
`data-tip-reason`, never `disabled`, so it keeps the focus. The controls of *Edit* and the copy
entries of the loupe's *More* menu say the reason alone ("Saving…"), since one reason stops them all
(EDIT-004, EDIT-006).

Mouse: it shows after 400 ms of hover, at once when moving on from a shown tooltip or from one
hidden less than 300 ms ago; the bubble itself can be hovered. Keyboard: on focus when the focus
ring shows and the user moved it there (APP-002.2). Touch and pen: a long-press of 500 ms, except on
the decision controls (APP-002.10), the grid tiles (APP-002.8), the hold and drag controls
(APP-002.13) and the links, whose long-press opens the browser's own menu; the bubble stays 1.5 s
after the lift and the click that follows is swallowed. It hides on leaving, blur, a click or tap,
scrolling the control's container, the control leaving the page, the loupe's and the series viewer's
controls fading out (APP-002.4), and *Escape*, which then goes no further. The scroll by which *Tab*
brings a control into view is no scroll by the user, so its tooltip stays and moves with it; a
dialog over the loupe keeps its tooltips when the controls behind it fade. Its colours are
Nextcloud's main text and background colours, swapped, so it follows the theme. While the loupe or
the series viewer is open the bubble lives inside it, since the browser shows nothing outside a
full-screen element. It shows and hides without a fade, so reduced motion needs no exception.

Controls whose tooltip names a key or needs a word of its own:

| Where | Controls (key) |
|---|---|
| Grid toolbar | the mode label (BROWSE-002.18), *Home*, *Filter* (`\`), *Select*, *Review rejects* (Ctrl+Backspace), *Compare series* (`N`), *More* |
| Folder picker | *Expand {name}*, *Collapse {name}* |
| Loupe and series viewer title row | the loupe's mode label (BROWSE-002.18), *Close* (Esc), *Fit / 100 %* (`Z`), *Move this photo* (`M`), *Flag buttons* (`B`), *Info panel* (`I`), *Fullscreen*, *Filmstrip*, *Nextcloud navigation* |
| Loupe's *More* menu | *Edit* (Shift+E), the info overlay (Shift+I), *Switch to … view* (`V`), *Copies and similar…* (`S`), *Move this photo* (`M`), *Download this photo* (`D`), *Rotate left* (`,`), *Rotate right* (`.`), *Show flag buttons* (`B`), *Fullscreen* (`F`) |
| Loupe's end card | *Back to the grid* (`G`), *Back to the last photo* (Esc), *Open next folder* (Alt+`↓`), *Mark done and open next* (Alt+Shift+`↓`) |
| Copies and similar | the chip and *Back to the photo* (`S`), *Pick* (`P`) and *Reject* (`X`) of the focused card, *Pick this, reject the other N* (Shift+P) |
| Selection bar, its *More* menu, action bar | *Keep RAW* (`R`), *Tags* (`T`), *Download* (`D`), *Move…* (`M`), *Copy…* (`C`), *Delete…* (Delete), the colour labels as below |
| Selection row | *Select all (filtered)* (Ctrl+A), *None* (Ctrl+D), *Done* (Esc) |
| Two-photo compare | *Swap sides* (`S`), *Next candidate* (`N`), *Undo* (Ctrl+Z), *Keyboard shortcuts* (`?`) |
| Browse toolbar | *Search* (`/`) |
| Loupe and series viewer | *Previous* (`←`), *Next* (`→`) |
| Action bar, loupe, series compare | *Pick* (`P`), *Reject* (`X`), *Unflag* (`U`), the stars (`0`–`5`), the colour swatches (`6`–`9` for the first four), *Pick this, reject the rest* (Shift+P) |
| Series compare | the photo, *Open in the series viewer* |
| Undo toast | *Reject the other N* (Shift+P) |
| Grid tile | the series badge, on mouse hover only |
| Filter bar | the comparison, the colour swatches |
| Settings, move settings | *Remove {name}*, *Remove favourite {path}* |

## Acceptance criteria

### APP-002.1 – Hover shows it after a delay

- **Given** a control with a tooltip
- **When** the mouse rests on it for 400 ms
- **Then** its tooltip shows, and hides when the mouse leaves for a place that is neither the
  control nor the bubble; moving on to another control while one shows, or within 300 ms after
  one hid, shows the next one at once; leaving before 400 ms shows nothing; a control that
  comes under the resting mouse, as when a strip opens there, shows none until the mouse moves,
  so *Escape* still reaches the page

### APP-002.2 – Keyboard focus shows it

- **Given** a control with a tooltip
- **When** it gets focus and the focus ring shows
- **Then** its tooltip shows, and hides on blur; focus by a mouse click shows none, and so does
  focus the app sets after a key that is not *Tab*, an arrow, *Home*, *End*, *Page Up* or
  *Page Down*, as when `?` opens a dialog, so the first *Escape* closes that dialog

### APP-002.3 – A long-press shows it without acting

- **Given** a control with a tooltip on a touch screen
- **When** a finger stays on it for 500 ms
- **Then** the tooltip shows, the click that follows the lift does not reach the control and the
  bubble stays as APP-002.12 says; a shorter tap acts as before, and moving more than 10 px or a
  second finger cancels it

### APP-002.4 – It hides when its control goes away

- **Given** a shown tooltip
- **When** the user presses anywhere, scrolls the control's container, the control leaves the page
  or the loupe's or series viewer's controls fade out
- **Then** the tooltip hides; two things leave the tooltip of a control with the keyboard focus:
  the scroll that brings that control into view, which the bubble follows, until the wheel or a key
  can scroll again; and the fading of the controls behind an open dialog, whose own controls do not
  fade and keep showing their tooltips on hover, focus and long-press

### APP-002.5 – The first Escape only hides it

- **Given** a shown tooltip in the loupe
- **When** the user presses *Escape*
- **Then** the tooltip hides and the loupe stays open; the next *Escape* closes the loupe

### APP-002.6 – It stays on screen and off the photo

- **Given** a shown tooltip
- **When** it is placed
- **Then** it sits below a control in the top half of the screen and above one in the bottom
  half, else on the other side, right or left: the first side that stays 8 px inside the screen
  and its safe areas and clears the middle third of the photo in the loupe and series viewer; if
  none does, the preferred side, pushed inside the screen; the arrow points at the control

### APP-002.7 – Screen readers hear it

- **Given** a shown tooltip
- **When** a screen reader reads its control
- **Then** the control has `aria-describedby` pointing at the bubble, which has `role="tooltip"`
  and never takes focus; once hidden the control loses `aria-describedby` and keeps its
  `aria-label`

### APP-002.8 – A tile's long-press stays selection

- **Given** the grid on a touch screen
- **When** a finger stays on a tile or its badges
- **Then** no tooltip shows and its click is not swallowed by the tooltip; the series badge shows
  its tooltip on mouse hover only

### APP-002.9 – Every icon-only control has one

- **Given** the controls in the table above
- **When** they render
- **Then** each carries its tooltip, with its key cap from the key map where it has a key, and
  none uses the native `title`

### APP-002.10 – A decision control never swallows a press

- **Given** *Pick*, *Reject*, *Unflag*, a star, a colour swatch, *Keep RAW*, *Pick this, reject the
  rest*, *Reject the rest*, the undo toast's *Reject the other N*, *Pick*, *Reject* and *Pick this,
  reject the other N* in *Copies and similar*, the colour labels and *Keep RAW* in the selection's
  *More* menu, or *Undo* and *Next* among the decision buttons, on a touch screen
- **When** a finger stays on it, however long, and lifts
- **Then** no tooltip shows and the click is not swallowed, so the press decides; the tooltip
  shows on mouse hover and keyboard focus as before

### APP-002.11 – The file marker's bubble adds a sentence and a legend

- **Given** a file marker on a tile, the Loupe header, a compare caption or the Remove RAWs summary
- **When** its tooltip shows
- **Then** it is the bubble of GRID-001.37: the state's title, its sentence and the legend of all
  markers with the current one bold; a tap opens it with a *Got it* button (GRID-001.39)

### APP-002.12 – A long-press bubble stays after the lift

- **Given** a control with a tooltip on a touch screen, not a link and not one of APP-002.8,
  APP-002.10 or APP-002.13
- **When** a finger stays on it for 500 ms and lifts
- **Then** the bubble stays 1.5 s after the lift instead of hiding at once, and the click that
  follows still does not reach the control (photo editing concept, step E28)

### APP-002.13 – A hold or drag control keeps its gesture

- **Given** a control whose own gesture is a hold or a drag (the *Before* button, a slider, a crop
  handle)
- **When** a finger stays on it
- **Then** no tooltip shows and the control does its own gesture; its tooltip shows on mouse hover
  and keyboard focus

### APP-002.14 – A control that cannot run says why

- **Given** a control that cannot run now (*Paste settings* before a copy)
- **When** it is hovered, focused or long-pressed
- **Then** it stays focusable as `aria-disabled`, is dimmed, its tooltip says why, and a tap or
  click does nothing

### APP-002.15 – Every control of honeycomb has one

- **Given** any button, tab, slider, select or menu entry of honeycomb, one with a visible label
  too, but no text field and no bar of the statistics chart, whose numbers show in the panel below
  it, never in a bubble (STATS-001.64)
- **When** it renders
- **Then** it has the shared tooltip with its name and its key where it has one; no interactive
  element carries a native `title`, and a lint rule fails on one, also on a tag chosen at run time;
  the one exception is a `title` that a `@nextcloud/vue` component sets itself and offers no prop
  to turn off (the entries of the navigation, its toggle and the options of a select)

### APP-002.16 – The bubble shows above dialogs and sheets

- **Given** a shown tooltip of a control inside an open dialog or bottom sheet
- **When** it is placed
- **Then** it is drawn above the dialog or sheet and stays inside the viewport, from 360 px up

## Out of scope

  shows text labels (GRID-002).

## History

| Date | Change |
|---|---|
| 2026-11-10 | The shared tooltip for the icon-only controls built so far |
| 2026-11-14 | The undo toast's *Reject the other N* names `Shift+K` (series concept step 10) |
| 2026-11-16 | The folder tree's arrow: *Expand {name}* and *Collapse {name}* |
| 2026-11-26 | *Pick this, reject the rest* is `Shift+P` instead of `Shift+K`, its toast "Picked 1, rejected N" (owner, KEYS-001.13) |
| 2026-12-09 | A decision control has no touch long-press, so a slow tap decides (APP-002.10, KEYS-001.19, honeycomb-317) |
| 2026-12-10 | The file marker's tooltip becomes a bubble with a sentence and a legend (APP-002.11, GRID-001.37) |
| 2026-12-21 | A tooltip on every control, the bubble kept 1.5 s after a long press, hold and drag controls, the reason of a control that cannot run (APP-002.12 to .16, gaps; photo editing step E28); the decision controls keep APP-002.10 |
| 2026-12-22 | The mode label of the toolbar and the loupe's title row has a tooltip (BROWSE-002.18, honeycomb-603) |
| 2026-12-25 | APP-002.12 to .16 built: every control has its tooltip, `blockedTip` says why a control cannot run, the lint rule `no-native-title`; focus the app sets after another key shows no tooltip, so one *Escape* closes a dialog (APP-002.2), and neither does a control that comes under the resting mouse (APP-002.1, honeycomb-711); every tooltip names its key, and the decisions of *Copies and similar*, *Reject the rest* and the *More* menu keep a slow press (APP-002.10, APP-002.15); the bars of the statistics chart keep their panel and get no bubble (APP-002.15) |
| 2026-12-26 | The focused control keeps its tooltip when its own focus scrolls it into view, and in a dialog when the loupe's controls behind it fade out (APP-002.4, honeycomb-767) |

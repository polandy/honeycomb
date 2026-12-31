# BROWSE-002 – View switch and the two presets

- Status: accepted
- Area: browse
- Origin: ADR 0092, ADR 0127; mockups `docs/dev/mockup/browse/index.html` (count line, swipe) and
  `docs/dev/mockup/view-switch-nav/index.html` (navigation entries, mode label, variant A); owner
  approval 2026-12-08 and 2026-12-22
- Depends on: BROWSE-001, GRID-002, LOUPE-002, KEYS-001, SETTINGS-001, STATS-001, XMP-008

## Purpose

Looking through photos and culling them are two moods of the same work. One switch changes the
page's preset without leaving the folder, the photo or the place in the grid.

## Behaviour

- **The switch.** The view switch is the pair of navigation entries *Browse* and *Cull*, right
  after *Folders* (APP-001). Their tooltips read "Browse view (V)" and "Cull view (V)". The entry
  of the shown view carries `aria-current="page"`; neither does on *Folders*, on a page of its own,
  without an open folder set or in the loupe's group view. Search results belong to *Browse*
  (SEARCH-003): *Browse* is marked there. The toolbar holds no switch.
- **In a folder.** With a folder set open and no search results covering it, either entry switches
  in place; pressing the entry of the shown view changes nothing. On a phone the navigation closes
  after the press.
- **From elsewhere.** From *Folders*, a page of its own or the search results (which close),
  *Browse* opens the Browse position (BROWSE-004) and *Cull* the newest resume position, the first
  row of *Recent*, as pressing that row does: at its photo, in the *Cull* view. Without a resume
  position *Cull* shows *Folders* and the toast "Choose a folder to cull".
- **The target.** Where the navigation sits beside the page (not on a phone), an entry says where
  it leads in a quiet second word: the folder of the Browse position or the folder set of the
  newest cull, and "switch here" on the other view's entry while a folder set is open. It is the
  entry's accessible description, not its name.
- **V and the loupe.** `V` toggles the view in the grid and the loupe (KEYS-001.21), and the
  loupe's ⋯ menu has *Switch to Cull view* or *Switch to Browse view*. The loupe stays on its
  photo, also one the new filter hides, and pages through the new view's photos. Over search
  results neither is offered.
- **Mode label.** An icon and the view's word, in *Cull* with the progress ("Cull · 7/10"),
  starts the toolbar's first row and stands in the loupe's title row after *Close*, where over
  search results it reads "Browse". It has two forms with one switch, at 1060 px of the row's own
  width: from there on icon, word and progress; below it the icon alone, 34 px wide, the words
  kept for a screen reader. Pointing at the label, focusing it or tapping it opens a bubble with
  the view and the progress ("Cull view · 7 of 10 decided", "Browse view"). It is text, not a
  control, and it never floats over the photos (mockup `docs/dev/mockup/mode-label/`). A phone's
  folder button drops the icon, so more of the folder's name shows beside the label.
- **Switching keeps the place.** Switching keeps the folder, the focused photo and the scroll
  position. When the new flag filter hides the focused photo, the focus moves to the next shown
  photo of its folder, else the previous one. A toast says what changed: "Browse view: every
  photo, stays on the photo" or "Cull view: rejected hidden, goes to the next undecided photo,
  progress".
- **Presets.**

  | | *Browse* | *Cull* |
  |---|---|---|
  | Flag filter on opening | no chip pressed: every photo shows | *Picked* and *Unflagged* (GRID-002.1) |
  | Rejected photos | shown, dimmed, with the rejected mark | hidden by the filter; stay in place when rejected (GRID-002.14) |
  | Toolbar count | "⟨n⟩ photos · ⟨d⟩ decided", plus " · ⟨s⟩ shown" while filtered | "⟨d⟩ of ⟨n⟩ photos decided" with its bar (GRID-002.7) |
  | After a decision in the loupe | stays on the photo | goes to the next undecided photo when *Auto-advance* is on (LOUPE-002.1) |
  | Vertical swipe in the loupe | does not decide; a toast says "Swipe up/down decides only in the Cull view. Use the buttons below." | picks or rejects (LOUPE-002.4) |
  | *Cull finished* | never | as STATS-001 |
  | End of the folder | the end card (BROWSE-003) | the end card (BROWSE-003) |

- **Decide and advance.** In both views `Shift` with a decision key, a digit or a colour label
  key, or any of them with Caps Lock on, decides and goes to the next photo (KEYS-001.4).
  `Shift+P` keeps its own meaning, *Pick this, reject the rest* (KEYS-001.13).
- **Filters.** The flag chips, the *Filters* button and `\` work the same in both views
  (GRID-002).
- **Viewing never writes.** Opening, stepping, zooming and switching views write no sidecar and count
  no decision or active time; only a decision does (XMP-003, STATS-001). In *Browse* the Browse
  position (BROWSE-004) is the one thing viewing stores, never a resume position
  (DECISIONS-002.21).
- **Mark done.** *Mark done* and *Reopen* stand right in the second row in *Cull* for a folder
  without subfolders; *Browse* offers neither (FOLDERS-008.35).
- **Remembered.** The view is not a setting: *Browse* from elsewhere opens the *Browse* view, a
  cull opened from *Folders*, *Recent* or *Cull* opens the *Cull* view, also when its folder set
  is the one already open.

## Acceptance criteria

### BROWSE-002.1 – The navigation entries are the switch

- **Given** the cull page with a folder set open
- **When** it renders
- **Then** the navigation lists *Browse* and *Cull* right after *Folders*, the toolbar holds no
  group "View", and the loupe's ⋯ menu offers *Switch to Browse view* or *Switch to Cull view*

### BROWSE-002.2 – Switching keeps folder, photo and scroll

- **Given** *Browse* on `B`, scrolled to row 30, with the picked `IMG_0310` focused
- **When** the user presses the navigation entry *Cull*
- **Then** `B` stays selected, `IMG_0310` stays focused, the grid stays at row 30, and the toast
  reads "Cull view: rejected hidden, goes to the next undecided photo, progress"

### BROWSE-002.3 – A focused photo the new filter hides hands its focus on

- **Given** *Browse* with the rejected `IMG_0311` focused and `IMG_0312` unflagged
- **When** the user switches to *Cull*
- **Then** `IMG_0312` is focused

### BROWSE-002.4 – Browse shows every photo

- **Given** a folder of 10 photos, 3 of them rejected
- **When** it opens in *Browse*
- **Then** no flag chip is pressed, the grid shows 10 tiles with the 3 rejected dimmed, and the
  second row reads "10 photos · 7 decided" when 7 are decided

### BROWSE-002.5 – The count line counts what the filter shows

- **Given** *Browse* on a folder of 10 photos, 4 of them picked
- **When** the user presses the chip *Picked*
- **Then** the count line reads "10 photos · ⟨d⟩ decided · 4 shown"

### BROWSE-002.6 – Cull shows the progress

- **Given** *Cull* on a folder of 10 photos with 7 decided
- **When** it renders
- **Then** the second row shows the bar and "7 of 10 photos decided" and no count line

### BROWSE-002.7 – Browse stays on the photo after a decision

- **Given** *Browse*, *Auto-advance* on, the loupe on the 4th of 10 undecided photos
- **When** the user presses `P`
- **Then** the 4th is picked and the loupe still shows it

### BROWSE-002.8 – Shift decides and advances in Browse

- **Given** *Browse*, the loupe on the 4th of 10 photos
- **When** the user presses Shift+X
- **Then** the 4th is rejected and the loupe shows the 5th

### BROWSE-002.9 – Caps Lock decides and advances

- **Given** *Browse* with Caps Lock on, the loupe on the 4th of 10 photos
- **When** the user presses `3`
- **Then** the 4th is rated 3 and the loupe shows the 5th; in the grid the focus moves to the 5th

### BROWSE-002.10 – Shift+P keeps its meaning

- **Given** *Browse* on a series of 4 photos with the 2nd focused
- **When** the user presses Shift+P
- **Then** the 2nd is picked and the other 3 rejected, as in *Cull* (KEYS-001.13)

### BROWSE-002.11 – A vertical swipe decides only in Cull

- **Given** the loupe on a touch screen in *Browse*
- **When** the user swipes up
- **Then** the photo keeps its flag and the toast reads "Swipe up/down decides only in the Cull
  view. Use the buttons below."; in *Cull* the same swipe picks it

### BROWSE-002.12 – Browse never says Cull finished

- **Given** *Browse* on a folder with one undecided photo
- **When** the user decides it
- **Then** no *Cull finished* card opens

### BROWSE-002.13 – Viewing writes nothing

- **Given** *Browse* on a folder with sidecars
- **When** the user opens the loupe, steps through 20 photos, zooms and switches views
- **Then** no sidecar is written, no resume position is stored and no decision or active time is
  counted (STATS-001); the active time of a cull before the visit is kept

### BROWSE-002.14 – From elsewhere each entry opens its target

- **Given** the Browse position `B` and the newest resume position on `Wedding`
- **When** the user presses *Browse* on *Folders*, *Statistics* or the search results
- **Then** `B` opens in *Browse*; *Cull* opens `Wedding` at its photo in *Cull*, and without a
  resume position shows *Folders* with the toast "Choose a folder to cull"

### BROWSE-002.15 – The navigation marks the shown view

- **Given** a folder set open in *Cull*
- **When** the navigation shows
- **Then** only *Cull* has `aria-current="page"`; on search results only *Browse* has it, on
  *Folders* and *Statistics* neither

### BROWSE-002.16 – An entry says where it leads

- **Given** the desktop navigation, the Browse position `B`, the newest cull `Wedding`
- **When** *Folders* shows
- **Then** *Browse* carries "B" and *Cull* "Wedding"; with a folder set open in *Cull*, *Browse*
  carries "switch here" and *Cull* nothing

### BROWSE-002.17 – The loupe switches on its photo

- **Given** the loupe in *Browse* on the rejected `IMG_0311`
- **When** the user presses `V`
- **Then** the loupe still shows `IMG_0311`, its label reads "Cull", and the next photo is one
  the *Cull* view shows

### BROWSE-002.18 – The mode label names the view

- **Given** *Cull* on a folder of 10 photos, 7 decided
- **When** the grid and then the loupe show
- **Then** the toolbar's first row and the loupe's title row each start with the label: from
  1060 px of the row "Cull · 7/10", below that the icon alone, whose bubble (hover, focus or
  tap) reads "Cull view · 7 of 10 decided"; in *Browse* the word is "Browse" and the bubble
  "Browse view"; on a phone below 390 px the toolbar hides it while *Resume* is offered
  (GRID-001.30)
- **And** the label with its words keeps the room of every photo decided ("10/10"), so a decision does
  not change its width (LOUPE-001.51)

## Out of scope

- The end card and folder stepping: BROWSE-003.
- The key map itself: KEYS-001.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | .1: the phone switches by the ⋯ menu; .2: the grid keeps the place of the focused photo, or of the top row when the focus is out of view (#270). |
| 2026-12-22 | The switch moves into the navigation entries *Browse* and *Cull*, with the mode label, `V` and the loupe's ⋯ entry (.1, .14–.18, ADR 0127, honeycomb-603). |
| 2026-12-25 | Below 390 px the toolbar hides the mode label while *Resume* is offered (.18, honeycomb-717). |
| 2026-12-29 | .9 names the grid, .10 the series `Shift+P` acts on (KEYS-001.13), .13 the resume position and the active time of a cull before; *Mark done* only in *Cull* (FOLDERS-008.35). |
| 2026-12-31 | .18: the mode label keeps the room of every photo decided (LOUPE-001.51). |

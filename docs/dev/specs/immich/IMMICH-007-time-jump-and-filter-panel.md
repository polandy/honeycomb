# IMMICH-007 – Time jump and filter panel

- Status: accepted
- Area: immich
- Origin: owner report 2026-12-12 (task 361), mockup `docs/dev/mockup/immich-filters.html`
  (A + B1 + P1), approved by the owner on 2026-12-12
- Depends on: IMMICH-002, APP-006

## Purpose

The Immich source's filter reaches any year and month in three taps, opens and closes without a
jump, and leaves a phone's screen to the photos.

## Behaviour

- **Time group:** first in the panel. A year row (*Last 7 days*, the years with uploads newest
  first, *All phone uploads*) and a month row of the chosen year (*All of {year}*, *Jan* to *Dec*
  in fixed places, each with its count, a month without uploads disabled, the row there but
  disabled and saying *Pick a year* until a year is chosen). The year row is one line that scrolls
  sideways, the chosen year scrolled into view; the arrow keys, `Home` and `End` move between its
  chips.
  A year and a month are time options like today's months (IMMICH-002.11); choosing one keeps the
  other filters and starts the listing over. The counts ask for *Last 7 days*, thirty years back
  from the current one, the chosen year's months and *All*. A year counted 0 shows only while
  chosen or current. The current month stays the default.
- **Order:** time, rating, kind, device; *Clear filters* is always shown and disabled on the
  defaults.
- **From 900 px:** the panel starts open; *Filters* opens and closes the panel in place with the
  disclosure motion of `docs/dev/ux/disclosure-and-time-jump.md` §1; the toolbar does not move and
  the grid keeps its first photo.
  The panel has its final height before the counts arrive: the year row, *Kind* and *Device* are one
  line each that scrolls sideways, and *Device* keeps its place while counting. While counting
  again a *Kind* or *Device* chip keeps the space of its last number, so a scrolled line stays
  where it is.
- **Below 900 px:** *Filters* opens a bottom sheet and a summary row sits over the grid
  (`docs/dev/ux/disclosure-and-time-jump.md` §2). The sheet starts closed; *Done*, `Esc`, a swipe
  down on its handle or scrolling the grid by 24 px closes it. A tap on the grid does not close
  it: the sheet is not modal, so the tap reaches the photo.
- **Reload:** the chosen time, year or month comes back as the other filters do (IMMICH-002.32);
  a stored year outside the counted thirty falls back to the default.

## Acceptance criteria

### IMMICH-007.1 – A year and a month far back

- **Given** uploads from 2011 to December 2026 and the default filters
- **When** the user opens the filter, chooses *2014* and then *Jul*
- **Then** the listing starts over with July 2014's uploads only, the month row shows *Jan* to
  *Dec* of 2014 with their counts, and the device and kind chosen before still apply

### IMMICH-007.2 – Fixed places

- **Given** the time *All phone uploads*
- **When** the user chooses a year, then a month
- **Then** no chip of the year row, the month row or a later group moves; the month row was there,
  disabled, before the year was chosen

### IMMICH-007.3 – Years at the edges

- **Given** no uploads in 2015 and a stored choice *March 2015*
- **When** the counts arrive
- **Then** *2015* shows with 0 and *Mar* is chosen with 0; without the stored choice *2015* does not
  show; *2026* shows while it is the current year, counted 0 or not

### IMMICH-007.4 – Disclosure from 900 px

- **Given** a screen 900 px wide or more, the grid scrolled to a photo in its fourth row
- **When** the user closes and opens the panel with *Filters*
- **Then** the panel's height animates, the toolbar and *Filters* do not move, and the same photo is
  the first in the grid afterwards; under reduced motion the panel shows and hides at once

### IMMICH-007.5 – Bottom sheet below 900 px

- **Given** a screen below 900 px wide
- **When** the Immich source opens
- **Then** the sheet is closed and the summary row names the time and the count; *Filters* or the
  summary row opens the sheet, at most 55 % of the screen high, and *Done*, `Esc`, a swipe down and
  scrolling the grid by 24 px each close it, the focus back on *Filters*

### IMMICH-007.6 – The summary row on scrolling

- **Given** the sheet closed, below 900 px
- **When** the user scrolls the grid down 24 px, then up 24 px
- **Then** the summary row slides away and comes back; no photo moves when it does

### IMMICH-007.7 – The counts move nothing

- **Given** a screen 900 px wide or more, an opened library or album whose photos arrive before
  its counts
- **When** the counts arrive, with any number of years and devices
- **Then** the photos stay where they were, and a ticked device or kind is scrolled into
  view; ticking a kind in the scrolled line slides no chip of that line, neither while the numbers
  are counted again nor when they bring another device, unless the first numbers push the ticked
  chip out of view; after an untick another device brings the first kind still ticked into view

## Out of scope

- The time rail (mockup option C): it needs a listing that starts at a date; a later step if the
  owner wants it (`TODO.md`).
- The folder grid's filter panel: it may take the disclosure pattern in its own task.

## History

| Date | Change |
|---|---|
| 2026-12-12 | Draft from the owner report on the Immich filters (task 361) |
| 2026-12-12 | Accepted with A + B1 + P1 (owner); a tap on the grid does not close the sheet |
| 2026-12-28 | The concept document is folded in: from 900 px the panel starts open. |
| 2026-12-29 | .7: the panel's height no longer depends on the counts, which pushed the grid down after it was shown |
| 2026-12-29 | .7: the chips keep the space of their numbers while counting again; the five kinds overflow the line at 1280 px |

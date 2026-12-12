# Disclosure, filter sheet and time jump (proposal)

Status: binding, approved by the owner on 2026-12-12 (IMMICH-007). Origin: the
Immich filters concept ([`../plans/immich-filters-concept.md`](../plans/immich-filters-concept.md)),
mockup [`../mockup/immich-filters.html`](../mockup/immich-filters.html).

## 1. Disclosure: a panel that opens and closes in place

For a panel that a toolbar button opens above a scrolling list (the filter panels of the folder
grid and the Immich source).

- **Motion.** The panel's height animates from 0 to its own height: 220 ms on opening with
  `cubic-bezier(.2, 0, 0, 1)` (decelerate), 180 ms on closing with `cubic-bezier(.3, 0, 1, 1)`
  (accelerate). Its content fades with the height. Built with a grid row from `0fr` to `1fr`, so
  no height is measured in script.
- **Reduced motion.** Under `prefers-reduced-motion: reduce` the panel opens and closes at once.
- **What must not move.** The toolbar and its button: the button stays under the pointer, so a
  second press closes again. Nothing above the panel moves.
- **What moves.** The panel and the list's top edge only. The list keeps its scroll position: the
  photo that was first in it stays first and slides with the edge; no row jumps.
- **Focus.** Opening leaves the focus on the button; `Tab` enters the panel next. A closed panel
  holds no focusable control. The button carries `aria-expanded` and `aria-controls`.
- **No shift inside.** A control the user may hit next keeps its place: groups that appear on a
  choice reserve their room (disabled until they apply), *Clear filters* is disabled rather than
  hidden, counts use tabular figures.

## 2. Filter sheet below 900 px

- **Sheet.** Below 900 px of screen width, *Filters* opens a bottom sheet over the grid: full
  width, at most 55 % of the screen, rounded top, a grab handle, the title with the matching count
  and *Done*. It slides up with the motion of §1 (none under reduced motion). It is not modal: the
  grid above stays visible and shows each choice at once.
- **Closing.** *Done*, `Esc`, swiping the handle down, or scrolling the grid by 24 px closes it;
  the focus returns to *Filters*. A tap on the grid reaches the photo: the sheet is not modal.
- **Summary row.** A 44 px row over the top of the grid names the time and the other active
  filters (*Jul 2014 · Pixel 2 · ≥ 3★*, cut with an ellipsis) and the matching count; a tap opens
  the sheet. It slides away on scrolling down 24 px and comes back on scrolling up 24 px (the rule
  of APP-006); it lies over the grid, so hiding it moves no photo.
- **Start.** The sheet starts closed; the photos are the screen.

## 3. Time jump: years and months

- **Year row.** *Last 7 days*, each year with uploads, newest first, with its count, and *All*.
  One line that scrolls sideways on a narrow screen (the chosen year scrolled into view); the
  arrow keys, `Home` and `End` move between the chips.
- **Month row.** Under the year row: *All of 2014* and *Jan* to *Dec* of the chosen year in fixed
  places, each with its count; a month without uploads is disabled. Before a year is chosen the
  row is there, disabled, and says *Pick a year*.
- **A jump keeps the other filters**: rating, device, kind and the flag filter stay; the listing
  starts over at the newest photo of the chosen period.
- **Three taps** from anywhere: *Filters*, the year, the month.

# Immich filters: jump in time, smooth disclosure, phone sheet

- Status: proposal, awaiting the owner's approval (task 361, owner report 2026-12-12)
- Mockup: [`docs/dev/mockup/immich-filters.html`](../mockup/immich-filters.html)
- Patterns: [`docs/dev/ux/disclosure-and-time-jump.md`](../ux/disclosure-and-time-jump.md)
- Spec: [IMMICH-007](../specs/immich/IMMICH-007-time-jump-and-filter-panel.md) (draft)

Nothing here is built. Step 2 (the build) is queued as separate tasks once the owner approves.

## The owner's report

1. With the current filters it is hard to jump to old photos, a year or a month far back.
2. Opening the filter does not feel smooth; maybe an accordion.
3. On a phone an open filter leaves a tiny strip of photos, and it stays fixed in place.

## Measured today

A real render: Nextcloud in Docker with the built app, the Immich stub's *Family* connection
(3,660 uploads in November 2026), Chromium through Playwright, motion allowed. The stub holds one
month, so the time group shows only three chips; a real library with twelve counted months and
more camera models makes the bar taller still (the mockup's 16-year library: 96 % on a phone).

| Screen | Open filter bar | Left for photos | Bar after scrolling the grid | Open/close |
|---|---|---|---|---|
| Phone 390 × 844 | 501 px, **59 %** | 244 px, **29 %** | stays at 94 px | grid top 601 → 86 in one frame |
| Tablet 768 × 1024 | 256 px, 25 % | 668 px, 65 % | stays at 94 px | grid top 356 → 86 in one frame |
| Desktop 1440 × 900 | 132 px, 15 % | 660 px, 74 % | stays at 94 px | grid top 232 → 86 in one frame |

- **Time.** The time group offers *Last 7 days*, the twelve months back from the current one and
  *All phone uploads* (IMMICH-002.26). A month before that is reached only through *All* and
  scrolling: from December 2026 to July 2014 in the mockup's library that is 15,262 photos.
- **Disclosure.** *Filters* adds or removes the bar (`v-if`): no motion, the grid's top edge jumps
  by the bar's height in one frame. The grid keeps its `scrollTop`, so the same photo stays first,
  but it jumps by 146 px on the desktop.
- **Phone.** The bar opens with the screen, sits above the grid's scroll area and never leaves:
  59 % of the screen, the photos in the lower 29 %.

Screenshots: [phone](../ux/immich-filters-before-phone.png),
[tablet](../ux/immich-filters-before-tablet.png), [desktop](../ux/immich-filters-before-desktop.png).

## UX sources checked

| Source | Disclosure or expand pattern | Time navigation |
|---|---|---|
| `docs/dev/mockup/index.html`, `phone-layout.html`, `immich/` | none for a panel; the folder tree expands without motion | none |
| `docs/dev/ux-review.md`, `ux-review-2026-11.md` | dialogs and the loupe's info panel are bottom sheets at ≤ 520 px (M10, H4); reduced motion turns off every transition | none |
| APP-001.6, `ModalPanel` | bottom sheet on a phone, modal | – |
| APP-006 | the grid's top bar slides away on scrolling down 24 px, back on 24 px up | – |
| `docs/dev/ux/feedback-concept.md` | reduced motion for progress | – |

No disclosure motion and no time navigation exist; both are proposed as patterns in
[`disclosure-and-time-jump.md`](../ux/disclosure-and-time-jump.md).

## Options

### a) Jumping in time

| Option | What | Cost |
|---|---|---|
| **A Years + months** | The time group gets a year row (*Last 7 days*, each year with uploads and its count, *All*) and a month row of the chosen year (*All of 2014*, *Jan* to *Dec* in fixed places, a month without uploads disabled). | Client and counts only: a year and a month are time ranges the listing already takes (ADR 0044). |
| C Time rail | A scrubber on the grid's right edge while the time spans several months: drag, or `↑`/`↓` by month, `PgUp`/`PgDn` by year, `Home`/`End` for newest and oldest, with a bubble naming the month. | A listing that starts at a date (`from` takes an asset today, IMMICH-002.34): an API change and an ADR; the grid must jump into unloaded pages. |
| A + C | Both. | Both. |

### b) Smooth disclosure (from 900 px)

| Option | What |
|---|---|
| **B1 Accordion** | The panel's height animates (220 ms open, 180 ms close), the grid's top edge follows, the same photo stays first in the grid, the toolbar never moves. |
| B2 Overlay | The panel drops over the top of the grid with a shadow; nothing reflows, but it covers photos and closes on a tap on the grid or `Esc`. |

### c) The small screen (below 900 px)

| Option | What |
|---|---|
| **P1 Bottom sheet** | *Filters* opens a sheet over the grid (at most 55 % of the screen), the grid stays visible and follows every choice; *Done*, a swipe down, a tap on the grid or scrolling it closes the sheet. A 44 px summary row (the time, the other active filters, the count) sits over the grid, hides while scrolling down and opens the sheet. |
| P2 Scrolls away | The panel is the head of the grid's scroll area; once scrolled past it folds and the summary row stays. |

## Recommendation: A + B1 + P1

| Measure (mockup) | Today | Proposed |
|---|---|---|
| Phone, photos on screen with the filter closed | 29 % (the bar opens with the screen) | 82 % (sheet closed, summary row) |
| Phone, photos with the filter open | 0 – 29 % | 30 % over the sheet, closes on scroll |
| Tablet portrait, photos with the filter open | 46 % | 33 % over the sheet; 85 % closed |
| Desktop, open panel | 38 % | 36 % |
| Taps from December 2026 to July 2014 | *All*, then scroll past 15,262 photos | 3: *Filters*, *2014*, *Jul* |
| Toolbar movement on open and close | 0 px | 0 px |
| Top photo after open and close | the same, jumps 146 px in one frame | the same, slides with the panel |

Why: A answers the report in three taps without an API change and gives the cull a bounded scope
with a count. B1 is the accordion the owner asked for. P1 follows the bottom sheets the app
already uses on a phone (APP-001.6) and APP-006's scroll rule, and gives the photos the screen.
The time rail (C) stays in the mockup as a later step if browsing through *All* is still wanted.

Further choices (recorded under *Decisions* in the pull request):

- **Time first.** The time group leads the panel; rating, kind and device follow (today rating
  leads, IMMICH-002.30).
- **Nothing shifts.** The month row has twelve fixed places and is there before a year is chosen;
  *Clear filters* is always there and disabled on the defaults (today it appears, IMMICH-002.31).
- **Counts.** The counts request takes *Last 7 days*, thirty years back, the chosen year's twelve
  months and *All*: 44 periods, under the limit of 50; a year counted 0 is hidden unless chosen
  or current.
- **Kept state.** The filters survive a reload as today (IMMICH-002.32). The sheet starts closed;
  the desktop panel starts open as today.
- **Breakpoint.** The sheet applies below 900 px of screen width, so a tablet in portrait gets it
  too: at 768 px the push panel took half the screen in the mockup.

## Open for the owner

- Approve A + B1 + P1, or pick other options in the mockup.
- Whether the time rail (C) is wanted later.

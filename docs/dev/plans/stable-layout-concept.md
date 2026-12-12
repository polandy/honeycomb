<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# A stable layout under the finger (concept)

Status: **proposal, awaiting owner approval** (honeycomb-354, 2026-12-13). Nothing is built.
Interactive mockup: [`docs/dev/mockup/reject-rest-stable/index.html`](../mockup/reject-rest-stable/index.html),
open it in a browser: phone, tablet and desktop width, today's behaviour and three solutions
switchable, and a meter that lists every control's shift in px after you tap *Reject the rest*.

Owner request, 2026-12-12: *Pick this, reject the rest* (now *Reject the rest*, honeycomb-348)
"pushes everything above it upward. On touch screens the user then easily misses buttons and taps
the wrong target."

## What moves, measured

Playwright against the built app (Chromium, no touch emulation needed: it reads boxes, not events),
loupe on IMG_0002 of a series of three (0001, 0002, 0003 within 2 s) plus IMG_0004, five minutes
later, bar `rejectNext`, tap *Reject the rest*, boxes read after the toast. Positions in CSS px.

| Control | Phone 390 | Tablet 820 | Desktop 1440 |
|---|---|---|---|
| *Reject the rest* (the tapped button) | stays at its box, **then vanishes** | same | same |
| *Pick this, reject the rest*, series chip, series group mark | vanish | vanish | vanish |
| Header buttons, title (y) | 7 → 4 (−3) | 7 → 4 (−3) | 7 → 4 (−3) |
| Photo stage (y) | 183 → 180 (−3) | 231 → 228 (−3) | 76 → 70 (−6, also 6 px wider) |
| *Previous photo* (y) | 296 → 293 | 487 → 484 | 435 → 432 |
| Filmstrip thumbnail of the photo acted on (IMG_0002) (x) | 100 → 0 (−100) | 100 → 0 | 100 → 0 |
| Filmstrip, the photo the loupe lands on (IMG_0004) (x) | 212 → 56 (−156) | 212 → 56 | 212 → 56 |
| Rating row (stars, *Pick*, y) | unchanged | unchanged | unchanged |
| Grid cells after closing the loupe | unchanged (rejected cells stay, marked) | unchanged | unchanged |

Measured the loupe path only (the series compare and the viewer end in the same landing). The
rating row itself is already held (#799), which is why the rejected photos' own filmstrip is
where the finger-visible movement is.

### Causes

1. **Rejected members leave the strip** (LOUPE-001.22) in the same frame as the decision, so every
   thumbnail to their right slides 56 px per removed photo to the left. The next photo and the
   neighbour the user may tap next move the most (−156 px).
2. **The loupe lands on another photo** (LOUPE-002.33), so the title, the stage and the *Previous
   photo* and *Next photo* edges are re-laid out for a different image.
3. **The series chip leaves the header**, which makes the header 3 px shorter: everything under it
   moves up by that much. This is the "pushes everything above it upward".
4. **The tapped control itself and *Pick this, reject the rest* disappear** (the series is
   decided), so a second tap, a double tap or a miss-tap lands on nothing or on a neighbour.

No scroll anchoring is involved: the loupe is not a scrolling page, and the grid behind it does
not move. The shift is layout change in the same frame as the tap, with nothing to hold the old
boxes.

## The rule

> **An action never moves a control the user can hit next. The layout under the finger stays
> stable until the user leaves the place the action was taken in.** What the action removes is
> marked (dimmed, crossed out), not taken out; the space closes up on the user's next navigation.

It is written into [`feedback-concept.md`](../ux/feedback-concept.md) as rule 14, because the
feedback concept already says what an action's end looks like. Specs follow with the build.

## Solutions

All three keep the rating row as it is (held since #799) and the toast at the top (it overlays,
it does not push).

### A. Hold in place (recommended)

The loupe still lands after the series, so culling speed is as today. But:

- The rejected photos **stay in the filmstrip** until the user navigates, dimmed and crossed out
  (the same mark the grid already gives a rejected cell). The strip does not slide.
- The header keeps its height: the chip's slot stays, empty.
- *Pick this, reject the rest* and *Reject the rest* stay where they are, grey (as the slot already
  holds its box), so a second tap hits a disabled button, not a neighbour.
- When the user goes to another photo (next, previous, a thumbnail, a key) the strip closes up,
  with the existing reduced-motion-aware transition; the finger is then on the navigation control,
  which does not move.

Costs: a state "held after rejecting" in the loupe (one flag, dropped on navigation); the LOUPE-001.22
rule gets an exception for the series just decided. No extra tap.

### B. Stay on the photo

The loupe does not land. *Reject the rest* turns, in its own box, into *Next: IMG_0005*; a second
tap goes on. Strip as in A. Nothing at all moves between the two taps.

Costs: one more tap for every series, which the owner chose against in decision 1 of
[series in the loupe](loupe-series-concept.md); a landing that needs a tap is slower than the
hand keeps up with in a burst-heavy shoot.

### C. Anchor the strip

Keep the collapse but shift the strip back by the removed width, so the thumbnail the finger
acted on stays at its x. Header and stage still change.

Costs: only fixes the thumbnail under the finger, moves its neighbours the other way (IMG_0001
+56 px), keeps the 3 px header jump, and a compensating transform is the kind of fix that breaks on
the next layout change. Rejected as the main fix; fine as a detail inside A where the strip does
close up.

## Recommendation

**A.** It is the only one that keeps culling at one tap per series and still leaves nothing under
or beside the finger in motion. B is the fallback if the owner finds the landing itself
disorienting on touch, and the mockup lets them try both.

## Decisions (self)

- Recommend A over B and C: no extra tap (series-in-loupe decision 1 stays), no moving neighbours.
- The rule goes into `feedback-concept.md` (rule 14) and not into a new doc: the owner's
  complaint is about an action's end state, which that concept binds.
- The mockup lives under `docs/dev/mockup/` (existing folder, singular), not `mockups/` as the
  task text said.
- Measured by a throwaway Playwright run (not committed: the step-2 e2e test is the lasting
  proof). The series compare and the viewer are not measured: they land the loupe the same way.
- Open for step 2, to decide with the owner's approval: whether the hold also applies to *Pick
  this, reject the rest* (same landing, same shift; recommend yes) and to the keyboard
  `Shift+K` path (yes, it is the same code).

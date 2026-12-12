<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Reject-first culling (concept)

Status: **approved by the owner on 2026-12-12**: option A and the four open points as
recommended (see *Owner decisions*). The behaviour is written into the specs as gaps and is
built by the items *Reject-first R1* to *R7* in `TODO.md`; nothing is built yet. Interactive
mockup: [`docs/dev/mockup/reject-first.html`](../mockup/reject-first.html), open it in a browser
and play a 12-photo session with each option at phone, tablet and desktop width, by touch,
mouse and keyboard. Its meter counts the actions and the pointer travel of the session you play.

## Summary

After about 3000 culled photos the owner's flow is: **reject is the work, moving on is the
decision for a photo that stays, pick is rare** and only builds a special selection. The loupe
weighs *Pick*, *Unflag* and *Reject* equally and gives the most frequent step, moving on, no
control and no meaning. The approved design, option A:

1. **Two fixed primary controls, *Reject* and *Next*,** side by side where the thumb rests, with
   *Undo* in a third fixed slot. Reject goes on to the next photo, so the thumb never moves
   between two decisions.
2. ***Pick* becomes a small toggle** in the rating row, with `P` and the swipe up unchanged.
3. **One-hand keys:** `X` reject, `Space` next, `Ctrl+Z` undo, all under the left hand.
4. **No stored "viewed" state.** A photo that was passed stays *unflagged*, in honeycomb and in
   digiKam. The position in the folder is the progress, and *Mark done* is the statement that
   the unflagged photos are decided (the same rule the queued task "viewed + folder done counts
   as decided" brings, and the rule *series done* already follows).
5. **Numbers that fit the flow:** the header shows the position and "n rejected · n picked";
   the end card and *Cull finished* show rejected, unflagged and picked as one bar, and the
   *keep rate* compares what stays with what was decided.

## The flow today, and what a reject-heavy session costs

Facts from the merged specs; a model session of 100 photos with 60 rejected, 38 left alone and
2 picked.

| | Phone, portrait | Tablet, landscape | Desktop, keyboard |
|---|---|---|---|
| Reject | *Reject*, right third of the flag row (LOUPE-002.11), or swipe down (LOUPE-002.4) | *Reject* at the right edge, or swipe down | `X` |
| Move on | no control: tap the right 30 % of the photo or swipe left (LOUPE-001.4, .6) | the same | `→` |
| Pick | *Pick*, left third of the row | *Pick* at the left edge | `P` |
| Undo | *Undo* in the toast at the top, about 5 s, the latest step only (LOUPE-002.8, .9) | the same | `Ctrl+Z`, 50 steps (KEYS-001.10) |
| Actions for 100 photos | 100 | 100 | 100 |
| What the hands do | the thumb changes between the row and the photo at every change between a reject and a stay: about 48 times (2 · 0.6 · 0.4 · 100) | the right thumb does both; the left thumb rests on *Pick*, used twice | two hands (`X` left, `→` right) or one hand crossing the keyboard about 48 times |

The step count is already one per photo. The cost lies elsewhere:

- **Weight (visual hierarchy, Fitts).** Two of three equal buttons, *Pick* and *Unflag*, serve
  about 2 % of the actions and hold two thirds of the row; on a tablet *Pick* holds the left
  thumb. Moving on, 38 % of the actions, has no visible control (recognition over recall).
- **Travel.** *Reject* and the tap zone for the next photo lie apart, so a mixed sequence means a
  reposition at every change. The mockup's scripted 12-photo session (7 rejected, 4 left alone,
  1 picked, one pointer) measures 1,957 px today against 1,257 px with option A on the phone, and
  2,909 px against 2,393 px with a mouse on the desktop. On the tablet there is no gain in
  travel: both lie near 2,200 px, most of it the single pointer crossing the screen for the one
  pick, and without the pick 685 px today against 752 px, since today's tap zone already lies
  beside *Reject*. There option A buys a visible *Next* and a left thumb that corrects.
- **Undo is far and brief.** The toast sits at the top of a phone, the thumb at the bottom, and
  it is gone after a few seconds (user control and freedom).
- **The books never close.** A photo that was looked at and left alone is *undecided*. The
  model session ends at "62 of 100 decided": *Mark done* stays quiet, "All photos decided" and
  *Cull finished* never come (STATS-001.19), *Review rejects* is not offered, the folder is never
  *complete*, and the *keep rate* (STATS-001.60) reads 3 % for a session that kept 40 %
  (match between system and the real world).

## Options

All three keep the flags and their storage as they are: *Rejected* is `digiKam:PickLabel` 1,
*Picked* is 3, a passed photo is unflagged (0 or absent), see
[`06-xmp-interop.md`](../06-xmp-interop.md). All three keep auto-advance after a flag, the tap
thirds, the sideways swipe and every existing key.

### A · Reject + Next (approved)

- **Portrait and fine pointer:** one bar under the rating row, a fixed grid *Undo* (56 px) ·
  *Reject* · *Next*. On a desktop the bar is centred and its buttons show their keys.
- **Landscape touch:** *Reject* above *Next* at the right edge at thumb height; *Undo* and the
  small *Pick* at the left edge. The right thumb does the work, the left one corrects.
- ***Pick*:** a 44 px toggle at the right end of the rating row, pressed when the photo is picked.
- ***Unflag*:** no button. Pressing the flag a photo has unflags it (the glossary's toggle rule),
  `U` stays.
- **Keys:** `X` reject, `Space` and `→` next, `Shift+Space` and `←` previous, `P` pick, `Ctrl+Z`
  undo. `Space` leaves fit / 100 %, which keeps `Z`.

Why: the two frequent actions become two adjacent, large, stationary targets (Fitts; no layout
shift), the rare one stays one tap away, and the one new visible control, *Next*, names what
the user already does. Cost: *Reject* sits next to the most frequent target, so slips will
happen; a reject changes a flag only and *Undo* is in the same bar, so a slip costs one tap.

### B · Swipe only

No flag buttons: swipe down rejects, swipe left moves on, swipe up picks; only *Undo* keeps a
fixed slot. The largest photo and the least travel (960 px in the scripted session).

Dropped as the default: the gestures are invisible (recognition over recall; the owner already
missed the series feature for that reason), a vertical swipe competes with the info sheet, zoom
panning and the system gestures, a mouse has no good equivalent, and a gesture-only action
needs a single-pointer alternative anyway (WCAG 2.5.1). Its gestures already exist and stay as
accelerators in A, and *Flag buttons* (`B`) still hides the bar for those who want B.

### C · Two passes

A pass switch *Reject* | *Pick* in the header. The single big button follows the pass; the pick
pass hides rejected photos. It matches the two-pass habit of many photographers.

Dropped: the same place means two things (mode error), a pick seen during the reject pass costs
a switch or waits for a second run (18 actions instead of 12 in the scripted session), and it
adds a concept for an action used on 2 % of the photos. A already allows a second run: the
default flag filter shows what stayed, and `P` picks.

## What option A means in each state

| State | Behaviour |
|---|---|
| A photo is rejected | The flag is set, the loupe shows the next photo of the view, the status line says "Rejected IMG_0412", *Undo* is live. Nothing moves. |
| *Next* | The next photo of the view, whatever its flag. Nothing is written. |
| *Undo* | Takes back the latest step of the undo history and shows that photo again; press it again for the step before (the 50 steps of `Ctrl+Z`). With nothing to undo it is disabled in place. |
| Back on a rejected photo | It shows dimmed with *Rejected*; *Reject* unflags it. As today it leaves the view once the loupe is closed. |
| Last photo | *Next*, or a reject, opens the end card over the photo: the bar of rejected, unflagged and picked, *Mark done and open next ›*, *Back to the last photo*. *Reject* and *Next* are disabled, *Undo* stays live. The card's primary button is in the card, not in the slot of *Next*, so a fast thumb cannot mark the folder done by rhythm. |
| Folder marked done | *Cull finished* with the same bar, "n of m photos stay", the reject rate and *Review n rejects*. |
| Empty view | "No photos in this folder", the bar stays, disabled. |
| The save fails | The photo keeps its old flag, the loupe does not go on, the status line says "Not saved: IMG_0412" with *Try again* (`SaveState`, feedback concept rule 13). |
| The preview is still loading | *Next* works. *Reject* acts only on a photo that has painted at least its first tier, and a held `X` does not repeat (KEYS-001 already drops repeats), so nothing is rejected unseen. |
| Series | The series chip and *Pick this, reject the rest* keep their place in the rating row; the row reserves that slot for every photo, so the bar never moves. |
| Read-only folder | *Reject* and *Pick* are disabled in place, *Next* works. |
| Screen reader, keyboard | Real buttons in the order *Undo*, *Reject*, *Next*; the status line is a polite live region; *Pick* carries `aria-pressed`. Every target is at least 44 px. Flags are never colour alone: icon and word. |
| Left hand | A setting mirrors the bar and the edges. |

The confirmation moves from a toast per reject to the status line and the fixed *Undo*: at 60
rejects per 100 photos a toast per step is noise, and its *Undo* was the far one. A flag is F0
in the feedback concept ("the result itself is the feedback"), so this needs no ADR under
rule 12; the toast convention of the glossary changes for the loupe.

## "Viewed but not rejected"

Dropped alternatives:

- **Store "viewed" per photo.** A new table and a state digiKam cannot read; it would also
  have to answer what a preview in the grid or a fast flick counts as.
- **Write a flag for every passed photo** (*Picked*, or digiKam's pending 2). It destroys the
  meaning of the rare pick and writes thousands of sidecars for a non-decision.

Recommended: nothing is stored per photo. The resume position (DECISIONS-002) is the progress,
and **the unflagged photos of a done folder count as decided**, exactly as the unflagged photos
of a done series do (SERIES-005.14). *Reopen* makes them undecided again. This is the queued
task's rule; the concept adds only that the loupe leads to *Mark done* at the end of every pass.

## Statistics

- **Header:** "37 of 120" and "22 rejected · 1 picked" replace "x of y decided" in the loupe.
- **End card and *Cull finished*:** one bar *Rejected* | *Unflagged* | *Picked* with the counts,
  and "n of m photos stay".
- ***keep rate*:** the photos that are not rejected among the decided ones, where decided
  includes the unflagged photos of done folders and done series. A *reject rate* is its
  complement and is the number the hero shows. Picks get their own count, not a rate.
- **`pictures_decided`** grows by a folder's unflagged photos when it is marked done and shrinks
  on *Reopen* (the queued task); picked and rejected counters stay as they are.

## What changes for the queued UI tasks

The tasks are named as the orchestrator queued them; where the repository does not describe
one, the assumption is stated.

| Queued task | Verdict | With option A |
|---|---|---|
| Next-folder dialog at the end | **Change** | No dialog. It is the end card (BROWSE-003, Browse B3 in `TODO.md`) with the bar of the three counts; its primary action stays inside the card, away from the slot of *Next*, and it also shows for a folder set. |
| "Reject the rest" | **Keep, widen** | Assumed: rejecting the other photos of a series. Under reject-first it must not need a pick: "Reject the rest" leaves the shown photo unflagged; *Pick this, reject the rest* stays for selections. One undo step. |
| No layout shift on "reject the rest" | **Keep, generalised** | The rating row reserves the series slot on every photo; the same rule as the fixed *Undo*. One task can cover both. |
| Background delete (D2, ADR 0093) | **Keep** | Unchanged. The end of a pass now offers *Review n rejects*, so it is reached more often. |
| Rotate | **Keep** | Assumed: rotating a photo. It goes into the rating row or the More menu, never into the bar. If it means turning the device: the bar becomes the two edge stacks, *Reject* and *Next* stay under the right thumb. |
| Loupe context header | **Change** | The header carries the position and "n rejected · n picked" on its one row; it is the loupe's only progress display. |
| "Viewed + folder done counts as decided" | **Keep, first** | The base of this concept; nothing here works honestly without it. |

## Glossary and spec changes (made with the approval)

- Glossary: *Next* as a UI word, *reject rate*, *keep rate* and *undecided* redefined, the rule
  *Reject first* beside the *Order* rule, and the toast rule's exception for the loupe.
- LOUPE-002.21 to .33: the bar, the edges, *Pick* in the rating row, *Next*, *Undo*, the status
  line, no moving control, the loading, not-saved, last-photo and empty states, mirrored
  controls, *Reject the rest*.
- LOUPE-001.40 (title row), KEYS-001.20 (`Space`, `Shift+Space`), BROWSE-003.18 and .19 (end
  card), STATS-001.96 to .99 (bar, keep rate, reject rate, done folders), FOLDERS-006.19
  (unflagged photos of a done folder are decided), SETTINGS-001.40 and .41 (*Flag buttons*,
  *Mirror the loupe controls*).

Every one is a gap until its slice is merged.

## Implementation slices

Each is an item in `TODO.md`; the order is R1, then R2, the rest after their dependencies.

| Slice | Model | Why |
|---|---|---|
| R1 Done folders count unflagged photos as decided | opus | Touches counters, summaries and statistics on three database engines. |
| R2 Loupe bar *Undo* · *Reject* · *Next*, *Pick* toggle, status line, states, *Flag buttons* | opus | Core interaction, many states, e2e on three layouts. |
| R3 Edge controls for landscape touch and the mirror setting (after R2) | sonnet | Layout only, on top of the bar. |
| R4 `Space` and `Shift+Space`, key map and user docs | sonnet | A small, well specified key change. |
| R5 Title row position and counts | sonnet | Presentation of values the loupe already has. |
| R6 End card and *Cull finished* bar, keep and reject rate (after R1 and Browse B3) | opus | Redefines a statistic and builds on the end card. |
| R7 *Reject the rest* without a pick, reserved series slot (after R2) | sonnet | One action on the existing series step. |

## Proposal: where the folder stands (pending owner approval)

[`end-card-summary-concept.md`](end-card-summary-concept.md) (honeycomb-357, with the mockup
[`end-card-summary.html`](../mockup/end-card-summary.html)) proposes what the end card shows
beyond the bar: "n of m stay" with the reject rate, one attention line (changes not saved,
photos not shown yet, series not done) and *Details*, in a fixed-height region above equal-width
buttons. Not part of R6 until the owner approves it.

## Owner decisions

2026-12-12, all as recommended:

1. **Option A**, *Reject + Next*. B and C are not built; B's gestures stay as they are.
2. **`Space` is *Next***, `Shift+Space` goes back; fit and 100 % stay on `Z`.
3. **The fixed *Undo* and the status line** replace the toast per flag in the loupe.
4. **The *keep rate* is redefined** as what stays among the decided, and the *reject rate* is
   shown.

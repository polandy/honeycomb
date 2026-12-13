<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Where the folder stands, on the end card (concept)

Status: **approved 2026-12-13** by the owner with the round-2 mockup (proposal honeycomb-357,
2026-12-12; built in honeycomb-388 as BROWSE-003.20 to .26). Interactive mockup:
[`docs/dev/mockup/end-card-summary.html`](../mockup/end-card-summary.html), open it in a
browser; it plays eight folders at phone, tablet and desktop width, today's card and three
layouts, light and dark. A meter under the controls shows where the primary button sits, whether
it moved since the last view, whether the secondary buttons have equal widths and whether the
card fits the screen. `?l=a&f=long&w=phone` opens a given state.

It builds on the approved [reject-first concept](reject-first-concept.md): the end-of-folder
dialog becomes the **end card** with the bar of rejected, unflagged and picked (BROWSE-003.18,
slice R6) and an unflagged photo of a done folder counts as decided (R1). This concept fills that
card with the figures that tell the user whether *Mark done* is honest, without slowing the
*Mark done and open next* rhythm.

## Today

The owner's screenshots (prod) and the *Today* layout of the mockup: "End of ⟨folder⟩. 0 of 20
decided." over *Mark done and open next ›* (primary, `Alt+Shift+↓`), *Mark done*, *Previous
folder: ⟨name⟩ ‹*, *Next folder: ⟨name⟩ ›* and *Back to the grid*.

- "0 of 20 decided" is the only figure, and under reject-first it is misleading: a folder walked
  through without a reject reads 0 decided although every photo was seen.
- The buttons wrap by their text, so their widths differ (the meter reads "98 / 207 / 207 /
  133"), and a long next-folder name is cut to "2026-0…", which no longer says which folder opens.
- Nothing says whether the user really saw every photo (`Alt+↑` opens the previous folder at its
  *last* photo, so one more step shows the end card of a folder never looked at), whether a flag
  failed to save, or whether a series is still open.

## The metrics

What the loupe holds at the end of a folder (`src/cull/cull-flow.ts`, the listing entries of
`src/logic/listing.ts`): every photo with its flag, size, capture time and RAW and JPEG halves;
the folder rows with `done`; the stored series; the client delete queue. Every metric below is
one pass over at most the folder's photos, already in memory. No metric needs a server call or a
file scan, and none may block the card.

| Metric | Source | Cost | Helps decide "done"? | Place |
|---|---|---|---|---|
| Photos total | `cull.progress.total` (already on the card) | free | context for every other figure | bar |
| Rejected, unflagged, picked | `flagCounts()` (`picture-filter.ts`) | O(n), in memory | **yes**: the result of the pass at a glance; pick stays visible at 0 | bar (R6) |
| *n of m stay*, reject rate | from the three counts | free | yes, a sanity check ("only 3 % rejected?") | under the bar |
| Not shown yet | **new**: the photos the loupe showed since the folder opened, kept in memory, never stored | O(1) per step | **yes, the strongest**: marking a folder done with unseen photos makes them "decided" unseen | attention line |
| Changes not saved | `SaveState` (feedback concept rule 13) | free | **yes**: a failed flag would be lost silently once the folder counts as done | attention line, first |
| Series not done | stored series status (`stored-series.ts`, `inDoneSeries`) | O(series); the count waits for the visual hashes | yes, when the user culls series by series | attention line; *Details* |
| Decided / undecided | `cull.progress.decided` | free | no on this card: at the end of a pass undecided = unflagged, and *Mark done* decides them (R1) | not shown |
| RAW+JPEG pairs, RAW only, JPEG only | `Picture.raw` / `rendered`, `deleteSummary()` | O(n) | a little: a lone JPEG in a RAW folder hints at a lost RAW | *Details* |
| Folder size now | sum of `ListingEntry.size` | O(n) | no, context | *Details* |
| What the rejects free | `deleteSummary(rejected).bytes` (sidecars included) | O(rejects) | motivates *Delete rejected*, not *done* | *Details* |
| Rejects being deleted | client delete queue, filtered by folder (ADR 0093) | O(queue) | no; says a running delete is not finished | *Details*, in the size line |
| Capture date range | min and max of `captureTime` | O(n) | little: confirms it is the right folder | *Details* |

The folder summary table on the server (`honeycomb_folder_summary`) holds size and date range
too, but only after a scan and only below a library root; the loupe's own photos are always
there, so the card uses them.

### Recommended set

- **Always on the card:** the bar with *n rejected*, *n unflagged*, *n picked*; *n of m stay* with
  the reject rate; and **one attention line**.
- **The attention line** shows the most urgent of: *n changes not saved* (with *Try again*),
  *n photos not shown yet* (with *Show*, which opens the loupe at the first of them), *n series
  not done* (with *Open the first*). A second one adds "+1", which opens *Details*. With nothing
  open it reads "✓ All n photos shown · all saved". Warnings are exact counts, never guesses: any
  number above 0 shows; many unflagged photos are no warning, because under reject-first they are
  the normal result.
- **Behind *Details*:** every warning, the file kinds (pairs, RAW only, JPEG only), the series
  (n, n done) and the capture range. The size now and after the rejects go moved to the summary
  (owner amendment 2026-12-13).

## Layouts

All three keep the same button set and order, the primary first, and a reserved summary region.

| | A · Summary card | B · Side by side | C · Strip and sheet |
|---|---|---|---|
| Shape | one column: title, summary region with *Summary* / *Details* tabs, then the buttons | from 700 px two columns: summary left, buttons right (300 px); phone as A | one row of the three counts, the attention line, the buttons; *Details* opens a sheet over the card |
| Card height (phone) | about 450 px | as A | about 370 px |
| Primary place | fixed: below the summary region, full width | fixed: top right | fixed: below the strip |
| Bar | yes | yes | numbers only, no proportion |
| Details | in place, inside the reserved height | in place | an extra layer, a second `Esc` |
| Weak point | tallest | two layouts to build and test; the primary sits away from the counts | the bar's proportion, the quickest read of a pass, is gone |

**Recommended: A.** One structure on every width, the counts directly above the decision, the
details without a new layer, and the reject-first card it extends is already one column.

### Rules of the recommended layout

- **Nothing moves.** The summary region has a fixed height (191 px since the amendment) on every folder:
  the tabs swap content inside it and scroll there if they must; the attention line is always
  reserved, a check line when nothing is open. A figure still loading (the series count waits
  for the hashes) shows a grey placeholder of its width and "checking series…"; when it lands it
  changes text, not size. The primary therefore has the same position for every folder at a
  given width (the meter's "stays").
- **Buttons:** *Mark done and open next ›* spans the card (52 px, `Alt+Shift+↓` shown on keyboard
  devices). Below it two equal columns: *Mark done* | *Back to the last photo*, then *‹ Previous
  folder* | *Next folder ›*. A folder button has two lines: the label with its key
  (`Alt+↑`, `Alt+↓`) and the folder name. On a phone every button is at least 44 px and the card
  fits the screen (BROWSE-003.15).
- **Long names:** the path above the title is one line with an ellipsis; the title takes up to two
  lines, then an ellipsis. A neighbour's name drops the words it shares with the open folder
  ("Wedding 2026 – Reception" next to "Wedding 2026 – Ceremony" reads "… Reception"), then ends
  with an ellipsis; a leading date that differs is kept. The full name is in the tooltip and in
  the accessible name.
- **Focus and keys:** the card takes focus on itself, not on the primary, so the `Space` rhythm of
  *Next* never presses *Mark done*; `Space` and the arrows do nothing on the card (BROWSE-003.2).
  `Alt+Shift+↓`, `Alt+↓`, `Alt+↑` and `Esc` keep the behaviour of honeycomb-347
  (BROWSE-003 *Keys*). The attention line is a polite live region.
- **Warnings highlight, never block:** amber for "not shown" and "series", red for "not saved".
  The primary keeps its label, place and key in every warning state.

### States

| State | Card |
|---|---|
| Not done, next folder | as above |
| Already done | the done line "✓ Done ⟨date⟩"; the primary becomes *Open next folder ›* (`Alt+↓`), *Reopen* takes the place of *Mark done* |
| End of the library | "End of the library." with the folder name under it; primary *Mark done*; *Back to the grid* takes the place of *Mark done*; no *Next folder*, its slot stays reserved |
| Folder set (BROWSE-003.19) | "End of n folders." with the bar; *Back to the last photo* and *Back to the grid* |
| The write runs | the pressed button reads *Marking…* with `aria-busy`; a second press sends nothing (F1) |
| The write fails | the card stays with the error toast (BROWSE-003.13) |

*Back to the grid* leaves the card of a single folder: the reject-first card offers *Back to the
last photo*, and closing the loupe from there is the way to the grid. Five buttons fit two equal
rows; six did not.

## Compatibility with reject-first

The bar and its three counts are R6 unchanged; this concept adds the line under it, the attention
line and *Details*. *Picked* stays in the legend at 0, so a pass without a pick reads "0 picked",
not a missing entry. "Not shown yet" is kept in memory only, so it respects "no stored viewed
state": it is the progress of this pass, and it is gone when the folder is left.

## Slices once approved

One slice after R6, model opus: the attention line with "not shown yet", "not saved" and
"series not done", *Details*, the button grid and the long-name rule in `LoupeEndCard.vue`; the
pure counts in a logic module with Vitest (`// spec:` markers on new BROWSE-003 criteria); a
real-render e2e on a phone and a desktop that measures the primary's position across two folders,
the equal widths and a long name, without waits.

## Owner decisions (2026-12-13)

1. **Layout A**, the summary card: *Summary* / *Details* tabs, the three-count bar (R6) and under
   it the attention line.
2. **The attention order as proposed:** not saved, not shown yet, then the rest.
3. **Five buttons as in the mockup:** primary *Mark done and open next*, then *Mark done*, *Back to
   the last photo* (phone: *Last photo*), *Previous folder*, *Next folder*. Keys Alt+Shift+Down,
   Alt+Down, Alt+Up and Esc as in honeycomb-347; the focus starts on the card, not on a button, so
   Space and the arrows never mark the folder done.
4. **Amendment:** the summary always shows how many RAW photos stay ("41 RAW stay of 50") and the
   folder size before and after the rejects go, sidecars included ("1.6 GB → 1.3 GB"; while a
   delete runs "deleting 64 of 180…"). A folder without RAW keeps the slot and reads "No RAW
   files" in muted text. The summary region is 191 px for every folder (it was 166 px); *Details*
   no longer repeats the size now or what the rejects free. The card is anchored at the bottom of
   the scrim, so the primary does not move when the title wraps.

Built with two narrowings, recorded for the owner's review: the "series not done" warning and the
*Series* row of *Details* wait for a later slice (the stored series status is not yet at hand in
the loupe; the attention line's slot already holds it), and "not saved" reads the save state the
header shows ("Last change not saved" after a failed write, "Saving n changes…" while writes are
open) without *Try again*, as a failed write is already taken back.

## Decisions (by recommendation)

1. Layout A over B and C.
2. "Not shown yet" is a new, in-memory set of the photos shown since the folder opened; not stored.
3. The attention line shows one warning, ordered not saved > not shown > series; the rest behind
   "+n".
4. No warning for many unflagged photos (reject-first: unflagged is the normal result).
5. *Back to the grid* leaves the single-folder card; it stays for a folder set and the library's
   end.
6. File kinds and date range only in *Details*; the size before and after moved to the summary
   (owner amendment 2026-12-13).

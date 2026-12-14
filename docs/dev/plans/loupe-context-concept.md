<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# The loupe shows where the photo comes from (concept)

Status: **approved by the owner on 2026-12-13** (option A, see *The owner's decisions*), built in
honeycomb-387 (LOUPE-001.41). Proposed in honeycomb-355, 2026-12-12. Interactive mockup:
[`docs/dev/mockup/loupe-context.html`](../mockup/loupe-context.html), open it in a browser: it
plays today's header and three options, eight entry paths, phone, tablet and desktop width,
short and long names, light and dark. A meter under the controls checks that the context line
keeps its height, that the rating row does not move and that nothing wraps.
`?opt=a&path=search&w=phone` opens a given state.

**Superseded in part on 2026-12-13:** the owner approved the compact loupe header, variant A
*Source in the title row* ([mockup](https://claude.ai/artifact/Npm8FkoNmmxwLmdpHCAz3c)). Option
A's separate 32 px line is replaced by the title-row form described under *The compact header*;
the content rules below stay.

## Problem

The loupe's title row shows the file name, the file kind and "n of m". It does not say which
folder, year, album or filter the photo comes from, nor how far the folder is done.

## What exists today, per entry path

| Entry path | Context that exists | What the title row shows today |
|---|---|---|
| Browse, a folder of the tree | folder path, folder state (open / done) | name, kind, "n of m" |
| Folders, *Cull this folder* | folder path in the hierarchy, state | same |
| Folder grid with a flag or rating filter | folder, the filter | same; "n of m" counts the filtered set, unnamed |
| A photo in a series | folder, series | same plus the series chip "⧉ 2/5" |
| Immich, time jump (IMMICH-007) | source, year, month | name, kind, "pos / total" |
| Immich album | source, album | same |
| Search results | query, the photo's folder | subtitle with the folder (SEARCH-003.6), "n / m results" |
| Recent | folder | same as Browse |

## Options

All three are display only, add no control that acts on files and reserve their room, so no
control moves when the path, the photo or a name changes (the rule of honeycomb-354).

- **A · Breadcrumb line.** A reserved 32 px line under the title row: `Photos › 2026 ›
  2026-07-18_Dolomiten-Hochtour-…ugio-Lavaredo`, each segment tappable (44 px high hit area
  through its padding) and leading back to that level, the folder state (*Open* / *✓ Done*) at
  the right. The last segment, the meaningful one, shrinks last and is cut in the middle, so its
  end stays. On a phone the earlier segments fold into one "…" that opens the full path; the
  state pill moves into that sheet. A filter is the last segment (*Filter: Rejected*).
  Position stays in the title row.
- **B · Context chip.** No extra line: a chip "📁 …Lavaredo ▾" in the title row opens a popover
  with the full path as tappable levels, the position and the state. Costs no height, but on a
  phone the name, kind, chip, count and series chip share one row; the name shrinks to "I…".
- **C · Position strip.** A 32 px strip above the filmstrip: folder name (end kept), a thin
  progress bar and the state pill. Not tappable, no path; the title row stays as it is. Far from
  the name and idle-hidden with the filmstrip, so it is easy to miss.

## Recommendation: A

- It answers the owner's question, *folder, year, series, filter*, in one glance and with no tap,
  which B needs; C shows only the last level.
- The segments are the way back to a level (*Browse* at that folder), which B only offers after a
  tap and C not at all.
- The fixed height is the answer to no layout shift: the line is there on every path (an empty
  path shows *Library*), so the photo and the controls never move, and a long name cannot wrap.
- On a phone it costs 32 px of photo height, no more than the 28 px status line under the photo;
  it hides with the title row when idle.
- The title row stays untouched, so the reject-first position and "n rejected · n picked"
  (LOUPE-001.40) keep their place.

## Rules the proposal sets

- The line is one line of a reserved height, never two; names never wrap.
- Meaningful end kept: the last segment is cut in the middle, earlier segments fold first.
- The context is the same set the position counts: with a filter, the filter is named.
- Series stays on its chip; the line does not repeat it.
- Folder state shows only where a folder has one (Browse, Folders, Recent, Search); Immich shows
  none.

## The owner's decisions (2026-12-13)

1. **Option A**, the breadcrumb line: a reserved 32 px line under the title row, segments
   tappable back to their level, the last segment cut in the middle, earlier segments fold into
   "…" on a phone, a filter named as the last segment, an empty path reads *Library*.
2. **The folder state pill** (*Open* / *✓ Done*) sits at the right of the line, only where a
   folder has a state (Browse, Folders, Recent, Search; not Immich); on a phone it moves into the
   "…" sheet.
3. **On a phone the line hides and shows together with the title row** (idle-hidden), not always
   visible.

## The compact header (owner, 2026-12-13)

The owner approved variant A of the compact loupe header
([mockup](https://claude.ai/artifact/Npm8FkoNmmxwLmdpHCAz3c)), which replaces decision 1's
reserved line:

- The path and the state pill move into the title row, after the name and a muted "·"; there is
  no line under the row on any layout. The row is 44 px on touch and 42 px with a mouse, and the
  status line becomes a pill over the photo's top edge, so the photo grows by 68 px on touch and
  60 px with a mouse (LOUPE-001.41, .42, LOUPE-002.26).
- When the row is short, the earlier levels shrink first, then the last level is cut in the
  middle keeping its last 14 characters, then the name is cut in the middle keeping its end; the
  name keeps 6em.
- At 520 px or less the row has no room for the path: the name is the button that opens the
  sheet with every level and the state (decision 2's "…" sheet, reached from the name).
- Each level takes taps over the row's full height.

## Step 2

Built in honeycomb-387: a real-render e2e test at phone and desktop width checks the line's text
per entry path and that the rating row's top does not change between paths, with no sleeps.

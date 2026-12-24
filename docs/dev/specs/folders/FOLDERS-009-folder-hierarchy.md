# FOLDERS-009 – Folder hierarchy, scope and the derived done

- Status: accepted
- Area: folders
- Origin: ADR 0060, owner decisions 2026-11-25; `docs/dev/mockup/folders/hierarchy.html`
- Depends on: FOLDERS-002, FOLDERS-003, FOLDERS-005, FOLDERS-006, FOLDERS-007, FOLDERS-008,
  SETTINGS-001, DECISIONS-002

## Purpose

The user walks the folders of the library level by level, chooses the level to cull on and whether
its subfolders belong to it, and sees how far a whole subtree is. Done stays a status of single
folders; a parent's state is derived.

## Behaviour

- **Level.** *Folders* shows one level at a time: a path below a library root, or the *Library*
  with the roots. With one root the view starts inside it. The breadcrumb names the levels; each
  one but the last goes back to it; it never goes above a root, but starts with *Library* when
  there are several roots.
- **Header.** The top row of the page, sticky with the title row below it, so neither scrolls
  away: *Up* (an arrow button, 44 px on a phone), the breadcrumb and *Include subfolders*. *Up*
  opens the level above, the *Library* above a root of several, and is disabled at the top. The
  title row below names the shown level (*Library*, or the progress title at the top), its listed
  folders and their size, and holds *Cull this folder*. On a phone the switch moves below the
  title row, out of the sticky header.
- **The tree** is built from the rows of `GET /library/folders`. A folder without photos of its own
  is a level when a folder below it has photos; a folder with no photos in its subtree is not
  shown, and no text says it is missing.
- **Rows.** A row shows the folder as the list does (FOLDERS-007), and › when it has subfolders
  with photos, at the right edge after *More*; while a row of the level has ›, the others keep its
  slot empty, so the actions line up; a tap on it opens that level. A chain of folders without
  photos of their own, each with exactly one subfolder with photos, is one row labelled with the
  names joined by ` / `; it ends at that last subfolder, with or without subfolders of its own.
- **Breadcrumb length.** More than 4 levels show the first, "…" and the last two; on a phone from
  4 levels on; "…" shows the levels in between.
- **Include subfolders.** A switch in the header row, on by default, saved per user as the setting
  `foldersIncludeSubfolders`. On: a row's photos, bars, state and *Cull* cover its whole subtree
  and *Cull* opens `{paths: [path], subfolders: true}`. Off: its own photos only and `subfolders:
  false`. A photo is counted once, as each pair lies in one folder. A row without subfolders with
  photos opens `subfolders: false` whatever the switch: the photos are the same, and its resume
  position and *Mark done* on *Cull finished* (FOLDERS-008.8) stay.
- **Cull this folder.** In the title row, on every level but the *Library*: opens the level as
  *Cull* does with the switch's scope; disabled while that scope has no photos. There is no
  separate level card.
- **Photos directly in ⟨folder⟩.** A level with photos of its own lists a separate row of that
  name, first, whatever the switch says; without subfolders it is the only row, so *All* lists what
  it counts. It shows the folder's own numbers and status, and its *Cull* opens `subfolders:
  false`.
- **Filters.** The chips read *All*, *Suggested*, *New photos*; *Folders* opens on *All*, and
  opening a level by its row or the breadcrumb shows *All* again. *All* lists the direct
  subfolders of the level. *Suggested* and *New photos* list every folder below the level flat,
  one row each with its own photos, ranked and sorted as
  FOLDERS-002, each labelled with its path below the level. At the *Library* level *Suggested* and
  *New photos* are the lists of FOLDERS-007 and *All* lists the roots. *Sort* shows for *Suggested*
  and *New photos*; *All* keeps the natural order of the names, the roots in their order.
- **Derived state of a row with subfolders.** Let the rateable folders with photos in the subtree
  be n, those of them done k. With n ≥ 1 and k = n the row reads *Done · all n folders*. With no
  undecided photo in the subtree and k < n it reads *Complete · n − k folders not marked done*
  and offers *Mark all done*. Otherwise it reads the open share and *k of n folders done*. Read-only
  folders are in no n and k; with n = 0 the row reads as a read-only folder does.
- **New photos.** The row's *n new* is the sum over the done folders in its scope; *Cull new*
  shows when it is above 0 and opens the row as *Cull* does, with the flag filter *Unflagged* only.
- **Previews.** A row with subfolders shows up to 3 pictures of its scope as its cover: the
  `previews` of its folders (FOLDERS-005.18) in subtree order, spread evenly over that list.
- **Mark all done.** In the ⋯ menu of every row with subfolders, with open photos too, and in
  its row as the flat rows offer *Mark done* (FOLDERS-008): with *Include subfolders* on an open
  row shows a quiet (tertiary) *Mark all done* left of *Cull* that names the undecided photos in
  its accessible description; a complete subtree shows it alone, in place of *Cull*, with the
  switch on or off. With the switch off an open row shows none, as it would mark folders the row
  does not show. It sends one `PUT /library/done` with every rateable folder
  with photos in the subtree that is not done, each with its photos. A toast says *Marked n
  folders done* with *Undo* for 8 s, and *· k read-only skipped* when folders were skipped; with
  nothing to mark the toast says so and sends nothing. *Undo* sends `DELETE /library/done` for
  the folders just marked.
- **Reopen all.** In the ⋯ menu, enabled when a rateable folder below is done. One `DELETE
  /library/done` for every done folder of the subtree, no question, a toast *Reopened n folders*
  with *Undo*.
- **Batch endpoints.** `PUT /apps/honeycomb/api/v1/library/done` with `{"folders": [{"fileId",
  "photos"}]}` answers `200` with `{"done": [rows of FOLDERS-006], "skipped": [{"fileId",
  "reason"}]}`; `reason` is `read-only` or `done`. `DELETE` with `{"fileIds": [...]}` answers
  `204`. At most 500 folders per call, more is `400` with reason `too-many`; a malformed body
  is `400`. A folder that is none of the user's own files is `404`, an unreadable one `403`, and
  then nothing is written. All rows are written in one transaction, under one access check and
  one rate limit (ADR 0031). The counter `folders_done` counts each folder written.
- **Back from a cull.** *Back to folders* shows the same level with the same switch, filter, sort
  and scroll.
- **Failure.** A failed batch leaves the rows as they were and shows the error toast *Could not
  mark the folders done.* or *Could not reopen the folders.*, never the server's text.
- **Large subtrees.** A title row whose level's subtree holds more than 20,000 photos, whatever the
  switch says, adds the line *A large subtree: loading it takes a while.*; *Cull* stays enabled.
- **Folder tree (ADR 0092).** The folder tree of *Browse* (BROWSE-001) is built by the same
  hierarchy module, so its counts, *n new* badges and done marks equal this list's.

## Acceptance criteria

### FOLDERS-009.1 – A level without photos of its own

- **Given** `2024/Iceland` has no photos and three folders below it with photos
- **When** the user opens `2024`
- **Then** `Iceland` is a row with ›, *No photos of its own · 3 subfolders* and no *Cull* when the
  switch is off, and the photos of the three folders when it is on

### FOLDERS-009.2 – Folders without photos are not shown

- **Given** `Documents/Receipts` holds no photo
- **When** the user opens the level that contains `Documents`
- **Then** no row, note or count mentions `Documents`

### FOLDERS-009.3 – Chains are one row

- **Given** `Archive/Analog/Scans 1998` with `Archive` and `Analog` without photos of their own
- **When** the user opens the level that contains `Archive`
- **Then** one row *Archive / Analog / Scans 1998* opens the level `Scans 1998`

### FOLDERS-009.4 – The breadcrumb shortens

- **Given** a level five deep
- **When** the breadcrumb shows
- **Then** it shows the first level, "…" and the last two; "…" lists the levels between and a
  level of the breadcrumb opens it; with one root the *Library* is not a crumb above it, with
  several roots it is the first crumb

### FOLDERS-009.5 – The switch is on by default and saved

- **Given** a user without the setting `foldersIncludeSubfolders`
- **When** *Folders* shows, the user switches *Include subfolders* off and reloads the app
- **Then** it was on the first time and is off after the reload

### FOLDERS-009.6 – The scope of Cull

- **Given** the level `2023` and the row `2023-07 Sardinia` with subfolders
- **When** the switch is on and the user presses *Cull*, then with the switch off
- **Then** the folder set is `{paths: [".../2023-07 Sardinia"], subfolders: true}`, then
  `subfolders: false`

### FOLDERS-009.7 – A pair is counted once

- **Given** a folder with 3 RAW+JPEG pairs and a subfolder with 2
- **When** the switch is on
- **Then** the row shows 5 photos

### FOLDERS-009.8 – Photos directly in

- **Given** `2024` with 37 photos of its own and subfolders
- **When** the user opens `2024`
- **Then** a grey row *Photos directly in 2024* shows 37 photos with the folder's own status, with
  the switch on and off, and its *Cull* opens `subfolders: false`

### FOLDERS-009.9 – The derived state

- **Given** a subtree of 5 rateable folders with photos, 2 done, undecided photos left, and one
  read-only folder
- **When** the row shows
- **Then** it reads *2 of 5 folders done* and the read-only folder is in neither number; after the
  other 3 are done it reads *Done · all 5 folders*

### FOLDERS-009.10 – Complete but not marked

- **Given** a subtree with no undecided photo and 1 of 3 rateable folders done
- **When** the row shows
- **Then** it reads *Complete · 2 folders not marked done* and offers *Mark all done* in its row

### FOLDERS-009.11 – Mark all done

- **Given** a subtree with 4 rateable folders not done, one read-only folder and open photos
- **When** the user presses *Mark all done* in the ⋯ menu
- **Then** one `PUT /library/done` carries the 4 folders with their photos, the toast says *Marked
  4 folders done · 1 read-only skipped* with *Undo*, and *Undo* sends one `DELETE` with the 4 ids

### FOLDERS-009.12 – Nothing to mark

- **Given** a subtree whose folders are all done
- **When** the user presses *Mark all done* in the menu
- **Then** no request is sent and a toast says there is nothing to mark

### FOLDERS-009.13 – Reopen all

- **Given** a subtree with 3 done folders
- **When** the user presses *Reopen all* in the ⋯ menu
- **Then** one `DELETE /library/done` carries the 3 ids without a question, the rows are open and
  the toast *Reopened 3 folders* offers *Undo*

### FOLDERS-009.14 – Filters inside the level

- **Given** the level `2024` and the filter *Suggested*
- **When** the list shows
- **Then** every folder with photos below `2024`, at any depth, is a row of its own photos, ranked
  as FOLDERS-002, labelled with its path below `2024`; *All* lists only the direct subfolders
  (its count: FOLDERS-009.23)

### FOLDERS-009.15 – New photos of a subtree

- **Given** two done folders below a level with 12 and 5 *new*
- **When** the row shows and the user presses *Cull new*
- **Then** the row shows *17 new* and the subtree opens with `subfolders: true` and the flag filter
  *Unflagged* only; with the switch off the row shows its own folder's *new* and opens `subfolders:
  false`

### FOLDERS-009.16 – Back restores the level

- **Given** the level `2024/Iceland`, the switch off, the filter *Suggested*, scrolled
- **When** the user presses *Cull* and then *Back to folders*
- **Then** the same level, switch, filter, sort and scroll show

### FOLDERS-009.17 – The batch endpoint

- **Given** a body of 501 folders, a malformed body, an unknown file id, an unreadable folder
- **When** each is sent to `PUT /library/done`
- **Then** `400` with reason `too-many`, `400`, `404` and `403`, and no row is written; a valid
  body answers `200` with `done` and `skipped` with the reasons `read-only` and `done`

### FOLDERS-009.18 – A failed batch

- **Given** a server that refuses the batch
- **When** the user presses *Mark all done* or *Reopen all*
- **Then** the rows stay as they were and an error toast without the server's text shows
- **And** with more than 500 folders, the calls before the refused one stay written; the list
  shows them on its next load

### FOLDERS-009.19 – On a phone

- **Given** a phone and a tablet, light and dark
- **When** a level shows
- **Then** every control is at least 44 px, the breadcrumb wraps without a horizontal scroll and
  axe finds no serious fault

### FOLDERS-009.20 – Previews of a subtree

- **Given** a row with subfolders whose folders hold 0, 2 and 4 previews
- **When** the row shows
- **Then** its cover shows 3 of the 6 pictures: the first, the third and the last; with the
  switch off only the folder's own previews, and a subtree without previews shows the folder icon

### FOLDERS-009.21 – A large subtree

- **Given** a level whose subtree holds 20,001 photos, and one that holds 20,000
- **When** its title row shows
- **Then** the first says *A large subtree: loading it takes a while.* and the second does not;
  *Cull this folder* is enabled on both

### FOLDERS-009.22 – The hierarchy is the start

- **Given** a library root with `2024/Iceland/Day 1`, `2024/Iceland/Day 2` and `2024/Jura`
- **When** *Folders* opens, and later the user picks *Suggested* in `Iceland` and opens `2024` by
  the breadcrumb
- **Then** the first chip *All* is chosen and `2024` is one row of 3 photos in 3 folders, not its
  day folders flat; the title row of `2024` offers *Cull this folder*, which opens it with
  subfolders; after the breadcrumb *All* is chosen again and `Iceland` is a row

### FOLDERS-009.23 – The counts of the chips

- **Given** a level with subfolders, or the *Library*
- **When** the filter chips show
- **Then** *Suggested* and *New photos* count the rows their lists show, and *All* counts every
  folder with photos below the level, so it is never fewer than either; its list shows those
  folders as the rows of the level, a row with subfolders standing for several

### FOLDERS-009.24 – › keeps its slot

- **Given** a level with a row with subfolders and rows without
- **When** it shows them
- **Then** › of the row with subfolders stands right of its *Cull*, and the *Cull* and *Mark done*
  of every row share their right edge

### FOLDERS-009.25 – The breadcrumb on a phone

- **Given** a phone and the level `2025/Sommer/Bretagne` below the root `Photos`, then `2025/Sommer`
- **When** the breadcrumb shows
- **Then** it reads *Photos › … › Sommer › Bretagne* with "…" listing `2025`, then *Photos › 2025 ›
  Sommer* in full

### FOLDERS-009.26 – The header stays

- **Given** a level with more rows than fit, on a desktop and on a phone
- **When** the user scrolls the list to its end
- **Then** on a desktop *Up*, the breadcrumb and the title row with the level's name stay at the
  top (on a phone see FOLDERS-009.31); *Up* opens the level above with *All*, and at the top
  level it is disabled

### FOLDERS-009.27 – The title row replaces the level card

- **Given** the level `2024` with photos below it, then one whose subtree has none
- **When** the title row shows
- **Then** its heading is `2024`, no other block repeats the name, and *Cull this folder* opens
  the switch's scope; it is disabled for the level without photos

### FOLDERS-009.28 – The folder tree and the list agree

- **Given** a subtree with done folders, new photos and open folders
- **When** *Folders* and the folder tree of *Browse* show it
- **Then** every folder has the same photo count, *n new* badge and done mark in both

### FOLDERS-009.29 – Mark all done in an open row with subfolders

- **Given** *Include subfolders* on and a row with subfolders whose photos are not all decided,
  on a desktop and on a phone
- **When** the row shows
- **Then** it shows a quiet *Mark all done* · *Cull* · ⋯ in that order, as a flat open row shows
  *Mark done* · *Cull* · ⋯; a press marks the subtree as the menu's *Mark all done* does. With the
  switch off, or once every folder is done, the row shows no *Mark all done*

### FOLDERS-009.30 – The header on a narrow screen

- **Given** a nested level with long folder names, on a 320 px and a 390 px phone and a desktop
- **When** the header shows
- **Then** the breadcrumb stays on one line beside *Up* (the last crumb ends in "…" when it does
  not fit); on a phone the name, the meta line (folders, size) and a full-width *Cull this folder*
  of at least 44 px stack in that order; nothing overlaps or is cut off, and the desktop keeps its
  row

## Out of scope

The folder summaries and the list's data: FOLDERS-005. The single-folder done endpoints:
FOLDERS-006. Shares and group
folders: phase 2.

### FOLDERS-009.31 – On a phone the header hides while the list scrolls down

- **Given** a phone (up to 520 px wide, or a touch screen at most 520 px high) with more rows than
  fit, and a desktop
- **When** the user scrolls the list down, then up by any amount, then to its top
- **Then** on the phone the whole header slides out of view on the scroll down and is back at once
  on any scroll up and at the top; the list under it does not move by the header's height, since
  the header keeps its place in the flow. With `prefers-reduced-motion` it appears and
  disappears without a slide. While slid out the header is inert, so its controls take no
  focus and no tap. A list not longer than the screen plus the header never hides it,
  and on a desktop it never hides

### FOLDERS-009.32 – A level opens at its top, back restores the parent

- **Given** a long list of levels, scrolled down, on a phone, a tablet and a desktop
- **When** the user opens a level below it
- **Then** the new level shows at the top of its list, not at the scroll the parent had; going
  back to a level above, by *Up* or a crumb, shows that level at the scroll and with the rows it
  had when it was left; a level reached again by going down opens at its top, and the page does
  not scroll sideways

### FOLDERS-009.33 – A level without subfolders

- **Given** one library root with 3 photos of its own and no subfolders
- **When** *Folders* opens
- **Then** *All* reads 1 and lists one row *Photos directly in ⟨root⟩* with the 3 photos, whose
  *Cull* opens `subfolders: false`; once the folder is done and *Hide done* is on, the list says
  *Every folder here is done.*


## History

| Date | Change |
|---|---|
| 2026-11-25 | Written with ADR 0060 |
| 2026-11-25 | PR 3: the *Library* crumb with several roots, a row without subfolders culls without them, *Sort* only for the flat filters |
| 2026-11-25 | A chain ends at its last subfolder, also one without subfolders; a subtree of read-only folders only reads as a read-only folder (`folder-hierarchy.ts`) |
| 2026-11-25 | PR 5: previews of a subtree row, the large-subtree line, *Cull new* on a row with subfolders |
| 2026-11-25 | *Folders* opens on *All*, the first chip, and opening a level shows *All* (mockup `folders/hierarchy.html`, FOLDERS-009.22) |
| 2026-11-25 | The *All* chip counts every folder below the level, as the other chips do (FOLDERS-009.23) |
| 2026-11-25 | › at the right edge, its slot kept in every row of the level (FOLDERS-009.24) |
| 2026-12-07 | The breadcrumb and the title row as the sticky header with *Up*; the level card is gone; the phone breadcrumb shortens from 4 levels (.25–.27, #225) |
| 2026-12-08 | The folder tree of *Browse* uses the hierarchy (FOLDERS-009.28, ADR 0092) |
| 2026-12-09 | A quiet *Mark all done* left of *Cull* in an open row with subfolders, as the 0.8.0 release note says of every open row (FOLDERS-009.29, #293) |
| 2026-12-15 | The header keeps the breadcrumb on one line and stacks name, meta and *Cull this folder* on a phone (FOLDERS-009.30, #429) |
| 2026-12-17 | On a phone the header slides out on a scroll down and back on a scroll up (FOLDERS-009.31) |
| 2026-12-17 | The slid-out header is inert (FOLDERS-009.31, #518) |
| 2026-12-17 | A level opens at its top and back restores the parent's scroll (FOLDERS-009.32) |
| 2026-12-24 | A level without subfolders lists its own row, so *All* lists what it counts (FOLDERS-009.33, #1042 review) |

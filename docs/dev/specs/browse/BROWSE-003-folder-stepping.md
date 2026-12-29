# BROWSE-003 – Folder stepping

- Status: accepted
- Area: browse
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (end card, Alt+Up/Down);
  owner approval 2026-12-08; the end card summary: mockup
  `docs/dev/mockup/end-card-summary.html`, owner approval 2026-12-13
- Depends on: BROWSE-001, LOUPE-001, GRID-001, KEYS-001, XMP-008, FOLDERS-008

## Purpose

Viewing a library goes folder after folder. At the end of one folder the next is one key or one
tap away, in the loupe and in the grid, without going back to the tree.

## Behaviour

- **Order.** The previous and next folder are the neighbours of the open folder in the folder
  tree's order (BROWSE-001), depth first, skipping folders without photos of their own.
- **End card.** In the loupe, Right Arrow or a swipe past the last photo shows the end card over
  the dimmed photo, anchored at the bottom: the folder's parent path (one line), the title "End of
  ⟨folder⟩." (two lines at most), the summary region and the buttons. The card takes the focus on
  itself, not on a button; it stays until the user presses one of its buttons or Esc, and Space,
  further arrow presses or a held key's repeat do nothing on it. In the grid a row below the last
  row reads "End of ⟨folder⟩" with the button *Next folder: ⟨next folder⟩ ›* and its key Alt+Down.
  After the last folder of the library the card reads "End of the library." with the folder's name
  under it, and a folder set of several folders, which the tree does not hold as one folder, ends
  with "End of ⟨n⟩ folders.".
- **Summary region.** It has one fixed height (191 px) on every folder, with the tabs *Summary* and
  *Details*; a tab swaps the content inside it and scrolls there if it must, so no button moves
  between folders, tabs or a figure still landing (BROWSE-003.20). *Summary* shows, each on one
  line:
  - in *Cull* the bar of rejected, unflagged and picked with "n of m photos stay · reject rate r"
    (STATS-001.96); in *Browse* "⟨n⟩ of ⟨m⟩ decided.";
  - the facts line: the RAW photos that stay, "41 RAW stay of 50" (a photo with a RAW member that is
    not rejected), or "No RAW files" in muted text; and the folder size now and after the rejects
    go, their sidecars included, "1.6 GB → 1.3 GB"; while the background delete runs on the folder
    "deleting 64 of 180…" in its place (BROWSE-003.21);
  - the attention line, always reserved: the most urgent of "Last change not saved" (red), "Saving
    ⟨n⟩ changes…" and "⟨n⟩ photos not shown yet" with *Show*,
    "⟨n⟩ series not done" with *Open the first*, in this order, "+⟨n⟩" for the others,
    which opens *Details*, and *Try again* beside
    "Last change not saved" (BROWSE-003.32); with nothing open "✓ All ⟨n⟩ photos shown · all saved"
    (BROWSE-003.22, .23). The other warnings are amber. A warning highlights and never blocks,
    and many unflagged photos are no warning.

  *Details* lists every warning, the photos with their kinds ("⟨n⟩ · ⟨p⟩ RAW+JPEG · ⟨r⟩ RAW only ·
  ⟨j⟩ JPEG only"), the series ("⟨n⟩ · ⟨d⟩ done", BROWSE-003.33) and the capture range
  (BROWSE-003.26). The figures come from the photos the loupe already holds; none needs a request.
- **While the folder tree is read.** The card shows at once, also before the first read of the tree
  has answered: the path, "End of ⟨folder⟩.", the summary and *Back to the last photo*. A quiet
  placeholder holds the room of the line under the title, the decided count, the primary, *Mark
  done* and the two folder buttons, so no button acts on a folder that is not known yet and
  Alt+Down, Alt+Up and Alt+Shift+Down do nothing. The answer fills the room and moves nothing:
  such a card keeps its title, and the one line under it, which otherwise stays empty, holds the
  done line and "End of the library." or "No open folder is left.". When the read fails, the card
  shows no next or previous folder and says "The folders could not be read."; when the tree turns
  out not to hold the folder, there is no end here and the card closes on the last photo
  (BROWSE-003.29, .30). A folder the tree already holds, with no next folder known while the scan
  still runs or after it failed, ends the same way, since folders may still follow: its card and row
  keep the previous folder, claim neither "End of the library." nor "No open folder is left.", and
  the answer or the failure fills in as above (BROWSE-003.31). The scan counts as running also
  while a re-read that shows no scan (the page shows again, the folder picker, a delete) takes it
  over. Until the scan ends, such a card shows a placeholder where
  *Mark done* goes, while the end row and Alt+Shift+Down still mark the folder done.
- **Mark done at the end.** Where the grid offers *Mark done* for the open folder (FOLDERS-008,
  the same write, toast, *Undo* and *Reopen*), the end card and the end row offer it too, so
  finishing a folder and moving on is one place:

  | Open folder | End card (loupe) | End row (grid) |
  |---|---|---|
  | Not done, next folder | *Mark done and open next ›* (primary), *Mark done*, *Back to the last photo*, *‹ Previous folder*, *Next folder ›* | *Mark done and open next ›* with Alt+Shift+Down, *Mark done*, *Next folder: ⟨next⟩ ›* with Alt+Down |
  | Not done, end of the library | *Mark done* (primary), *Back to the grid*, *Back to the last photo*, *‹ Previous folder* | "End of ⟨folder⟩" with *Mark done* |
  | Done | its done line ("Done ⟨date⟩"); *Open next folder ›* (primary), *Reopen* in place of *Mark done*, then the same buttons | the same, *Reopen* |
  | One folder with its subfolders (*Include subfolders*), rateable folders in it, not cut | the same buttons; *Mark done* marks every rateable open folder of the subtree as *Mark all done* does (FOLDERS-009.11), its done line reads "All ⟨n⟩ folders done" with *Reopen* (*Reopen all*) | the same |
  | No *Mark done* offered (FOLDERS-008.19) | *Open next folder ›* (primary) and *Back to the grid* in place of *Mark done*; at the end of the library *Back to the grid* is the primary | as before; no row at the end of the library |
  | Folder set of several folders | *Back to the last photo*, *Back to the grid* | none |

  The buttons stand in a grid: the primary spans the card (52 px), then two equal columns, *Mark
  done* (or what takes its place) beside *Back to the last photo* (on a phone "Last photo"), then
  *‹ Previous folder* beside *Next folder ›*, each with its key on a keyboard device and the
  folder's name under it; an absent one keeps its slot, so the primary sits in one place for every
  folder at a given width (BROWSE-003.24).

  *Mark done and open next* opens the next folder once the write succeeded; a failed write keeps
  the folder open with the error toast. *Mark done* keeps the card or row, which then shows the
  done line. While the write runs the pressed button reads *Marking…* with a spinner and
  `aria-busy`, and a second press sends nothing (feedback level F1). On a phone every button is at
  least 44 px high and the card stays within the viewport.
- **Previous folder.** Both the end card and the end row offer the previous folder just before
  *Next folder* (the row as *Previous folder: ⟨previous folder⟩ ‹* with Alt+Up), by the same order
  and skipping rules; at the first folder it is absent (BROWSE-003.17).
- **Long names.** The path above the title is one line with an ellipsis, the title two lines at
  most. A neighbour's name on its button drops the leading words it shares with the open folder
  ("Wedding 2026 – Reception" next to "Wedding 2026 – Ceremony" reads "… Reception") and ends with
  an ellipsis; its full name is the tooltip and the accessible name (BROWSE-003.25).
- **Keys.** Alt+Down opens the next folder, Alt+Up the previous one, from the grid and the loupe,
  in both views. Alt+Shift+Down marks the open folder done and opens the next one, wherever *Mark
  done* is offered; for a done folder it only opens the next, after the last folder it only
  marks. In the loupe the next folder opens at its first photo, the previous at its last. On the
  end card Esc goes back to the last photo.
- **Leaving.** A folder step leaves the folder like any folder switch: waiting sidecars are
  flushed first (XMP-008). The loupe moves only once the next folder has listed; when a write
  failed and the switch asks (XMP-008.26), the loupe stays on its photo.
- **One folder only.** Stepping and the end card need the open folder set to be one folder of the
  tree; for several folders, *Recent* or an Immich connection the loupe stops at the last photo,
  the grid shows no end row and Alt+Up/Down do nothing.
- **Shortcut sheet.** Alt+Up, Alt+Down and Alt+Shift+Down are listed under *Views and photos* as
  "Previous folder", "Next folder" and "Mark the folder done and open the next"; *Shift* with
  `X`, `U` or a digit and Caps Lock read as deciding and going to
  the next photo, while `Shift+P` keeps *Pick this, reject the rest* (KEYS-001.4, .13).

## Acceptance criteria

### BROWSE-003.1 – The loupe shows the end card after the last photo

- **Given** the loupe on the last photo of `2026-10-12 Dolomites` (120 photos, 42 decided),
  whose next folder is `2026-10-13 Seiser Alm`
- **When** the user presses Right Arrow
- **Then** the end card reads "End of 2026-10-12 Dolomites." with "42 of 120 decided." in *Browse*,
  *Open next folder ›* and *Next folder ›* with "2026-10-13 Seiser Alm", and the photo stays the
  last one

### BROWSE-003.2 – Next folder opens the next folder at its first photo

- **Given** the end card in the loupe
- **When** the user presses *Next folder: …* (Right Arrow on the card does nothing)
- **Then** the loupe shows the first photo of the next folder and the tree selects that folder

### BROWSE-003.3 – Back to the grid closes the loupe

- **Given** the end card in the loupe at the end of the library or of a folder set
- **When** the user presses *Back to the grid*
- **Then** the grid of the same folder shows with its last photo focused

### BROWSE-003.4 – The grid ends with the next folder

- **Given** the grid of a folder with a next folder
- **When** the user scrolls to the end
- **Then** a row below the last row reads "End of ⟨folder⟩" with *Next folder: ⟨next folder⟩ ›*,
  which opens the next folder

### BROWSE-003.5 – Alt+Down and Alt+Up step folders

- **Given** the grid of a folder with a previous and a next folder
- **When** the user presses Alt+Down, then Alt+Up
- **Then** the next folder opens, then the first folder again; in the loupe Alt+Up opens the
  previous folder at its last photo

### BROWSE-003.6 – The last folder offers no next

- **Given** the last folder of the library in the tree's order
- **When** the user steps past its last photo
- **Then** the end card reads "End of the library." with *Back to the grid* as the primary, no
  *Next folder* (its slot stays), and Alt+Down does nothing

### BROWSE-003.7 – Folders without own photos are skipped

- **Given** `Photos/2026` with no photos of its own between `Photos/2025/Z` and
  `Photos/2026/A`
- **When** the user presses Alt+Down in `Photos/2025/Z`
- **Then** `Photos/2026/A` opens

### BROWSE-003.8 – A failed write keeps the loupe where it is

- **Given** the loupe in a folder whose waiting sidecar write fails
- **When** the user presses Alt+Down
- **Then** the switch asks whether to leave, and the loupe stays on its photo of the open folder

### BROWSE-003.9 – Mark done and open next from the end card

In Cull only: Browse offers none of the *Mark done* buttons and keys of BROWSE-003.9 to .16
and .24 (FOLDERS-008.35).

- **Given** the end card of `2026-10-12 Dolomites`, a rateable folder that is not done, whose next
  folder is `2026-10-13 Seiser Alm`
- **When** the user presses *Mark done and open next ›*
- **Then** the buttons read *Mark done and open next ›*, *Mark done*, *Back to the last photo* and
  *Next folder ›* with "2026-10-13 Seiser Alm" before; `PUT …/done` marks `2026-10-12 Dolomites`
  with the toast and *Undo* of FOLDERS-008.15, and the loupe shows the first photo of
  `2026-10-13 Seiser Alm`

### BROWSE-003.10 – Mark done keeps the folder open

- **Given** the end card or the end row of a folder that is not done
- **When** the user presses *Mark done*
- **Then** the folder is marked as in FOLDERS-008.15, the card or row stays and shows the done
  line with *Reopen* in place of *Mark done*, and the primary reads *Open next folder ›* in the
  same place

### BROWSE-003.11 – A done folder shows its done state at the end

- **Given** the end card and the end row of a done folder
- **When** they show
- **Then** they show its done line and *Reopen*, which reopens it as FOLDERS-008.18 does, and no
  *Mark done*; the card's primary is *Open next folder ›*

### BROWSE-003.12 – Mark done at the end of the library

- **Given** the last folder of the library, rateable and not done
- **When** the end card and the grid's end show
- **Then** the card reads "End of the library." with *Mark done* (primary) and *Back to the grid*,
  and the
  grid ends with a row "End of ⟨folder⟩" with *Mark done*; without *Mark done* offered the grid
  shows no end row

### BROWSE-003.13 – A failed write stays

- **Given** a server that refuses the `PUT`
- **When** the user presses *Mark done and open next ›*
- **Then** the folder stays open and not done, and the error toast of FOLDERS-008.6 shows

### BROWSE-003.14 – Alt+Shift+Down marks done and opens the next folder

- **Given** the grid or the loupe of a folder that is not done, with a next folder
- **When** the user presses Alt+Shift+Down
- **Then** the folder is marked done and the next folder opens; for a done folder the next folder
  opens; where no *Mark done* is offered nothing happens

### BROWSE-003.15 – The end card's buttons fit a phone

- **Given** a phone of 412 px, light and dark
- **When** the end card shows *Mark done and open next ›* and four more buttons
- **Then** each button is at least 44 px high and the whole card stays within the viewport

### BROWSE-003.16 – Mark done at the end of a folder with its subfolders

- **Given** the end card of `01_March` taken with its subfolders, 3 of its 79 photos decided,
  on a desktop and a touch tablet
- **When** the user presses *Mark done*
- **Then** the toolbar still offers no *Mark done* (FOLDERS-008.19), but the card offers *Mark done
  and open next ›* and *Mark done*, the press writes every rateable folder of the subtree with the
  toast and *Undo* of *Mark all done*, and the card reads "All 2 folders done" with *Reopen*;
  with photos undecided the buttons are offered all the same (owner 2026-12-10)

### BROWSE-003.17 – Previous folder at the end

- **Given** the end row of the grid and the end card of the loupe of a folder with a previous folder
  in the tree's order, such as `2026-10-13 Seiser Alm` after `2026-10-12 Dolomites`
- **When** they show
- **Then** both offer the previous folder `2026-10-12 Dolomites` before *Next folder* (the card as
  *‹ Previous folder*, the row as *Previous folder: 2026-10-12 Dolomites ‹* with its key Alt+Up);
  pressing it opens the previous folder, in the loupe at its last photo; for the first folder of
  the library neither offers it, and after the last folder it stands before *Back
  to the grid* and the grid's end row shows it even without *Mark done*; on a phone it is as
  high as the other buttons (BROWSE-003.15)

### BROWSE-003.18 – In Cull the end card shows the three counts

- **Given** the loupe in *Cull* past the last photo of a folder of 120 photos with 40 rejected and
  2 picked
- **When** the end card shows
- **Then** it shows the bar of STATS-001.96 with "40 rejected", "78 unflagged", "2 picked" in place
  of "42 of 120 decided", and its buttons stay inside the card over the photo, none of them in
  the place of *Next* (LOUPE-002.30)

### BROWSE-003.19 – The end card shows for a folder set

- **Given** the loupe in *Cull* on the last photo of a folder set of several folders
- **When** the user presses *Next*
- **Then** the end card reads "End of ⟨n⟩ folders." with the three counts, *Back to the last
  photo* and *Back to the grid*

### BROWSE-003.20 – Nothing on the card moves

- **Given** the end card on a phone (390 px) and a desktop (1280 px)
- **When** it shows for a folder with a short title, one with a title of three lines and a folder
  without RAW, and the user switches to *Details* and back
- **Then** the summary region is 191 px high, every summary line stays one line, and *Mark done
  and open next ›* has the same position on the screen in every case

### BROWSE-003.21 – The facts line shows the RAW that stay and the folder size

- **Given** the end card of a folder of 5 photos, 3 RAW+JPEG pairs with a sidecar each, a RAW
  alone and a JPEG alone, one pair and the RAW alone rejected
- **When** the summary shows
- **Then** the facts line reads "2 RAW stay of 4" and the size of every file of the folder, sidecars
  included, "→" the size without the rejected photos' files; a folder without RAW reads "No RAW
  files" in muted text in the same slot; while the background delete runs on the folder the size
  reads "deleting ⟨done⟩ of ⟨total⟩…"

### BROWSE-003.22 – The attention line shows the most urgent open point

- **Given** the end card
- **When** the last flag save failed, saves are still open, or photos were not shown yet
- **Then** the attention line reads "Last change not saved" in red, else "Saving ⟨n⟩ changes…",
  else "⟨n⟩ photos not shown yet" with *Show*, with "+⟨n⟩" for the others, which opens *Details*;
  with nothing open it reads "✓ All ⟨n⟩ photos shown · all saved"; it is a polite live region and
  the primary keeps its label and place in every case

### BROWSE-003.23 – Photos not shown yet

- **Given** a folder of 5 photos whose loupe was opened on the fourth and paged to the end
- **When** the end card shows
- **Then** the attention line reads "3 photos not shown yet"; *Show* opens the loupe at the first of
  them; the photos shown are kept in memory only, since the folder opened, never stored

### BROWSE-003.24 – The buttons and keys of the card

- **Given** the end card of a folder that is not done, with a previous and a next folder
- **When** it shows on a desktop and on a phone
- **Then** it offers *Mark done and open next ›* across the card, then *Mark done* and *Back to the
  last photo* (on a phone "Last photo"), then *‹ Previous folder* and *Next folder ›* with the
  folders' names, the secondary buttons of equal width; the focus is on the card, so Space and the
  arrows do nothing; Alt+Shift+Down, Alt+Down and Alt+Up act as their buttons, Esc and *Back to the
  last photo* close the card on the last photo; the end row below the grid shows no key caps below
  600 px, so a wide font cannot push a label out of the phone's width

### BROWSE-003.25 – Long names stay readable

- **Given** the open folder `Wedding 2026 – Ceremony` under a long path, between `Wedding 2026 –
  Getting ready` and `Wedding 2026 – Reception`
- **When** the end card shows
- **Then** the path is one line with an ellipsis, the title two lines at most, and the folder
  buttons read "… Getting ready" and "… Reception" with the full names as their tooltip and
  accessible name

### BROWSE-003.26 – Details lists what the summary leaves out

- **Given** the end card of the folder of BROWSE-003.21, its photos taken over one day
- **When** the user opens *Details*
- **Then** it lists every warning of the attention line, "5 · 3 RAW+JPEG · 1 RAW only · 1 JPEG
  only", the *Series* row and the capture range, in the same region, without the size

### BROWSE-003.27 – The next folder at an end is the next one that is not done

- **Given** the end card, the grid's end row or the done band of `2026-10-12 Dolomites`, whose next
  folders in tree order are `2026-10-13 Seiser Alm` (done), `2026-10-14 Ortler` (done) and
  `2026-10-15 Skitag` (open)
- **When** the user presses *Next folder*, *Open next folder*, *Mark done and open next ›* or
  Alt+Shift+Down
- **Then** each names and opens `2026-10-15 Skitag`, the first folder after the open one (past its
  subfolders when they are included) with photos of its own that is not done; a folder marked done
  in this session counts at once. When every later folder is done the card and the row name no
  next folder and say "No open folder is left." in place of "End of the library."; while the
  folders are not read no folder is offered (BROWSE-003.29).
  Alt+Down outside the end still steps to the next
  folder of the tree, done or not.

### BROWSE-003.28 – The end row stays clear of a job strip on a phone

- **Given** a phone width (390 or 412 px), a grid that scrolls, and a job strip or the copy strip
- **When** the user scrolls the grid to its end
- **Then** every control of the end row (*Mark done*, *Next folder ›* and the others) stands above
  the strip and takes a tap: the strip never covers the end row. The grid's content ends with room
  of the strip's measured height and the space below it, also while its panel is open; the room goes
  when the strip does (ended and closed, or hidden), and the photos above do not move when it comes
  or goes, except that a grid scrolled to its very end settles by the room's height. A wider screen
  adds no room

### BROWSE-003.29 – The end card shows while the folder tree is read

- **Given** the loupe on the last photo of `2026-10-12 Dolomites`, a folder below a library root,
  while the first read of the folder tree has not answered, or its scan has not reached the folder,
  on 412, 744 and 1440 px
- **When** the user presses Right Arrow, and then the tree is read
- **Then** the card reads "End of 2026-10-12 Dolomites." at once with *Back to the last photo* as its
  only action and placeholders for the rest; the answer fills in the count, the primary and the
  neighbours, and neither the card, its title, the summary nor a button changes its place or size,
  with a next folder and at the end of the library, where the line under the kept title says "End of
  the library."

### BROWSE-003.30 – A failed read of the folder tree ends in a card without a next folder

- **Given** the end card with its placeholders
- **When** the read of the folder tree, or the scan that would add the folder, fails
- **Then** no placeholder stays, the card offers *Back to the grid* and *Back to the last photo*, no
  next or previous folder, and says "The folders could not be read." in place of "End of the
  library."; a card opened after the failure shows the same

### BROWSE-003.31 – A scan still running never ends the library

- **Given** a folder the tree holds with no next folder that is not done, for example a library root
  not summarised yet, while the scan runs
- **When** the user reaches its end, and then the scan ends
- **Then** the card reads "End of ⟨folder⟩." with placeholders, *Back to the last photo* and the
  previous folder if one is known, and neither it nor the end row says "End of the library." or
  "No open folder is left."; the finished scan fills in as in BROWSE-003.29, and a failed one as in
  BROWSE-003.30, keeping the previous folder. A next folder the scan has already reached is offered
  at once; a re-read that shows no scan (the page shows again) changes none of this

### BROWSE-003.32 – Try again saves what was not saved

- **Given** the end card with "Last change not saved": a flag, rating or colour label whose save
  failed and was taken back, or a sidecar that could not be written
- **When** the user presses *Try again*
- **Then** each photo gets the value its failed save had, as an ordinary decision with its undo, and
  a sidecar that only lagged behind is written again; a double tap sends one request; a save that
  fails again brings "Last change not saved" and *Try again* back; a value changed or saved since is
  left alone; a sidecar written again that fails again keeps the value shown, as after a write with
  no answer, and a flag is not written to sidecars once that is turned off; where nothing is left to
  save, as in another folder or after a save from the group of similar photos, the line offers no
  *Try again*. The card keeps the focus

### BROWSE-003.33 – The series not done

- **Given** the end card of a folder with series the series compare still offers: not marked done
  and with an unflagged photo
- **When** the card shows, and the user presses *Open the first*
- **Then** the attention line reads "⟨n⟩ series not done", after the failed or open save and the
  photos not shown yet, and the compare opens on the first of them; *Details* has the row *Series*
  "⟨total⟩ · ⟨done⟩ done", a series with fewer than two unrejected photos counted in neither. While
  the stored series or the visual hashes are still read, no warning shows, the check line ends
  reads "✓ All saved · checking series…", the same while the sidecars are read, and the row shows "…"; nothing moves when the figures land

## Out of scope

- A "previous folder" card at the top of a folder: later.
- What a folder switch writes: XMP-008.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | Stepping and the end card need one folder of the tree; the shortcut sheet lists the folder keys under *Views and photos* (B3). |
| 2026-12-08 | The loupe moves only once the next folder listed, and stays when the switch asks (BROWSE-003.8). |
| 2026-12-08 | *Mark done*, *Mark done and open next* and *Reopen* on the end card and the end row, Alt+Shift+Down (BROWSE-003.9 to .15, honeycomb-301). |
| 2026-12-09 | *Previous folder* on the end card and the end row (BROWSE-003.17, honeycomb-319). |
| 2026-12-10 | The end card stays until a button or Esc; arrow keys and key repeat do nothing on it (BROWSE-003.2). |
| 2026-12-12 | Reject-first: the three counts on the end card in *Cull*, and the end card for a folder set (BROWSE-003.18, .19, gaps; `docs/dev/plans/reject-first-concept.md`). |
| 2026-12-13 | Built: the bar of the three counts on the end card in *Cull*, the end card for a folder set of several folders (BROWSE-003.18, .19, reject-first R6). |
| 2026-12-15 | The next folder at an end skips done folders, one rule for the end card, the end row, the done band and Alt+Shift+Down; Alt+Down keeps stepping through every folder (BROWSE-003.27, honeycomb-430). |
| 2026-12-13 | The end card summary (owner-approved concept and mockup): summary region with *Summary* and *Details*, the facts line with RAW that stay and folder size, the attention line, the five buttons in a fixed grid, *Back to the last photo* and Esc, long names (BROWSE-003.20 to .26, honeycomb-388). |
| 2026-12-21 | The end row shows no key caps below 600 px (BROWSE-003.24, honeycomb-606). |
| 2026-12-25 | On a phone the grid keeps room past the end row for a job strip (BROWSE-003.28, honeycomb-718). |
| 2026-12-26 | The end card shows at once while the folder tree is read, and ends without a next folder when the read fails (BROWSE-003.29, .30, honeycomb-774). |
| 2026-12-26 | While the scan runs or after it failed, an end without a next folder does not claim the library's end (BROWSE-003.31, honeycomb-802). |
| 2026-12-28 | The concept document is folded in: amber warnings, no warning for many unflagged photos, what is not built (.22). |
| 2026-12-29 | *Try again* on "Last change not saved" (BROWSE-003.32). |
| 2026-12-29 | The series warning of the attention line and the *Series* row of *Details* (BROWSE-003.33). |

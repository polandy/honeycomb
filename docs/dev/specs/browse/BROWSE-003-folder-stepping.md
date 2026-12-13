# BROWSE-003 – Folder stepping

- Status: accepted
- Area: browse
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (end card, Alt+Up/Down);
  owner approval 2026-12-08
- Depends on: BROWSE-001, LOUPE-001, GRID-001, KEYS-001, XMP-008, FOLDERS-008

## Purpose

Viewing a library goes folder after folder. At the end of one folder the next is one key or one
tap away, in the loupe and in the grid, without going back to the tree.

## Behaviour

- **Order.** The previous and next folder are the neighbours of the open folder in the folder
  tree's order (BROWSE-001), depth first, skipping folders without photos of their own.
- **End card.** In the loupe, Right Arrow or a swipe past the last photo shows the end card over
  the photo: "End of ⟨folder⟩. ⟨n⟩ of ⟨m⟩ decided." with *Next folder: ⟨next folder⟩ ›* and *Back
  to the grid*; the card stays until the user presses one of its buttons or Esc, and further
  arrow presses or a held key's repeat do nothing on it. In the grid a row below the last
  row reads "End of ⟨folder⟩" with the button *Next folder: ⟨next folder⟩ ›* and its key Alt+Down.
  After the last folder of the library the card reads "End of the library." with *Back to the
  grid* only. In *Cull* the card shows the bar of rejected, unflagged and picked with "n of m photos
  stay" (STATS-001.96) in place of "⟨n⟩ of ⟨m⟩ decided.", and a folder set of several folders,
  which the tree does not hold as one folder, ends with "End of ⟨n⟩ folders.", the bar and *Back to
  the grid*.
- **Mark done at the end.** Where the grid offers *Mark done* for the open folder (FOLDERS-008,
  the same write, toast, *Undo* and *Reopen*), the end card and the end row offer it too, so
  finishing a folder and moving on is one place:

  | Open folder | End card (loupe) | End row (grid) |
  |---|---|---|
  | Not done, next folder | *Mark done and open next ›* (primary), *Mark done*, *Next folder: ⟨next⟩ ›*, *Back to the grid* | *Mark done and open next ›* with Alt+Shift+Down, *Mark done*, *Next folder: ⟨next⟩ ›* with Alt+Down |
  | Not done, end of the library | *Mark done*, *Back to the grid* | "End of ⟨folder⟩" with *Mark done* |
  | Done | its done line ("Done ⟨date⟩"), *Reopen*, then the buttons without *Mark done* | the same |
  | One folder with its subfolders (*Include subfolders*), rateable folders in it, not cut | the same buttons; *Mark done* marks every rateable open folder of the subtree as *Mark all done* does (FOLDERS-009.11), its done line reads "All ⟨n⟩ folders done" with *Reopen* (*Reopen all*) | the same |
  | No *Mark done* offered (FOLDERS-008.19) | as before | as before; no row at the end of the library |

  *Mark done and open next* opens the next folder once the write succeeded; a failed write keeps
  the folder open with the error toast. *Mark done* keeps the card or row, which then shows the
  done line. While the write runs the pressed button reads *Marking…* with a spinner and
  `aria-busy`, and a second press sends nothing (feedback level F1). On a phone every button is at
  least 44 px high and the card stays within the viewport.
- **Previous folder.** Both the end card and the end row offer *Previous folder: ⟨previous
  folder⟩ ‹* just before *Next folder* (the row with Alt+Up), by the same order and skipping rules;
  at the first folder it is absent (BROWSE-003.17).
- **Keys.** Alt+Down opens the next folder, Alt+Up the previous one, from the grid and the loupe,
  in both views. Alt+Shift+Down marks the open folder done and opens the next one, wherever *Mark
  done* is offered; for a done folder it only opens the next, after the last folder it only
  marks. In the loupe the next folder opens at its first photo, the previous at its last.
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
- **Then** the end card reads "End of 2026-10-12 Dolomites. 42 of 120 decided." with *Next
  folder: 2026-10-13 Seiser Alm ›* and *Back to the grid*, and the photo stays the last one

### BROWSE-003.2 – Next folder opens the next folder at its first photo

- **Given** the end card in the loupe
- **When** the user presses *Next folder: …* (Right Arrow on the card does nothing)
- **Then** the loupe shows the first photo of the next folder and the tree selects that folder

### BROWSE-003.3 – Back to the grid closes the loupe

- **Given** the end card in the loupe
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
- **Then** the end card reads "End of the library." with *Back to the grid* only, and Alt+Down
  does nothing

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

- **Given** the end card of `2026-10-12 Dolomites`, a rateable folder that is not done, whose next
  folder is `2026-10-13 Seiser Alm`
- **When** the user presses *Mark done and open next ›*
- **Then** the buttons read *Mark done and open next ›*, *Mark done*, *Next folder: 2026-10-13
  Seiser Alm ›* and *Back to the grid* before; `PUT …/done` marks `2026-10-12 Dolomites` with the
  toast and *Undo* of FOLDERS-008.15, and the loupe shows the first photo of `2026-10-13 Seiser Alm`

### BROWSE-003.10 – Mark done keeps the folder open

- **Given** the end card or the end row of a folder that is not done
- **When** the user presses *Mark done*
- **Then** the folder is marked as in FOLDERS-008.15, the card or row stays and shows the done
  line with *Reopen* instead of both *Mark done* buttons, and *Next folder* is the primary button

### BROWSE-003.11 – A done folder shows its done state at the end

- **Given** the end card and the end row of a done folder
- **When** they show
- **Then** they show its done line and *Reopen*, which reopens it as FOLDERS-008.18 does, and no
  *Mark done*

### BROWSE-003.12 – Mark done at the end of the library

- **Given** the last folder of the library, rateable and not done
- **When** the end card and the grid's end show
- **Then** the card reads "End of the library." with *Mark done* and *Back to the grid*, and the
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
- **When** the end card shows *Mark done and open next ›* and three more buttons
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
- **Then** both offer *Previous folder: 2026-10-12 Dolomites ‹* before *Next folder*, the row with
  its key Alt+Up; pressing it opens the previous folder, in the loupe at its last photo; for the
  first folder of the library neither offers it, and after the last folder it stands before *Back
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
- **Then** the end card reads "End of ⟨n⟩ folders." with the three counts and *Back to the grid*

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

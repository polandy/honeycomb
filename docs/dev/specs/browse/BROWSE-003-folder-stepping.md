# BROWSE-003 – Folder stepping

- Status: accepted
- Area: browse
- Origin: ADR 0092; mockup `docs/dev/mockup/browse/index.html` (end card, Alt+Up/Down);
  owner approval 2026-12-08
- Depends on: BROWSE-001, LOUPE-001, GRID-001, KEYS-001, XMP-008

## Purpose

Viewing a library goes folder after folder. At the end of one folder the next is one key or one
tap away, in the loupe and in the grid, without going back to the tree.

## Behaviour

- **Order.** The previous and next folder are the neighbours of the open folder in the folder
  tree's order (BROWSE-001), depth first, skipping folders without photos of their own.
- **End card.** In the loupe, Right Arrow or a swipe past the last photo shows the end card over
  the photo: "End of ⟨folder⟩. ⟨n⟩ of ⟨m⟩ decided." with *Next folder: ⟨next folder⟩ ›* and *Back
  to the grid*; Right Arrow on the card opens the next folder. In the grid a row below the last
  row reads "End of ⟨folder⟩" with the button *Next folder: ⟨next folder⟩ ›* and its key Alt+Down.
  After the last folder of the library the card reads "End of the library." with *Back to the
  grid* only.
- **Keys.** Alt+Down opens the next folder, Alt+Up the previous one, from the grid and the loupe,
  in both views. In the loupe the next folder opens at its first photo, the previous at its last.
- **Leaving.** A folder step leaves the folder like any folder switch: waiting sidecars are
  flushed first (XMP-008). The loupe moves only once the next folder has listed; when a write
  failed and the switch asks (XMP-008.26), the loupe stays on its photo.
- **One folder only.** Stepping and the end card need the open folder set to be one folder of the
  tree; for several folders, *Recent* or an Immich connection the loupe stops at the last photo,
  the grid shows no end row and Alt+Up/Down do nothing.
- **Shortcut sheet.** Alt+Up and Alt+Down are listed under *Views and photos* as "Previous folder"
  and "Next folder"; *Shift* with `X`, `U` or a digit and Caps Lock read as deciding and going to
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
- **When** the user presses *Next folder: …* or Right Arrow again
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

## Out of scope

- A "previous folder" card at the top of a folder: later.
- What a folder switch writes: XMP-008.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created from the approved Browse and Search concept (ADR 0092). |
| 2026-12-08 | Stepping and the end card need one folder of the tree; the shortcut sheet lists the folder keys under *Views and photos* (B3). |
| 2026-12-08 | The loupe moves only once the next folder listed, and stays when the switch asks (BROWSE-003.8). |

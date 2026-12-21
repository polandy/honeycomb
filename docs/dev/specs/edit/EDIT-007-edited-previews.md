# EDIT-007 – Edited thumbnails and the *Edited* mark

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Edited thumbnails, decisions 36 to 42),
  ADR 0124, mockup `docs/dev/mockup/minimal-edit/` (`*-grid.png`, `phone-filmstrip.png`); build
  steps E17, E18, E23
- Depends on: EDIT-001, EDIT-002, IMAGES-001, GRID-001, GRID-002

## Purpose

Wherever honeycomb shows a small picture of a photo that has an edit, it shows the edited look, so
the grid reads as the owner left it. An unedited photo is untouched by all of this.

## Behaviour

Every thumbnail reads the edit from the XMP cache row (EDIT-001.16). An edited one is rendered in
the browser by the same pipeline as the loupe, from a preview tier Nextcloud already serves, by one
shared component and one shared WebGL context; nothing is written for it. The source tier is chosen
for the result, so a tight crop takes the next larger preview. Stages whose radius depends on the
picture's size take it relative to the full picture. The result is kept as an encoded image in a
cache bounded by bytes (least recently used first out) under the key **file id + source version
(etag) + edit digest + size tier + pipeline version**; it is made again exactly when its key
changes. Thumbnails on screen are rendered first, one per frame slot; one that left the screen
leaves the queue.

The *Edited* mark is a small round badge with a sliders glyph in a corner, a shape rather than a
colour, visible on light and dark pictures, never over the Pick and Reject marks, not a button; its
corner is settled in step E18 against the marks a tile already carries.

An edited RAW picture (EDIT-010) is rendered from its proxy where the device has it, else as the
approximate preview on the rendered file (EDIT-012.1, .2); which of the two is part of the key.

Outside honeycomb (Nextcloud Files and Photos, a synced folder, a share link) thumbnails show the
original; Export (EDIT-008) is the way to get edited pixels there.

## Acceptance criteria

### EDIT-007.1 – Grid and filmstrip show the edit

- **Given** a photo edited with Auto and a 1:1 crop
- **When** the user taps *Done* and looks at the grid and the filmstrip
- **Then** its tile and its filmstrip thumbnail show the edited look, the tile turns square, and
  both carry the *Edited* mark

### EDIT-007.2 – Every other small picture shows it too

- **Given** an edited photo
- **When** it appears in a series or similar-photo group, Duplicates, Browse, a dialog or a toast
- **Then** its thumbnail shows the edit and the mark; a convention check fails when a component
  other than the shared one builds a preview URL for an image

### EDIT-007.3 – The mark is named

- **Given** an edited photo's thumbnail
- **When** a screen reader reads it
- **Then** the mark's accessible name is "Edited" and the thumbnail's name ends in ", edited"

### EDIT-007.4 – The *Edited* filter

- **Given** a folder with three edited photos of four
- **When** the user turns on the grid filter *Edited*
- **Then** the grid lists exactly those three

### EDIT-007.5 – A change shows at once

- **Given** an edited photo whose thumbnail is visible
- **When** the user taps *Done*, steps on inside Edit, pastes, copies to next, undoes or redoes
- **Then** the thumbnail renders the new edit at once, while the save runs beside it; a failed save
  returns the state and the thumbnail to the last saved edit and the toast says so

### EDIT-007.6 – Reset shows the original

- **Given** an edited photo
- **When** the user resets its edit
- **Then** the thumbnail is the unedited preview again, the mark disappears, and nothing is
  rendered; undo brings the edited thumbnail and the mark back

### EDIT-007.7 – A change from outside arrives with the cache

- **Given** a sidecar whose edit was changed by another program or device
- **When** the folder is loaded again
- **Then** the thumbnail shows the new edit

### EDIT-007.8 – The key changes with what matters only

- **Given** an edited photo
- **When** its edit, its etag, its orientation, the size tier, the pipeline version or, for a RAW
  picture, its source (proxy or rendered file) changes
- **Then** its key changes, and it stays the same while none of them changes; a neutral edit gives
  the plain key of an unedited photo

### EDIT-007.9 – An unedited photo costs nothing

- **Given** a grid of unedited photos
- **When** the user scrolls through it
- **Then** no WebGL context is created and no render is requested

### EDIT-007.10 – Never the unedited picture first

- **Given** an edited thumbnail waiting for its render
- **When** it is shown
- **Then** a neutral placeholder of the result's shape stands in, never the unedited picture; a
  thumbnail already shown keeps its old render until the new one is ready

### EDIT-007.11 – Without WebGL2 the mark stays honest

- **Given** a browser without WebGL2, or a lost context that cannot be restored
- **When** an edited photo's thumbnail is shown
- **Then** it shows the unedited preview with the mark, and the loupe says once that edits cannot be
  shown on this device

### EDIT-007.12 – A tight crop stays sharp

- **Given** a crop that keeps a quarter of the picture
- **When** its thumbnail is rendered
- **Then** it is rendered from the next larger preview tier

### EDIT-007.13 – The cache is bounded

- **Given** more rendered thumbnails than the cache's byte bound holds
- **When** another one is added
- **Then** the least recently used ones leave until the bound holds

### EDIT-007.14 – Visible first

- **Given** render requests for thumbnails on and off screen
- **When** the queue serves them
- **Then** the visible ones go first, one per frame slot, and a thumbnail that left the screen is
  dropped from the queue

## Out of scope

Edited previews in Nextcloud Files or Photos, a cache that survives a reload (Later), and
server-side rendering (ADR 0124).

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-21 | The source of a RAW picture's thumbnail joins the key (ADR 0125, task T00) |

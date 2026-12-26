# EDIT-007 – Edited thumbnails and the *Edited* mark

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Edited thumbnails, decisions 36 to 42),
  ADR 0124, mockup `docs/dev/mockup/minimal-edit/` (`*-grid.png`, `phone-filmstrip.png`); tasks
  T17, T18, T23
- Depends on: EDIT-001, EDIT-002, IMAGES-001, GRID-001, GRID-002

## Purpose

Wherever honeycomb shows a small picture of a photo that has an edit, it shows the edited look, so
the grid reads as the owner left it. An unedited photo is untouched by all of this.

## Behaviour

Every thumbnail reads the edit from the XMP cache row (EDIT-001.16). An edited one is rendered in
the browser by the same pipeline as the loupe, from a preview tier Nextcloud already serves, by one
shared component and one shared WebGL context, the loupe's; nothing is written for it. The source
tier is chosen for the result: the 256 px preview, or the 1024 px one once the short side of the
part the crop keeps would be enlarged by more than a quarter. There is no larger one for a
thumbnail. The preview loads through the page's image loads like any other and is never put on the
page itself. Stages whose radius depends on the
picture's size take it relative to the full picture. The result is kept as an encoded image in a
cache bounded by bytes (least recently used first out) under the key **file id + source version
(etag) + edit digest + orientation + size tier + pipeline version + source part**; it is made again
exactly when its key changes. The bound is 64 MB of JPEGs of quality 0.85; a picture that leaves the
cache while a thumbnail shows it is freed once none does. Thumbnails on screen are rendered first,
one per frame slot; one that left the screen leaves the queue. The first picture on a device takes
long, seconds on a slow one, as the graphics device builds the pipeline: the page asks between
frames whether it is drawn and never waits for it in one go, for a thumbnail as for the loupe's
edited photo. A device the browser took away starts again with a first picture, and one that failed
does not count: the next photo's is waited for. A thumbnail is encoded in memory, not on the device.

The tile keeps its square: a 1:1 crop fills it, any other shape stands in it as an unedited photo of
that shape does. Until the cache rows of a folder are read, and a changed sidecar is read again
(XMP-006.7), which photo is edited is not known and a tile shows its ordinary preview; from then on
.10 holds. A preview that does not load gives the tile its error state (GRID-001.23), and a retry
loads it again; a render already kept shows without the network. A photo the user may only read
shows its edit and mark like any other.

The *Edited* mark is a small round badge with a sliders glyph in a corner, a shape rather than a
colour, visible on light and dark pictures, never over the Pick and Reject marks, not a button: a
tap on it reaches the photo. On a tile it is 22 px in the top corner at the inline end; the lock and
the ambiguous-name mark keep that corner, and it moves 24 px further down for each of them. In the
filmstrip it is 16 px in the top corner at the inline end, above the flag mark at the bottom. Every
other small picture carries the 16 px mark in its top corner at the inline end, but a series card,
whose top corners hold its buttons, carries it in the bottom corner at the inline end. A folder's
cover shows the edit and carries no mark.

The filter *Edited* is a chip in its own group *Edit* of the filter bar (GRID-002.19).

Outside the open folder the small picture's own view names the sidecars of each photo: Duplicates
and the loupe's copies name them among a copy's files, the rejects and RAW reviews, the similar
photos (DUPLICATES-009) and both sides of a pair of the selection folders (SELFOLDERS-002) list
their ids. Their cache rows are asked for in one request for all the pictures a view shows at once;
an id without a row, or a photo without a sidecar, is unedited, as is a sidecar whose settings
change nothing, and a request that fails shows the plain pictures and is logged, without a message.
So a folder honeycomb never listed shows its photos unedited there. Of several sidecars the first
one the view names that holds an edit counts, and the user's later turn is not applied. A cropped
edit needs the photo's orientation, which the answers do not carry: its folder is listed once for it
(LISTING-001), and the photo stays plain where that fails. The previews read for the size of edited
photos load four at a time. A folder's cover reads the sidecar ids from the folder's summary
(FOLDERS-005.35) and reads the edits again once the folder was summarised anew; a preview that lost
its sidecars shows the plain picture. A cover reads and renders its edits only once it has come into
view.

Every small picture is drawn by `EditedThumb`, which also draws the unedited preview.
`scripts/thumbnails.sh` fails on any other component that binds an image source to a preview URL
(an Immich picture, from Immich's own URL, and a large view that also draws `EditedPicture` are not
such a picture).

The compare view draws an edited photo large, through the loupe's `EditedPicture`, and sizes its
pane by the part the crop keeps. Its focus peaking, clipping marks and histogram keep measuring the
**original's** pixels. Of a cropped or turned photo, peaking and the sharper hint measure the
rectangle of the original that covers the shown part, peaking and clipping lie over the drawn
picture, turned and cropped with it, and *Face* and *Eyes* jump to where the face is drawn. Its
navigator is a small picture like any other.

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
- **When** it appears in a series or similar-photo group, Duplicates, Browse, a folder's cover, a
  dialog or a toast
- **Then** its thumbnail shows the edit and the mark (a folder's cover the edit only); a
  convention check fails when a component other than the shared one builds a preview URL for an image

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

### EDIT-007.15 – A cover reads its edits once it is near

- **Given** a folder's cover with an edited picture that has not come into view
- **When** it comes into view
- **Then** its edit is read and rendered then, not before, and the cover stops watching for it

### EDIT-007.16 – The page stays usable while the first picture is drawn

- **Given** a folder with edited photos and a device that has not drawn an edit yet
- **When** the first thumbnail, or the loupe's edited photo, is rendered
- **Then** the page asks between frames until the device has drawn it, reads no pixel before that,
  and shows the picture then; an edit or a photo chosen meanwhile is the one that shows
- **And** when that first picture fails, only its own photo fails; the next one is waited for the
  same way

## Out of scope

Edited previews in Nextcloud Files or Photos, a cache that survives a reload (Later), and
server-side rendering (ADR 0124).

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-21 | The source of a RAW picture's thumbnail joins the key (ADR 0126, task T00) |
| 2026-12-24 | Grid and filmstrip (task T18): .1, .3 to .14; the mark's corners, the tiers, the cache's bound, the tile before the cache rows are read; .2 comes with T23, the RAW source with the RAW tasks |
| 2026-12-24 | Every other small picture and the compare view (task T23): .2, without folder covers; dialogs that show Immich pictures have no edit |
| 2026-12-25 | Folder covers show the edit, without the mark (.2, FOLDERS-005.35) |
| 2026-12-26 | The page stays usable while the device draws its first picture (task honeycomb-761): .16 |

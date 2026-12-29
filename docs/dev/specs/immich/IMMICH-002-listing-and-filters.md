# IMMICH-002 – Listing, filters and counts

- Status: accepted
- Area: immich
- Origin: ADR 0041, ADR 0044; Phase 1 mockup and the owner's sign-off condition of
  2026-11-20, [mockup](../../mockup/immich/index.html)
- Depends on: IMMICH-001, IMMICH-003, GRID-001, LOUPE-001

## Purpose

The grid and the loupe show one connection's upload library, however large, page by page: only
what is on screen is loaded, and every number comes from the server.

## Behaviour

- **The listing** (`POST …/immich/{connectionId}/assets`, ADR 0044) answers a page of at most
  `size` entries (1 to 250, default 100), newest capture time first, ties by asset id, with a
  `nextCursor` and a `previousCursor`. Only the upload library is listed; external libraries,
  trashed, archived, hidden and locked assets, audio and other files are left out. An upload
  during the paging shifts no page; it shows once the listing starts over.
- **From an asset:** a first request with `from` (`{"assetId", "takenAt"}`, no cursor) starts the
  page at that asset, uploads of its second split at it by asset id, or at the next older upload
  when the listing no longer holds it. Its `previousCursor` pages the newer entries, oldest of
  them last, until it answers `null`. `from` with a cursor, a malformed `from`, or `from` under a
  decision filter that admits decided assets only is a bad request.
- **An entry** is one picture: a live photo is one entry of kind `live`, a stack shows its
  primary asset with the stack's size. The grid groups entries under day headers.
- **Tile pills:** a tile shows at its top left *LIVE* for a live photo, ▶ and the duration for a
  video (`m:ss`, `h:mm:ss` from an hour, whole seconds; ▶ alone without a duration) and the
  stack's size for a stack, in place of the folder grid's file kind chip, which an asset never has.
- **Infinite scroll:** the grid loads the first page on open and the next one when its last loaded
  row comes within one screen of the viewport. Only tiles in or near the viewport load previews
  (`size=thumbnail`); the loupe shows `size=preview`. A page under a decision filter may be short
  or empty with a `nextCursor`; the grid asks again until it fills the screen or the cursor ends.
- **Loupe and filmstrip past the page:** stepping or swiping to within twelve entries of the last
  loaded one loads the next page; the filmstrip shows its neighbours as they arrive, and the
  counter *k / N* uses the server's total. A loupe opened at the resume position shows *N pictures*
  until the newer pages are loaded, since a page started at an asset carries no offset. The newer
  page loads when the loupe comes within twelve entries of the first loaded one, or on *Show newer
  photos* above the grid; the loupe stays on its asset as the page goes before it.
- **Filters:** time (*Last 7 days*, the months with uploads among the current month and the eleven
  before it, in the browser's time zone, *All phone uploads*; the current month by default),
  device (camera models and *No camera data*, any number), kind (*Photos*, *Motion photos*,
  *Videos*, and *Screenshots* and *Messenger images* of IMMICH-006, any number) and the flag filter
  of GRID-002 with its rating filter. Groups combine with AND, chips in a group with OR. Changing a
  filter starts the listing over.
- **The filter bar** shows the rating group of the folder filter bar (GRID-002.3) first, then
  the time, device and kind options as chips in its style, each with its count once the counts
  arrive; while they are asked
  again the device chips stay, and a model once listed keeps its chip, counted 0, until another
  connection or album opens, so no chip moves while filtering. *Clear filters* shows only while a filter
  differs from its default and brings back every default, the flag filter's included.
- **Kept per connection:** the chosen filters are stored in the view state (LOUPE-003.10) and come
  back when the connection opens again, on any device. A time left on the current month follows
  the calendar; a stored month no longer among the time options, or a value the app cannot read,
  falls back to its default.
- **Decision filters:** when the filter admits undecided assets, the listing pages Immich and
  leaves out the decided ones it refuses. When it admits decided assets only (*Picked* or
  *Rejected* alone, a rating above 0, a colour label), the listing pages the matching decisions by
  the capture time saved with them, newest first, and asks Immich for those assets by id. The
  grid, the listing, the counts and the decision query judge a decision by one rule: the flag is one
  of the chosen flags, the rating compares with the chosen stars, the colour label is one of the
  chosen labels (none passes no label chip).
- **A decision the filter refuses** takes the picture out of the grid without a request: when the
  loupe closes, or at once when the loupe is not open (an undo from the grid). While the loupe is
  open the picture stays, so the filmstrip and *k / N* do not jump. Undo and redo bring it back
  the same way; a page left short still loads the next one.
- **Counts** (`POST …/counts`): the toolbar's *N of M pictures · K decided* (`matching`, `total`,
  `decided`), the flag chips'
  numbers, and each time, device and kind option's number, all from the server for the active
  filters; a facet counts under the filters of the other groups. The device options are Immich's
  camera models with at least one upload under those filters, and every chosen one. At most 50
  time options are counted per request. A decision changes the counts in place without a request;
  a change of a filter asks again.
- **Previews** go through honeycomb (`GET …/assets/{assetId}/image`), cached by the browser for a
  year under a URL that names the asset's `updatedAt`.
- **Capabilities off:** no series, similarity, tags, delete, move, *Remove RAWs*, *Keep RAW* or
  XMP for an Immich source; their buttons, keys and menu entries do not show.
- **Empty view:** "No photos match. Change the time, device or flag filter." with *Clear filters*,
  which shows the default filters again from the listing's start; on the default filters it does
  not show, since it would change nothing.
- **A failed page** keeps the pages already shown and offers *Try again* at the end of the grid;
  the error names the state (IMMICH-001), never Immich's text, and says the photos above stay;
  a failure without a connection state says *Could not load more photos.*

## Acceptance criteria

### IMMICH-002.1 – A page and its cursor

- **Given** a connection with 250 uploads
- **When** the listing is asked with `size` 100 and then with each `nextCursor`
- **Then** three pages of 100, 100 and 50 arrive, newest first, no asset twice or missing, and the
  last `nextCursor` is `null`

### IMMICH-002.2 – Ties on one second

- **Given** several uploads with the same capture time across a page boundary
- **When** the pages are read
- **Then** they are ordered by asset id and each appears once

### IMMICH-002.3 – Upload library only

- **Given** Immich assets in the upload library, in an external library, in the trash bin and in
  the archive
- **When** the listing is read
- **Then** only the upload library's visible photos and videos appear

### IMMICH-002.4 – Entry fields

- **Given** a photo, a live photo, a video and the primary asset of a stack of three
- **When** they are listed
- **Then** each is one entry with `assetId`, `name`, `takenAt`, `cameraModel`, `kind` (`photo`,
  `live`, `video`, `screenshot` or `messenger`), `kindRule` (IMMICH-006), `width`, `height`,
  `duration` (`null` for photos), `stackSize` (3 for the stack, `null` otherwise), `updatedAt`, its
  decision (IMMICH-003) and `written`, what was last written to Immich for it (IMMICH-004.32)

### IMMICH-002.5 – Malformed request

- **Given** a `size` outside 1 to 250, an unknown kind or flag, a rating op other than *atLeast*,
  *atMost* or *exactly*, a cursor of other filters or another connection or one the server did
  not sign, or more than 20 devices
- **When** the listing is asked
- **Then** the answer is `400` `request`

### IMMICH-002.6 – Infinite scroll

- **Given** a library of 1,000 uploads and a grid that shows 40 tiles
- **When** the grid opens and the user scrolls to the end
- **Then** the first page loads on open, each further page only when the last loaded row comes
  within one screen, and at the end every upload has been shown once

### IMMICH-002.7 – Only visible tiles load previews

- **Given** a loaded page of 100 entries and a viewport of 40 tiles
- **When** the grid renders
- **Then** only the tiles in or near the viewport request their thumbnail

### IMMICH-002.8 – Short pages

- **Given** a flag filter that drops every entry of the next Immich page
- **When** the grid needs more entries
- **Then** it asks again with the `nextCursor` until entries arrive or the cursor ends, and shows
  no empty gap

### IMMICH-002.9 – Loupe past the page

- **Given** the loupe on the 90th of 100 loaded entries of 1,000
- **When** the user steps forward
- **Then** the next page loads, stepping goes on past the 100th without a stop, and the counter
  says *91 / 1,000*

### IMMICH-002.10 – Filmstrip past the page

- **Given** the loupe near the end of the loaded entries
- **When** the next page arrives
- **Then** the filmstrip shows the new neighbours

### IMMICH-002.11 – Time filter

- **Given** uploads in October and November
- **When** the user chooses *October 2026*
- **Then** the listing starts over with October's uploads only; *November 2026* is the default in
  November

### IMMICH-002.12 – Device and kind filters

- **Given** uploads from two camera models, some without camera data, and of every kind
- **When** the user ticks one model and *No camera data*, and *Videos*
- **Then** only videos of that model or without camera data show, merged newest first

### IMMICH-002.13 – Counts from the server

- **Given** 3,660 uploads of which 248 are decided, and a grid that has loaded 100
- **When** the toolbar renders
- **Then** it shows the server's numbers (*N of 3,660 pictures · 248 decided*), not the loaded
  page's, and the flag chips carry the server's flag counts
- **Given** 100 uploads of which 30 rejects were written back, so Immich holds them in its trash
  bin, and 10 picks
- **When** the toolbar renders
- **Then** it shows 70 pictures, 10 picked, 0 rejected and 60 undecided; the rows of trashed and
  archived assets count in no flag, rating or label group, and no number goes below 0
- **Given** a rejected asset that Immich holds in its trash bin or archive, though honeycomb never
  wrote it
- **When** a listing finds the asset held but not shown, and later, after the user restored it in
  Immich, shows it again
- **Then** the first listing marks its row hidden and the second clears the mark; a deleted asset's
  row is removed, not marked; the counts follow the mark only once a listing has seen the change

### IMMICH-002.14 – Filter numbers

- **Given** a device filter on one model
- **When** the counts arrive
- **Then** each time option counts that model's uploads, each device option counts its own under
  the time and kind filters, and each kind option its own under the time and device filters

### IMMICH-002.15 – A decision updates the counts

- **Given** an unflagged picture
- **When** the user picks it
- **Then** *Picked* counts one more and *Unflagged* one less at once, without a counts request

### IMMICH-002.16 – Previews through honeycomb

- **Given** a tile and the loupe
- **When** they show an asset
- **Then** the tile requests `size=thumbnail`, the loupe `size=preview`, both from honeycomb's
  image route with `v` set to the asset's version (IMMICH-002.42), answered with
  `Cache-Control: private, max-age=31536000, immutable`; the browser makes no request to Immich

### IMMICH-002.17 – Capabilities off

- **Given** an open Immich connection
- **When** the grid, the loupe, the ⋯ menu and the shortcut sheet render
- **Then** none offers series, similarity, tags, delete, move, *Remove RAWs*, *Keep RAW* or XMP,
  and their keys do nothing

### IMMICH-002.18 – Empty view

- **Given** filters no upload passes
- **When** the counts say 0
- **Then** the grid says "No photos match. Change the time, device or flag filter." and offers
  *Clear filters*, which shows the default filters again from the listing's start; on the default
  filters (the rating comparison aside) it offers no *Clear filters*

### IMMICH-002.19 – A failed page (gap)

- **Given** two loaded pages and an Immich that stops answering
- **When** the grid asks the third
- **Then** the two pages stay, the end of the grid names the state (*Immich unreachable. The
  photos above stay.*) and offers *Try again*, which asks the same cursor again

### IMMICH-002.20 – Preview of an unknown asset

- **Given** an asset id Immich does not know, or the key may not read
- **When** its preview is asked
- **Then** the answer is `404` `unknown-asset`

### IMMICH-002.21 – An upload during the paging

- **Given** a listing whose first page has been read
- **When** a new asset reaches Immich before the next page is asked
- **Then** the next pages neither repeat nor skip an asset, and the new one is in the first page
  of the next start

### IMMICH-002.22 – Paging under a decision filter

- **Given** five uploads of which three are picked
- **When** the listing is asked for *Picked* with `size` 2 and then with the `nextCursor`
- **Then** two pages of 2 and 1 picked entries arrive, newest first, each carrying its decision,
  and the last `nextCursor` is `null`

### IMMICH-002.23 – Decided entries a filter refuses

- **Given** a picked, a rejected and an undecided upload
- **When** the listing is asked for *Picked* and *Unflagged*
- **Then** the picked and the undecided entry arrive, the rejected one does not

### IMMICH-002.24 – Device options

- **Given** camera models of which one has no upload under the time and kind filters
- **When** the counts are asked, once without a device filter and once with that model chosen
- **Then** the model is left out the first time and counts 0 the second

### IMMICH-002.25 – Malformed counts request

- **Given** a counts request with malformed filters, a malformed time option or more than 50
- **When** it is sent
- **Then** the answer is `400` `request` and Immich is not asked

### IMMICH-002.26 – Time options

- **Given** 20 November 2026 and uploads in November, September and in 2024
- **When** the time options are counted
- **Then** the request counts *Last 7 days*, the thirty years from 2026 back to 1997, the twelve
  months of the chosen year (2026 for the default *November 2026*) and *All phone uploads*; the
  year row shows *Last 7 days*, *2026*, *2024* and *All phone uploads*, a year counted 0 only while
  it is chosen or the current year, and the month row *All of 2026* and *Jan* to *Dec* of 2026
  with *Sep* and *Nov* enabled (IMMICH-007)

### IMMICH-002.27 – Counter at the resume position

- **Given** a loupe opened at the resume position, with newer entries not yet loaded
- **When** the counter renders
- **Then** it says *N pictures* with the server's total, and *k / N* once the newer pages are loaded

### IMMICH-002.28 – A decision the filter refuses leaves the grid

- **Given** the default flag filter (*Picked* and *Unflagged*) and the loupe on an unflagged
  picture
- **When** the user rejects it and closes the loupe
- **Then** the grid no longer shows it, without a new listing request, and *Rejected* counts one
  more; while the loupe was open the picture stayed in the filmstrip; an undo brings it back in
  its place, and with *Rejected* pressed it shows

### IMMICH-002.29 – One rule for the decision filters

- **Given** the decision filters (flags, a rating *atLeast*, *atMost* or *exactly*, colour labels)
  and a decision, as the shared vectors in `tests/fixtures/decision-filter/vectors.json` list them
- **When** the grid's filter, the server's check and the decision query each judge the decision
- **Then** all three admit it or all three refuse it, as the vector says

### IMMICH-002.30 – The filter bar

- **Given** counts with two camera models, uploads without camera data and every kind
- **When** the filter bar renders
- **Then** it shows the groups *Time*, *Rating*, *Kind* and *Device* in that order: the year and
  month rows (IMMICH-007), *Photos*, *Motion photos*, *Videos*, *Screenshots* and *Messenger
  images*, and *Pixel 9 Pro*, *SM-S918B*
  and *No camera data*, each with its count; choosing *Oct* or ticking a chip starts the listing
  over with that filter in the request

### IMMICH-002.31 – Clear filters

- **Given** the default filters
- **When** the filter bar renders
- **Then** *Clear filters* shows, disabled, so nothing shifts once it applies; once a device, kind,
  time, rating or flag differs from its default it is enabled, and pressing it brings back every
  default and starts the listing over

### IMMICH-002.32 – Filters kept per connection

- **Given** *Videos* and *October 2026* chosen for one connection
- **When** the connection opens again, in another browser
- **Then** both apply from the first request; another connection opens on its own stored filters
  or the defaults; a stored current month is the new current month once the month changed; a
  year or month older than the thirty counted years, an unknown kind or a malformed value falls
  back to its default; a failed read opens on the defaults

### IMMICH-002.33 – Filter options at the edges

- **Given** no uploads at all, a chosen camera model the counts no longer list, and a chosen month
  counted 0
- **When** the counts arrive
- **Then** no device chip shows but the chosen model, counted 0 and still able to be unticked;
  every kind counts 0; the chosen month stays with 0; while the counts are asked no number shows
- **Given** two camera models listed since the connection opened
- **When** a chosen kind leaves neither an upload
- **Then** both chips stay in place, counted 0, *No camera data* last

### IMMICH-002.34 – Paging from an asset

- **Given** a listing opened `from` an asset that shares its second with two other uploads
- **When** the first page and then the pages of its `previousCursor` are asked
- **Then** the first page starts at the asset, the same-second uploads before it by asset id come
  on the newer pages, every entry shows once, and the last newer page answers `previousCursor`
  `null`; a newer page that adds nothing is followed by the next one at once, and a failed one
  offers *Try again* at its cursor

### IMMICH-002.35 – A malformed `from`

- **Given** a listing request
- **When** it carries `from` with a cursor, a `from` without an asset id or capture time, or
  `from` under *Picked* alone
- **Then** the answer is a bad request and Immich is not asked

### IMMICH-002.36 – The rating filter

- **Given** an Immich connection with a picture rated two stars
- **When** the user picks *2★* in the filter bar's rating group and cycles the comparison
- **Then** the listing starts over with the rating `atLeast` 2, then `atMost` 2, in the request
  and only the pictures that pass show; *Clear filters* shows, and *Any* or the pressed star chip
  turns the filter off

### IMMICH-002.37 – Tile pills

- **Given** a photo, a live photo, a video of 12.5 seconds and the primary asset of a stack of three
- **When** the grid shows them
- **Then** the live photo's tile shows *LIVE*, the video's ▶ *0:12*, the stack's *3*, the photo's
  none, each at the top left without a file kind chip, and the tile's label names the kind and the
  stack

### IMMICH-002.38 – Folding the filter bar

- **Given** the Immich source with its filter bar shown
- **When** the user presses *Filters* in the toolbar, and again
- **Then** the bar hides and shows again, the button's `aria-expanded` following it; the filters
  keep applying while the bar is folded. From 900 px of screen width the bar opens and closes with
  the disclosure motion, below it is a bottom sheet (IMMICH-007)

### IMMICH-002.39 – One toolbar row

- **Given** the Immich source on a desktop (1440 px) and on a tablet in portrait (1024 px, where
  the navigation leaves the toolbar 700 px), with a connection with *Write to Immich*
- **When** the toolbar renders
- **Then** it holds one row: the flag chips, the count, then *Filters*, *Select* and *Write to
  Immich*, the three buttons built from the folder grid's toolbar (same icons, pressed state and
  badges); the *Filters* badge counts the filters off their default, the *Select* badge the
  selected pictures, and *Write to Immich* has an upload icon, its label and the pending count as
  a badge, disabled at 0 pending, named with the count (*Write to Immich: 3*)
- **When** the toolbar's own width is below 900 px
- **Then** the count shortens to *N of M · K decided* and *Write to Immich* keeps its icon and
  badge, its name in the tooltip and the accessible name; the row stays one row in any font, the
  count ending in an ellipsis where it does not fit
- **When** the toolbar's own width is below 600 px
- **Then** the row stays one: the navigation toggle, the flag chips (icon and count, the folder
  grid's compact look), *Filters*, *Select* and *Write to Immich*; the count leaves the row and is
  the first line of the filter sheet, *N of M photos · K decided* with the matching count in bold,
  and the summary row over the grid names the matching count (IMMICH-007);
  the badges sit on their icons' corners and the chips pad 6 px, so every target stays 44 px on
  touch
- **When** the chips with their counts do not fit that row (measured, so a larger font or a
  seven-digit count is handled)
- **Then** the chips show their icons only; each keeps the count in its accessible name and tooltip

### IMMICH-002.40 – Counts are kept a few seconds

- **Given** the counts and the camera models asked twice within five seconds
- **When** the second ask has the same user, connection and filters
- **Then** it is answered from the cache with the decisions still read fresh; another filter,
  connection or user asks Immich again, and a failed ask is never kept

### IMMICH-002.41 – Only a small raster image is proxied

- **Given** Immich answers a preview with a type other than JPEG, WebP, PNG, AVIF or GIF (also
  with parameters or in capitals), or with a body over 10 MB
- **When** its preview is asked
- **Then** the answer is `502` `version` and nothing is passed on; an allowed image is answered with
  its bare type and `X-Content-Type-Options: nosniff`

### IMMICH-002.42 – An edited asset shows its new image

- **Given** an asset Immich has edited or whose thumbnail it has regenerated, so its `updatedAt`
  changed
- **When** the browser asks honeycomb for its image
- **Then** the URL carries `v`, the `updatedAt` with every character outside `A-Za-z0-9_-`
  replaced by `-` and cut to 128 characters, and is a new URL, so the browser asks again; an
  asset without `updatedAt` has no `v`; the answer is `Cache-Control: private, max-age=31536000,
  immutable` only with a `v` and `private, max-age=300` without; a `v` with other characters or
  over 128 is `400` `request`, and the server never uses `v` to fetch

## History

| Date | Change |
|---|---|
| 2026-12-12 | Years and months in the time group, the order *Time*, *Rating*, *Kind*, *Device*, *Clear filters* always shown and disabled on the defaults, the bottom sheet below 900 px (.26, .30, .31, .32, .38, .39, IMMICH-007) |
| 2026-12-10 | One toolbar row below 600 px: the count moves into the filter bar, the chips drop to icons only when they do not fit (.39, mockup variant A) |
| 2026-12-07 | The image URL carries the asset's version and only a versioned answer is immutable (.42) |
| 2026-12-04 | The preview proxy passes five raster types up to 10 MB with `nosniff` (.41, review 2026-12-02 I6) |
| 2026-12-04 | Counts cached for five seconds (.40, review 2026-12-02 I4) |
| 2026-11-24 | The empty view offers *Clear filters*, hidden on the default filters (#380, owner) |
| 2026-11-26 | Tile pills for live photos, videos and stacks; the failed page names the connection's state (.19, .37) |
| 2026-11-30 | *Filters* folds the filter bar away (.38, owner acceptance) |
| 2026-12-01 | The toolbar holds one row built from the folder grid's toolbar parts (.39, owner acceptance) |
| 2026-12-29 | *Screenshots* and *Messenger images* join the *Kind* group (IMMICH-006); a listed camera model keeps its chip, counted 0 (.30, .33) |

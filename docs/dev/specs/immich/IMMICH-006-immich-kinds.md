# IMMICH-006 – Immich kinds

- Status: implemented
- Area: immich
- Origin: ADR 0077 (`0077-immich-as-a-growing-data-source.md`, items 3 and 4), ADR 0044,
  ADR 0041; `TODO.md` item *Immich kinds*
- Depends on: IMMICH-001, IMMICH-002, IMMICH-003, IMMICH-005

## Purpose

The *Kind* filter of the Immich source offers two more kinds, *Screenshots* and *Messenger images*,
which Immich cannot filter itself. A server-side classification makes them countable, so the user
can cull the phone's clutter apart from its photos. Further kinds are proposed here for the owner
to pick.

Accepted by the owner on 2026-12-07 (ADR 0077). Criteria 1 to 14 are the chosen scope (ADR 0077,
item 4). The owner picked no further kind for now; the best later candidate is
*RAW and other formats* (2026-12-07).

## Behaviour

- **Kinds today** are `photo`, `live` and `video` (ADR 0044). This spec adds `screenshot` and
  `messenger` as two more values of the same facet and the same search branch (ADR 0077, item 3).
- **One kind per asset.** An image asset that the classifier matches is counted and listed as that
  kind and no longer as `photo`; a screenshot wins over a messenger image. A video or a live photo
  is never classified. So the options of the facet never overlap and their counts add up to
  `total`.
- **The classifier** is one PHP class with one table of patterns, tested by data (ADR 0077,
  item 4). *Screenshot*: the original file name starts with `Screenshot`, `Screen Shot` or
  `Bildschirmfoto`, or the asset is a PNG with no camera make or model. *Messenger image*: the file
  name matches a messenger scheme (`IMG-YYYYMMDD-WA…`, `signal-…`, `FB_IMG_…`, `photo_…@…`,
  `received_…`) and the asset has no camera make or model. Each row of the table names its rule;
  the matched rule is stored with the kind.
- **The classification job** is a background job in the pattern of ADR 0072: per connection it
  pages Immich's metadata search 1000 assets a page and writes `kind` and the rule to
  `honeycomb_immich_assets`; later passes ask only for assets changed since the last one. It
  only reads Immich and writes only honeycomb's own table. The interval is the admin's, in the
  connections file (`classifyEveryHours`, ADR 0042), one hour by default.
- **A pass** goes over the uploads received before it started, oldest capture time first, as
  Immich's search cannot order by `updatedAt`; a later pass filters by `updatedAt` instead, from 5
  minutes before the last pass started. Each page starts at the capture time the last one reached,
  not at an offset, so an asset leaving Immich during a pass hides no other one. An hourly job
  queues a run for each connection whose interval is over or whose pass is open. A run reads at
  most 20 pages, starts no page after 120 s and queues itself again while pages are left, so
  100000 assets take six runs of about 100 requests in all. The place of the open pass is stored
  after every page, and only one run at a time works on a connection.
- **An asset gone from Immich** is in no answer. After each pass honeycomb compares its number of
  classified assets with Immich's own; when they differ, the next pass reads the whole library
  again, at most once a day, and forgets the assets it did not find. Without Immich's count (a key
  without `asset.statistics`) the whole library is read once a day. A decision stays until the
  daily sweep of IMMICH-003.30 removes it, but its asset no longer counts.
- **A PNG** is told by the extension of its file name. A screenshot name wins over camera data.
- **The rules' names** are `screenshot-name`, `png-without-camera`, `whatsapp-name`,
  `signal-name`, `facebook-name`, `telegram-name` and `messenger-name`.
- **A decision keeps the classified kind:** once a pass has seen an asset, a save from a listing
  that still showed the old kind does not change it back.
- **Until the job has finished its first run** for a connection the two options answer
  *not available yet* in the counts (`null`, never `0`) and are not selectable. An asset the grid
  lists before the job reaches it is classified when its page is joined; the grid never shows an
  unclassified asset as a kind of its own.
- **While they are not available,** such an asset is listed and counted as a photo, and the *Kind*
  group says when the two kinds come: in a row of its own in the sheet, at the end of the group's
  one line in the panel, whose height it leaves alone (IMMICH-007.7). A stored filter that names
  one drops it when the counts arrive, or without counts when the listing refuses it, and the
  listing starts over. The kinds are available again only after a finished pass that still has its
  rows.
- **Where a listing pages:** kinds with `photo` among them page from Immich, and an entry whose
  kind is not chosen is left out, so a page can be short. Classified kinds without `photo` page
  from honeycomb's table, together with `live` and `video` when chosen; such a listing cannot start
  `from` an asset (`400` `request`), so *Resume* there opens on the default filters over the whole
  time. In an album they page from Immich too, as the table knows no albums, and the album's other
  photos are left out. An undecided motion photo or video new since the last pass is not in such
  a table page before the next one, so the total of those kinds together counts the table's as
  well. Any other asset new since the last pass is still counted as a photo until the next one, so
  it shows among the photos, already named by its own kind. A decision changes nothing about that,
  as only a pass classifies: an asset no pass reads stays among the photos.
- **Leaving Immich through honeycomb** (*Write to Immich*, *Move to Nextcloud*) takes an asset out of
  the classified counts at once, not at the next pass.
- **Counts** for `screenshot` and `messenger` come from the database joined with the user's
  decisions, with no Immich call per option; the other facets keep their source (IMMICH-002).
- **A classification is a hint,** never a decision: it moves no decision and is never written to
  Immich (IMMICH-004). The info panel shows the *Kind* of every asset and the matched *Rule* of a
  classified one, in words (*Name IMG-YYYYMMDD-WA…, no camera data*).
- **API changes to ADR 0044's body shape,** all additive:
  `filters.kinds` accepts `screenshot` and `messenger`; the answer's `kinds` of the counts gains
  the same two keys, each a number or `null` for *not available yet*; an entry's `kind` can be
  one of them and the entry gains `kindRule` (the matched rule's name, or `null`). The listing
  body and the cursor are unchanged, and honeycomb's own paging mode now also serves the classified
  kinds without photos. **ADR amendment:** the enumeration of `kinds`, the
  counts example and the entry fields in ADR 0044 change, and the nullable count is new; ADR 0077
  already decides the classification, so a short amendment to ADR 0044 pointing to ADR 0077 and
  this spec is enough, no new ADR. The owner approved the amendment on 2026-12-07.
- **Chips stay in place:** a camera model once listed keeps its chip, counted 0, while the connection
  is open, as choosing *Screenshots* leaves only *No camera data* with uploads (IMMICH-002.33).
- **UI words:** *Screenshots* and *Messenger images* are the mockup's labels, and *Not available
  yet* is new; all are in `docs/dev/04-glossary.md`.

## Proposed further kinds

Options, none picked on 2026-12-07 and none built or specified in the criteria; the best later
candidate is *RAW and other formats*. Cost is on top of
the classification job above; accuracy is how often the rule is right without a human check.

| Kind | Rule | Cost | Accuracy | The owner's choice |
|---|---|---|---|---|
| *Videos* of today, split further (slow motion, screen recordings) | Immich's duration, frame rate and `Screenrecording` file names | None beyond the job; one more pattern row | Names exact for Android and iOS screen recordings; slow motion not told by Immich | Whether video sub-kinds are wanted, or the existing `video` suffices |
| *RAW and other formats* (DNG, HEIC, WebP, GIF) | The original file's extension or MIME type, no pattern | Cheapest: Immich knows the type, so a search branch may count it without the job if its pinned version filters by type (to check) | Exact, as the extension is data | Which formats count as a kind, and whether a RAW whose JPEG twin is in Immich (a pair, ADR 0041) is one asset or two |
| *Sidecars* (XMP, AAE) | Immich lists sidecars as files of an asset, not as assets | Needs an extra call per asset or a field the search does not return; the largest cost | Exact when present, but they are no entry of the grid (IMMICH-002.3) | Whether a sidecar is a filter on its asset (*has XMP*) or is left out; nothing is listed as its own entry |
| *Downloads and web images* | File names without camera data (`download`, `images`, hash-like names) and no EXIF | Pattern rows plus an EXIF check | Weakest: many false hits among scans and edits | Whether a heuristic this weak is worth an option, or is left to a name filter |
| *Edited exports* (an app's `-edited`, `-EFFECTS` names) | Name suffix patterns, for the asset to be hidden or grouped | Pattern rows | Medium; renaming defeats it | Whether to hide them by default in a cull, or only offer the filter |

## Acceptance criteria

### IMMICH-006.1 – A screenshot is told by its name

- **Given** an image asset named `Screenshot_20260101-101010.png`, one named
  `Bildschirmfoto 2026-01-01.png` and one named `IMG_0001.jpg` with a camera model
- **When** the classification has run
- **Then** the first two are `screenshot` and the third is `photo`, each classified entry names its
  matched rule in `kindRule`, and the third has `null`

### IMMICH-006.2 – A PNG without camera data is a screenshot

- **Given** a PNG named `image.png` with no camera make or model, and a PNG named `scan.png`
  with a camera model
- **When** the classification has run
- **Then** the first is `screenshot` and the second `photo`

### IMMICH-006.3 – A messenger image needs the name and no camera data

- **Given** `IMG-20260101-WA0001.jpg` with no camera data, `FB_IMG_1.jpg` with no camera data and
  `IMG-20260101-WA0002.jpg` with a camera model
- **When** the classification has run
- **Then** the first two are `messenger` and the third is `photo`

### IMMICH-006.4 – A screenshot beats a messenger image

- **Given** a PNG named `signal-2026-01-01.png` with no camera data, which both rules match
- **When** it is classified
- **Then** it is `screenshot`, counted once, and `kindRule` names the screenshot rule

### IMMICH-006.5 – Videos and live photos are never classified

- **Given** a video named `Screenshot_1.mp4` and a live photo named `IMG-20260101-WA0003.jpg`
- **When** the classification has run
- **Then** they stay `video` and `live`

### IMMICH-006.6 – The counts add up

- **Given** 10 photos, 3 screenshots, 2 messenger images, 1 live photo and 1 video, none decided
- **When** the counts are asked without filters
- **Then** `total` is 17 and `kinds` is `{"photo": 10, "live": 1, "video": 1, "screenshot": 3,
  "messenger": 2}`

### IMMICH-006.7 – Filtering by a classified kind

- **Given** the assets of IMMICH-006.6 and `kinds: ["screenshot"]`
- **When** the listing is paged
- **Then** only the 3 screenshots arrive, newest first, in pages of at most `size` (in an album only
  its own, with counts of its own); with
  `["screenshot", "messenger"]` all 5 arrive in one capture-time order, and an empty `kinds` list
  filters nothing

### IMMICH-006.8 – Not available yet, never zero

- **Given** a connection whose first classification run has not finished
- **When** the counts are asked, and a listing with `kinds: ["screenshot"]` is posted
- **Then** `screenshot` and `messenger` are `null` and the other kinds keep their counts, the
  options show *Not available yet* and cannot be chosen, and the listing answers `400` `request`

### IMMICH-006.9 – An empty kind

- **Given** a finished run that found no messenger image
- **When** the counts are asked
- **Then** `messenger` is `0`, which is not `null`, and the option shows as empty

### IMMICH-006.10 – A new or renamed asset

- **Given** an asset uploaded after the last run, and an asset renamed in Immich to `Screenshot 1.png`
- **When** the grid lists the new one, and the next run has not yet seen the rename
- **Then** the new one is classified from its own page when joined and never shows as unclassified;
  until the next run it counts as a photo and shows among the *Photos*, decided or not;
  the renamed one keeps its old kind until the next run and then changes, and its decision is kept

### IMMICH-006.11 – The matched rule is visible and never written

- **Given** a classified asset
- **When** the user opens its info panel, and then runs *Write to Immich* (IMMICH-004)
- **Then** the panel shows the rule's name, and the write sends nothing about the kind

### IMMICH-006.12 – The classifier table is data

- **Given** the pattern table with one more messenger row
- **When** the classifier runs over a fixture of names
- **Then** the new row classifies its names and no earlier row's result changes

### IMMICH-006.13 – A connection of its own

- **Given** two connections, each with screenshots
- **When** the counts of one are asked
- **Then** only its own assets are counted, and one user's decisions never enter another user's counts
- **Given** a connection the admin gave to another user after it was classified
- **When** the passes of the new user run
- **Then** they finish and take over the assets the previous user left undecided; the decided ones stay
  with that user until the sweep (ADR 0043, IMMICH-003.32); a connection given back starts over
  the same way

### IMMICH-006.14 – A malformed kind

- **Given** `kinds: ["panorama"]`
- **When** the listing or the counts are asked
- **Then** the answer is `400` `request`

### IMMICH-006.15 – A pass that is cut off goes on

- **Given** a pass that stopped half way: Immich became unreachable or busy, refused the key or
  answered in a shape honeycomb does not know, or the run was ended
- **When** the next run starts
- **Then** it goes on at the capture time the pass reached and reads no earlier page again; the failure
  is logged with the connection's id and nothing already classified is lost

### IMMICH-006.16 – A large library stays bounded

- **Given** a library of 100000 assets
- **When** the first pass runs
- **Then** it takes six runs of at most 20 pages of 1000 assets, the memory of a run does not grow
  with the library, and a run on a slow Immich starts no page after 120 s and goes on in the next

### IMMICH-006.17 – An asset gone from Immich

- **Given** classified assets, one of them decided, that were deleted in Immich
- **When** a pass finds Immich counting fewer assets than honeycomb, and a day has passed since the
  whole library was last read
- **Then** the next pass reads the whole library and forgets the undecided ones; the decided one keeps
  its decision and counts no more, until the asset is found again; an asset that leaves Immich while
  the library is read makes no other asset count as gone (within one second that holds more than 1000
  uploads, one may until the next full pass)

### IMMICH-006.18 – The admin's interval

- **Given** connections without `classifyEveryHours` and with `"classifyEveryHours": 6`
- **When** the hourly job runs
- **Then** the first is classified every hour and the second every six hours, never queued twice at
  once; a value that is no whole number from 1 to 168 invalidates the file (IMMICH-001.3)

### IMMICH-006.19 – The classification only reads Immich

- **Given** a connection
- **When** its passes run
- **Then** they send only searches and counts to Immich, and no asset, file or sidecar is changed,
  moved or deleted

### IMMICH-006.20 – Moving decisions onto classified assets

- **Given** decisions under an old connection, and a new connection that has classified the same
  assets but decided none
- **When** an administrator adopts the old connection (IMMICH-003.33)
- **Then** every decision moves; assets that are only classified are no decisions, so they are neither
  counted as moved nor as skipped, their kind and rule stay with the moved decision, and a connection
  with nothing else is not listed as retired

### IMMICH-006.21 – *Resume* onto a classified kind

- **Given** stored filters that choose *Screenshots* without *Photos*, and a stored position
- **When** the user taps *Resume*
- **Then** the listing opens at the asset on the default filters over the whole time; a library
  listing of such kinds posted with `from` answers `400` `request`

## Out of scope

- The further kinds of *Proposed further kinds*: none picked for now (owner, 2026-12-07).
- Classification by Immich's machine learning, or at request time with Immich's search filters
  (rejected, ADR 0077).
- Changing or hiding an asset in Immich by its kind: honeycomb never writes a kind (IMMICH-004).
- The album scope (IMMICH-005): the kinds combine with `albumId` unchanged.

## History

| Date | Change |
|---|---|
| 2026-12-05 | Draft from ADR 0077 |
| 2026-12-07 | Accepted by the owner; no further kind picked for now, the ADR 0044 amendment approved |
| 2026-12-29 | The classification job is built: passes ordered by capture time as Immich cannot order by `updatedAt`, deletions found by the count, criteria 15 to 20; a connection given to another user hands over its undecided assets (.13); the facet follows |
| 2026-12-29 | The facet is built (criteria 1, 4, 6 to 11, 13, 14, 21): where a listing pages, a stored kind that is not available, assets that leave Immich through honeycomb; implemented |

# IMMICH-006 – Immich kinds

- Status: accepted
- Area: immich
- Origin: ADR 0077 (`0077-immich-as-a-growing-data-source.md`, items 3 and 4), ADR 0044,
  ADR 0041; `TODO.md` item *Immich kinds*
- Depends on: IMMICH-001, IMMICH-002, IMMICH-003, IMMICH-005

## Purpose

The *Kind* filter of the Immich source offers two more kinds, *Screenshots* and *Messenger images*,
which Immich cannot filter itself. A server-side classification makes them countable, so the user
can cull the phone's clutter apart from its photos. Further kinds are proposed here for the owner
to pick.

Accepted by the owner on 2026-12-07 (ADR 0077); its criteria are marked `(gap)` until each is
built and tested, after IMMICH-005 (ADR 0077, order of work). Criteria 1 to 14 are the chosen
scope (ADR 0077, item 4). The owner picked no further kind for now; the best later candidate is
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
  pages Immich's metadata search 1000 assets a page, ordered by `updatedAt`, and writes `kind`
  and the rule to `honeycomb_immich_assets`; later runs ask only for assets changed since the
  last run. The interval is the admin's, in the connections file (ADR 0042).
- **Until the job has finished its first run** for a connection the two options answer
  *not available yet* in the counts (`null`, never `0`) and are not selectable. An asset the grid
  lists before the job reaches it is classified when its page is joined; the grid never shows an
  unclassified asset as a kind of its own.
- **Counts** for `screenshot` and `messenger` come from the database joined with the user's
  decisions, with no Immich call per option; the other facets keep their source (IMMICH-002).
- **A classification is a hint,** never a decision: it moves no decision and is never written to
  Immich (IMMICH-004). The info panel shows the matched rule.
- **API changes to ADR 0044's body shape,** all additive:
  `filters.kinds` accepts `screenshot` and `messenger`; the answer's `kinds` of the counts gains
  the same two keys, each a number or `null` for *not available yet*; an entry's `kind` can be
  one of them and the entry gains `kindRule` (the matched rule's name, or `null`). The listing
  body, cursor and paging modes are unchanged. **ADR amendment:** the enumeration of `kinds`, the
  counts example and the entry fields in ADR 0044 change, and the nullable count is new; ADR 0077
  already decides the classification, so a short amendment to ADR 0044 pointing to ADR 0077 and
  this spec is enough, no new ADR. The owner approved the amendment on 2026-12-07.
- **UI words:** *Screenshots* and *Messenger images* are the mockup's labels, and *Not available
  yet* is new; all to add to `docs/dev/04-glossary.md` in the growth PR that builds the kind filter
  (growth 4).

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
- **Then** only the 3 screenshots arrive, newest first, in pages of at most `size`; with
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

### IMMICH-006.14 – A malformed kind

- **Given** `kinds: ["panorama"]`
- **When** the listing or the counts are asked
- **Then** the answer is `400` `request`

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

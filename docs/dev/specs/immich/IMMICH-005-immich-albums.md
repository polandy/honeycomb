# IMMICH-005 – Immich albums

- Status: accepted
- Area: immich
- Origin: ADR 0077 (items 1 to 3), ADR 0049, ADR 0041; `TODO.md` item *Folders phase 2*
- Depends on: IMMICH-001, IMMICH-002, IMMICH-003, IMMICH-004, FOLDERS-005, FOLDERS-006, FOLDERS-007

## Purpose

An Immich album is a scope of one connection: the user culls it like a folder, from the source
list, with its own summary and a done status the server keeps and the source list shows.
Decisions stay one per asset, so an asset in two albums never disagrees with itself.

Accepted by the owner on 2026-12-07 (ADR 0077); its criteria are marked `(gap)` until each is
built and tested, after IMMICH-004 (ADR 0077, order of work).

## Behaviour

- **The album list** (`GET /apps/honeycomb/api/v1/immich/{connectionId}/albums`, ADR 0077) answers
  pages of at most `size` albums (1 to 100, default 50) by Immich's last modified, newest first,
  ties by album id, with a `nextCursor`. The library is no entry of it. Errors and cursors follow
  ADR 0052 and 0057.
- **An album** is a scope, not a third source: the listing, the counts, the previews and
  *Write to Immich* take an optional `albumId` and otherwise behave as in IMMICH-002 and
  IMMICH-004. A cursor covers its album, so a changed album starts over. An album has no path;
  it allows what the Immich source allows (IMMICH-002.17) and no folder action.
- **The source list** shows per connection *Library* first, then its albums, ranked by the score of
  FOLDERS-001 without the burst term. **The Nextcloud source's *Folders* page shows nothing of
  Immich**, as the Immich source shows nothing of Nextcloud; the albums live in the Immich source only.
  An open album offers *Mark done* or *Reopen* in a row of its own above the grid; the list shows
  each done album as such and counts them above the rows.
- **The summary** of an album (`assetCount`, `picked`, `rejected`, `undecided`, `newestAt`) is
  computed per request from Immich and the user's decisions, with no stored summary. The album
  list carries no count; the source list asks `GET …/albums/{albumId}/summary` per listed album,
  one at a time, and shows *Counting…* until it arrives.
- **The done status** is the user's own statement about an album, stored per user and connection
  (`PUT|DELETE …/albums/{albumId}/done`). *Complete* is derived, *done* is marked; marking asks
  nothing of Immich and writes nothing to it. *n new* is `max(0, assets now − assets at Mark
  done)`. The source list shows how many albums are done (IMMICH-005.19).
  As in a done folder (FOLDERS-006.19), a done album counts its undecided assets as decided
  but its *n new*; nothing is written to Immich and the daily counters do not change.
  The summary carries the album's `done` (`at`, `assets`, or `null`), and
  `GET …/albums/done` answers `{done, albums}`: the albums Immich lists and how many of them are
  marked, for that line. A `PUT` may carry the `assets` the user saw, which is then stored
  without asking Immich (IMMICH-005.41); without it the count is Immich's now.
- **Decisions** are per (connection, asset id) as in IMMICH-003, whatever album shows the asset.
- **Shared albums** are listed and culled like others (owner, 2026-12-07); *Shared* marks them, and
  the delete-in-Immich dialog of IMMICH-004.8 asks again for them. Partner shares (a partner's
  whole library) are not listed now; they are a possible later source.
- **UI words:** *Album* is the Immich word and is new in the glossary; the strings *Shared*,
  *Empty*, *Could not count* and *Back to the source list* are new UI words
  to add to `docs/dev/04-glossary.md` in the growth PR that builds the UI showing each.
  *Done*, *Reopen*, *Mark done* and *n new* are the words of FOLDERS-006 and FOLDERS-008.

## Acceptance criteria

### IMMICH-005.1 – Albums of a connection

- **Given** a connection with 3 albums and a library
- **When** the album list is asked with `size` 2 and then with the `nextCursor`
- **Then** two pages of 2 and 1 albums arrive, the most recently modified in Immich first, ties by
  album id, each with `albumId`, `name`, `assetCount`, `shared`, `owned`, `updatedAt` and
  `coverAssetId` (Immich's album thumbnail asset, `null` when it has none), and the last
  `nextCursor` is `null`

### IMMICH-005.2 – The list never holds the library

- **Given** a connection with albums
- **When** the album list is read
- **Then** the library is no entry of it, and an album that holds only trashed, archived or hidden
  assets is listed with the count of the assets honeycomb lists (IMMICH-002.3)

### IMMICH-005.3 – Malformed album request

- **Given** a `size` outside 1 to 100, or a cursor of another connection or one the
  server did not sign
- **When** the album list is asked
- **Then** the answer is `400` `request`, and nothing is asked of Immich

### IMMICH-005.4 – The picker offers the library and its albums

- **Given** a connection with the albums *Iceland* and *Best of 2024*
- **When** the user opens the source list
- **Then** the connection lists *Library* first and its albums below it, one level deep, each with
  its name and asset count, and an album has no sub-entries

### IMMICH-005.5 – Albums arrive page by page

- **Given** a connection with 300 albums
- **When** the source list opens and the user scrolls to its end
- **Then** the first page loads on open, each further page only when the last row comes within one
  screen, and every album is shown once

### IMMICH-005.6 – *Folders* shows no Immich albums

- **Given** the Nextcloud source with an Immich connection and albums configured
- **When** the user opens *Folders*
- **Then** only Nextcloud folders show: no Immich heading, no *Library* row, no album row and no
  *Immich albums done* line; the albums show in the Immich source's list (IMMICH-005.4)

### IMMICH-005.7 – An album has no folder actions

- **Given** an opened album
- **When** the user looks for move, create folder, *Cull with subfolders*, *Include subfolders*,
  *Remove RAWs*, series, similarity, tags and XMP
- **Then** none shows, as for the Immich source (IMMICH-002.17), and the folder summaries, the
  library roots and the folder hierarchy never list an album

### IMMICH-005.8 – Album summary

- **Given** an album of 40 assets of which 10 are picked, 5 rejected and 25 undecided
- **When** its summary is asked
- **Then** it answers `assetCount` 40, `picked` 10, `rejected` 5, `undecided` 25 and `newestAt`, the
  capture time of its newest asset, counted from Immich's assets and the user's decisions on the
  connection

### IMMICH-005.9 – An asset in two albums has one decision

- **Given** an asset that is in the albums *Iceland* and *Best of 2024*
- **When** the user rejects it in *Iceland*
- **Then** it shows rejected in *Best of 2024* too, and both summaries count it once as rejected
  (IMMICH-003.1)

### IMMICH-005.10 – A summary of an empty album

- **Given** an album without assets
- **When** its summary is asked
- **Then** it answers zeros and a `newestAt` of `null`, and the row shows *Empty* in place of a date

### IMMICH-005.11 – Complete is derived

- **Given** an album whose assets are all decided
- **When** its entry in the source list is shown
- **Then** it counts as complete and shows no undecided count, and an album of one undecided asset
  does not

### IMMICH-005.12 – Mark an album done

- **Given** an album of 40 assets that the user has not marked
- **When** `PUT …/immich/{connectionId}/albums/{albumId}/done` is sent, as *Mark done* on the open
  album does (IMMICH-005.50)
- **Then** the answer is `200` with the album's `done` (`at`, `assets`: 40), the status is stored
  for this user and connection, nothing is sent to Immich and no decision changes

### IMMICH-005.13 – Mark done twice

- **Given** an album already done
- **When** it is marked again
- **Then** the stored status is replaced with the new time and asset count

### IMMICH-005.14 – Reopen an album

- **Given** an album marked done, or never marked
- **When** `DELETE` on the same path is sent, as *Reopen* on the open album does (IMMICH-005.50)
- **Then** the answer is `204` without a body, the status is gone, and nothing is written to Immich

### IMMICH-005.15 – New assets after done

- **Given** an album marked done at 40 assets that now holds 43
- **When** the album's summary is asked
- **Then** it carries *3 new*; with 38 assets now it shows no *new* count, never a negative one

### IMMICH-005.16 – Done is per user

- **Given** two users who each have a connection to the same Immich account
- **When** one marks the album done
- **Then** the other's connection shows it open, and a deleted user's statuses are removed with them

### IMMICH-005.17 – Done of an unknown album

- **Given** an album id Immich does not hold, or an album the key cannot read
- **When** `PUT` is sent
- **Then** the answer is `404` `unknown-album`, and nothing is stored; `DELETE` still answers `204`
  and removes a stored status

### IMMICH-005.18 – Done of another user's connection

- **Given** a connection of another user
- **When** the album routes are called
- **Then** the answer is `404` `unknown-connection`, as on every Immich route (IMMICH-001)

### IMMICH-005.19 – Done is not the progress of the folder share

- **Given** folders done in the library and 2 of a connection's 6 albums marked done
- **When** the *Folders* headline and the Immich source list are shown
- **Then** the folder share counts folders only and shows no Immich line, so an asset in a folder
  and in an album is not counted twice, and the source list reads *Immich albums done: 2 of 6* above
  its rows, a line that keeps its place while the count is asked and stays blank when it fails

### IMMICH-005.20 – A deleted album

- **Given** an album with a stored status that Immich no longer holds
- **When** the album list is read
- **Then** the album is not listed, and its stored status is dropped with the connection sweep
  (IMMICH-003.10) or the daily pass, never by a read

### IMMICH-005.21 – Open an album

- **Given** a connection with an album of 120 assets
- **When** the user opens it from the source list
- **Then** the grid shows its 120 assets as entries (IMMICH-002.4), grouped under day headers,
  newest first, with *N of M pictures · K decided* counted over the album

### IMMICH-005.22 – Listing within an album

- **Given** an album of 250 assets and the listing asked with `albumId`
- **When** the pages are read with each `nextCursor`
- **Then** three pages of 100, 100 and 50 arrive, no asset twice or missing, and a cursor issued for
  one album or for the library is `400` `request` in another

### IMMICH-005.23 – Filters and counts within an album

- **Given** an open album
- **When** the user changes the time, device, kind or flag filter
- **Then** the listing starts over, and the counts, the facets and the *Clear filters* default are
  those of the album's assets, not the library's

### IMMICH-005.24 – An album opens on all its photos

- **Given** an album whose assets are older than the current month
- **When** the album opens
- **Then** its time filter starts on *All phone uploads* instead of the current month, so the grid
  is not empty, and the choice is kept per album under a view-state key of its own (LOUPE-003.10)

### IMMICH-005.25 – Deciding inside an album

- **Given** an open album
- **When** the user picks, rejects and rates an asset, in the grid and in the loupe, and undoes it
- **Then** it is saved per (connection, asset id) as in the library (IMMICH-003.1, .4), the album's
  counts change in place, and the library shows the same decision

### IMMICH-005.26 – The resume position per album

- **Given** a loupe left on an asset of an album
- **When** the album opens again
- **Then** the loupe resumes on that asset, and the position of the library and of each other album
  stays as it was (IMMICH-003.23)

### IMMICH-005.27 – Decisions outside the album

- **Given** a decision saved in the library for an asset that is in an album
- **When** the album is culled
- **Then** the asset shows its decision, and an asset removed from the album in Immich no longer
  shows in it while its decision stays

### IMMICH-005.28 – Keys and auto-advance

- **Given** an open album
- **When** the user decides with the keys
- **Then** they and auto-advance work as in the library (IMMICH-003.13) and stop at the album's last
  asset

### IMMICH-005.29 – A shared album

- **Given** an album the user does not own, or a shared album the user owns
- **When** the list and the row are shown
- **Then** the album is listed and culled like any other, and its row carries *Shared*; a decision
  is saved in honeycomb as always

### IMMICH-005.30 – Rejects of a shared album

- **Given** a reject in a shared album
- **When** the user writes to Immich (IMMICH-004)
- **Then** the check names the album and offers *Trash anyway*, *Archive instead* or *Skip*
  (IMMICH-004.8), and culling the album sends nothing to Immich

### IMMICH-005.31 – Read-only for decisions in Immich

- **Given** an album of another account in which the key's account may not change assets
- **When** its row and its grid header are shown
- **Then** they show *Read-only for decisions in Immich* only where *Write to Immich* would refuse
  to write, and the user can still decide in honeycomb

### IMMICH-005.32 – A key without the album scope

- **Given** a key without `album.read`
- **When** the album list is asked
- **Then** the answer is `403` `scope` naming `album.read`, the connection's *Library* stays
  culling, and the source list says what to ask the admin (IMMICH-001)

### IMMICH-005.33 – An empty album

- **Given** an album without assets
- **When** the user opens it
- **Then** the grid shows "This album has no photos yet.", no *Clear filters* in it (the filter
  panel's stays disabled) and no *Mark done*,
  and the counts read *0 of 0 pictures · 0 decided*

### IMMICH-005.34 – An empty view in a non-empty album

- **Given** an album with assets and a filter that matches none
- **When** the grid is shown
- **Then** it shows "No photos match. Change the time, device or flag filter." with *Clear filters*
  (IMMICH-002)

### IMMICH-005.35 – A connection without albums

- **Given** a connection with no album
- **When** the source list is shown
- **Then** it holds *Library* only, with "No albums yet."

### IMMICH-005.36 – A huge album

- **Given** an album of 100,000 assets
- **When** it opens, is scrolled and its summary is asked
- **Then** the first page loads on open, only tiles near the viewport request previews, the summary
  is counted by the server and not by listing, and the browser never holds more than the loaded
  pages

### IMMICH-005.37 – Hundreds of albums

- **Given** a connection with 500 albums
- **When** the source list opens
- **Then** the rows load page by page, the summaries are asked for the rows in view only, and the
  answers are kept for the session; a change of a decision refreshes its albums' counts in place

### IMMICH-005.38 – A failed album list

- **Given** Immich answers an error or does not answer
- **When** the album list is asked
- **Then** the answer names the connection's state (IMMICH-001), never Immich's text, the pages
  already shown stay, and the list offers *Try again*

### IMMICH-005.39 – A failed summary

- **Given** Immich fails for one album's summary while the others succeed
- **When** the source list is shown
- **Then** that row shows its name and *Could not count*, the other rows show their counts, and *Try
  again* on the row asks again

### IMMICH-005.40 – A failed page inside an album

- **Given** an open album whose next page fails
- **When** the grid reaches its end
- **Then** the pages shown stay and *Try again* shows at the end (IMMICH-002), the error says the
  photos above stay, and nothing is lost

### IMMICH-005.41 – Done needs no Immich

- **Given** Immich cannot be reached
- **When** an album is marked done, with the count the user saw
- **Then** the status is stored and the answer is `200`, as marking asks nothing of Immich

### IMMICH-005.42 – An album gone while open

- **Given** an open album that is deleted in Immich
- **When** the next page is asked
- **Then** the answer is `404` `unknown-album`, the grid keeps the pages shown, says *This album no
  longer exists in Immich.*, and offers *Back to the source list*; its decisions stay

### IMMICH-005.43 – A connection in a bad state

- **Given** a connection whose state is not `ok` (IMMICH-001)
- **When** its albums are asked or an album is opened
- **Then** the answer carries the state's code, the content shows the state's line and *Try again*
  as for the library, its albums show in the source list as the state, the other connections
  work, and a stored done status is neither shown nor changed

### IMMICH-005.44 – A broken connections file

- **Given** a connections file that is not valid
- **When** the source list is shown
- **Then** no album is asked, the Immich source shows as unavailable because of the server
  configuration (IMMICH-001), and the folder roots are unaffected

### IMMICH-005.45 – A connection that left the file

- **Given** a connection removed from the file
- **When** the connection sweep runs
- **Then** its album statuses go once it is gone for 30 days, also when it has nothing else stored,
  and nothing is dropped while the file is broken (IMMICH-003.10, .11, .32)

### IMMICH-005.46 – Permissions

- **Given** a user without a connection, and a user with one
- **When** the album routes are called
- **Then** `401` without a user, `404` `not-configured` without a connection, `404`
  `unknown-connection` for another user's connection, and `200` only for the user's own

### IMMICH-005.47 – The write rate limit

- **Given** a burst of `PUT` and `DELETE` of the done status
- **When** the limit of the write rate (ADR 0031) is passed
- **Then** the answer is `429` `busy` and nothing more is stored

### IMMICH-005.48 – Keys never leave

- **Given** any album answer or log line
- **When** it is read
- **Then** it holds no key, no key file path and no Immich text

### IMMICH-005.49 – A done album's undecided assets count as decided

- **Given** an album marked done at 40 assets with 25 of them undecided
- **When** its row is shown, and again once it holds 43 assets
- **Then** it shows no undecided asset and the badge *Marked done*, then 3 undecided and
  *3 new* in its line; nothing is sent to Immich

### IMMICH-005.50 – Mark done and Reopen in the open album

- **Given** an open album with photos
- **When** the user presses *Mark done*, and later *Reopen*
- **Then** the button turns into the other one in its place without moving the grid, the album's row
  and the done count follow, and a toast offers *Undo*. Until the album is counted afresh the button
  does nothing and its tooltip says why; it is busy while it writes; a refused write says so and changes nothing. An empty album
  keeps the row with no button

## Out of scope

- The kinds *Screenshots* and *Messenger images*: IMMICH-006 (ADR 0077, item 4).
- Creating, renaming or deleting an album, or adding an asset to one, in Immich: honeycomb never
  changes albums.
- Partner shares (a partner's whole library): not now, a possible later source (owner, 2026-12-07).
- Nested albums: Immich has none.
- A stored album summary table: only if measured slow (ADR 0077).

## History

| Date | Change |
|---|---|
| 2026-12-05 | Draft from ADR 0077 |
| 2026-12-07 | Accepted by the owner; shared albums listed, partner shares not now; album rows in *Folders* get a small mockup before growth 3 |
| 2026-12-07 | Growth 1: the listing and the counts take `albumId` (.22, .23), an album opens over its whole time (.24, its per-album storage with growth 2), a gone album is `unknown-album` (.42); the album list (.1-3, .5) moves to growth 2 |
| 2026-12-07 | Growth 2: the album list and its summary route (.1-5, .8-11), the source list with *Library* first and the albums, *Shared* and *Complete* (.4, .29), an album opens as a cull with its filters kept per album (.21, .24), the empty album (.33) and *Back to the source list* (.42) |
| 2026-12-08 | .24 names the album filters' own view-state key (#700) |
| 2026-12-09 | Growth 3: the per-user done status in `honeycomb_album_done` (.12-.19, .41, .45), `done` in the summary and `GET …/albums/done` for the headline line, album rows in *Folders* (.6, .7, .11, .15, .35, .37-.39, .43) |
| 2026-12-10 | .1 and .6: the album's cover asset, one heading per connection, the *Library* row's progress and undecided count, the folder rows' indent |
| 2026-12-12 | The empty album shows no *Clear filters* in its empty view; the filter panel keeps its disabled one (.33, IMMICH-007) |
| 2026-12-12 | A done album's row counts its undecided assets as decided but its *n new* (.49, reject-first R1) |
| 2026-12-18 | .6, .19, .35, .37, .39, .43: the Nextcloud source's *Folders* shows nothing of Immich; its album rows, *Mark done* and done line are gone, the routes stay (honeycomb-545) |
| 2026-12-29 | The Immich source offers the done status again: *Mark done* / *Reopen* on the open album, *Marked done* and *n new* on its row, the done count above the list (.19, .49, .50) |

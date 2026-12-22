# 0092 – Browse as a preset of the cull page, and a stateless search

- Status: accepted
- Amended by: [0126](0126-view-switch-in-the-navigation.md) (where the view switch stands)
- Date: 2026-12-08
- Extends: [0060](0060-folder-hierarchy-scope-and-derived-done.md), [0086](0086-one-feedback-concept-for-actions-that-take-time.md)

## Context

The owner wants to view the photos of a folder without the feel of a cull: no progress bar, no
jump to the next undecided photo, rejected photos still visible. They also want to find a folder
or a photo by name across the library. The concept and the interactive mockup were approved on
2026-12-08 ([`mockup/browse/index.html`](../mockup/browse/index.html), ADR 0003); a first version
was reviewed and ten findings fixed before that.

Two shapes were compared for viewing: a separate viewer page with its own grid and loupe
(variant B), and the cull page with a second preset (variant A). Every decision honeycomb writes
goes through one grid, one loupe, one key map and one XMP write path, which is where digiKam
compatibility is proven (ADR 0032, ADR 0089).

For searching, three shapes were possible: an own index table, a server-sent event stream, or a
paged endpoint the client walks.

## Decision

- **Browse is a preset of the cull page (variant A).** One page, two views: *Browse* and *Cull*,
  switched by one two-segment control at a fixed place (BROWSE-002). Switching keeps the folder,
  the focused photo and the scroll position. The views differ only in their preset: the default
  flag filter, auto-advance, the progress line, *Cull finished*, and whether a vertical swipe
  decides. Grid, loupe, keys, undo, tags, series and XMP are the same code in both.
- **Viewing never writes.** Opening, scrolling and stepping through photos create and change no
  sidecar and no decision; only a decision does, exactly as in a cull.
- **The folder tree is built from the folder summaries** that *Folders* already loads, through
  the same hierarchy module (FOLDERS-009); there is no new listing endpoint. The tree shows in
  the *Cull* view too.
- **The address holds folder, photo and query** with real history entries (BROWSE-006), so
  browser Back steps folder to folder, loupe to grid and folder to results.
- **Search is a stateless, cursor-paged endpoint** `GET /api/v1/search` (SEARCH-004) over
  Nextcloud's file cache. It walks the library's folders in tree order, a fixed number of files
  per page, pairs RAW and JPEG on the server, and answers the matches, the number of photos
  scanned, the next cursor or the end, and the folders it could not read. The cursor follows
  ADR 0052, the paging idea ADR 0083.
- **The client loop is the stream.** One page per request: *Stop* aborts the request in flight
  and asks for no further page, *Try again* asks for the same cursor again. No index table, no
  server-sent events, no background job.
- **Search matches names only.** Folder names match in the client over the loaded summaries;
  photo base names on the server. Rating, tags and labels are not searched: the XMP cache holds
  only visited folders (XMP-006), so such a search would be silently incomplete. The flag chips
  and the filter bar narrow the found photos instead.
- **Results allow decisions, not file actions.** Delete, move and *Remove RAWs* are off in the
  results; they stay in a folder, behind their summaries.

## Consequences

- digiKam compatibility, undo and the waiting picture need no second proof; a Browse test of a
  decision reuses the cull's.
- The cull page gains a preset module, a tree and a search field; its toolbar gets a second row
  to hold them (two rows at most on a phone).
- `/` becomes the search in every key profile; the filter bar keeps `\` (KEYS-001).
- A search reads the file cache only; it never opens a file, so a library of 50,000 files is
  walked in short requests. Its page time is measured and kept in `performance.md`.
- A metadata search (rating, tags, camera, date) needs its own index and its own ADR later.
- A date view, a light table, a map and rotating stay out of scope (non-goal 1.10 for editing).

## Alternatives

- **A separate viewer page (variant B).** Calmer chrome, but a second grid and loupe with their
  own specs and tests, two places that write XMP, and no switch into the cull at the same place.
- **An own search index.** Fast metadata search, but a new table, a background job to keep it in
  step with the files, and a stale result whenever a sync runs behind.
- **Server-sent events.** One long request per search; cancel, retry and progress would need
  their own protocol, and a proxy may buffer the stream.
- **The Nextcloud unified search** (`Ctrl+K`). It belongs to Nextcloud, shows a list without
  progress and no grid; it may become a second entry into the same results later.

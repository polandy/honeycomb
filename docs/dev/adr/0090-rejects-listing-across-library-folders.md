# 0090 – A rejects listing across library folders

- Status: accepted
- Date: 2026-12-08
- Extended by: [0115](0115-removable-raws-listing-and-raw-run.md) (the removable-RAWs listing
  takes the same scope, checks and cap)
- Amended by: [0135](0135-the-users-shares-read-once-per-listing.md) (the shares are read once per
  listing)
- Extends: [0049](0049-folders-to-cull-done-status-and-library-progress.md),
  [0040](0040-flags-per-picture-in-the-database.md), [0082](0082-the-entries-endpoint-caps-pictures.md)

## Context

[DELETE-005](../specs/delete/DELETE-005-delete-rejected-across-folders.md) deletes the rejected
photos of one folder, a level or the whole library from the *Library* screen. The library list
counts the rejects per folder (`rejected` of `GET /api/v1/library/folders`) but does not name
their files, and the cull's listing (`/entries`) covers one folder tree at a time with every
photo in it. The delete needs the files of each rejected picture, with ETag and size, its
sidecars, and per folder whether it may be touched.

## Decision

- **Endpoint.** `GET /api/v1/library/rejects?root=<path>&folder=<path>&subfolders=<0|1>`.
  `root` is checked like the library list: a folder of the user's own storage. `folder` is a path
  of the user's files inside the root, the root by default: a level of the *Library* screen need
  not hold photos of its own, so it has no row and no file id there. The scope is that folder, and
  with `subfolders=1` every library folder below it too. *Whole library* is one call per root.
- **Answer.** `{folders: [{fileId, path, done, shared, writable, pictures: [{members, sidecars,
  keepRaw}]}], truncated}`; every file is `{fileId, name, size, etag}`, `keepRaw` is true when any
  member is marked. Only folders with at least one rejected
  picture are in it, in path order; `path` is the path of the user's files, as in the library list.
- **What counts as rejected.** The files of each folder are paired like the library counts
  (default pairing, the picture's own folder). A picture is rejected when every member's flag row
  says `rejected`, the rule of `expect: rejected` (ADR 0040). A reject that exists only in an XMP
  sidecar, in a folder honeycomb never listed, has no row and is not in it.
- **Classified, not filtered.** `done` (the folder is marked done), `shared` (the folder, a folder
  above it or a file in it is shared by the user with someone) and `writable` (the user may delete
  in it) come with each folder; the client leaves out shared folders by default and read-only ones
  always, and filters done. Library folders are on the user's own storage only (ADR 0049), so
  *shared* can only mean shared *by* the user: trashing them takes the photos from the people
  they are shared with.
- **Cap.** At most `Limits::PICTURES` pictures per call; `truncated` says more were left out, and
  the dialog asks to run the delete again for the rest.
- **Protect originals.** With `protect_originals` on the endpoint answers 403 `protected`: the
  list exists only to delete.
- **The delete itself** stays the trash endpoint with `expect: rejected`, chunked by ADR 0029, so
  a picture rescued or decided elsewhere after the listing is `decisionChanged` and stays.
  *Rescue* in the review is an ordinary flag save to unflagged, database only, as *Clear
  picks/rejects* does. It keeps the picture's *Keep RAW*, and the row stays, stating *unflagged*
  (DECISIONS-001.47), so a sidecar that still says rejected is not taken over again.

## Consequences

- One request per root lists every rejected picture of a library: a large root costs one walk of
  its folders with rejects, not of every photo.
- Shared detection asks the share manager once per folder with rejects and once per folder above
  it; the answers are memoised for the call.
- Considered and rejected: calling `/entries` per folder from the browser (one request per folder,
  every photo listed, no server check of the scope) and a filter flag per folder in the request
  (each toggle in the dialog would be a new request).

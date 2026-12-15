# 0097 – Duplicates: content hashes, the server visual hash and the grouping thresholds

- Status: accepted
- Amended by: [0110](0110-duplicate-list-pages-without-a-cache.md) (the index keys on pairs of bands; the list comes in pages)
- Date: 2026-12-12
- Extends: [0024](0024-visual-hashes-stored-on-the-server.md), the server fills the same table;
  [0072](0072-library-scan-as-a-background-job.md), the library scan queues the hashing

## Context

The owner approved the duplicates concept on 2026-12-12
([`../plans/duplicates-concept.md`](../plans/duplicates-concept.md)): a page lists copies of the
same photo in the user's library as groups, in two tiers. *Exact copy* means the same bytes;
*Same image* means the same picture in another file. Both need a value per file that a grouping
can compare without reading the files again, for tens of thousands of photos. Rule 6 asks for an
ADR before a new table; this one fixes the tables, the job that fills them and the numbers the
grouping (build slice X2) uses.

The options for the visual hash of the whole library:

- **The browser run of ADR 0024:** needs an open tab for hours on a large library.
- **A server job from Nextcloud's previews:** the server already renders the 256 px preview the
  browser hashes, and a background job framework exists (ADR 0072).

## Decision

- **Table `honeycomb_content_hashes`:** `id` (primary key), `file_id` (unique), `etag` (string 40,
  the file's etag when hashed), `size` (bigint, bytes) and `sha256` (64 lower-case hex digits),
  all not null, an index on `sha256`. One row per file for every user, like `honeycomb_hashes`
  (ADR 0046): a shared file has one id. Created by `Version000207Date20261212140000`.
- **Only size collisions are content-hashed:** a photo file gets a content hash only when another
  photo file of the same library root has the same size; equal bytes mean equal size, so tier 1
  loses nothing, and no other file is read. The hash streams the file through `OCP\Files`.
- **The visual hash on the server** is the dHash of ADR 0024 with method 1, taken from the same
  256 px preview tier the browser hashes (`IPreview`): the decoded preview is reduced to 9 × 8
  pixels by an area average, each pixel's luma is `0.299 R + 0.587 G + 0.114 B`, and a bit is set
  where a pixel is brighter than its right neighbour. It differs from the browser's smoothed
  canvas draw by rounding only, so it stays method 1 and the Series feature uses it at once; the
  browser keeps hashing what is missing.
- **Which files get a visual hash:** every rendered photo (JPEG, PNG, HEIC and the like), then
  every RAW without a rendered file of the same name stem in its folder (a RAW-only unit, from its
  embedded preview). A RAW beside its JPEG is not hashed: the pair's JPEG stands for it.
- **A stored value is current** while its etag equals the file's; an unchanged file is never read
  again. A file whose preview cannot be rendered or decoded is skipped and tried again on the next
  run of its root.
- **Job `HashLibraryFiles`** (`QueuedJob`, argument `{userId, root}`): three phases, `content`,
  `rendered`, `raw`, each in file id order. One run takes at most 200 files or 60 s, keeps its
  phase and the last file id it took in the user's app config (`hash_cursor_<hash of the root>`)
  and queues itself; the next run goes on after that id, and after `raw` the key is removed. The
  cursor lives outside the argument so that a queued run of a root is found by its argument alone.
  `ScanLibraryFolders` queues it for its root when the root's scan is complete, unless it is
  already queued for that root. Shared folders, group folders and external storage below a root
  stay out, as for the library scan.
- **Grouping numbers (X2), named constants:** tier 2 shortlists two visual hashes at a distance
  of at most **6** of 64 bits; a side without capture time at most **2**, marked *Check this
  one*. The shortlist uses **eight bands** of 8 bits: two hashes within 6 bits agree in at least
  two whole bands (pigeonhole), so an equal band joins the candidates without an all-pairs compare.
  The gates are an aspect ratio within **1 %**, the capture time equal to the second and the same
  camera model. Distance 7 to 10, or another capture time within **30 s**, is a near-duplicate,
  not a group. Tier 1 groups by `size` and `sha256`. The numbers are tuned on the owner's library
  (`docs/dev/calibration.md`) before the release.
- **Table `honeycomb_duplicate_dismissals`** (build slice X4; `POST /api/v1/duplicates/dismissals`
  writes a row and the listing leaves that group out): `id`, `user_id`,
  `fingerprint` (the SHA-256 of the group's sorted `fileId:etag` list), `dismissed_at`, unique per
  user and fingerprint. A changed file changes the fingerprint, so a dismissed group returns.
  Groups themselves are computed on request and never stored.
- **Lifecycle:** the daily sweep removes content hash rows of files deleted for good, a move that
  gives a file a new id carries its row over, and `occ honeycomb:clear-cache` empties the table,
  like the visual hashes; the table holds no user.

- **The listing (X2, DUPLICATES-002):** `GET /api/v1/duplicates?path=` answers every group of
  the library roots, or of one subtree, in one response without a cursor: groups are computed
  from the stored values on each request, and only copies that share a content hash or a band
  within 6 bits are read further (their metadata, flags and XMP cache rows). A group joins every
  linked copy, so a copy is in at most one group; it is *Exact* only when all its leads share one
  content hash. A group that only the lowest file id separates keeps that copy when it is *Exact*
  (the bytes are the same) and needs a decision when it is *Same image*. The grouping, the gates
  and the keeper rules are pure `Domain` classes, so the removal (X5) can recheck a group on the
  server with the same code.

## Consequences

- The first run on a large library reads every size-colliding file once and renders the 256 px
  preview of every photo without one; RAW-only units come last, so they delay nothing else.
- A later run reads only new or changed files.
- The Series feature gets server hashes for photos the browser never hashed.
- The job holds no lock; two runs of one root do not overlap because it is queued once per root.

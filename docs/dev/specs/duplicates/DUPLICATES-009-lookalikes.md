# DUPLICATES-009 – Copies and similar photos of one photo: the server look-up

- Status: implemented
- Area: duplicates
- Origin: owner approval of the concept *Copies and similar photos, from the loupe* 2026-12-18,
  variant A (`docs/dev/plans/loupe-similar-concept.md`; mockup `docs/dev/mockup/loupe-similar.html`),
  build step L1; ADR 0123
- Depends on: DUPLICATES-001, DUPLICATES-002, DUPLICATES-006, DUPLICATES-008, FOLDERS-006,
  SERIES-001, APP-004

## Purpose

The loupe asks, for the shown photo, which **copies** of it the library holds and which **similar
photos** lie near it, so it can say "3 copies · 6 similar" and open the group. This spec covers the
one read-only route that answers that for one photo, on demand, from the stored hashes, with no
table of its own (ADR 0123). The loupe chip and the group view are later steps.

## Behaviour

- `GET /apps/honeycomb/api/v1/photos/{fileId}/lookalikes?scope=own,siblings,parent&page=<id>`
  answers for the photo file `fileId` of the user. `scope` is a comma list of `own`, `siblings` and
  `parent`, each at most once; without it, all three. An empty word, an unknown word or a word given
  twice answers `400` with the reason `bad-value`. `page` names the browser page that asks, 32
  lower-case hex digits; it may be left out, anything else answers `400` with `bad-value`. A file id
  that is no photo in the user's files answers `404` `image-not-found`, one the user may not read
  `403` `image-not-readable`, no user `401` (APP-004). It changes nothing: no hash and no row of
  honeycomb's is written.
- **One look-up at a time.** Per user, over all tabs and devices, one look-up computes and at most
  one more waits. PHP computes on after a browser aborts, so the server keeps the bound itself, with
  locks in Nextcloud's file locking:
  - While one computes, the next waits for up to 2 s and then computes. A third, or one whose
    wait is over, is turned away with `409` and `busy`; the client asks again (LOUPE-005).
  - A waiting look-up of the same `page` means that nobody waits for the computing one any more:
    that one ends at its next step (between two reads of the database or two files hashed) with
    `409` and `busy`. A look-up of another page, or without `page`, never ends it, so two tabs take
    turns.
  - The place is free again after a failure. One whose worker was killed blocks the user's look-ups
    for at most 10 minutes.
  - After the page or the loupe is closed, the one look-up that computes runs to its end. An
    instance with file locking switched off (`filelocking.enabled`) has no bound on the server,
    only the page's own.
- **The shown picture.** The file is one picture of LISTING-002 in its folder: its photo files and
  sidecars. Its *lead* is the rendered file, else the RAW, as in DUPLICATES-002; a RAW opened in the
  loupe looks up the picture of its pair.
- **Copies** are the duplicate group of DUPLICATES-002 that holds the shown picture, computed for
  this one picture over every library root: the same links (exact copy, same image with its gates
  and burst-frame rule), the same keeper rules, folder rules, status, locked copies and copies that
  stay (`kept`, DUPLICATES-006.27), and a group
  dismissed as *Not duplicates* (DUPLICATES-005.7) answers no copies. A photo outside the library
  roots, or in no group, answers `copies: null`. Only the copies linked to the shown picture,
  directly or through another copy, are read in full; the rest of the library is compared by hash
  alone.
- **Copies checked on the spot.** When the shown lead has no current content hash (DUPLICATES-001
  hashes only colliding sizes, in the background) and another lead of the library roots has the
  same size, the request computes the SHA-256 of the shown lead and of each same-size lead without
  a current content hash, through `OCP\Files`, at most **8** files per request, the shown lead first,
  then by file id. It keeps the results for this answer only. Every same-size lead it did not hash,
  over the cap or because its file could not be read, counts in `notChecked`.
- **Similar photos** are the pictures of the **scope** whose lead's current visual hash (method 1,
  of the lead's current etag) differs from the shown lead's in at most **10 of 64 bits**, the series
  threshold: a star around the shown photo, never chained through another photo. The shown picture
  and the copies are left out; the client shows the photo itself first. They are sorted by
  distance, then by lead file id. Without a current visual hash of the shown lead, no photo is
  similar.
- **The scope**, each part only its folders' own photos, never a folder below them:
  - `own`: the folder of the shown photo; its subfolders are not in the scope (their exact copies
    still come under *Copies*).
  - `siblings`: the other folders directly in the parent folder of the shown photo's folder.
  - `parent`: the parent folder of the shown photo's folder.
  A folder on another mount than the user's own storage (a share, an external storage) is left out,
  as is a hidden folder (name starting with `.`). The user folder has no parent: a photo directly in
  it has no siblings and no parent. A sibling or parent folder the user may not read is left out
  and counted in `unreadable`. The scope's folders need not lie in a library root: the loupe opens
  any folder, while copies come only from the library roots.
- **Not compared yet:** `notCompared` counts the pictures of the scope whose lead has no current
  visual hash, the shown picture included. `unhashedFolders` names the folders of those pictures as
  paths below the user's files, sorted and once each, left out where they lie in no library root
  (the server hash run takes only folders inside them, SERIES-011.11).
- **Each similar photo** carries its folder's **kind** (DUPLICATES-008: the user's override, else the
  kind detected from the name), whether the folder is **locked** (a `selection` or `slideshow`
  folder that *Selection folders* has not resolved, as in DUPLICATES-006), whether the folder is
  **done** (FOLDERS-006), the scope **part** its folder belongs to (`own`, `siblings` or `parent`,
  so the group view narrows the scope without asking again, LOUPE-005), its lead's **etag** (for the
  preview's version), its photo **members** (the file ids of its JPEG and RAW, sidecars left out, so
  the group view saves the flag of each, LOUPE-005), its **sidecarIds** (the file ids of its
  sidecars, by which its card reads the cached edit, EDIT-007), the **offset** of its capture time
  from the shown photo's in seconds (null when either has none), and **series**: same camera (make
  and
  model), both capture times known and at most 30 seconds apart, the series gap of SERIES-001.
- **Cost.** For the copies, the request reads the visual hashes of the library as numbers and looks
  up equal sizes and content hashes in the database; it reads and pairs file names only in the
  photo's folder and in the folders that hold a candidate. Each member of the group is compared with
  the library's hashes once. The scope is read 20 folders at a time, and each scope hash is compared
  once. The number of queries does not depend on the number of photos. A size many photos share
  (uncompressed RAWs without a JPEG) makes each of their folders a candidate. Nothing is cached on the
  server; the client caches by file id and etag (ADR 0123). Measured with the PHPUnit benchmark
  fixture at 100,000 library rows and 10,000 scope rows: the counts grow linearly. On a real
  Nextcloud with 50,000 photos: `docs/dev/performance.md`.
- **The answer:**

  ```json
  {"fileId": 12, "lead": 12,
   "copies": {"id": "<fingerprint>", "tier": "exact", "status": "clear", "reason": null,
     "keeper": 0, "rule": "pair", "savedBytes": 1234,
     "copies": [{"lead": 12, "folder": "Photos/2024", "kind": "trip", "locked": false, "kept": null, "...": "..."}]},
   "notChecked": 0,
   "similar": [{"fileId": 15, "name": "b.jpg", "folder": "Photos/2024", "bits": 3, "offset": 4,
     "series": true, "kind": "trip", "locked": false, "done": false, "part": "own", "etag": "abc",
     "members": [15, 16], "sidecarIds": [17]}],
   "notCompared": 2, "unreadable": 0,
   "scope": {"own": {"folders": 1, "photos": 1208}, "siblings": {"folders": 11, "photos": 9412},
     "parent": {"folders": 1, "photos": 37}}}
  ```

  `copies` is a group as DUPLICATES-002 answers it, each copy with its folder's `kind` and
  `folderId` added (null when the folder is not known; the group view hands a locked copy's folder
  to *Selection folders* by it, LOUPE-005); `scope`
  names only the parts asked for, each with its readable folders and their pictures.

## Acceptance criteria

### DUPLICATES-009.1 – Exact copies from anywhere

- **Given** the shown photo and a copy with the same current content hash in another library root
  folder, outside the scope
- **When** the look-up runs
- **Then** `copies` is their group of tier `exact`, with each copy's folder kind and folder id, and
  the copy is not under `similar`

### DUPLICATES-009.2 – The same image

- **Given** the shown photo and a copy whose visual hash is 3 bits off, with the same capture time,
  camera and aspect ratio
- **When** the look-up runs
- **Then** `copies` is their group of tier `same`; a group dismissed as *Not duplicates* answers
  `copies: null`
- **And** a copy linked only through another copy is in the group: for every photo it is the group
  the list of duplicates (DUPLICATES-002) shows

### DUPLICATES-009.3 – Copies checked on the spot, at most 8

- **Given** the shown photo without a content hash and ten other leads of the same size without one,
  one of them with the same bytes
- **When** the look-up runs
- **Then** it hashes the shown lead and the seven lowest file ids of the others, finds the copy among
  them, counts the other three in `notChecked`, and stores no hash

### DUPLICATES-009.4 – Similar at most 10 bits

- **Given** photos in the shown photo's folder 10 and 11 bits off
- **When** the look-up runs
- **Then** the one 10 bits off is similar, the one 11 bits off is not, and the shown photo is not

### DUPLICATES-009.5 – The scope is not recursive

- **Given** close photos in the shown photo's folder, in a subfolder of it, in a sibling folder, in
  a subfolder of the sibling, in the parent and in a sibling of the parent
- **When** the look-up runs with `scope=own,siblings,parent`, then with `scope=siblings`
- **Then** only the photos of the own folder, the sibling and the parent are similar, then only the
  sibling's; each names its scope `part` (`own`, `siblings`, `parent`) and its lead's `etag`

### DUPLICATES-009.6 – Shares are left out

- **Given** a sibling folder that is a share
- **When** the look-up runs
- **Then** none of its photos is similar and it is not counted as a folder of the scope

### DUPLICATES-009.7 – An unreadable sibling is counted

- **Given** a sibling folder the user may not read
- **When** the look-up runs
- **Then** `unreadable` is 1 and none of its photos is in the answer

### DUPLICATES-009.8 – Photos without a hash are counted

- **Given** two scope photos without a current visual hash, one with a hash of an old etag
- **When** the look-up runs
- **Then** `notCompared` counts both, the shown photo too when it has none, once, also when its
  folder is not in the scope

### DUPLICATES-009.9 – Kind, lock, done, offset and series

- **Given** a similar photo in a slideshow folder, one in a done folder 4 seconds after the shown
  photo with the same camera, and one 40 seconds after
- **When** the look-up runs
- **Then** the first is `locked` with kind `slideshow`, the second is `done` with offset 4 and
  `series`, the third has offset 40 and no `series`; a resolved slideshow folder is not locked;
  a similar JPEG+RAW pair names both files as its `members`

### DUPLICATES-009.10 – Only the user's own photos

- **Given** a file id that is not in the user's files, a photo the user may not read, or no user
- **When** the look-up is asked
- **Then** it answers `404` with `image-not-found`, `403` with `image-not-readable`, or `401`

### DUPLICATES-009.11 – A bad scope

- **Given** `scope=own,friends`, `scope=own,own` or `scope=`
- **When** the look-up is asked
- **Then** it answers `400` with the reason `bad-value`

### DUPLICATES-009.12 – The cost stays linear

- **Given** a library of 10,000 and of 100,000 hashed photos, and a scope of 10,000
- **When** the look-up runs
- **Then** each store is read in the same number of queries at both sizes, and the hash comparisons
  grow no faster than the rows
- **And** file names are read only in the folders of the scope and those that hold a candidate
  copy, and a hash of an old etag or another method is no candidate

### DUPLICATES-009.13 – One real request

- **Given** a real Nextcloud with two exact copies of a photo and a similar photo in a sibling folder
- **When** the browser asks the look-up for the photo
- **Then** it answers `200` with the copy under `copies` and the similar photo under `similar`

### DUPLICATES-009.14 – The folders to compare are named

- **Given** scope photos without a current visual hash in the own folder, a sibling and the parent
  folder, and a hashed photo elsewhere
- **When** the look-up runs
- **Then** `unhashedFolders` lists those folders, sorted, once each; it is empty when every scope
  photo has a hash
- **And** a folder is listed only when it is a library root or lies inside one (any folder when no
  root is set), as the server hash run takes no other (SERIES-011.11); `notCompared` still counts
  the photos of a folder left out

### DUPLICATES-009.15 – One look-up per user computes

- **Given** a look-up of a user computes
- **When** the same user, on any page or device, and another user ask for a look-up
- **Then** the user's second one is turned away with `409` and `busy` once its wait is over, the
  other user gets the answer, and after the first one ended the user gets an answer again

### DUPLICATES-009.16 – A failure frees the place

- **Given** a look-up that fails with an exception
- **When** the user asks again
- **Then** the look-up computes

### DUPLICATES-009.17 – One more waits, a third does not

- **Given** one look-up of a user computes and a second one waits
- **When** a third is asked for, and then the first one ends
- **Then** the third is turned away at once, without a wait, and the second computes and answers

### DUPLICATES-009.18 – A newer look-up of the page ends the older

- **Given** a look-up computes
- **When** a newer one of the same page waits
- **Then** the older one ends at its next step with `busy` and reads no further file; a waiting one
  of another page, or without a page, does not end it

### DUPLICATES-009.19 – A bad page

- **Given** a `page` that is not 32 lower-case hex digits
- **When** the look-up is asked
- **Then** it answers `400` with the reason `bad-value`

### DUPLICATES-009.20 – A killed worker does not block for long

- **Given** a look-up whose worker was killed, so its locks stay behind
- **When** the user asks again 10 minutes later
- **Then** the look-up computes; before that, a running look-up keeps its place over the end of a
  lock's time slot

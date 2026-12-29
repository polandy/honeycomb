# SELFOLDERS-002 – The scan, the match and the copy classes

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (screens 2 to 4, *What happens per
  confidence class*, *Errors and edge cases*); ADR 0104, 0105, 0106; the owner's task of 2026-12-16
  (the library pass too slow on the full library, search outward from each selection folder), ADR 0113;
  the owner's task of 2026-12-17 (find the original without the DocumentID), ADR 0117; the owner's
  task of 2026-12-26 (the scan runs on the server and goes on with the page closed), ADR 0133; the owner's
  task of 2026-12-26 (photos are read ahead, so a scan only matches), ADR 0131
- Depends on: SELFOLDERS-001, DUPLICATES-001, LISTING-002, XMP-004, XMP-005, APP-003, APP-005

## Purpose

The scan finds, for every photo in the ticked selection folders (a **copy**), the picture in the
library it was copied from (its **original**), and puts the copy in one **copy class**. The class
alone decides what the later steps do with the copy, so the rules lean to the safe side: whatever is
not proven unedited stays.

## Behaviour

**The copy classes:**

| Class | Recognised by | Step 1, tag | Step 2, trash |
|---|---|---|---|
| *Identical* | The copy's content hash equals its original's (the same bytes) | `Selektion/<trip>` on the original | The copy goes, after the confirm |
| *Re-encoded* | Matched by DocumentID or EXIF, other bytes, equal decoded pixels and EXIF orientation (ADR 0106) | `Selektion/<trip>` on the original | The copy goes, after the confirm |
| *Edited* | Matched by DocumentID or EXIF, pixels differ or not comparable | The tag on the original and on the copy, `Derivative` on the copy | Stays; optional move (SELFOLDERS-006) |
| *DNG only* | Matched by DocumentID or EXIF; the original picture has no rendered member (a DNG or another RAW only) | The tag on the original's RAW (its sidecar) | Stays, as it is the only rendered JPEG; optional move (SELFOLDERS-006) |
| *No original* | No match, or an ambiguous one | The tag on the copy itself | Never trashed; optional move (SELFOLDERS-006) |

A copy whose original is gone, unreadable or matched more than once is never *Identical* or
*Re-encoded*.

**The match** (ADR 0105, 0117), per copy, stops at the first rule that finds a picture:

1. **DocumentID**, in four tiers. The ids are read from the copy's embedded XMP and its sidecars,
   and from every member of a library picture, embedded or sidecar. The tiers are asked in order:
   1. the copy's `xmpMM:DerivedFrom/stRef:documentID` equals a picture's `xmpMM:DocumentID`;
   2. the copy's `xmpMM:DocumentID` equals a picture's `xmpMM:DocumentID`;
   3. the copy's `xmpMM:OriginalDocumentID` equals a picture's `xmpMM:DocumentID`;
   4. any id of the copy equals a picture's `xmpMM:OriginalDocumentID`.

   A tier that finds exactly one picture decides; one that finds two or more makes the copy
   ambiguous; one that finds none hands on to the next tier, the last to the content hash. A
   picture's `DerivedFrom` is no key.
2. **Content hash.** The copy's SHA-256 equals a library photo file's stored content hash
   (ADR 0097) of its current etag.
3. **EXIF.** Capture time (`DateTimeOriginal`), `Make` and `Model` are present in both and equal
   (make and model trimmed, at most 100 characters). `SubSecTimeOriginal` takes part when both have
   it, as digits without trailing zeros: `30` equals `3`, `03` does not. A key with a missing field
   matches nothing. Camera serial and image number take no part. One picture of the copy's key is
   its original; several are told apart by the **visual tie-break** only: the stored visual hash
   (ADR 0097, method 1, of the current etag; a picture's rendered member, else its RAW) of the
   nearest candidate is at most 6 bits from the copy's and every other candidate's at least 3 bits
   farther than that; otherwise the copy is ambiguous. A copy or a candidate without a stored visual
   hash makes it ambiguous. The visual hash never finds an original on its own.

A rule or tier that finds two or more different pictures makes the match **ambiguous**: the copy is
*No original* with the reason "ambiguous match", and the scan goes to no later rule. Several library
files of the same content hash count as one match (they are the same bytes); the pair shows the
first by path and "2 originals". The members of one picture (LISTING-002) are one original.

**The class of a matched copy:** the original's rendered member is compared with the copy: equal
content hashes make it *Identical*; equal pixel hashes (ADR 0106) *Re-encoded*; otherwise *Edited*,
and also when either file has no pixel hash (above 60 megapixels, not decodable, more memory than
there is, or decoding it ended the process; 002.46) with the reason "could not compare the pixels".
An original picture with no rendered member makes it *DNG only*. A copy picture that has a RAW
member too is *Identical* only when every member has a member of equal content hash in the original
picture; otherwise it is *Edited* with the reason "the RAW differs".

**Where originals are looked for:** the photo files below the user's library roots (FOLDERS-004),
leaving out every ticked selection folder and its subfolders, hidden folders, shared folders, group
folders and external storage, as the library hashing does (DUPLICATES-001). Videos take no part.

**The search goes outward, level by level** (ADR 0113). For a selection folder, level 1 is the
subtree of its parent folder: its sibling folders and everything below them. Each further level is
the subtree one folder higher; the last level is the user root. At each level the three rules run in
their order on the library photos below that level's folder only. A copy a rule finds, or finds
ambiguous, has its match at that level, so **the nearest level wins**: a farther picture with the
same id or key neither takes the match nor makes it ambiguous. A selection folder goes one level up
only while a copy of it is found nowhere yet; a copy found nowhere up to the user root is *No
original*. Each library file is read at most once per scan, whichever selection folder or level
needs it first; a later level and another selection folder use what was read.

**The scan** is a server run per user (ADR 0133), shown as the F3 job *Selection folder scan* of
`useJobs()` (APP-003) and worked on in chunks:

- **Who works on it.** An open honeycomb page, whichever it is, asks for one chunk after the other.
  The background job `ScanSelectionFolders` goes on with every user's running scan at each cron run,
  for at most 240 s in all, an equal share per user. A worker takes a lease of 300 s, renewed after
  each saved chunk; while it is open every other worker leaves the run alone, so each chunk is done
  once. A lease that ran out is taken over at the last saved place, and the late worker neither
  changes the run nor opens a finished scan again. While another worker has the run, a page looks
  again every 5 s; at a paused run every 30 s.
- **States:** *running*, *pausing*, *paused*, *stopping*, *stopped*, *done* and *failed*, the `state`
  of every status answer.
- **Errors.** A photo that cannot be read does not end the run. A chunk that throws, or whose worker
  died, is logged and tried again by a later worker; the third in a row ends the run *failed*, a
  saved chunk starts the count again. The page then reads "The scan failed at 1,240 of 2,010
  photos." with *Resume*, and the job row offers *Resume* too. The footer gives the same reason for
  a scan the user started or resumed on this page (SELFOLDERS-004.14).
  After three requests in a row without an answer the page reads "The server does not answer. The
  scan may still run there." with *Resume*.
- **One run per user.** A start while a scan runs or is paused, e.g. from another device, answers
  that scan and starts nothing. A start after an ended one replaces it. While another start still
  lists the folders, the answer is `409 scan-starting`. A listing that takes longer than the lease
  still starts its scan; of two starts that listed at once, the one that finished last runs.
- **A request that does not get through.** When *Pause*, *Resume* or *Stop* does not reach the server,
  the control goes back and an error toast says so: "Could not pause the scan. Try again."
- **Until *Dismiss*.** An ended scan stays in the job list on every device until the user dismisses
  it on one; the preview stays. A page that is open elsewhere looks at the run again when it is
  shown again (the tab turns visible) and then takes the row away, or takes over a scan started
  meanwhile. A run whose user or whose every folder is gone is forgotten.

- **Passes**, in order, each with its count from the first frame: *Reading the copies* (document ids
  and EXIF keys of every copy, and its content hash), then per level *Searching* (the same of the
  library photos and sidecars below the folders the level searches, and the content hash of every one
  whose size equals a copy's) and *Matching* (the rules above; the pixel hashes where a matched pair
  needs them), until no selection folder has a copy left or every one reached the user root. The
  library pass counts the files below the folders its level searches; the status answers the
  `level` (1 beside the selection folders, 0 once done). A file whose stored values are of its
  current etag is not read again, so *Scan again* is fast while little changed: the module's `files`
  table is that cache, kept across scans by file id and etag, and no table is added for it. A row
  stored with an earlier read format (before ADR 0117) counts as unread and is read again once.
- **One read per file:** a JPEG is read up to its image data, and its EXIF and embedded XMP come
  from that read; a RAW or sidecar from its first MiB.
- **Progress** on the page: "Reading the copies 12 of 2,010 photos…", "Searching beside the selection
  folders 120 of 400 photos…", "Searching 2 folder levels higher 900 of 3,000 photos…", "Matching
  1,240 of 2,010 photos…", a bar, the running counts per rule
  (*DocumentID*, *Content hash*, *EXIF*, *Left*), *Pause*, *Stop* and *Keep culling* (which leaves
  the page while the job runs), and "The scan runs on the server. You can close this window." while
  it runs. A folder whose copies are all matched appears in the list below
  while the rest runs. The job row reads "Selection folder scan · 1,240 of 2,010 · Running".
- **Pause** and **Stop** hold after the chunk in flight, whoever works on it, and at once when no
  worker has the run. *Resume* goes on from the kept place. After *Stop* the folders done so far
  stay in the preview, the others read "Not scanned".
- **Leaving honeycomb** (another app, a reload, a closed tab) does not stop the scan: the background
  job goes on with it. The next open of honeycomb, on any device, shows the run in the job list and
  moves it on; the page shows the run, or its result once it ended. A scan left unfinished without a
  run (from before ADR 0133, or a failed one dismissed) reads "The scan stopped at 1,240 of 2,010
  photos." with *Resume*, which goes on from the place the server kept.
- **Chunks.** `POST /apps/honeycomb/api/v1/selection-folders/scans` with `{"folders": [<file id>,
  …]}` (1 to 200 folders) starts a scan and answers its id and the copy count; `POST
  …/scans/{id}/run` works for at most 10 s or 100 files, going on into the next pass when one ends
  within the chunk, stores the values it read in one transaction, keeps its place (the pass with its
  level, `library:2`, in the module's existing pass column; a scan stored before the levels, `library`
  or `match`, resumes at the copies and reads no row twice) on the server and answers the `state`, the
  pass, the `level`, the counts and `done`; without a chunk of its own while another worker has the
  run; `POST …/scans/{id}/pause`, `…/resume` and `…/stop` ask for that and answer the same, and a
  scan id that is not the user's last answers `404`; `GET …/scans/run` answers `{"scan": …}`, the
  user's run until it is dismissed, else null; `DELETE …/scans/run` dismisses an ended one;
  `GET …/scans/latest` answers the folders and every copy with its facts: the original's file
  ids, the rule that matched, equal content hash, equal pixel hash, the reason when not
  comparable, the etags read, and each copy's sidecars with their etags and paths (`sidecars`, sent
  along by step 2, SELFOLDERS-005, and moved with their photo by step 3, SELFOLDERS-006), and per
  folder the paths of the originals any tag run tagged (`originals`, the trip folder of
  SELFOLDERS-006.3). Each original's picture lists its sidecars in the same shape, by which its
  thumbnail reads its cached edit (EDIT-007). The client computes the classes from these facts (ADR
  0105).
- **A file that cannot be read** is logged and skipped: a library file is then no original;
  a copy
  is *No original* with the reason "could not be read". The scan goes on. When only the content hash
  of a library photo fails, its document ids and EXIF key stay and can still match; the hash is not
  tried again until the etag changes.
- **Writes nothing** to any photo or sidecar, and moves nothing.
- **A chunk loads what its pass needs:** the copies, the library rows not read yet below the folders
  its level searches, and for the match the library rows below those folders. No chunk loads every
  file row of the user.

**Reading ahead** (ADR 0131). The background job `ReadSelectionFoldersAhead` reads, for each user who
has candidates (SELFOLDERS-001.2), what a scan of all of them needs, so the scan only matches:

- **Order:** the copies in the candidate folders with their content hash, then the library outward
  from those folders level by level, as the scan searches, then the pixel hashes of the matched
  pairs of other bytes. A library photo is hashed only when a copy has its size; one read before any
  copy had its size gets its hash later, by the job or by the scan. Within a level it goes folder by
  folder.
- **It holds a bounded part of the library.** It lists and reads the library in blocks of whole
  folders of about 5,000 files and keeps only the pictures that share a document id, a content hash
  or an EXIF key with a copy. The copies, the largest block and those pictures together are at most
  120,000 files, the library at most 1,000,000, photos and sidecars alike. Above that the job reads
  no further, says so once in the log and looks again after one hour; the page shows no line, and a
  scan reads what is missing itself.
- **It keeps up.** A file is read again only when its etag changed, a file no longer listed is
  dropped, an unchanged file is never read twice, whether a scan or the job read it. A file that
  cannot be read, or only its content hash, is noted with its etag and not tried again by the job
  until it changes; a scan tries it itself.
- **It is gentle.** One cron run reads for at most 120 s for all users together, an equal share per
  user, the one waiting longest first, and at least one file per user whose turn comes. It never runs
  twice at once. It gives way, before it starts and after every 20 files, while the user's scan works
  (one whose start still lists the library, or an unfinished one whose last chunk is at most 60 s
  old), a *Copy…* job, *Delete rejected* or the
  removal of orphaned sidecars is open, or a similarity run holds its lock. A user whose files are
  all read, or who has no candidate, is looked at again after one hour.
- **Own table.** What it reads lies in `honeycomb_selfolders_ahead` per user, file id and etag, apart
  from the scan's `files` table, so the facts and etags of the last scan, by which step 2 trashes,
  never change under it. A scan takes the values of the same etag at its start and before it reads a
  file, and reads only what is missing. Its matches are the same as without reading ahead.
- **The page says how far it is** in one quiet line under "Found by name in your library", read once
  when the scope screen opens: "Reading ahead for a faster scan: 12,400 of 50,800 files", or "Reading
  ahead for a faster scan starts soon" before the first run. Photos and sidecars count, each
  once; a photo whose pixels are still to compare counts as not read. The line is
  gone once everything is read. `GET …/selection-folders/read-ahead` answers `{"readAhead": {"done",
  "total"}}`, a `total` of 0 before the first run, and `null` when it is complete or there is no
  candidate. A failure to load the line is only logged.

## Acceptance criteria

### SELFOLDERS-002.1 – DocumentID matches first, tier by tier

- **Given** a copy whose `xmpMM:DerivedFrom/stRef:documentID` equals the `xmpMM:DocumentID` in an
  original's sidecar, and whose EXIF key equals another picture's
- **When** the scan matches it
- **Then** the original is the DocumentID picture and the rule is *DocumentID*
- **Given** a source picture and its `-edited` file, which keeps the source's
  `xmpMM:OriginalDocumentID`, and a copy exported from the `-edited` file
- **Then** tier 1 (`DerivedFrom` to `DocumentID`) finds the `-edited` file; the shared
  `OriginalDocumentID` of tier 4 is not asked
- **Given** a copy without `DerivedFrom` whose `DocumentID` equals one picture's, or whose
  `OriginalDocumentID` equals one picture's `DocumentID`, or whose id equals one picture's
  `OriginalDocumentID` only
- **Then** it is matched by tier 2, 3 and 4 in that order

### SELFOLDERS-002.2 – The content hash matches second

- **Given** a copy without document ids whose bytes equal a library photo's
- **Then** it is matched by *Content hash* and its class is *Identical*

### SELFOLDERS-002.3 – EXIF matches third, by capture time and camera

- **Given** a copy without document ids and of other bytes, with capture time, make and model equal
  to one library picture's
- **Then** it is matched by *EXIF*; the same copy with the model missing on either side, or without
  `DateTimeOriginal`, matches nothing and is *No original*
- **Given** subseconds `30` and `3`
- **Then** they are equal; `03` and `3` are not
- **Given** a camera serial `0000000000` on one side and another serial or none on the other
- **Then** the key is the same: serial and image number take no part

### SELFOLDERS-002.4 – Identical

- **Given** a copy matched by any rule whose content hash equals its original's rendered member
- **Then** its class is *Identical*

### SELFOLDERS-002.5 – Re-encoded means equal decoded pixels

- **Given** a JPEG copy matched by DocumentID whose bytes differ from its original's only in the
  metadata, and another whose pixels differ in one pixel
- **Then** the first is *Re-encoded* and the second *Edited*

### SELFOLDERS-002.6 – A pair without comparable pixels is edited

- **Given** a matched pair of other bytes where one file is above 60 megapixels or cannot be decoded
- **Then** the copy is *Edited* with the reason "could not compare the pixels"

### SELFOLDERS-002.7 – An original only as RAW

- **Given** a JPEG copy matched by EXIF to a picture that has only a DNG
- **Then** its class is *DNG only*

### SELFOLDERS-002.8 – No match

- **Given** a copy that no rule matches
- **Then** its class is *No original*

### SELFOLDERS-002.9 – An ambiguous match is no original

- **Given** a copy whose EXIF key equals two different library pictures that the visual tie-break
  does not tell apart, or whose document id of one tier appears in two pictures (the same picture
  stored in two folders)
- **Then** its class is *No original* with "ambiguous match", and no later rule or tier is tried

### SELFOLDERS-002.10 – Several files of one content hash are one original

- **Given** a copy whose bytes equal two library files
- **Then** it is *Identical* to the first of them by path and the pair shows "2 originals"

### SELFOLDERS-002.11 – Two copies of one original

- **Given** two copies in one folder that match the same original, one identical and one edited
- **Then** each keeps its own class, and both pairs show "2 copies"

### SELFOLDERS-002.12 – A copy with a RAW member

- **Given** a copy picture of a JPEG and a RAW whose JPEG equals the original's JPEG but whose RAW
  differs from the original's RAW
- **Then** its class is *Edited*; with both members equal it is *Identical*

### SELFOLDERS-002.13 – Where originals are looked for

- **Given** a photo equal to a copy that lies in another ticked selection folder, in a hidden folder,
  or in a shared folder
- **Then** it is not taken as the original; the same photo in the library root's own folder is
- A hidden original with the same DocumentID or EXIF match does not count, so it does not make the
  pair ambiguous for step 2 (SELFOLDERS-005)

### SELFOLDERS-002.14 – The scan job, its counts and passes

- **Given** 2,010 copies
- **When** the user presses *Scan 23 folders*
- **Then** in the same frame the page shows the first pass with "0 of" its total, the bar, *Pause*
  and *Stop*; the counts per rule grow with every chunk; the job list shows the scan; a finished
  folder appears in the list while the rest runs, and an older answer that comes late never replaces
  a newer result

### SELFOLDERS-002.15 – Pause, Resume and Stop

- **Given** a scan whose chunk is in flight, in a page or in the background job
- **When** the user presses *Pause*, then *Resume*
- **Then** it reads "Pausing…" until that chunk is saved, then "Paused"; no worker does a chunk while
  paused, the background job included, and the scan goes on from the same place
- **When** the user presses *Stop*
- **Then** the scan ends after the chunk in flight, and the folders not finished read "Not scanned"
- **Given** a start the server has not answered yet
- **When** the user presses *Pause* or *Stop*
- **Then** it is sent to the new scan once the start answers, and not at all when the start failed
- **Given** no worker has the run
- **Then** *Pause* and *Stop* hold at once; an ended run stays ended
- **Given** a *Pause*, *Resume* or *Stop* that does not reach the server
- **Then** the run stays as it was, and an error toast reads "Could not pause the scan. Try again.",
  "Could not resume …" or "Could not stop …"

### SELFOLDERS-002.16 – The scan goes on with the page closed

- **Given** a running scan and no page open
- **When** the background job runs
- **Then** the scan goes on from its place to its end, and the next open of the page shows the result
- **Given** a running or paused scan
- **When** the user opens any honeycomb page on any device
- **Then** the job list shows the scan with its state and count, and the open page moves a running
  one on
- **Given** a scan left at 1,240 of 2,010 photos without a run
- **Then** the page reads "The scan stopped at 1,240 of 2,010 photos." with *Resume*, and *Resume*
  goes on without reading the matched copies again

### SELFOLDERS-002.17 – Scan again reads only what changed

- **Given** a finished scan and one copy edited since
- **When** the user presses *Scan again*
- **Then** only that copy and no unchanged library file is read again
- **Given** a file whose stored values are of an earlier read format (before ADR 0117)
- **Then** it is read again, and its values of the current format are kept from then on

### SELFOLDERS-002.18 – An unreadable file

- **Given** a copy that cannot be read
- **Then** it is *No original* with "could not be read", it is logged, and the scan goes on
- **Given** a library file beside a selection folder that cannot be read
- **Then** it is no original, it is logged, and the search goes on to the next level
- **Given** a library photo that opens, but whose content hash fails
- **Then** the failure is logged and the photo still matches by its document ids and EXIF key

### SELFOLDERS-002.19 – The scan writes nothing

- **Given** any scan
- **Then** no photo, sidecar or folder of the user changes

### SELFOLDERS-002.20 – A malformed scan request

- **Given** `POST …/scans` with no folder, more than 200, a file id that is no folder of the user,
  or `…/run` with a scan id of another user
- **Then** the answer is `400` (or `404` for the other user's scan) and nothing is stored

### SELFOLDERS-002.21 – Originals beside the selection folder

- **Given** `2019-07 Sardinien/Selektion` whose copies all have their originals in `2019-07
  Sardinien/Day 1` and `Day 2`, and other trips in the library
- **When** the scan runs
- **Then** every copy is matched, and no library file outside `2019-07 Sardinien` is read

### SELFOLDERS-002.22 – One level up only while a copy is left

- **Given** a selection folder in `2019-10 Rom/Auswahl/Selektion` whose original lies in `2019-10
  Rom/Originals`, another whose second copy's original lies in a sibling trip, and a copy with no
  original anywhere
- **Then** the first is matched at level 2, the second at the level of the trips' common folder,
  the third is *No original* after its folder searched up to the user root, and no library file is
  read twice

### SELFOLDERS-002.23 – The nearest level wins

- **Given** a copy whose EXIF key equals a picture beside its selection folder and another picture
  far away in the library
- **Then** it is matched to the near picture and the far one is not read; two pictures of the same
  key at the same level make it ambiguous, and its folder goes no higher

### SELFOLDERS-002.24 – The same matches as the whole library

- **Given** a library with originals beside their selection folders, some two levels up and some
  copies with no original, and no picture whose id or key repeats farther away
- **Then** every copy has the same rule and original as when matched against the whole library at once

### SELFOLDERS-002.25 – The progress names the level

- **Given** a scan whose folders need two levels
- **Then** it starts with *Reading the copies* at level 1, then the library pass reads "Searching
  beside the selection folders" and "Searching 1 folder level higher" with the count of the files
  below the folders that level searches, and a run stopped at any place goes on to the same matches
  without reading a file again

### SELFOLDERS-002.26 – One head read, and Scan again reads only what changed

- **Given** a JPEG of several MB
- **Then** the scan reads it only up to its image data and takes its EXIF and XMP from that read; a
  RAW is read up to 1 MiB
- **Given** a finished scan and one library file changed since
- **When** the user presses *Scan again*
- **Then** only that file is read again

### SELFOLDERS-002.27 – The visual tie-break of several EXIF candidates

- **Given** a burst of two pictures in the same second without subseconds and a copy of the first,
  at a visual distance of 1 bit from the first and 9 from the second
- **Then** it is matched by *EXIF* to the first
- **Given** the distances 1 and 2 bits (the gap below 3), or 7 and 12 (the nearest above 6)
- **Then** it is ambiguous, *No original*
- **Given** a candidate or the copy without a stored visual hash of method 1 and the current etag
- **Then** it is ambiguous
- **Given** two bodies of the same make and model in the same second whose pictures are not clearly
  apart, or the same picture stored in two folders
- **Then** it is ambiguous
- **Given** a selection folder with one copy found by the tie-break and one ambiguous copy
- **Then** the list shows the first copy's original and "No original" for the second

### SELFOLDERS-002.28 – No wrong original

- **Given** an HDR result that keeps the capture time and camera of its first bracket frame, and a
  copy of the result without a DocumentID whose visual hashes do not set the result clearly apart
- **Then** it is *No original*, never the bracket frame
- **Given** a panorama whose subseconds differ from those of a frame of the same second
- **Then** that frame is not its original
- **Given** a copy without `DateTimeOriginal` at a visual distance of 0 bits from a library picture
- **Then** it is *No original*: the visual hash finds nothing on its own

### SELFOLDERS-002.29 – Reading ahead reads in the order of the scan

- **Given** a user with a candidate folder and photos beside it, two levels up and elsewhere
- **When** the background job runs
- **Then** the copies are read first, then the library outward level by level, and a library photo is
  hashed only when a copy has its size

### SELFOLDERS-002.30 – A scan after reading ahead only matches

- **Given** everything is read ahead
- **When** the user scans
- **Then** no file is read, and every copy has the same rule, originals and pixel comparison as after
  a scan without reading ahead
- **Given** one file changed since, or a scan that began before the job read on
- **Then** the scan reads only what is missing
- **Given** a library photo read before any copy had its size, and a new copy of that size
- **Then** the scan hashes the photo and matches by content hash

### SELFOLDERS-002.31 – Reading ahead is gentle

- **Given** a job whose time is over before every file is read
- **Then** it stops, and the next run goes on from there without reading a file twice; every due user
  gets a share, the one waiting longest first, and one user's failure is logged and stops no other
- **Given** a scan, from the listing of its start on, or another server run of the user at work, or
  another reading ahead of the user
- **Then** no file is read; a run that starts meanwhile is given way to after the batch in hand
- **Given** a user without candidates, or one whose files are all read
- **Then** the job looks at them once an hour and reads no file

### SELFOLDERS-002.32 – Reading ahead keeps up

- **Given** a finished reading ahead, one file changed, one new and one deleted
- **When** the job runs again
- **Then** only the changed and the new file are read, and the deleted one is dropped
- **Given** a file that cannot be read
- **Then** the job goes on with the others and tries it again only after it changed; a scan tries it
  itself
- **Given** a library photo read before any copy had its size, a new copy of that size, and a content
  hash that fails
- **Then** the scan and the job keep its document ids and EXIF key, by which it still matches, and
  try the hash once; a scan tries again what failed for the job
- **Given** the last candidate folder is gone
- **Then** everything read ahead for the user is dropped

### SELFOLDERS-002.33 – Reading ahead keeps users apart

- **Given** two users who both see one file
- **Then** what was read ahead for one is never used for the other, and a deleted user's rows go

### SELFOLDERS-002.34 – The page says how far the reading ahead is

- **Given** 12,400 of 50,800 files read ahead
- **When** the user opens the scope screen
- **Then** one line reads "Reading ahead for a faster scan: 12,400 of 50,800 files"; before the first
  run it reads "Reading ahead for a faster scan starts soon"; once everything is read, and when it
  cannot be loaded, there is no line
- **Given** every file read and two photos whose pixels are still to compare
- **Then** those two count as not read, and the total stays the number of files

### SELFOLDERS-002.35 – A chunk loads what its pass needs

- **Given** a library of many folders and a scan that finds its originals beside the selection folder
- **Then** no chunk loads every file row of the user, only the copies and the rows below the folders
  its level searches, whatever characters their names hold
- **Given** a start with 2 and with 200 library files
- **Then** it takes the same number of queries

### SELFOLDERS-002.36 – An over-long EXIF time never stops a scan

- **Given** a photo whose `DateTimeOriginal` is longer than 32 bytes
- **Then** it has no EXIF key; its document ids and content hash still match
- **Given** a photo whose `SubSecTimeOriginal` is longer than 16 bytes
- **Then** its first 16 bytes are kept, so every stored value fits its column and the scan goes on

### SELFOLDERS-002.37 – A scan beside another write

- **Given** a scan that starts, or stores what it read, while another request writes on SQLite
- **Then** it waits for that write instead of failing with "database is locked": the first statement
  of every transaction on the module's tables is a write
- **And** an unchanged file keeps its read values, a folder scanned before its tick, trip tag and kind

### SELFOLDERS-002.38 – A rotated copy is edited

- **Given** a copy whose image data equals its original's and whose EXIF orientation differs, as after
  a lossless rotation
- **Then** the copy is *Edited*; no or an invalid orientation counts as upright (1)
- **Given** a pixel hash stored before the orientation took part
- **Then** it counts as missing: a scan takes it again, and the trash step keeps the copy until then

### SELFOLDERS-002.39 – Errors

- **Given** a photo that cannot be read
- **Then** the run goes on to its end
- **Given** three chunks in a row that throw or whose worker died
- **Then** the run is *failed*, the page and the job row offer *Resume*, and *Resume* goes on from the
  last saved place; a saved chunk in between starts the count again
- **Given** a page whose requests get no answer three times in a row
- **Then** it reads "The server does not answer. The scan may still run there." with *Resume*

### SELFOLDERS-002.40 – A run belongs to one user

- **Given** a scan of one user
- **Then** another user sees no run, and their `…/run`, `…/pause`, `…/resume` and `…/stop` with its
  id answer `404` and change nothing
- **Given** a run whose user, or whose every folder, no longer exists
- **Then** it is forgotten
- **Given** a user id of 64 characters, the longest Nextcloud has
- **Then** that user's scan starts and runs like any other

### SELFOLDERS-002.41 – A start while a scan is on

- **Given** a running or paused scan
- **When** the user starts a scan from another page or device
- **Then** the answer is the scan that is on, at its place, and nothing new starts
- **Given** an ended scan
- **Then** a start replaces it; a refused start leaves it as it was
- **Given** a start that still lists the folders
- **Then** a second one answers `409 scan-starting`; a start that died is forgotten once its lease ran
  out
- **Given** a start whose listing takes longer than its lease
- **Then** its scan starts all the same; when another start came in between, the one that finished
  listing last runs, and one that fails leaves the other's run alone

### SELFOLDERS-002.42 – An ended scan stays until Dismiss

- **Given** a scan that ended done, stopped or failed
- **Then** it shows in the job list on every device until *Dismiss* on one of them; the preview of the
  scan stays, and a running scan cannot be dismissed
- **Given** the ended scan's row on an open page, dismissed on another device
- **Then** the row is gone the next time that page is shown
- **Given** an open page that shows a scan as unfinished, or none, and a scan that ended elsewhere
- **When** that page is shown again
- **Then** it shows the ended scan's result, not the older one, and no *Resume* for a finished scan,
  also when the scan was dismissed elsewhere

### SELFOLDERS-002.43 – Two workers never do the same chunk

- **Given** a page and the background job that work on one scan at the same time
- **Then** the one without the lease reads no photo and leaves the run alone, and every photo is read
  once

### SELFOLDERS-002.44 – A lapsed lease is taken over

- **Given** a worker that died while it had the run
- **Then** the run is left alone for 300 s and then taken over at the last saved place
- **Given** a worker that comes back after another one took over and finished the scan
- **Then** the scan stays finished

### SELFOLDERS-002.45 – Reading ahead holds a bounded part of the library

- **Given** a library of many folders, read or not
- **When** the background job runs
- **Then** it lists one block at a time, whole folders of about 5,000 files, holds beside it only the
  copies and, for the match, the pictures a copy may match, and reads the same files and compares the
  same pairs as with the library in one piece
- **Given** more files than the job may hold: too many copies, one folder too large, too large a
  library, or too many pictures the copies may match
- **Then** the run ends without an error, the log says so once until everything is read, the page
  shows no line until then, the other users are read, and the job looks again after one hour
- **Given** that library made smaller
- **Then** the job goes on from what it read
- **Given** that library without its last candidate folder
- **Then** everything read ahead for the user is dropped

### SELFOLDERS-002.46 – One photo never ends the reading for good

- **Given** a photo whose pixels are to be hashed
- **Then** its size in pixels is read from its header first, and it is decoded only when the file
  and its pixels together take at most 360 MB and fit what the PHP memory limit leaves, less 32 MB
  kept free (5 bytes a pixel for a JPEG, 10 for any other type); its picture is held in memory once,
  and its hash is that of the picture hashed in one piece
- **Given** a photo that does not fit, or a file that alone does not
- **Then** it has no pixel hash, as one above 60 megapixels (002.6)
- **Given** a photo whose decoding ends the process, in the background job or in a scan
- **Then** the try was stored before it, so the next run of the same kind does not decode it again,
  names its file id once in the log and goes on with the other photos, whose hashes are kept; a pair
  compared in the scan is *Edited* with the reason "could not compare the pixels"
- **Given** a photo that ended the background job
- **Then** a scan tries it itself, once
- **Given** a photo that ended a scan
- **Then** the background job leaves it to the scan, which names it once when it goes on
- **Given** a photo without a pixel hash after a scan, for lack of memory or any other reason
- **Then** the next scan the user starts tries it once more, so a raised memory limit takes effect
  for a photo within the 60 megapixels and the 360 MB, which no setting raises

### SELFOLDERS-002.47 – Only a picture that arrived whole has a pixel hash

- **Given** a photo GD decodes; GD writes the pixels through a temporary file of 4 bytes a pixel, up
  to about 240 MB per photo, and reports no error when the temporary directory has no room
- **Then** the bytes that arrive are counted, and unless they are exactly the whole picture the photo
  has no pixel hash, the log says how many bytes arrived, and the copy is never *Re-encoded* by it
- **Given** pixel hashes stored before this check, which start with `2:` or are bare hex
- **Then** they count as missing: no scan calls a copy *Re-encoded* by them, and the check before the
  trash keeps a copy whose own hash is one
- **Then** a copy an earlier scan, or the earlier part of a scan resumed since, called *Re-encoded*
  by them is *Edited* with the reason "could not compare the pixels" until a new scan compares it
- **Then** the background job takes them again by itself, also when it had read everything, in its
  usual steps (002.31), without reading the rest of the files again

## Out of scope

- Name-based matching (`016-IMG_3107` to `IMG_3107`): a renamed copy without document id, equal
  bytes or full EXIF stays *No original*, which is safe.
- A tolerance on the pixel comparison (ADR 0106).

## History

| Date | Change |
|---|---|
| 2026-12-14 | Written from the approved mockup and the owner decisions of 2026-12-14 |
| 2026-12-14 | P1 merged: a chunk goes on into the next pass; the reason "the RAW differs"; `stop` and the `404` of another scan id |
| 2026-12-14 | P3: `GET …/scans/latest` lists each copy's sidecars for the trash step |
| 2026-12-14 | P4: `GET …/scans/latest` lists each sidecar's `path` and, per folder, the `originals` the latest tag run tagged, which outlive the trashed copies |
| 2026-12-17 | The owner's task of 2026-12-16: the search goes outward from each selection folder level by level and the nearest level wins (ADR 0113, SELFOLDERS-002.21 to 002.25); the copies are read first; one head read per JPEG (002.26); an unreadable library file (002.18); the status answers `level` |
| 2026-12-17 | The owner's task of 2026-12-17: DocumentID in four tiers, the EXIF key of capture time, make and model, the visual tie-break of several EXIF candidates (ADR 0117, SELFOLDERS-002.1, 002.3, 002.9, 002.17, 002.27, 002.28); a file read with the earlier key is read again |
| 2026-12-26 | The owner's task of 2026-12-26: a background job reads ahead what a scan needs, the page says how far it is, and a chunk loads the rows of its pass only (ADR 0131, SELFOLDERS-002.29 to 002.35) |
| 2026-12-26 | The owner's task of 2026-12-26: the scan is a server run that goes on with the page closed (ADR 0133; SELFOLDERS-002.15 and 002.16 rewritten, 002.39 to 002.44) |
| 2026-12-26 | An over-long EXIF time gives no key, over-long subseconds are cut (002.36) |
| 2026-12-27 | A scan waits for another request's write instead of failing (002.37) |
| 2026-12-26 | The pixel hash takes the EXIF orientation in, so a copy rotated by its orientation tag is *Edited*; earlier pixel hashes are taken again (.38, ADR 0106) |
| 2026-12-27 | A hidden original never makes a pair ambiguous, stated as the owner accepted it (002.13) |
| 2026-12-29 | The reading ahead lists the library in blocks and ends in order on one too large, as it ran out of memory with 300,000 photos (002.45); within a level it goes folder by folder |
| 2026-12-29 | A photo of 45 megapixels ended the background job at a limit of 512 MB, at every run: the pixel hash holds the picture once, keeps to a memory budget, and a photo that ends the process is not tried again (002.46) |
| 2026-12-29 | With a full temporary directory different photos had the same pixel hash: only a picture that arrived whole is hashed, and every hash taken before is taken again (002.47) |

# SELFOLDERS-002 – The scan, the match and the copy classes

- Status: accepted
- Area: selection-folders
- Origin: owner approval of the selection-folders mockup 2026-12-14 (screens 2 to 4, *What happens per
  confidence class*, *Errors and edge cases*); ADR 0104, 0105, 0106; the owner's task of 2026-12-16
  (the library pass too slow on the full library, search outward from each selection folder), ADR 0113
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
| *Re-encoded* | Matched by DocumentID or EXIF, other bytes, equal decoded pixels (ADR 0106) | `Selektion/<trip>` on the original | The copy goes, after the confirm |
| *Edited* | Matched by DocumentID or EXIF, pixels differ or not comparable | The tag on the original and on the copy, `Derivative` on the copy | Stays |
| *DNG only* | Matched by DocumentID or EXIF; the original picture has no rendered member (a DNG or another RAW only) | The tag on the original's RAW (its sidecar) | Stays: it is the only rendered JPEG |
| *No original* | No match, or an ambiguous one | The tag on the copy itself | Never trashed; optional move (SELFOLDERS-006) |

A copy whose original is gone, unreadable or matched more than once is never *Identical* or
*Re-encoded*.

**The match** (ADR 0105), per copy, stops at the first rule that finds a picture:

1. **DocumentID.** The copy's Lightroom document ids (`xmpMM:DocumentID`,
   `xmpMM:OriginalDocumentID`, `xmpMM:DerivedFrom/stRef:documentID`, read from its embedded XMP and
   its sidecars) meet a library picture's ids (`xmpMM:DocumentID`, `xmpMM:OriginalDocumentID` of any
   member, embedded or sidecar).
2. **Content hash.** The copy's SHA-256 equals a library photo file's stored content hash
   (ADR 0097) of its current etag.
3. **EXIF.** Capture time to the second (`DateTimeOriginal` with `SubSecTimeOriginal` when both
   have it), camera serial (`BodySerialNumber`) and image number (`ImageNumber`) are all present in
   both and equal. A key with a missing field matches nothing.

A rule that finds two or more different pictures makes the match **ambiguous**: the copy is *No
original* with the reason "ambiguous match", and the scan goes to no later rule. Several library
files of the same content hash count as one match (they are the same bytes); the pair shows the
first by path and "2 originals". The members of one picture (LISTING-002) are one original.

**The class of a matched copy:** the original's rendered member is compared with the copy: equal
content hashes make it *Identical*; equal pixel hashes (ADR 0106) *Re-encoded*; otherwise *Edited*,
and also when either file has no pixel hash (above 60 megapixels, not decodable) with the reason
"could not compare the pixels". An original picture with no rendered member makes it *DNG only*. A
copy picture that has a RAW member too is *Identical* only when every member has a member of equal
content hash in the original picture; otherwise it is *Edited* with the reason "the RAW differs".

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

**The scan** is the F3 job *Selection folder scan* of `useJobs()` (APP-003), driven by the page and
run in chunks by the server:

- **Passes**, in order, each with its count from the first frame: *Reading the copies* (document ids
  and EXIF keys of every copy, and its content hash), then per level *Searching* (the same of the
  library photos and sidecars below the folders the level searches, and the content hash of every one
  whose size equals a copy's) and *Matching* (the rules above; the pixel hashes where a matched pair
  needs them), until no selection folder has a copy left or every one reached the user root. The
  library pass counts the files below the folders its level searches; the status answers the
  `level` (1 beside the selection folders, 0 once done). A file whose stored values are of its
  current etag is not read again, so *Scan again* is fast while little changed: the module's `files`
  table is that cache, kept across scans by file id and etag, and no table is added for it.
- **One read per file:** a JPEG is read up to its image data, and its EXIF and embedded XMP come
  from that read; a RAW or sidecar from its first MiB.
- **Progress** on the page: "Reading the copies 12 of 2,010 photos…", "Searching beside the selection
  folders 120 of 400 photos…", "Searching 2 folder levels higher 900 of 3,000 photos…", "Matching
  1,240 of 2,010 photos…", a bar, the running counts per rule
  (*DocumentID*, *Content hash*, *EXIF*, *Left*), *Pause*, *Stop* and *Keep culling* (which leaves
  the page while the job runs). A folder whose copies are all matched appears in the list below
  while the rest runs. The job row reads "Selection folder scan · 1,240 of 2,010 · Running".
- **Pause** sends nothing further and keeps the place; *Resume* goes on from it. **Stop** ends the
  scan between chunks; the folders done so far stay in the preview, the others read "Not scanned".
- **Leaving honeycomb** (another app, a reload, a closed tab) stops the job; the next open of the
  page reads "The scan stopped at 1,240 of 2,010 photos." with *Resume*, which goes on from the
  place the server kept.
- **Chunks.** `POST /apps/honeycomb/api/v1/selection-folders/scans` with `{"folders": [<file id>,
  …]}` (1 to 200 folders) starts a scan and answers its id and the copy count; `POST
  …/scans/{id}/run` works for at most 10 s or 100 files, going on into the next pass when one ends
  within the chunk, stores the values it read in one transaction, keeps its place (the pass with its
  level, `library:2`, in the module's existing pass column; a scan stored before the levels, `library`
  or `match`, resumes at the copies and reads no row twice) on the server and answers the pass, the
  `level`, the counts and `done`; `POST …/scans/{id}/stop` stops it, and a scan id that is not the
  user's last answers `404`;
  `GET …/scans/latest` answers the folders and every copy with its facts: the original's file
  ids, the rule that matched, equal content hash, equal pixel hash, the reason when not
  comparable, the etags read, and each copy's sidecars with their etags and paths (`sidecars`, sent
  along by step 2, SELFOLDERS-005, and moved with their photo by step 3, SELFOLDERS-006), and per
  folder the paths of the originals the latest tag run tagged (`originals`, the trip folder of
  SELFOLDERS-006.3). The client computes the classes from these facts (ADR 0105).
- **A file that cannot be read** is logged and skipped: a library file is then no original; a copy
  is *No original* with the reason "could not be read". The scan goes on.
- **Writes nothing** to any photo or sidecar, and moves nothing.

## Acceptance criteria

### SELFOLDERS-002.1 – DocumentID matches first

- **Given** a copy whose `xmpMM:DerivedFrom/stRef:documentID` equals the `xmpMM:DocumentID` in an
  original's sidecar, and whose EXIF key equals another picture's
- **When** the scan matches it
- **Then** the original is the DocumentID picture and the rule is *DocumentID*

### SELFOLDERS-002.2 – The content hash matches second

- **Given** a copy without document ids whose bytes equal a library photo's
- **Then** it is matched by *Content hash* and its class is *Identical*

### SELFOLDERS-002.3 – EXIF matches third, only with all three fields

- **Given** a copy without document ids and of other bytes, with capture time, camera serial and
  image number equal to one library picture's
- **Then** it is matched by *EXIF*; the same copy with the image number missing on either side
  matches nothing and is *No original*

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

- **Given** a copy whose EXIF key equals two different library pictures (a burst with one image
  number reused), or whose document id appears in two pictures
- **Then** its class is *No original* with "ambiguous match", and no later rule is tried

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

### SELFOLDERS-002.14 – The scan job, its counts and passes

- **Given** 2,010 copies
- **When** the user presses *Scan 23 folders*
- **Then** in the same frame the page shows the first pass with "0 of" its total, the bar, *Pause*
  and *Stop*; the counts per rule grow with every chunk; the job list shows the scan; a finished
  folder appears in the list while the rest runs

### SELFOLDERS-002.15 – Pause, Resume and Stop

- **Given** a running scan
- **When** the user presses *Pause*, then *Resume*
- **Then** no chunk is sent while paused, and the scan goes on from the same place; *Stop* ends it
  after the chunk in flight, and the folders not finished read "Not scanned"

### SELFOLDERS-002.16 – Resume after leaving honeycomb

- **Given** a scan stopped by a reload at 1,240 of 2,010 photos
- **When** the user opens the page again
- **Then** it reads "The scan stopped at 1,240 of 2,010 photos." with *Resume*, and *Resume* goes on
  without reading the matched copies again

### SELFOLDERS-002.17 – Scan again reads only what changed

- **Given** a finished scan and one copy edited since
- **When** the user presses *Scan again*
- **Then** only that copy and no unchanged library file is read again

### SELFOLDERS-002.18 – An unreadable file

- **Given** a copy that cannot be read
- **Then** it is *No original* with "could not be read", it is logged, and the scan goes on
- **Given** a library file beside a selection folder that cannot be read
- **Then** it is no original, it is logged, and the search goes on to the next level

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

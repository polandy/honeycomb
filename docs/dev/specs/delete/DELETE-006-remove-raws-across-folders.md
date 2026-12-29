# DELETE-006 – Remove RAWs across folders

- Status: accepted
- Area: delete
- Origin: Owner approval 2026-12-16 of the RAW clean-up concept, part 1, variant A (mockup
  `docs/dev/mockup/raw-cleanup/`); owner rule 2026-12-16 on *Keep RAW*; ADR 0114, ADR 0115
- Depends on: DELETE-003, DELETE-005, FOLDERS-005, FOLDERS-006, FOLDERS-007

## Purpose

Folders were marked done without anyone deciding whether the RAWs of the photos that stay should
go. *RAWs to decide* on the *Library* screen lists those folders, and *Remove RAWs…* moves their
RAWs to the trash bin in one background run, one folder, a level or the whole library at a time,
with *Restore* at the end. A photo marked *Keep RAW* never loses its RAW.

## Behaviour

A **removable RAW** is the RAW of a picture of exactly one RAW and a rendered file, neither rejected
nor marked *Keep RAW* on any member (ADR 0114). Rejected photos are never touched here: they go whole
through *Delete rejected* (DELETE-005). A RAW-only picture is never taken.

Under the filter chip *RAWs to decide* (FOLDERS-007.34) the progress card adds the line *N RAWs ·
size in n folders* and *Remove RAWs…*; each row has *RAWs…* (FOLDERS-007.35). *RAWs…* opens the
**review** of that folder: the DELETE-003 summary with its two groups *RAW will be removed* and *RAW
stays (Keep RAW)*, a tap on a photo toggling *Keep RAW* on both members (saved at once, database
only, with the picture's flag), *Keep all RAWs*, *Cancel* and *Remove RAWs of N photos*. *Remove
RAWs…* opens the **scope** step (*Only <folder>*, *<level> and subfolders*, *Whole library*, *Include
folders shared by you* off, *Only folders marked done* fixed on) → **folder table** (each folder
with a checkbox, its RAWs, their size, its photos marked *Keep RAW* and *Review…*; read-only and,
unless included, shared folders shown unchecked with the reason) → **summary** (photos, files, size,
what stays, *Not touched*; the whole library or more than 1,000 RAWs needs the word *remove* typed,
in any case) → **background run**: the dialog closes and the RAWs move in the user's server run
(DELETE-005.44, ADR 0115) shown in the job strip, which ends with *Restore N*.

The pictures come from `GET /api/v1/library/raws` (ADR 0115): done folders of the scope without
`rawsKeptAt` that hold a removable RAW. Before the start the browser seeds the JPEG sidecar of each
pair that needs one from its RAW sidecar (DELETE-003.12); a pair whose seed fails keeps its RAW and
a toast names the count. Each run picture is the RAW and its own sidecars with `keep` naming its
JPEG; the server moves it with `expect: rawRemovable`, reading the decisions of the RAW and its JPEG
again right before the move and looking the JPEG up as a file: without it the RAW is the photo and
stays (DELETE-006.14).

**Owner rule (2026-12-16).** A picture marked *Keep RAW* never loses its RAW, at every layer: the
client leaves it out of the run, the listing marks it `keepRaw`, and the server checks *Keep RAW*
again on each picture right before it moves it. A *Keep RAW* set after the listing, the review or
the start, by this or another user or session, still wins: the RAW stays and the end counts the
photo under *stayed in place*.

With `protect_originals` on, the chip, the badge's *RAWs…*, the card line and the dialog are absent,
and the listing answers 403 `protected`. Immich is not part of it.

## Acceptance criteria

### DELETE-006.1 – The card names the RAWs to decide and offers *Remove RAWs…*

- **Given** *RAWs to decide* chosen with 2 done folders holding 4 removable RAWs of 3 MB
- **When** the card renders and the user presses *Remove RAWs…*
- **Then** it reads `4 RAWs · 3 MB in 2 folders` and the flow opens on the shown level; without
  a removable RAW it shows no line

### DELETE-006.2 – A row's *RAWs…* opens the review of its folder

- **Given** a done row under *RAWs to decide*
- **When** the user presses its *RAWs…*
- **Then** the dialog `RAWs of <folder>` opens on the review of that folder alone, with *Keep all
  RAWs*

### DELETE-006.3 – Protected originals hide it and the listing refuses

- **Given** the admin turned on `protect_originals`
- **When** the *Library* screen renders and `GET /api/v1/library/raws` runs
- **Then** there is no chip, no *RAWs…* and no card line, and the listing answers 403 `protected`

### DELETE-006.4 – The listing returns the removable RAWs of the done folders

- **Given** a done folder with a pair, a pair marked *Keep RAW*, a rejected pair, a RAW-only picture
  and a JPEG-only picture; a done folder whose RAWs are kept; a done folder whose only pair is
  marked *Keep RAW*; and a folder that is not done
- **When** `GET /api/v1/library/raws` runs for the root with `subfolders=1`
- **Then** it answers the first folder only, with the pair and the *Keep RAW* pair (`keepRaw:
  true`), each with its RAW, its rendered file, the RAW's own sidecars and the rendered file's
  flag; a malformed answer is refused by the client

### DELETE-006.5 – Shared and read-only folders are marked

- **Given** a done folder shared by the user and a done read-only folder, each with a pair
- **When** the listing runs
- **Then** both are listed, the first with `shared: true`, the second with `writable: false`; the
  shares are read once, after the folders, as in DELETE-005.5, and fail the listing when they cannot
  be read (DELETE-005.58)

### DELETE-006.6 – The listing checks its root and caps its size

- **Given** a folder outside the library roots, and a scope with more pictures than the cap
- **When** the listing runs
- **Then** the first answers 400 like `/library/rejects`; the second answers the folders up to the
  cap with `truncated: true`, and the scope step says only the first RAWs are listed

### DELETE-006.7 – The scope step and the folder table choose the folders

- **Given** a level with 3 folders of RAWs to decide, one shared and one read-only, and a second
  root
- **When** the user picks a scope, opens the table and unchecks a folder
- **Then** each scope shows its RAWs; the table lists every folder of the scope with its RAWs,
  size and *Keep RAW* count, the read-only one as `(read-only)` and never chosen, the shared one
  unchecked unless included; *Continue: N RAWs* counts the checked folders

### DELETE-006.8 – The review shows what goes and toggles *Keep RAW*

- **Given** a folder with 2 removable pairs and one marked *Keep RAW*
- **When** its review shows and the user taps a photo of *RAW will be removed*
- **Then** the groups read `(2)` and `(1)`, then `(1)` and `(2)`; both members of the tapped pair
  are saved with *Keep RAW* and their flag; a save that fails or skips a member leaves the photo
  where it was and says `Could not save Keep RAW; the RAW is still to decide.`

### DELETE-006.9 – The summary says what goes; a large removal is typed

- **Given** the summary of 2 RAWs in 2 folders, and one of the whole library
- **When** it renders
- **Then** it names the photos, files and size, *Not touched* with the reason of each left-out
  folder, and `The JPEGs, their decisions and every photo marked Keep RAW stay.`; the first needs
  no word, the second keeps *Remove RAWs of N photos* disabled until `remove` is typed, in any case

### DELETE-006.10 – *Keep all RAWs* takes the folder off the list

- **Given** the review of one folder
- **When** the user presses *Keep all RAWs*
- **Then** `PUT …/done/raws-kept` runs, the dialog closes and the list reloads without the folder
  under *RAWs to decide*; a failure says `Could not keep the RAWs; the folder stays under RAWs to
  decide.` and the review stays

### DELETE-006.11 – The run moves each RAW with its own sidecars, the JPEG stays

- **Given** a confirmed removal of 3 pairs, one with a RAW sidecar whose JPEG has none, and one
  whose seed fails
- **When** the run starts
- **Then** the JPEG sidecar is seeded first; the pair whose seed failed is not sent and a toast
  says `1 photo kept its RAW: it changed or its JPEG sidecar could not be written.`; each other
  picture goes as its RAW and its own sidecars with `keep` naming its JPEG, moved by the server
  with `expect: rawRemovable`; the JPEG, its sidecar, a shared `<base>.xmp` and the JPEG's row stay

### DELETE-006.12 – *Keep RAW* set after the listing still keeps the RAW

- **Given** a run with two RAW pictures, and *Keep RAW* set on the second one's JPEG after the
  start, after the trash path read the request
- **When** the server reaches the second picture
- **Then** it reads the rows of the picture and its JPEG again right before the move, every file
  of it answers `decisionChanged`, the RAW stays in its folder, and the end counts it under
  *stayed in place*; the first picture moved

### DELETE-006.13 – *Restore* brings the RAWs back with their JPEG's flag

- **Given** a RAW removal that moved 2 RAWs of picked pairs
- **When** the user presses *Restore 2*
- **Then** the restore request names each RAW's JPEG as `keep`, the RAWs and their sidecars are
  back at their paths, each RAW takes the flag of its JPEG with *Keep RAW* off (no row when the
  JPEG has none), and the folders are under *RAWs to decide* again; `keep` that is empty or no list
  of file ids answers 400 and restores nothing

### DELETE-006.14 – A RAW whose JPEG is gone stays

- **Given** a run with a RAW picture whose JPEG was deleted or moved to another folder after the
  start, also between the answer `noTrashBin` and the confirmed permanent delete
- **When** the server reaches the picture
- **Then** every file of it answers `decisionChanged`, the RAW stays in its folder and the end
  counts it under *stayed in place*; a picture that names no JPEG stays the same way; before a
  delete for good the JPEG is looked for on its storage again; a JPEG that cannot be checked keeps
  the RAW as `failed`, so *Try again* takes it up. A JPEG whose content changed but that still lies
  there does not stop the run: the run holds its file id, not its ETag

### DELETE-006.15 – A `keep` file the user does not reach keeps the RAW and tells nothing

- **Given** a `keep` that names a file id the user does not reach, or a JPEG that is gone, with any
  row or none
- **When** a RAW removal or a restore is sent with it
- **Then** the run answers `decisionChanged` for the picture and moves none of its files, whatever
  the row says, so *Keep RAW* holds and nothing about another user's flag shows; the restored RAW
  takes no flag from it, as from a file without a row

## Out of scope

- The RAW step in the *Cull finished* card (part 2 of the concept).
- Immich.

## History

| Date | Change |
|---|---|
| 2026-12-17 | Created with *RAWs to decide* and *Remove RAWs…* across folders (ADR 0114, ADR 0115). |
| 2026-12-26 | A RAW whose JPEG is gone stays, at every step of the run (.14; data-safety review, finding 2) |
| 2026-12-26 | A `keep` file the user does not reach or that is gone keeps the RAW whatever its row says; a restore takes no flag from it (.15) |
| 2026-12-29 | The shares are read once per listing, after its folders (.5, ADR 0135) |

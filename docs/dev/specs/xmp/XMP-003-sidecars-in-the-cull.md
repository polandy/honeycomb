# XMP-003 – Sidecars in the cull

- Status: implemented
- Area: xmp
- Origin: `docs/dev/plan.md` M5 and Decisions, gestures and shared folders, `docs/dev/06-xmp-interop.md`,
  ADR 0005, ADR 0017, ADR 0040
- Depends on: LISTING-001, DECISIONS-001, XMP-001, XMP-002

## Purpose

Brings the sidecars into the cull. Rating, colour label and tags are read from the picture's
sidecars and written to them at once, so digiKam, darktable and Lightroom see them. The flag and
*Keep RAW* live in the database (DECISIONS-001): a picture honeycomb sees for the first time takes
over the flag its sidecars state, and by default the flags are written to the sidecars too and a
flag changed in digiKam is taken over at the next visit (ADR 0056), also with that setting off,
when *Write picks/rejects to XMP* writes them only when the user asks (ADR 0040).

## Behaviour

**Concept D (ADR 0040), flags in the sidecars by default (ADR 0056).** There is no shared-folder
rule (XMP-008). The flag and
*Keep RAW* live in the database: the cull reads them from the listing (LISTING-001.18), and a flag
or *Keep RAW* step, or an undo or redo of one, saves the whole state of every member of each
picture it changed (DECISIONS-001.23). With the setting *Write picks, rejects and Keep RAW to XMP
sidecars* on (`writeFlagsToXmp`, the default, SETTINGS-001.34) it also writes the flag fields and
`honeycomb:KeepRaw` through, as below, creating a missing sidecar only for a picture that ends
flagged or kept (.43); a sidecar that fails is reported, but the flag stays (.44). With it off, a
flag step looks up or saves no sidecar (.38). A rating, colour label or tag step leaves the
sidecar's flag fields and `honeycomb:KeepRaw` as they are (.37).
**Taking over:** a picture whose members have no row in
`honeycomb_decisions` takes over the flag and *Keep RAW* its sources state, by the rules of *Reading*
below, and the client sends them for every member to the take-over endpoint (DECISIONS-001.27), in
one request per read, as *unflagged* when no source states one, also for a read-only picture; a
failed take-over is logged as a warning and the picture shows what its sources state. Each item
carries the ETag of its member's sidecar (`<member file>.xmp`, else the shared `<base>.xmp`), so
the row knows which sidecar it came from. A later change in another program is taken over at the
next visit by its ETag, with the setting off too (.49).
**Syncing (ADR 0056).** Each member row holds the ETag of its sidecar as honeycomb last knew it:
every sidecar save names the members whose sidecar it is, and the server records the new ETag on
their rows in the same request (XMP-002.21), with the setting on or off (.45), so a page closed
before the answer leaves no older ETag behind. A visit compares each rateable picture with rows
with each read sidecar, as the export does: where a sidecar states nothing else than the row, it
records the ETags that differ (.46); where they differ and a member's sidecar has another ETag than
its row's non-null one, or the row holds no decision (*unflagged* without *Keep RAW*) and a differing
sidecar was never known (.64), the picture takes over the flag and the *Keep RAW* its deciding
sidecar states by the rules of *Reading*, each only when it is stated (.63), saves it as rows without
an undo step and without counting it, and with the setting on writes it to the sidecars that still
differ (.47); where they differ and neither holds, it writes the row's state to the sidecars that
differ, with the setting on (.48). A take-over the server did not save records no ETag and writes no
sidecar, so the next visit takes over again (.62). A picture with a refused sidecar, or one not read,
and a read-only picture are not synced (.49).
Rating, colour label and tags are not taken over: they are always read from the sidecars.
***Write picks/rejects to XMP* (M8 PR 7):** the grid's ⋯ entry, shown with the number of sidecars
to write (GRID-001.21), writes the flag and *Keep RAW* of every rateable
picture of the open folder set, whatever the filters show, into each of its sidecars whose flag
fields or `honeycomb:KeepRaw` differ, as the XMP cache states them; *unflagged* removes the flag
fields except an existing digiKam `PickLabel` 2, and a member without a sidecar gets `<member
file>.xmp` only when the picture is flagged or kept. A sidecar the cache holds as refused is not
counted and not written. It uses the write path below, is no undo step, and reports in one toast.

**Reading.** When a cull opens, and again when the pairing settings change, each picture's
sidecars (darktable duplicates excepted) and the JPEG whose embedded XMP counts (TAGS-002) are read
through the XMP cache (XMP-006): only a source without a valid row is looked up, and its new row is
stored. The embedded XMP is read as the JPEG's sidecar, at the JPEG's modification time; the
decision follows [`06-xmp-interop.md`](../../06-xmp-interop.md#reading) (newest wins as a whole, a
tie goes to the RAW member's sidecar), by the modification times the listing gives. A decision
other than undecided is shown for every member; it is neither an undo step nor written back, and
only the take-over stores a row. A picture the user decided meanwhile keeps the user's
decision. A refused or unreadable sidecar, a disagreement between sidecars and a failed lookup
are logged as warnings; the picture keeps what it shows, or takes what the sources that were
read state. A failed cache lookup reads every source; a failed cache save is logged.

**Writing through.** As soon as a rating, a colour label or tags are set on a photo, or an undo or
redo of one, each picture the step touched is written to its sidecars; a picture no step touched
gets no sidecar: every existing sidecar (darktable duplicates excepted) and, for each member without
one, a new `<member file>.xmp` (`docs/dev/06-xmp-interop.md` Sidecar names), started from the
decision the picture's other sidecars and embedded XMP state, the one that hides the JPEG's embedded
XMP from all of that XMP (XMP-003.65); a turn alone writes only the orientation into a new sidecar
unless the JPEG embeds XMP (LOUPE-004.4). A picture whose embedded XMP counts has it looked up for
every write; when that fails, nothing is written for the picture and its sidecars fail as when they
cannot be read. An existing sidecar is read before it is merged, unless honeycomb saved it itself
and still holds its bytes; it is saved with the ETag and size read. A sidecar answering `changed` is
read, merged and saved once more. The colour label counts as changed for darktable's list when it
differs from the one the sidecar states. Writes run in passes, one pass at a time: the steps that
come while a pass runs wait and are written together by the next pass, so each sidecar is saved at
most once per pass, with the decision fields its steps changed, valued as the picture's decision
when the pass starts, and the tag changes of its steps in order (TAGS-002). Those fields are a
delta: per sidecar it is applied to the decision that sidecar states, so a field no step changed
keeps each sidecar's own value (`06-xmp-interop.md` Writing, ADR 0032). A sidecar the pass would
leave as it is, its bytes or, written in the canonical form, all but `xmp:MetadataDate`, is not
saved. Each saved sidecar's row is stored in the XMP cache (XMP-006.10).

**Bundling per picture.** The steps on one picture wait and are written together, in one pass, when
the user leaves the picture — a step on another picture, or the loupe showing another picture or
closing — or when 2 s pass without another step on it, timed by an injected scheduler (ADR 0032).
A step on several pictures at once (a selection, *Pick, reject the rest*)
writes the waiting picture and its own pictures at once. A waiting picture shows the *Not saved
yet* marker on its tile. The page going hidden (`visibilitychange`) or away (`pagehide`) writes
the waiting picture at once, best effort; a delete, *Remove RAWs* and a move write it, and wait for
every write in flight, before they send their first request. A step undone while it waits leaves
the sidecars as they state, so no sidecar is saved for it (XMP-003.17).

**Undo and other programs (ADR 0032).** An undo resets a field only where the sidecar still states
what the undone step wrote. A field another program changed since stays, the other fields are
written, and the sidecar is reported as changed elsewhere (.61). A redo is a decision like any
other and is written.

**Requests.** The client packs sidecar lookups into requests of at most 500 file ids and 8 MiB by
the sizes the listing states, and asks a pack that timed out again in smaller pieces (.66). It
packs saves into requests of at most 1,000 sidecars and 24 KiB of content; one sidecar over 24 KiB
goes alone. A save is a `fetch`, and the packs of one save are sent together. The browser caps the
bodies of all in-flight `keepalive` requests together at 64 KiB, so the packs are `keepalive` in
order while their bodies (base64 and JSON included) total at most 60 KiB; the rest, and any pack
alone over that, are normal requests (XMP-003.53). The server keeps no byte budget of its own.

**Shared folders.** A picture in a shared folder is decided and written like any other rateable
picture, without asking (ADR 0040).

**Failure report.** A sidecar that could not be written — refused when read (not UTF-8, malformed,
a `<!DOCTYPE>`, a property given twice), a lookup or save answer other than `read` or `saved`, or a
request that failed — is reported per file. After a write with failures a toast says *Could not
write %n sidecars* and the reason of most of them in the user's words, one specific text per
reason the server or the client gives, and *More reasons in Details* when they differ; its action
*Details* opens a dialog listing each file and its reason. The change is taken back for the
pictures whose sidecars failed (XMP-008.15), so the dialog offers no retry: the user takes the step
again. A refused sidecar is never overwritten.

## Acceptance criteria

### XMP-003.1 – A picture shows its sidecars' decision (removed)

Withdrawn by ADR 0040 (M8 PR 6); the flag lives in the database, .34 to .38 replace it.

- **Given** a pair whose sidecar says three stars and rejected
- **When** the cull opens
- **Then** the picture shows three stars and rejected for both members, and no decision or tag is
  saved to the database

### XMP-003.2 – A stored row wins over the sidecar (removed)

Withdrawn by ADR 0040; `honeycomb_decisions` is gone (M8 PR 5).

### XMP-003.3 – A decision made meanwhile wins over the sidecar

- **Given** a picture without a stored decision whose sidecar lookup has not answered yet
- **When** the user decides it and the lookup then answers
- **Then** the picture keeps the user's decision

### XMP-003.4 – Nothing to take over leaves the picture as it is

- **Given** pictures whose sidecars state undecided, are refused, answer other than `read`, or
  whose lookup fails
- **When** the cull opens
- **Then** they stay undecided, and refusals, failures and disagreements are logged as warnings

### XMP-003.5 – A decision read is not an undo step and is not written back

- **Given** a picture that shows its sidecar's decision
- **When** the user presses undo
- **Then** undo has nothing to take back and no sidecar is saved

### XMP-003.6 – A decision is written through to every existing sidecar (removed)

Withdrawn by ADR 0040 (M8 PR 6); the flag lives in the database, .34 to .38 replace it.

- **Given** a rateable pair with `IMG_0001.NEF.xmp` and `IMG_0001.JPG.xmp`
- **When** the user picks it
- **Then** both sidecars are read, merged with the pick and saved with the ETag and size read

### XMP-003.7 – A member without a sidecar gets `<member file>.xmp`

- **Given** a rateable pair without sidecars
- **When** the user rates it
- **Then** `IMG_0001.NEF.xmp` and `IMG_0001.JPG.xmp` are created with the rating, and the next
  write to them saves over the created files without looking them up

### XMP-003.8 – A sidecar changed meanwhile is read and merged again

- **Given** a sidecar whose save answers `changed`
- **When** the decision is written through
- **Then** the sidecar is read again, merged again and saved once more (the *Undo* of a paste job
  does not merge, EDIT-006)
- **And** a new sidecar is treated the same, read from the file the answer names as holding its
  path (XMP-002.24); where it names none, it is reported as changed (XMP-003.13); the seed before
  *Remove RAWs* does not merge, and the RAW stays (DELETE-003.9)
- **And** a named file that a later lookup does not find, and that the folder never listed, is
  forgotten, so that write creates the sidecar

### XMP-003.9 – Writes run in order with the current decision

- **Given** two decisions on one picture in a row, the first still being written
- **When** the first write finishes
- **Then** the second write starts only then, and writes the picture's decision of that moment

### XMP-003.16 – The steps waiting behind a pass are written together

- **Given** a pass still being written, and meanwhile three decisions and a tag change on one
  picture
- **When** the pass finishes
- **Then** one more pass saves each sidecar of the picture once, with its decision of that moment
  and the tag change; each step's write answers with the failures of its own pictures

### XMP-003.17 – A sidecar the write would not change is not saved

- **Given** a sidecar that already states the picture's decision, or the tags a change leaves
- **When** the decision or the tag change is written through
- **Then** that sidecar is not saved and counts as written; a sidecar that differs is saved

### XMP-003.10 – A failed decision save writes nothing (removed)

The cull saves no decision to the database any more (ADR 0032, XMP-006.7); a failed sidecar write
is reported (XMP-003.13).

### XMP-003.11 – Nothing is written in an unconfirmed shared folder (removed)

Withdrawn by ADR 0040 (M8 PR 3); there is no switch and no shared-folder rule (XMP-008.12).

### XMP-003.12 – The ⋯ menu writes to sidecars in shared folders after asking (removed)

Replaced by XMP-007.5, which the removal of the migration (M8 PR 4) took away again.

### XMP-003.13 – A failed sidecar is reported per file

- **Given** a write where one sidecar is refused as malformed and another answers `notPermitted`
- **When** the write finishes
- **Then** the refused sidecar is not saved, a toast says *Could not write 2 sidecars* with the
  first reason and *More reasons in Details*, with *Details*; the dialog lists both files with
  their reasons, and offers only *Close*

### XMP-003.14 – The client reads the listing's shared folders (removed)

Withdrawn by ADR 0040 (M8 PR 3); there is no switch and no shared-folder rule (XMP-008.12).

### XMP-003.15 – Every attribute writes through, and only for the touched picture (removed)

Withdrawn by ADR 0040 (M8 PR 6); the flag lives in the database, .34 to .38 replace it.

- **Given** a cull of rateable pictures
- **When** the user flags, rates, labels or keeps the RAW of one picture
- **Then** that picture alone is written to its sidecars; the others get none

### XMP-003.18 – Off by default, nothing is decided or written (removed)

Withdrawn by ADR 0040 (M8 PR 3); there is no switch and no shared-folder rule (XMP-008.12).

### XMP-003.19 – *Only existing sidecars* creates none (removed)

ADR 0032 leaves *Off* and *On*; *On* creates every missing sidecar, and a stored *Only existing
sidecars* reads as *Off* (SETTINGS-001.26).

### XMP-003.20 – A step writes only the fields it changed

- **Given** a picture whose sidecar states green while honeycomb shows no
  colour label
- **When** the user rates it, then undoes the rating
- **Then** each write carries only the rating, and the sidecar keeps green

### XMP-003.21 – A new sidecar starts from what the picture's sidecars state (removed)

Withdrawn by ADR 0040 (M8 PR 6); the flag lives in the database, .34 to .38 replace it.

- **Given** a pair whose `IMG_0001.NEF.xmp` states three stars and red,
  and no `IMG_0001.JPG.xmp`
- **When** the user rejects it
- **Then** `IMG_0001.JPG.xmp` is created with three stars, red and rejected; held bytes honeycomb
  saved count before read ones, and without any sidecar the delta applies to undecided

### XMP-003.22 – The JPEG's embedded XMP is a source of the decision taken over

- **Given** a JPEG without a sidecar whose embedded XMP states three stars and red, and a pair
  whose `IMG_0001.NEF.xmp` states one star and whose JPEG, modified later, embeds four stars and
  picked
- **When** the cull opens
- **Then** the JPEG shows three stars and red and the pair four stars and picked; with the sidecar
  modified later the pair shows one star; an embedded XMP that is refused or not read is logged as
  a warning, and the picture takes over what its sidecars state

### XMP-003.23 – A new JPEG sidecar takes over the embedded decision (removed)

Withdrawn by ADR 0040 (M8 PR 6); the flag lives in the database, .34 to .38 replace it.

- **Given** a pair whose `IMG_0001.NEF.xmp` states one star and whose
  JPEG embeds four stars and green, without `IMG_0001.JPG.xmp`
- **When** the user picks it
- **Then** `IMG_0001.NEF.xmp` gets one star and picked, and `IMG_0001.JPG.xmp` is created with four
  stars, green and picked; a new RAW sidecar of a pair with only the embedded XMP starts from it,
  and a tag change that creates the JPEG's sidecar writes the embedded decision into it

### XMP-003.24 – A failed embedded lookup writes nothing for the picture

- **Given** a decision for a picture whose JPEG has no sidecar and whose embedded XMP lookup fails
- **When** it is written through
- **Then** no sidecar of the picture is saved, and each is reported with the lookup's reason

### XMP-003.25 – One picture's steps are written together when the user leaves it

- **Given** the loupe on a picture
- **When** the user rates, flags and labels it, then the loupe shows the next picture
- **Then** nothing is saved before the loupe moves on; then one pass saves each sidecar of the
  picture once, with all three changes
- **When** the user rates the picture and closes the loupe instead
- **Then** the rating is written at once, without waiting for the 2 s

### XMP-003.26 – A picture left alone is written after 2 s

- **Given** a step on one picture
- **When** 2 s pass without another step on it
- **Then** its sidecars are written; each further step on it starts the 2 s again

### XMP-003.27 – A step on another picture or on several writes the waiting one at once

- **Given** a step waiting on one picture
- **When** the user decides another picture
- **Then** the waiting picture is written at once and the other one waits
- **When** the user decides several pictures in one step instead
- **Then** the waiting picture and the step's pictures are written at once and none waits

### XMP-003.28 – A waiting picture shows a marker

- **Given** a step waiting on one picture
- **When** the grid shows it
- **Then** its tile shows the *Not saved yet* marker, also in its label, until its write starts;
  the loupe shows it too (LOUPE-001.27)

### XMP-003.29 – Hiding the page writes the waiting picture

- **Given** a step waiting on one picture
- **When** the page turns hidden or is left
- **Then** the picture is written at once when honeycomb holds the current bytes of its sidecars;
  a sidecar not read yet starts no lookup and the write stays held (XMP-008.21)

### XMP-003.30 – Deleting and moving write first

- **Given** a step waiting on one picture, a rating or colour label waiting for its sidecar read
  (.55), or a write in flight
- **When** the user confirms a delete, *Remove RAWs* or a move
- **Then** the waiting picture is written and every write has finished before the trash or move
  request is sent

### XMP-003.31 – A step undone while it waits saves no sidecar

- **Given** a picture whose sidecars honeycomb saved last
- **When** the user rates it and undoes the rating before it is written
- **Then** no sidecar is looked up or saved

### XMP-003.32 – Requests are packed by count and size

- **Given** sidecars to look up or save
- **When** the requests are sent
- **Then** a lookup carries at most 500 sidecars and 8 MiB by the listed size, a save at most 1,000
  and 24 KiB by the content, cut in the order given; one sidecar over its limit goes alone

### XMP-003.33 – Every refusal is named in its own words

- **Given** a write that failed for one reason: a save answer (`notFound`, `changed`, `noSpace`,
  `notPermitted`, `locked`, `failed`), a lookup answer (`tooLarge` too), an XMP refusal or a failed
  request
- **When** the toast reports it
- **Then** it says *Could not write 1 sidecar.* and a text for that reason alone, never a generic
  one nor the server's raw text

### XMP-003.34 – A picture seen for the first time takes over its flag once

- **Given** a pair without rows whose `IMG_0001.NEF.xmp` states three stars and rejected, and a
  JPEG without rows and without any source
- **When** the cull opens
- **Then** the pair shows three stars and rejected and is taken over as *rejected*, the JPEG as
  *unflagged*, in one take-over request; nothing is written to a sidecar

### XMP-003.35 – With the setting off, a changed sidecar's flag is taken over (changed)

- **Given** *Write picks, rejects and Keep RAW to XMP sidecars* off, and a pair taken over as
  *rejected*, whose sidecar another program then changes to four stars and picked
- **When** the cull opens again
- **Then** the pair shows four stars and picked, as .49 says; a row without a changed sidecar
  still holds (the tests of .35 below)

### XMP-003.36 – A reader does not take over

- **Given** a read-only picture without rows whose sidecar states picked
- **When** the cull opens
- **Then** it shows picked, but the take-over answers `notPermitted` and stores no row; the
  picture keeps showing what its sources state

### XMP-003.37 – A rating, colour label or tag leaves the flag fields alone

- **Given** a sidecar stating `digiKam:PickLabel` 3 and *Keep RAW*, of a picture whose row says
  *rejected*
- **When** the user rates it, labels it or changes its tags
- **Then** the sidecar gets the new field and keeps `digiKam:PickLabel` 3 and `honeycomb:KeepRaw`
  as they were

### XMP-003.38 – With the setting off, a flag goes to the database only

- **Given** *Write picks, rejects and Keep RAW to XMP sidecars* off, and a rateable pair with
  `IMG_0001.NEF.xmp` and without `IMG_0001.JPG.xmp`
- **When** the user picks it, marks it *Keep RAW*, or undoes either
- **Then** both members' rows are saved with the new state, and no sidecar is looked up, saved or
  created

### XMP-003.39 – *Write picks/rejects to XMP* writes what differs, in the whole folder set

- **Given** an open folder set of two folders with a filter showing picked only, a rejected
  picture whose sidecar states picked, and a picked picture whose sidecar states picked
- **When** the user chooses *Write picks/rejects to XMP*
- **Then** the first sidecar gets the reject fields, also though the filter hides it, and the
  second is not saved

### XMP-003.40 – *Unflagged* removes the flag fields

- **Given** an *unflagged* picture whose sidecar states `xmpDM:pick` 1, and one whose sidecar
  states `digiKam:PickLabel` 2
- **When** the user writes picks and rejects to XMP
- **Then** the first sidecar loses its flag fields, the second keeps `PickLabel` 2 and is not
  saved

### XMP-003.41 – A sidecar is created only for a flagged or kept picture

- **Given** a picked pair without sidecars and an *unflagged* pair without sidecars and without
  *Keep RAW*
- **When** the user writes picks and rejects to XMP
- **Then** the picked pair gets `IMG_0001.NEF.xmp` and `IMG_0001.JPG.xmp`, started from what its
  embedded XMP states; the other pair gets none

### XMP-003.42 – The export reports in one toast and is no undo step

- **Given** an export of 214 differing sidecars, 3 of them in a read-only folder, then one with
  nothing to write
- **When** each finishes
- **Then** the first toast says *211 XMP files written, 3 not written. You may not change this
  sidecar or create files in its folder* with *Details*, the second *All XMP files are up to date*;
  undo afterwards takes back the step before the export, and no sidecar

### XMP-003.43 – A flag is written through by default

- **Given** the setting on, and a rateable pair with `IMG_0001.NEF.xmp` stating three stars and
  without `IMG_0001.JPG.xmp`, and an unflagged single without a sidecar
- **When** the user picks the pair and marks it *Keep RAW* in one bundle, then marks the single
  *Keep RAW* and unflags it
- **Then** both members' rows are saved, `IMG_0001.NEF.xmp` gets the pick fields and
  `honeycomb:KeepRaw` and keeps its three stars, `IMG_0001.JPG.xmp` is created with them; the
  single's rows are saved and no sidecar is created for it

### XMP-003.44 – A failed flag write keeps the flag

- **Given** the setting on, and a picture whose sidecar save answers `notPermitted`
- **When** the user rejects it
- **Then** the toast says *Could not write 1 sidecar* with the reason, the picture stays rejected
  and its rows stay saved; a rating that failed the same way is taken back

### XMP-003.45 – Every sidecar save records its ETag

- **Given** the setting off, and a pair with `IMG_0001.NEF.xmp` and the shared `IMG_0001.xmp`
- **When** the user rates it and the saves answer new ETags
- **Then** the RAW's row records the ETag of `IMG_0001.NEF.xmp` and the JPEG's that of
  `IMG_0001.xmp`, by the save itself, so a flag given after a save whose answer never came is still
  there at the next visit; only a member the save did not record, such as one without a row yet, or
  one with a flag save or an older ETag record still open, is recorded in a request of its own after
  those, whose failure is logged and changes nothing shown

### XMP-003.46 – A visit records the ETag of a sidecar that agrees

- **Given** the setting on, a picked picture whose row has no ETag and whose sidecar states picked
- **When** the cull opens
- **Then** the sidecar's listed ETag is recorded for the picture's member, and no sidecar is saved

### XMP-003.47 – A flag changed in digiKam is taken over

- **Given** the setting on, a pair whose rows say *rejected* with the ETag `e1` of
  `IMG_0001.NEF.xmp`, which is now listed with `e2` and states picked, and `IMG_0001.JPG.xmp`
  unchanged stating rejected
- **When** the cull opens
- **Then** the pair shows picked, both rows are saved as picked without an undo step and without
  counts, `IMG_0001.JPG.xmp` gets the pick fields, and both ETags are recorded

### XMP-003.48 – honeycomb's flag is written where the sidecar did not change

- **Given** the setting on, a picked picture whose sidecar states rejected and is listed with the
  ETag its row holds, and a rejected picture whose sidecar states picked and whose row has no ETag
- **When** the cull opens
- **Then** both stay as their rows say and both sidecars get their rows' flag fields

### XMP-003.49 – Read-only and refused are not synced; off takes over only

- **Given** a read-only picture, a picture with a refused sidecar, each with a row that differs
  from a changed sidecar
- **When** the cull opens
- **Then** none is taken over or written, and each shows its row
- **Given** the setting off, and a picture whose row says *rejected* with the ETag `e1`, whose
  sidecar is now listed with `e2` and states picked
- **When** the cull opens
- **Then** the picture shows picked, its row is saved without an undo step, and no sidecar is
  saved

### XMP-003.50 – The digiKam setup note at the first sidecar write

- **Given** a user who has not seen the note and a sidecar write that was saved
- **When** the write answers
- **Then** a dialog says that digiKam by default writes into the JPEG and ignores sidecars, and
  names the two switches (*Settings › Metadata › Sidecars*: read from sidecar files, write to
  sidecar files); closing it stores `xmp_setup_seen`, and it never shows again, on any device;
  while the loupe is open, the note and the sidecar failure report open over it

### XMP-003.51 – A JPEG newer than its sidecar that states another decision

- **Given** a JPEG modified after every sidecar of its picture, whose embedded XMP states another
  decision than the winning sidecar
- **When** the info panel shows the picture
- **Then** a warning says *digiKam writes into the file, not the sidecar* and where to switch it
  on; the embedded XMP only warns, it never decides nor adds tags; an equal decision, an older
  JPEG or an unread embedded packet shows nothing

### XMP-003.52 – A new sidecar follows the folder's naming

- **Given** a folder whose sidecars all are shared (`IMG_0001.xmp`), one whose are `<member
  file>.xmp`, and one with both or none; an ambiguous single (LISTING-002.4) in the first
- **When** a decision creates a sidecar for a picture without one
- **Then** the first creates one shared `<base>.xmp` beside the RAW, the others `<member file>.xmp`
  for each member; the backend saves either path beside the image it names
- **And** the ambiguous single creates `<member file>.xmp`, and its own sidecar does not count
  towards the folder's naming
- **And** until the shared sidecar exists the picture shows the rating, flag, colour label and tags
  its JPEG embeds, as it does before `<JPEG file>.xmp` exists
- **And** the new shared sidecar starts from the JPEG's embedded XMP, as a new `<JPEG file>.xmp`
  does (.65); a JPEG without XMP or with a refused one gives nothing, and while the JPEG cannot be
  read no sidecar is created and the failure is reported
- **And** removing the last embedded tag creates the sidecar without tags, shared or
  `<JPEG file>.xmp`; clearing a flag or *Keep RAW* creates neither, as it would hide the embedded
  tags
- **And** in a pair the JPEG seeds it, never the RAW, whose embedded XMP honeycomb does not read;
  an existing shared sidecar, also one that appears between the check and the write, keeps all it
  holds and takes only the change, as digiKam then reads that sidecar alone

### XMP-003.53 – A save survives the page hiding

- **Given** a picture with waiting writes and sidecars of 20 KiB and 10 KiB
- **When** the page hides and the writes are saved
- **Then** each save request is a `fetch` with `keepalive`, the `requesttoken` header and a JSON body
  of its own pack (the two sidecars in two requests), both started before the first answer
- **Given** five sidecars of 20 KiB, or one of 60 KiB
- **When** they are saved
- **Then** only the first two packs are `keepalive`, their bodies together within 64 KiB, and the
  others normal requests (at most two in flight, .56); the 60 KiB one is a normal request; a
  rejected `fetch` is an `ApiResponseError`

### XMP-003.54 – The digiKam setup note waits for the cull guide

- **Given** a user who has seen neither the *How to cull* guide nor the digiKam setup note, and a
  sidecar write that was saved while the guide is open in the loupe
- **When** the write answers
- **Then** the guide stays the only dialog; the setup note opens when the guide is closed

### XMP-003.55 – A photo whose sidecars are not read yet is loading, not unrated

- **Given** a cull just opened, a photo whose sidecars state three stars, the read not answered
  yet
- **Then** the loupe's info panel shows *Loading…* for its rating and colour label, not *—*, and the
  rating filter says *Loading ratings…* until every photo's sidecars are read (a failed read ends it)
- **When** the user sets or clears its rating or colour label before the read answers
- **Then** the step waits for the read and is then decided against what the sidecars state: *Clear
  rating* on the three stars writes the rating 0, it is never a no-op; flag and *Keep RAW* steps do
  not wait; the toast naming the change, with *Undo*, appears when the step is decided, not when the
  key was pressed
- **When** the user opens another folder before the read answers
- **Then** the step is decided and written before that folder opens (XMP-008.24)
- **When** the loupe shows a photo whose sidecars are not read yet
- **Then** that photo's sidecars are read ahead of the rest of the folder set

### XMP-003.56 – A paused or timed-out save is retried or reported, never left hanging

- **Given** a save of ten packs
- **Then** at most two are in flight at once, and the answers come in the order of the sidecars
- **When** the server limits a pack (`429`)
- **Then** it pauses for the `Retry-After` seconds (5 s when the answer names none, at most 60 s)
  and sends the pack again, at most three times; still limited, its sidecars answer `failed`
- **When** the page hides during such a pause
- **Then** the pause ends at once and the pack is sent once more, as `keepalive` when its body fits
  the 64 KiB quota; limited again, its sidecars answer `failed`
- **When** a save or lookup request gets no answer within 30 s
- **Then** it is aborted; a save pack's sidecars answer `failed`, a lookup is asked again in
  pieces and rejects with a `RequestTimeoutError` when none answers (.66), and the next write reads
  those sidecars again before it saves, over the bytes and ETag that may have landed, never with the
  stale ones
- **When** the server refuses a pack for another reason
- **Then** no further pack starts and the save rejects once the packs in flight answered
- **And** a save queue of rows (flags, series) waits at most 60 s however long a `429` asks

### XMP-003.57 – A sidecar honeycomb saved belongs to its file, not to its path

- **Given** a sidecar honeycomb saved for a file since the app was opened
- **When** another file later has that path
- **Then** a write to it takes nothing from the earlier save: it reads the sidecar listed for the
  new file or creates one, with the new JPEG's embedded XMP as a source, and *Write picks/rejects
  to XMP* counts it as not yet written
- **And** `<member file>.xmp` belongs to that member, a shared `<base>.xmp` stays with its picture
  while one of the picture's files stays
- **And** a file that left the picture and comes back gets what was last saved to the shared
  sidecar, also by the other file alone

### XMP-003.58 – An edit is one more field of the pass

- **Given** a decision, a tag change, an orientation and two edits of one picture waiting for a pass
- **When** the pass runs
- **Then** each sidecar of the picture is saved once, with all of them and the later edit
- **And** a sidecar that is read only, locked, refused, unreachable or changed twice is answered with
  its reason, and the picture's other sidecar is still written
- **And** a failed edit alone is only answered to its caller, which shows it, not in the toast of .13;
  a failed decision, tag change or orientation of the same pass still is

### XMP-003.59 – The newest sidecar states the edit

- **Given** a picture with several sidecars
- **When** its edit is read
- **Then** the newest one decides, a tie going to the RAW member's, and bytes honeycomb saved in this
  visit count before the listed ones; a picture without sidecars reads as neutral
- **And** when the newest one cannot be read, the answer is its reason, never a neutral edit nor that
  of an older sidecar

### XMP-003.60 – Saved bytes another program replaced are forgotten

- **Given** a sidecar honeycomb saved with three stars, which another program, tab or device then
  changes to five
- **When** the folder is opened again without reloading the page, shows five stars, and the user
  rates the photo three
- **Then** the write reads the sidecar again and saves three stars; also when the visit finds the
  change while a write is on its way
- **And** a listing made before or after honeycomb's own save keeps the saved bytes

### XMP-003.61 – An undo leaves what another program changed

- **Given** a photo rated three stars in honeycomb, whose sidecar another program then set to five
- **When** the user undoes the rating
- **Then** the sidecar still states five, the photo shows five, and the toast says *Could not write
  1 sidecar.* with *Another program changed the photo since; undo keeps its value* and *Details*
- **And** a colour label the other program changed instead does not stop the undo, and a step waiting
  beside the undo is written; a rating given after the undo, or a redo, is written over the five
- **And** a step undone before it was written leaves the other program's value the same way
- **And** so does an undo after honeycomb read the five or wrote another field over it, such as a
  colour label given and undone in between, and a second undo of the rating

### XMP-003.62 – A take-over that was not saved is taken over again

- **Given** the setting on, a pair stored as *rejected* with the ETag `e1`, whose sidecar is listed
  with `e2` and states picked
- **When** the cull opens and the save of the take-over fails or skips a member
- **Then** the picture shows picked, but no sidecar is written and no ETag is recorded for its
  members, neither `e2` nor that of a sidecar save made while the take-over is on its way or later,
  which does not name them (XMP-002.21), until a flag of theirs is saved; the next visit takes
  picked over again
- **And** the sidecars of a cull left before the save answered are written at the next visit

### XMP-003.63 – Only what a changed sidecar states is taken over

- **Given** a pair stored as *picked* and *Keep RAW* with the ETag `e1`, whose sidecar is now listed
  with `e2`
- **When** the cull opens and the deciding sidecar states no flag and no `honeycomb:KeepRaw`, only a
  flag, or only `honeycomb:KeepRaw`
- **Then** a value it does not state stays as the row says and a stated one is taken over; a flag
  stated as cleared (`digiKam:PickLabel` 0) is one; `e2` is recorded when the sidecar states nothing
  else than the row then says; with the setting on the row is written to the sidecar
- **And** a flag cleared by removing its fields, as darktable does when a rejected photo gets a
  rating, is not taken over: the sidecar no longer tells it from one that never stated a flag

### XMP-003.64 – A sidecar appearing after an undecided row is taken over

- **Given** an unflagged picture without *Keep RAW* whose row has no ETag, and a sidecar another
  program created since, stating picked, rejected or, on a pair, *Keep RAW*
- **When** the cull opens
- **Then** the picture takes over the sidecar's flag as in .47, also with the setting off (.49)
- **And** a row with a pick, a reject or *Keep RAW* and no ETag stays, as in .48
- **And** a new sidecar stating neither a flag nor *Keep RAW* takes nothing over
  from the picture's other sidecars

### XMP-003.65 – A new sidecar takes over all of the embedded XMP

- **Given** a JPEG without a sidecar that embeds a rating, a colour label, a flag, tags, a title, a
  description, an orientation, a place, faces and fields honeycomb does not know
- **When** the first write of any kind creates the sidecar that hides it, `<JPEG file>.xmp` or the
  shared one: a rating, flag, colour label, tag, turn, edit, the merge of duplicates, or the tag run
  of the selection folders
- **Then** the sidecar starts as a copy of the embedded XMP, its decision also in honeycomb's fields
  (`06-xmp-interop.md` Writing), and the change is merged into it as into any sidecar; an edit
  brings the decision, tags and orientation the picture shows (EDIT-001.7)
- **And** what describes the JPEG alone stays there: the namespaces `crs:`, `darktable:` and
  `honeycomb:` (the settings are in the pixels, a sidecar would apply them again; honeycomb shows
  no embedded edit; *Keep RAW* and darktable's colour label go over as the decision), and
  `xmpNote:HasExtendedXMP` with the extended XMP it points to, which honeycomb does not read
  (XMP-005)
- **And** the RAW's sidecar created beside it gets the decision and the orientation, a turn
  included, because it wins a tie
- **And** an `xmp:Label` text honeycomb does not know stays, beside the colour label another field
  states, until the colour label changes
- **And** of a property the JPEG embeds with two values the first goes over, the one honeycomb shows
- **And** an existing sidecar gains nothing of the embedded XMP; a JPEG without XMP, or with a refused
  one, gives the sidecar it gave before; the JPEG is never written

### XMP-003.66 – A lookup that times out is asked again in smaller pieces

- **Given** a lookup of sidecars or embedded XMP in one or more packs
- **When** a pack gets no answer within 30 s
- **Then** it is asked again in quarters of at least 32 files, of which the last takes the rest and
  may be smaller, and so is a quarter that times out; a pack or piece of at most 32 files that
  times out is not asked again, and its files answer `unreachable`, as the server said nothing
- **When** four requests in a row time out
- **Then** no more is sent and the files without an answer, deferred ones included, answer
  `unreachable`
- **When** a pack fails for another reason
- **Then** its files answer `unreachable`, it is not asked again, and the other packs are still asked
- **And** the answers that arrived are kept, each failure is logged with its cause and the number of
  files, and the lookup rejects only when no request answered

## Out of scope

- Re-reading a sidecar that another program changes while the cull is open; the next visit reads
  it, by its new ETag (XMP-006.7), and takes a changed flag over (.47, .49, .64).
- The *Storage* setting of the mockup (database, sidecars or both); the sidecars hold the decisions
  (ADR 0032).

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written with M5.3 |
| 2026-11-10 | Any attribute writes through, never for an untouched picture; shared folders widened (owner review) |
| 2026-11-14 | Writes waiting behind a pass are written together; an unchanged sidecar is not saved (.16, .17) |
| 2026-11-15 | Writing through is opt-in, *Off* by default; *Only existing sidecars* creates none (.18, .19; risk review R1, R9) |
| 2026-11-15 | A step writes the fields it changed, as a delta on each sidecar's decision (.20, .21, ADR 0032) |
| 2026-11-15 | The JPEG's embedded XMP is a source of the decision; a new JPEG sidecar takes it over (.22–.24, ADR 0032 PR 3) |
| 2026-11-15 | The ⋯ entry migrates every picture with legacy rows (.12 removed, XMP-007, ADR 0032 PR 5) |
| 2026-11-15 | *Off* and *On*; a locked picture is not decided, a shared folder is confirmed (.11, .18 changed, .19 removed, XMP-008, ADR 0032 PR 6) |
| 2026-11-15 | Steps are written per picture when the user leaves it or after 2 s; requests packed by count and size (.25–.32, ADR 0032 PR 7) |
| 2026-11-16 | A delete or move also waits for the write of a step whose save has not answered (.30) |
| 2026-11-18 | The failure toast names the reason, one text per reason (.13 changed, .33; owner decision on #221 (c)) |
| 2026-11-18 | The cull reads through the XMP cache and stores no legacy rows; a legacy row wins, locked, until migrated (.1–.5, .11, .18, .30 changed, .10 removed, ADR 0032) |
| 2026-11-19 | ADR 0040: flags taken over once and written only by *Write picks/rejects to XMP*; ratings, labels and tags leave the flag fields (.1, .2, .6, .11, .14, .15, .18, .21, .23 withdrawn; .34–.42 gaps) |
| 2026-11-19 | M8 PR 3: no setting and no shared-folder confirmation (.11, .14, .18 removed) |
| 2026-11-19 | M8 PR 4: the migration is gone; a stored row no longer locks its picture (.2 changed, .12 note) |
| 2026-11-19 | M8 PR 5: `honeycomb_decisions` dropped, no stored row is read (.2 removed) |
| 2026-11-19 | M8 PR 6: flags from the listing, taken over once, saved to the database; a failed write is taken back, so the report has no retry (.13 changed, .1, .6, .15, .21, .23 removed, .34–.38 implemented) |
| 2026-11-19 | M8 PR 7: *Write picks/rejects to XMP* (.39–.42 implemented) |
| 2026-12-02 | Review X2: the digiKam setup note and the stale-sidecar warning (.50, .51, ADR 0067) |
| 2026-11-24 | ADR 0056: flags written through by default and synced by the sidecar's ETag (.35, .38 with the setting off; .43–.49) |
| 2026-12-04 | Review X5: a new sidecar follows the folder's naming (.52) |
| 2026-12-04 | Saves go as `keepalive` fetches in packs of 24 KiB, sent together (.53, .32 changed; review 2026-12-02 F4). |
| 2026-12-04 | Review A5: a changed sidecar's flag is taken over with the setting off too (.35, .49) |
| 2026-12-05 | The digiKam setup note waits for the cull guide (.54) |
| 2026-12-06 | Arch review H06c: hiding the page writes only pictures whose sidecar bytes are known (.29; XMP-008.21) |
| 2026-12-06 | A rating or label waits for the sidecar read; unread photos show loading; the shown photo is read first (.55) |
| 2026-12-06 | Arch review H16: saves at most two packs at once, pause and retry a `429`, time out after 30 s (.53 changed, .56) |
| 2026-12-07 | A delete or move also waits for a rating or label waiting for its sidecar read (.30) |
| 2026-12-23 | A saved sidecar is remembered by its member's file id and path, not by its path alone (.57) |
| 2026-12-23 | An edit is written and read with the other fields (.58, .59; ADR 0124, task T04) |
| 2026-12-26 | The save records the ETag itself (.45); a folder opens after a rating waiting for its read (.55); an undo leaves what another program changed (.61) |
| 2026-12-26 | Data-safety review: replaced bytes are forgotten, only stated values are taken over, a failed take-over records no ETag (.60, .62, .63, .46 to .49 text) |
| 2026-12-26 | A sidecar first appearing after an undecided row without ETag is taken over (.64; .48 unchanged) |
| 2026-12-28 | A new sidecar whose path is taken is read, merged and saved once more too (.8) |
| 2026-12-29 | The JPEG's embedded XMP counts in a folder with shared sidecars too: it is shown, and a new shared sidecar starts from it; clearing a flag creates no sidecar over embedded tags (.52) |
| 2026-12-29 | A new sidecar starts from all of the embedded XMP with every kind of write, also a turn, not only from its decision (.65, .52; ADR 0032) |
| 2026-12-29 | Lookups carry at most 500 files; one that times out is asked again in smaller pieces, and a failed one leaves the others' answers (.32, .56, .66) |

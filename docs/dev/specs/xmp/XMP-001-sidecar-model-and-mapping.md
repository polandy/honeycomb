# XMP-001 – Sidecar model and decision mapping

- Status: implemented
- Area: xmp
- Origin: `docs/dev/plan.md` M5, `docs/dev/06-xmp-interop.md`, ADR 0005, ADR 0008, ADR 0016,
  Framehive CORE-009
- Depends on: LISTING-002, DECISIONS-001

## Purpose

Turns the bytes of an XMP sidecar into a picture's decision, and a decision into the bytes of the
merged sidecar, so digiKam, darktable and Lightroom see what honeycomb decided and honeycomb takes
over what they decided. The module is pure: reading the files, the backend's checked save and
when a sidecar is read or written belong to later specs.

## Behaviour

**Reading** parses a sidecar into the XMP data model of ISO 16684-1 (simple values, structs,
arrays, qualifiers, language alternatives), each property keyed by namespace URI and name. Every
RDF form gives the same model. A sidecar is refused, with the reason and, for malformed XML, the
line and column, when it is not UTF-8, not well-formed, has a `<!DOCTYPE>` or nests elements deeper
than 64 levels. A property given two different values reads as its first, and the packet cannot
be written.

**One sidecar → one decision** takes each value from the first valid source, in the order of
[`06-xmp-interop.md`](../../06-xmp-interop.md#reading). **Several sidecars of one picture:** the
most recently modified wins as a whole, a tie goes to the RAW member's sidecar, and a
disagreement is reported. A refused sidecar is reported and does not count. darktable duplicates
(`IMG_0001_01.NEF.xmp`) are neither read nor written.

**Writing** merges a decision into a sidecar's model: only the properties of
[`06-xmp-interop.md`](../../06-xmp-interop.md#writing) change, every other property, qualifier and
value text stays. A delta writes only the fields whose value changes. An existing sidecar is patched
in place (ADR 0089): only the changed properties are rewritten, each in the form the file gives it,
and the XML declaration, the namespaces and the order of everything else stay. A new sidecar, or one
whose layout cannot be patched, is serialized in Framehive's canonical form (CORE-009 "Writing")
with `xmp:MetadataDate` from the given time and offset. ExifTool and Exiv2, the library digiKam
reads with, read the written sidecars back in `tests/interop/` (`scripts/xmp-interop.sh`). The
targets of a picture are every sidecar it has, else one new `<member file>.xmp` per member.

## Acceptance criteria

### XMP-001.1 – Every RDF form gives the same model

- **Given** sidecars stating `dc:title`, `dc:subject`, `xmp:Rating` and a struct as attributes, as
  elements, with nested `rdf:Description`, with `rdf:parseType="Resource"`, with an `rdf:value`
  qualifier form and split over two `rdf:Description` elements
- **When** each is read
- **Then** all give the same model

### XMP-001.2 – Wrapper and root forms

- **Given** one packet with an `<?xpacket?>` wrapper and padding, inside `x:xmpmeta` without a
  wrapper, and as a bare `rdf:RDF` root after a UTF-8 byte order mark
- **When** each is read
- **Then** all give the same model

### XMP-001.3 – Malformed XML is refused

- **Given** a sidecar whose `rdf:Description` is not closed
- **When** it is read
- **Then** it is refused with the line and column

### XMP-001.4 – A document type declaration is refused

- **Given** a sidecar with a `<!DOCTYPE>` that declares an entity used in a value
- **When** it is read
- **Then** it is refused naming the document type, and the entity is never expanded

### XMP-001.5 – Bytes that are not UTF-8 are refused

- **Given** a sidecar in UTF-16, and one with an invalid UTF-8 byte
- **When** each is read
- **Then** it is refused as not UTF-8

### XMP-001.6 – Conflicting values read as the first and refuse writing

- **Given** `conflict.xmp`, whose two `rdf:Description` elements give `xmp:Rating` 2 and 4
- **When** it is read, and then merged or serialized
- **Then** the rating reads 2 and the conflict names `xmp:Rating`; writing is refused with
  `conflicting values for xmp:Rating`, so the second value is never dropped

### XMP-001.7 – The test vectors give their decisions

- **Given** each fixture in `tests/fixtures/xmp/`
- **When** its decision is read
- **Then** rating, flag and colour label equal `expected.json`

### XMP-001.8 – Flag precedence

- **Given** sidecars with `digiKam:PickLabel` 0–3, `xmpDM:pick` 1, 0 and −1, `xmpDM:good` in any
  case, `xmp:Rating` −1, and combinations of them
- **When** the flag is read
- **Then** the first valid source in the order PickLabel, pick (0 skipped), good, rating −1 decides;
  PickLabel 2 (pending) gives *unflagged*; none gives *unflagged*
- **Given** a packet whose only reject is `xmp:Rating` −1
- **When** it has no `darktable:xmp_version`
- **Then** it still rejects, but its row keeps rating −1 as the marker *derived from the rating*
  (digiKam shows no label for it, XMP-006, DELETE-002.32); with `darktable:xmp_version` it is
  darktable's own reject

### XMP-001.9 – Rating

- **Given** `xmp:Rating` 4, 2.5, −1, 7, `abc` and none
- **When** the rating is read
- **Then** it is 4, 2, 0, 0, 0 and 0

### XMP-001.10 – Colour label precedence

- **Given** sidecars with `digiKam:ColorLabel`, `xmp:Label` with digiKam's ten texts, `NoColor`, a
  lower-case or unknown text, and `darktable:colorlabels` with one or several indexes
- **When** the colour label is read
- **Then** `digiKam:ColorLabel` wins, then a known `xmp:Label` text in exact case (`Purple` is
  magenta, `NoColor` is none), then the lowest darktable index, then `photoshop:Urgency` 1 to 8
  as digiKam's index (XMP-001.29); an unknown text is skipped

### XMP-001.11 – Keep RAW is read for a pair only

- **Given** `honeycomb:KeepRaw` `True`, `true` and `False`
- **When** it is read for a pair and for a single
- **Then** the pair is marked for `True` and `true`, not for `False`; a single is never marked

### XMP-001.12 – Several sidecars of one picture

- **Given** a pair with two sidecars that disagree
- **When** the picture's decision is read
- **Then** the more recently modified sidecar decides as a whole, a tie goes to the RAW member's
  sidecar, the disagreement is reported, and a refused sidecar is reported and skipped

### XMP-001.13 – Flags are written for digiKam, darktable and Lightroom

- **Given** a sidecar and the flags *picked*, *rejected* and *unflagged*
- **When** each is merged and written
- **Then** `digiKam:PickLabel`, `xmpDM:pick`, `xmpDM:good` and `xmp:Rating` are as in the writing
  table of `06-xmp-interop.md`: the stars kept in `xmp:Rating` when rejected, never −1, the three
  flag properties removed when unflagged, and an existing PickLabel 2 kept when unflagged

### XMP-001.14 – Colour labels are written

- **Given** a digiKam sidecar, a darktable sidecar without `xmp:Label`, and a darktable sidecar with
  one
- **When** each colour label and none is merged
- **Then** `digiKam:ColorLabel` is 0–9; `xmp:Label` is digiKam's text or removed, and not added to a
  darktable sidecar that lacks it; `darktable:colorlabels` becomes the one index or is removed, and
  only when the colour label changed

### XMP-001.15 – Keep RAW is written for a pair only

- **Given** a pair marked *Keep RAW*, the same pair not marked, and a single
- **When** each is merged
- **Then** `honeycomb:KeepRaw` is `True`, removed, and untouched

### XMP-001.16 – Unknown fields survive a merge

- **Given** `darktable.xmp` with its history, `lr:hierarchicalSubject` and `dc:subject`, and a
  sidecar with an unknown namespace, a struct with a qualifier and a language alternative
- **When** a decision is merged, written and read again
- **Then** every other property, qualifier and value text is unchanged

### XMP-001.17 – Canonical form

- **Given** a model for a new sidecar and the time `2026-11-08T14:03:12+01:00`
- **When** it is serialized
- **Then** the bytes equal the checked-in `canonical.xmp`: UTF-8 without BOM, LF, a final newline,
  `x:xmpmeta` › `rdf:RDF` › one `rdf:Description rdf:about=""`, namespaces and properties by prefix
  then name, two spaces of indent, `xmp:MetadataDate` set, and no `xmp:ModifyDate` or
  `xmpMM:History` added; `xmp:CreatorTool` is kept as read

### XMP-001.18 – Serializing is deterministic

- **Given** one model built by setting the same properties in two orders
- **When** both are serialized
- **Then** the bytes are equal

### XMP-001.19 – Prefixes

- **Given** a sidecar declaring Dublin Core as `d`, an unknown namespace as `acme`, and another as
  `dc`
- **When** it is written
- **Then** Dublin Core uses `dc`, the first unknown keeps `acme`, the clashing one becomes `dc1`,
  and reading it again gives the same model

### XMP-001.20 – Write targets

- **Given** `IMG_0001.NEF` + `IMG_0001.JPG` with only `IMG_0001.NEF.xmp`, the same with only
  `IMG_0001.xmp`, and the same with `IMG_0001_01.NEF.xmp` besides
- **When** the write targets are made
- **Then** they are `IMG_0001.NEF.xmp` plus a new `IMG_0001.JPG.xmp`; just `IMG_0001.xmp`; and the
  duplicate is never a target

### XMP-001.21 – A refused sidecar is not rewritten

- **Given** a target sidecar that cannot be read
- **When** a decision is to be merged into it
- **Then** the merge fails with the reason and produces no bytes

### XMP-001.22 – Foreign sidecars keep every foreign property

- **Given** the corpus `tests/fixtures/xmp/corpus/`, sidecars in the style of Lightroom Classic,
  Capture One, ON1 Photo RAW, Photo Mechanic and darktable with a history and masks
- **When** three decisions are written in turn, each read back
- **Then** each reads back as the decision written and every property honeycomb does not write is
  unchanged, value and qualifiers

### XMP-001.23 – A delta is applied to the sidecar's own decision

- **Given** a sidecar stating two stars, green and picked
- **When** the delta `{flag: 'rejected'}` is merged
- **Then** it reads back as two stars, green and rejected, and only the flag fields of the writing
  table are written from that result

### XMP-001.24 – darktable's −1 becomes stars and digiKam's reject

- **Given** a darktable sidecar stating `xmp:Rating` −1 and no pick fields
- **When** the delta `{rating: 3}`, the delta `{flag: 'unflagged'}`, and a change of its colour
  label are merged
- **Then** the first writes `xmp:Rating` 3 and the reject as `digiKam:PickLabel` 1, `xmpDM:pick`
  −1 and `xmpDM:good` `False`; the second writes `xmp:Rating` 0 and no pick fields; the third
  writes `xmp:Rating` 0 and the reject in the pick fields; none writes −1 or
  `honeycomb:RejectedRating`

### XMP-001.25 – ExifTool and Exiv2 read the written fields as digiKam's

- **Given** a new sidecar, `digikam.xmp`, `digikam-pending.xmp`, `darktable.xmp` and
  `lightroom.xmp`, and every flag, colour label and a tag
- **When** honeycomb writes them and `exiftool -j -G1 -n -XMP:all` and `exiv2 -pa` read them back
- **Then** both tools read `xmp:Rating`, `digiKam:PickLabel`, `xmpDM:pick`, `xmpDM:good`,
  `digiKam:ColorLabel`, `xmp:Label`, `darktable:colorlabels`, `honeycomb:KeepRaw`,
  `digiKam:TagsList`, `lr:hierarchicalSubject` and `dc:subject` with the values of the writing
  table, under digiKam's namespaces, from the canonical form without `<?xpacket?>` and from the
  patched form of each existing sidecar

### XMP-001.26 – The tools read every foreign property unchanged

- **Given** the fixtures with foreign properties and the corpus
- **When** honeycomb writes a decision into each and the tools read it before and after
- **Then** each tool reads every property honeycomb does not write with the same value; nothing is
  gone

### XMP-001.27 – Deep nesting is refused

- **Given** a sidecar whose elements nest 65 levels deep, and one 20 000 levels deep
- **When** each is read
- **Then** each is refused as not XMP naming the limit of 64 levels, never as a stack overflow;
  64 levels are still read

### XMP-001.28 – The xpacket wrapper and the toolkit are kept

- **Given** a sidecar with `<?xpacket begin… ?>`, `<?xpacket end… ?>` and `x:xmptk`, and one
  without
- **When** each is merged and written
- **Then** the first keeps both instructions and the toolkit, the second gets none

### XMP-001.29 – `photoshop:Urgency` is the last colour label source

- **Given** sidecars with `photoshop:Urgency` 0, 1, 4, 8, 9 and a word, alone and beside
  `digiKam:ColorLabel`, `xmp:Label` or darktable's labels
- **When** the colour label is read
- **Then** 1 to 8 give red to black (digiKam's index) only when no other source gives one; 0, 9
  and a word give none

### XMP-001.30 – Generated decisions survive a write and a read

- **Given** generated decisions (rating 0–5, any colour label or none, any flag, Keep RAW for a
  pair), for a pair and for a single
- **When** each is written into a new sidecar and read back, and written again
- **Then** it reads as the decision written; `xmp:Rating`, `digiKam:ColorLabel`, `xmp:Label`,
  `digiKam:PickLabel`, `xmpDM:pick` and `xmpDM:good` hold digiKam's values; the second write gives
  the same bytes

### XMP-001.31 – Characters XML forbids are never written

- **Given** a value or a tag with characters outside XML 1.0's `Char` (U+0000–U+0008, U+000B,
  U+000C, U+000E–U+001F, U+FFFE, U+FFFF, a lone surrogate), and one with an emoji or a combining
  accent
- **When** it is written
- **Then** the forbidden characters are left out, the rest is kept unchanged, and honeycomb,
  ExifTool and Exiv2 read the sidecar

### XMP-001.32 – A sidecar that does not read back as merged is not sent

- **Given** a merged sidecar whose written bytes do not parse, or read back with another decision,
  other tags or another edit than were merged, or give a property two values
- **When** it is written
- **Then** it fails as `XmpSelfCheckError` with no file name or content, nothing is saved, the write
  reports it failed and is taken back as any failed write, and the failure is logged once with the
  picture's file ids; otherwise the serializer's bytes are sent unchanged

### XMP-001.33 – A flag write changes only the properties it owns

- **Given** `corpus/darktable-history.xmp` (attributes, an XML declaration), `digikam.xmp`
  (attributes, `<?xpacket?>`) and `lightroom.xmp` (elements)
- **When** a flag is written into each
- **Then** the XML tree differs from the original only in the flag properties and the namespace
  declarations they need; an attribute stays an attribute, an element stays an element, the XML
  declaration and `<?xpacket?>` stay, and no `xmp:MetadataDate` or `digiKam:ColorLabel` is added

### XMP-001.34 – A flag write and its undo give the original bytes

- **Given** the sidecars of XMP-001.33 and `forms/elements.xmp`
- **When** a flag is written and then the flag the sidecar stated before
- **Then** the bytes equal the original; a write that changes no value gives the same bytes

### XMP-001.35 – A delta writes only the fields that change

- **Given** a sidecar stating a flag in some of `digiKam:PickLabel`, `xmpDM:pick` and
  `xmpDM:good`, one stating it in none, and one without properties
- **When** a flag is written into each
- **Then** the first updates only the flag properties it holds, the second gets all three, the
  third gets the whole field set; the rating and colour label fields are untouched unless their
  value changes or darktable's −1 is moved (XMP-001.24)

### XMP-001.36 – A layout that cannot be patched is written in the canonical form

- **Given** a sidecar binding the RDF namespace to another prefix than `rdf`, one stating a flag
  property twice, and one without `rdf:Description`
- **When** a flag is written
- **Then** the sidecar is written in the canonical form of XMP-001.17 and reads back as the decision

### XMP-001.37 – A namespace new to the sidecar gets a free prefix

- **Given** a patched sidecar that lacks the namespace of a property, qualifier, field or item
  being written
- **When** it is written
- **Then** the namespace is declared once under its preferred or file prefix, else `ns`, numbered
  from 1 while that prefix is taken; a prefix starting with `xml`, which XML keeps for itself,
  becomes `ns`, and `xml:lang` declares nothing

### XMP-001.41 – A property that declares its own namespace is replaced

- **Given** a sidecar whose property element binds its own prefix or a default namespace
  (`<xmp:Rating xmlns:xmp="…">2</xmp:Rating>`), or whose `rdf:Description` binds the default one
- **When** that property is written twice, or removed
- **Then** the element itself is replaced or removed, so the sidecar holds one value and the second
  write succeeds; its prefix is declared on the `rdf:Description` where that does not bind it yet,
  and an element whose own declaration gives a known prefix another namespace stays as it is

### XMP-001.39 – An edit is one more field of the write

- **Given** a sidecar written by digiKam or by darktable
- **When** an edit is written into it
- **Then** only the edit's properties ([`06-xmp-interop.md`](../../06-xmp-interop.md#edit-settings))
  are patched in, every other byte stays, and ExifTool and Exiv2 read the edit and everything else
  unchanged

### XMP-001.40 – A crop is stored on the stored photo

- **Given** a photo shown in any of the eight EXIF orientations, and a crop drawn on it
- **When** the edit is written and read again
- **Then** the sidecar holds the crop and its angle on the stored photo, before `tiff:Orientation`,
  and the read gives the crop on the photo as shown

## Out of scope

- Fetching the sidecars, the backend's checked save, when sidecars are read on listing and written
  on a decision, and *Write decisions to sidecars…* in shared folders: `TODO.md` M5.2 and M5.3.
- Tags: XMP-004. Embedded XMP in JPEG or DNG.

### XMP-001.38 – A video's sidecar is named after the file

- **Given** `clip.mp4` without a sidecar, then Pick, 4 stars and a colour label on it
- **When** the decision is written, and the folder is listed again
- **Then** `clip.mp4.xmp` is created next to it (the member-named form digiKam uses), holds the
  flag, rating and label like a photo's sidecar, and the listing pairs it to
  the video (ADR 0125)

## History

| Date | Change |
|---|---|
| 2026-11-10 | Created and implemented with M5.1 (ADR 0016) |
| 2026-11-15 | Corpus of foreign sidecars (XMP-001.22) |
| 2026-11-15 | Deltas on each sidecar's own decision, a reject never as `xmp:Rating` −1 (ADR 0032; .13, .23, .24) |
| 2026-11-20 | Read back with ExifTool and Exiv2 (.25, .26; `scripts/xmp-interop.sh`) |
| 2026-12-04 | Review X5: tolerant read of two values (.6), depth limit (.27), xpacket and toolkit kept (.28), `photoshop:Urgency` (.29) |
| 2026-12-05 | Property tests with generated decisions (.30) |
| 2026-12-05 | Review H05: characters XML forbids are dropped (.31), the written sidecar is read back before it is sent (.32) |
| 2026-12-08 | A write patches the sidecar in place and writes only the fields that change (ADR 0089; .17, .23, .25, .33–.36) |
| 2026-12-08 | A new namespace never takes a prefix starting with `xml` (.37) |
| 2026-12-21 | A video's sidecar is `<file name>.xmp` (.38, ADR 0125) |
| 2026-12-23 | An edit is one more field of the write, its crop on the stored photo; the self-check compares the edit too (.32, .39, .40; ADR 0124) |
| 2026-12-26 | A property that declares its own namespace is replaced in place (.41); the self-check refuses two values of a property (.32) |

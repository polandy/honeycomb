# MOVE-001 – Name templates

- Status: implemented
- Area: move
- Origin: `docs/dev/plan.md` Moving pictures, `docs/dev/05-name-templates.md`, ADR 0004
- Depends on: LISTING-002

## Purpose

Builds the path of a moved picture, relative to the target folder, from the user's name template
and the picture's facts, so every file of a picture lands in the same place under the same new
base name. The module is pure: the setting, the move and the target folder's files belong to
later specs.

## Behaviour

**Parsing** reads a template as in [`05-name-templates.md`](../../05-name-templates.md#syntax) and
either accepts it or names the first problem and its column (from 1). Problems in the text
(whitespace, a character outside `A–Z a–z 0–9 . _ -` and `/`, a brace outside a token, an unclosed
or unknown token, a bad modifier, a bad date format, `{number:N}` or `{seq:N}` outside 1–6) are
found left to right before problems in the folder structure (a leading `/`, an empty folder, a
folder named `.` or `..`, a last folder that does not end with `.{ext}` or has nothing before
it). The problem is a code for the settings to word; the module has no user-visible text.

**Rendering** takes the picture's facts (base name, capture time, the modification time and its
UTC offset, EXIF make and model) and its files (each file's extension as written, such as
`NEF.xmp`, and its subfolder in separate-subfolders mode). The capture time is formatted as
stored, which is the camera's clock; without it, the modification time is shown in the given UTC
offset. Token values are sanitised, then `:lower` or `:upper` applies. A value that is missing or
empty after sanitising becomes `unknown`; that covers `{name}` too, whose base name may hold only
characters that sanitising drops. Rendering also takes the language of month names, the move's
job code and the picture's *sequence*: its position among the move's pictures in view order,
from 1, never stored. `{seq}` shows the sequence, `{seq:N}` zero-padded to at least N digits. A
picture that uses `{number}` without trailing digits in its base name takes its sequence instead and
is marked as such, so the move dialog can say so. The rendered picture also names its folders below
the target, without a subfolder, and its new name split into the job code's parts and the rest.

**Sidecar names.** A sidecar keeps the form it has, so digiKam and darktable still find it after
the move: `<member>.xmp` (digiKam's and darktable's default) becomes `<new name>.NEF.xmp`, the
shared `<base>.xmp` (digiKam's *compatible file name*) becomes `<new name>.xmp`, and a darktable
duplicate's `<base>_01.NEF.xmp` keeps its number after the new name and any collision suffix:
`<new name>-2_01.NEF.xmp` next to `<new name>-2.NEF`.

**Collisions.** Pictures are taken in view order; each gets the lowest suffix (none, `-2`, `-3`, …)
before its final `.{ext}` at which none of its paths is a path of an earlier picture or one of the
given existing paths. Paths are compared case-insensitively.

## Acceptance criteria

### MOVE-001.1 – Valid templates are accepted

- **Given** the default, the presets of `05-name-templates.md` and templates using every token
  and modifier
- **When** they are parsed
- **Then** each is accepted

### MOVE-001.2 – Whitespace is refused with its column

- **Given** a template with a space or tab in a literal or inside a token
- **When** it is parsed
- **Then** it is refused as whitespace at the column of the first whitespace character

### MOVE-001.3 – Characters outside the set and literal braces are refused

- **Given** a template with a character such as `ä`, `:` or `\` in a literal, a `}` outside a
  token or a `{` inside one (`{{`)
- **When** it is parsed
- **Then** it is refused as a character problem at that character's column

### MOVE-001.4 – Tokens must be known and well-formed

- **Given** an unclosed token, an unknown token, a modifier other than `:lower` or `:upper`, or
  `{number:N}` with anything but a digit from 1 to 6 as N
- **When** it is parsed
- **Then** it is refused at the column of the token's `{`

### MOVE-001.5 – Date formats use only the listed codes

- **Given** a `{date}` without a format, with `%%`, an unknown code, a trailing `%` or a `/`
- **When** it is parsed
- **Then** it is refused as a date format problem; at the `%` or `/` when there is one, else at
  the token's `{`

### MOVE-001.6 – The folder structure is checked

- **Given** a template that is valid text but starts with `/`, has `//` or ends with `/`, has a
  folder `.` or `..`, does not end with `.{ext}` or has nothing before the final `.{ext}`
- **When** it is parsed
- **Then** it is refused as that problem, at the offending folder or at the end

### MOVE-001.7 – Date codes render the capture time

- **Given** a picture with a capture time
- **When** a template with `%Y %y %m %d %j %H %M %S` renders it
- **Then** they show the zero-padded year, two-digit year, month, day, day of the year, hour,
  minute and second of the capture time as stored

### MOVE-001.8 – Without a capture time the modification time is used

- **Given** a picture without capture time
- **When** it renders
- **Then** the date codes show its modification time shifted by the given UTC offset

### MOVE-001.9 – Name, extension, camera and make

- **Given** a picture and its files
- **When** `{name}`, `{ext}`, `{camera}` and `{make}` render, with and without `:lower` or
  `:upper`
- **Then** they show the base name, each file's own extension, the EXIF model and the EXIF make,
  sanitised and then case-changed

### MOVE-001.10 – Numbers come from the trailing digits

- **Given** a picture and a template with `{number}` or `{number:N}`
- **When** it renders
- **Then** `{number}` shows the base name's trailing digits and `{number:N}` the last N of them,
  zero-padded; a base name without trailing digits takes the picture's sequence instead, cut or
  padded the same way, and the picture is marked as numbered by its sequence

### MOVE-001.11 – Values are sanitised

- **Given** a value with umlauts, accents, whitespace or other characters
- **When** it is sanitised
- **Then** `ä ö ü ß` become `ae oe ue ss`, `Ä Ö Ü` become `Ae Oe Ue`, accents are stripped, any
  other character becomes `-`, runs of `-` collapse and leading or trailing `-` and `.` go

### MOVE-001.12 – Missing values become `unknown`

- **Given** a picture without make or model, or a base name, make or model that is empty after
  sanitising
- **When** it renders
- **Then** that token shows `unknown`

### MOVE-001.13 – All files of a picture share its values

- **Given** a pair with a RAW member, a rendered member and sidecars, in the same folder or in
  separate subfolders
- **When** it renders
- **Then** every file gets the same folders and name and keeps its own extension (`NEF.xmp`
  follows `NEF`); in separate-subfolders mode each file goes into its subfolder under the
  rendered folders

### MOVE-001.14 – Collisions within one move get a suffix

- **Given** pictures in view order whose paths are equal when compared case-insensitively
- **When** collisions are resolved
- **Then** the first keeps its paths and the later ones get `-2`, `-3`, … before the final
  `.{ext}`, on every file of the picture

### MOVE-001.15 – Existing paths take the next free number

- **Given** paths that already exist in the target folder
- **When** collisions are resolved against them
- **Then** a picture whose path exists gets the lowest suffix that is free of them and of the
  earlier pictures

### MOVE-001.16 – A darktable duplicate's sidecar keeps its number

- **Given** a picture with a darktable duplicate's sidecar such as `IMG_0001_01.NEF.xmp`
- **When** it renders, with or without a collision suffix
- **Then** the sidecar gets the picture's new name, then the suffix, then `_01` and `.NEF.xmp`
  (`R0001-2_01.NEF.xmp` beside `R0001-2.NEF`), never `R0001.01.NEF.xmp`

### MOVE-001.17 – digiKam's two sidecar names follow the new name

- **Given** a pair with `IMG_0001.NEF.xmp` and the shared `IMG_0001.xmp`
- **When** it renders
- **Then** they become `<new name>.NEF.xmp` and `<new name>.xmp`, the names digiKam reads with its
  *compatible file name* setting off and on

### MOVE-001.18 – The sequence counts the move's pictures

- **Given** a template with `{seq}`, `{seq:3}` or `{seq:7}`, and a move of several pictures
- **When** they render
- **Then** `{seq}` shows the picture's position in the move from 1 and `{seq:3}` zero-pads it to 3
  digits without cutting a longer number; `{seq:7}` and `{seq:lower}` are refused as a number
  problem at the token's `{`

### MOVE-001.19 – The month name and cased dates

- **Given** a template with `{date:%B}`, `{date:%m_%B:lower}` or `{date:%B:upper}` and a UI
  language such as German or English
- **When** it is parsed and rendered
- **Then** it is accepted (an unknown code such as `%b` stays refused); `%B` shows the full month
  name in that language, sanitised (`März` becomes `Maerz`), and `:lower` or `:upper` cases the
  whole rendered date: `01_januar`, `JANUAR`; a language whose month name has no Latin letter
  after sanitising (Russian, Greek, Arabic, Chinese, Japanese) writes the English name instead

## Out of scope

The name template setting, its presets and preview: SETTINGS-001. The move, conflict choices (*Skip*,
*Replace*) and which member's capture time and camera a picture uses: M7.2. Make and model come
separately from the listing in M7.2; LISTING-001 joins them today.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Created with the name template module (M7.1). |
| 2026-11-28 | Sidecar names keep their digiKam or darktable form (MOVE-001.16, MOVE-001.17, ADR 0063). |
| 2026-11-30 | `{seq:N}` counts the move; `{number}` without digits takes the sequence instead of blocking the photo (MOVE-001.10, MOVE-001.18, ADR 0064). |
| 2026-12-07 | `%B` writes the month name; `{date}` takes `:lower` and `:upper` (MOVE-001.19). |

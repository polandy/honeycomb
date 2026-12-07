# 5. Name templates

A name template builds the path of a moved picture, relative to the target folder. The language
is Framehive's (IMPORT-001), so one template means the same in both apps (ADR 0004). These rules
are written so Framehive can adopt them; what honeycomb adds or restricts is marked.

## Syntax

- A template is literal text and `{tokens}`. `/` separates folders.
- Literal text may contain only `A–Z a–z 0–9 . _ -` and `/`. **No whitespace**, anywhere.
  *Restricts Framehive:* `{{` and `}}` (literal braces) are not allowed, because braces are not
  allowed characters.
- No leading `/`, no empty folder (`//`), no folder named `.` or `..`.
- The last folder must end with `.{ext}`, so the files of a picture keep distinct names.
- Errors name the column, e.g. `col 7: Whitespace is not allowed; use - or _`. An invalid template
  is not saved; the last valid one stays in use.

## Tokens

| Token | Value |
|---|---|
| `{date:<fmt>}` | Capture time. Codes `%Y` `%y` `%m` `%d` `%j` `%H` `%M` `%S` and `%B`, the full month name in the user's Nextcloud language (`Januar`, `January`), sanitised like any value (`März` becomes `Maerz`); where that leaves no Latin letter (Russian, Japanese), the English name. A format may not contain `/`. *Restricts Framehive:* no `%%`. *Added; Framehive does not support `%B`.* |
| `{name}` | The original base name, e.g. `DSCF1234`. |
| `{ext}` | Each file's own extension, e.g. `RAF`, `JPG`, `NEF.xmp`. |
| `{number}`, `{number:N}` | The trailing digits of the original name; `N` (1–6) keeps the last N digits, zero-padded. A name without trailing digits takes the sequence instead, and the move dialog notes it (ADR 0064). |
| `{seq}`, `{seq:N}` | The picture's position among the move's pictures in view order, from 1; `N` (1–6) pads to at least N digits. Counts one move only; nothing is stored (ADR 0064). |
| `{camera}` | EXIF `Model`, e.g. `X-T5`. *Added; Framehive lacks it.* |
| `{make}` | EXIF `Make`, e.g. `FUJIFILM`. *Added; Framehive lacks it.* |
| `{job}` | The job code typed in the move dialog, e.g. `Hochzeit-Mueller` (MOVE-005). The settings preview shows `Job`. |

`{name}`, `{ext}`, `{camera}`, `{make}`, `{job}` and `{date:<fmt>}` take `:lower` or
`:upper`, which cases the whole rendered date (`{date:%m_%B:lower}` gives `01_januar`,
`{date:%B:upper}` gives `JANUAR`). Framehive's
import-only tokens (`{imported}`, its stored sequence counters) are not offered.

## Values

- **Sanitising.** Every token value is reduced to `[A-Za-z0-9._-]`: `ä ö ü ß` become `ae oe ue ss`
  (`Ä Ö Ü` become `Ae Oe Ue`), other accents are stripped, whitespace and any other character
  become `-`, runs of `-` collapse to one, and leading or trailing `-` and `.` are removed.
  `iPhone 15 Pro` becomes `iPhone-15-Pro`; `Übersicht März` becomes `Uebersicht-Maerz`.
- **Fallbacks.** No EXIF capture time: the file's modification time. No camera model or make, or
  a value that is empty after sanitising: `unknown`.
- **One set of values per picture.** All files of a picture render from the same values; the
  capture time is read from the RAW member first. A sidecar keeps its suffix:
  `DSC_0815.NEF.xmp` follows `DSC_0815.NEF`, the shared `DSC_0815.xmp` follows the new name, and
  a darktable duplicate's `DSC_0815_01.NEF.xmp` keeps `_01` after the new name and its suffix.
- **Separate subfolders.** When the source folder keeps members in `RAW/` and `JPG/`, the moved
  members go into `RAW/` and `JPG/` under the rendered folder.

## Collisions

Paths are compared case-insensitively.

1. **Within one move.** When two pictures render the same path, the later one (in view order)
   gets `-2`, then `-3`, … before the final `.{ext}`: `143205_X-T5_DSCF1234-2.RAF`.
   *Differs from Framehive*, whose IMPORT-003 starts at `-1`.
2. **With the target folder.** A path that already exists is a conflict, shown in the move
   summary: *Add suffix* takes the next free number, *Skip* leaves the picture where it is,
   *Replace* sends the existing file to the trash bin.

## Default and presets

| Preset | Template | Example |
|---|---|---|
| By day and job (default) | `{date:%Y}/{date:%Y-%m-%d}_{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number}.{ext}` | `2026/2026-11-09_Zoo/20261109-143205_Zoo_1234.RAF` |
| By job | `{job}/{date:%Y%m%d}_{job}_{number}.{ext}` | `Zoo/20261109_Zoo_1234.RAF` |
| By day | `{date:%Y}/{date:%Y-%m-%d}/{date:%H%M%S}_{camera}_{name}.{ext}` | `2026/2026-11-09/143205_X-T5_DSCF1234.RAF` |
| Job and number | `{job}/{job}_{seq:3}_{number}.{ext}` | `Zoo/Zoo_007_1234.RAF` |
| Keep names | `{name}.{ext}` | `DSCF1234.RAF` |

A template with the month name, for a German user and a photo of 2026-01-06 10:15:
`{date:%Y}/{date:%m}_{date:%B}/{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number}.{ext}` gives
`2026/01_Januar/3_koenigs-tag/20260106-101500_3_koenigs-tag_1234.jpg`.

The default keeps the job code and the camera's original number in the file name, so a file
still names its shoot and can be found by its number after it leaves the folder (ADR 0064). Two
cameras that fire in the same second with the same number collide; the second gets a suffix. The
move dialog chooses the template per move and remembers it for the next one (MOVE-004.25).

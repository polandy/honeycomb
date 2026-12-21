# 1. Requirements

The owner's brief of 2026-11-09, translated into English. The brief itself is kept outside the
repository. Where the owner update (section 1.8) and the original brief differ, the update wins.
Questions that are still open are in [`plan.md`](plan.md#open-questions), never here.

## 1.1 Goal

The owner shoots RAW+JPEG. Every photo is two files with the same base name, for example
`DSC_0412.JPG` and `DSC_0412.NEF`. honeycomb always treats them as **one picture**: look at it
once, decide once, delete both files together.

## 1.2 Folder

The user picks a folder in their Nextcloud files; the app shows its images.

## 1.3 Pairing

- Pairs are found by base name, ignoring upper and lower case.
- RAW extensions are configurable. Default: `nef`, `cr2`, `cr3`, `arw`, `raf`, `orf`, `rw2`,
  `dng`, `pef`, `srw`.
- Optional and configurable: RAWs and JPEGs in separate subfolders (for example `/RAW` and
  `/JPG`).
- Singles without a partner (JPEG only or RAW only) are clearly marked and can be filtered
  separately.

## 1.4 Review

- A grid of thumbnails, each with a badge that shows whether the pair is complete.
- A full-screen view: swipe to go to the next or previous picture, pinch to zoom, a button or
  Space for 100 %, double-tap or F for the view without chrome (2026-11-09).
- Per picture, a decision by large button and by swipe gesture (for example up/down).
- The JPEG is shown; only when there is no JPEG, the RAW's embedded preview.
- Undo for the last decisions.
- The next pictures are preloaded so paging stays smooth.

## 1.5 Deleting

- Rejected pictures are only marked at first.
- A "Delete N pairs" button shows a summary (number of files, disk space) and, after
  confirmation, deletes JPEG, RAW and any XMP sidecars together.
- Deleting goes through the normal Nextcloud file layer, so everything lands in the Nextcloud
  trash bin and can be restored. Never delete directly in the file system.
- Deleting a pair is meant to be atomic: if one file fails, this is reported and the state stays
  traceable.

## 1.6 Settings (per user)

RAW extensions, folder mode (same folder or separate subfolders), gesture mapping, whether
singles are shown, whether the flag buttons are shown, and the vi keys (section 1.9).

## 1.7 Technology and quality

- Target the current Nextcloud version; check the supported versions and the matching PHP
  version before writing `info.xml` (done in [`plan.md`](plan.md#target-versions)).
- Backend: PHP with the Nextcloud App Framework (controllers, services). Files only through
  `OCP\Files` (`IRootFolder`), respecting the user's permissions.
- Frontend: Vue with `@nextcloud/vue` and `@nextcloud/axios`, Nextcloud look, light and dark mode.
- Thumbnails and previews through the Nextcloud preview API. Document the app
  `camerarawpreviews` as a recommended dependency for RAW previews.
- Touch-first: large hit targets, no hover-only interaction, tested in portrait and landscape on the
  [reference devices](plan.md#reference-devices) (a Pixel phone and three iPads).
- Decisions are stored on the server, so a review can be interrupted and resumed later.
- Performance: folders with 2,000+ pairs load without stalls (pagination or virtual scrolling).
- PHPUnit tests for pairing, including: names differing only in case, several dots in a file
  name, files without a partner, separate folders.
- Tests for deleting, including failure cases.
- README with installation, features and screenshot placeholders. Licence AGPL-3.0.
- Before code: a short plan with milestones, project structure and open questions. Then build
  milestone by milestone: backend pairing with tests, grid, full-screen review, deleting and
  settings.

## 1.8 Owner update 2026-11-09

Before any production code, build an interactive mockup of how the app should work, and refine
the requirements on it with the owner. The goal: culling photos in Nextcloud the way digiKam does
it — filters, star ratings, colour labels, pick and rejected flags, fast image loading, selecting
several images and then deleting them, and other bulk actions. The details are worked out
together on the mockup ([`mockup/index.html`](mockup/index.html), ADR 0003).

This widens the brief's binary keep/discard decision to digiKam's ratings, colour labels and
pick labels; [`plan.md`](plan.md#open-questions) Q2 and Q4 settled how.

## 1.9 Owner request 2026-11-09: keyboard-only culling

- The *Pick* and *Reject* buttons can be hidden, for example by someone who works with the
  keyboard only: a per-user setting and a quick toggle with its own key. Hidden, the photo gets
  their room, and the keys, gestures and tooltips keep working. On a touch screen without a
  keyboard there is always a way back.
- The standard vi keys can be used: `h` and `l` for the previous and next photo, `j` and `k` a
  row down and up in the grid, `g g` and `G` for the first and last photo, and what else is
  standard and useful. Clashes with the Lightroom key map are resolved explicitly.

How: [`plan.md`](plan.md#flag-buttons-and-vi-keys).

## 1.9 Owner update 2026-11-09 (Keep RAW)

The owner keeps the RAW for a few pictures and only the JPEG for most.

- A picture can be marked **Keep RAW**: a toggle of its own, independent of rating, colour label
  and flag, stored like the other decisions (database and XMP sidecar), with the key `R` and a
  filter.
- The bulk action **Remove RAWs** covers every pair in the current view that is not marked Keep
  RAW and not rejected. It moves only the RAW member and its own sidecar to the Nextcloud trash
  bin; the JPEG, its sidecar, a shared sidecar and all decisions stay. A summary with pictures ·
  files · bytes freed comes first, with thumbnails of the pictures whose RAW goes and of those whose
  RAW stays (marked Keep RAW); a tap on a thumbnail moves it to the other group; singles are
  skipped.
- Deleting a whole picture removes every member and every sidecar form; a shared sidecar is
  removed only when no member remains.

Details: [`plan.md`](plan.md#keep-raw-and-remove-raws).

## 1.10 Non-goals

honeycomb is a culling and review tool, not a full photo editor: no local edits (masks, healing), no
tone curve or colour mix, no lens profile database, no vendor camera profiles, now or later. Those
stay in darktable, digiKam and the like, which read the XMP sidecars honeycomb writes. Do not
propose them as a feature or a milestone. The quick editing of §1.11 (owner's request of 2026-12-20)
and the RAW develop of §1.12 (owner's request of 2026-12-21) are the exceptions, each with the scope
its section names.

## 1.11 Photo editing (owner request 2026-12-20, approved 2026-12-21)

The owner misses the quick editing of their old mobile editor while culling: a quick edit often
decides whether a photo is kept.

- **Edit** in the loupe: Light (Exposure, Contrast, Highlights, Shadows, Whites, Blacks), Colour
  (Temp, Tint, Vibrance, Saturation, Black and white), Effects (Texture, Clarity, Dehaze,
  Vignette), Detail (Sharpening), crop, straighten, turn and flip, with the ranges and slider
  behaviour of that editor; *Auto*; before and after; undo, redo and *Reset*.
- **Copy settings, Paste settings, Copy to next**, choosing which settings travel.
- **Every thumbnail shows the edit**, with an *Edited* mark; an **info overlay** with an RGB
  histogram and the photo's details; a **tooltip on every control**.
- **Export** a new JPEG with the edit applied, into a Nextcloud folder or as a download; it never
  replaces a file.
- **The original file is never changed:** the edit is `crs:` settings in the XMP sidecars (ADR
  0124), so a crs-aware tool renders the same edit.

Out of scope: local edits, edit versions, replacing the original with its edited picture, editing in
Browse's protected views and editing Immich assets (ADR 0041).

How: the [editing concept and build plan](specs/minimal-edit.md); behaviour: specs EDIT-001 to
EDIT-009. For a picture with a RAW of a supported camera, §1.12 adds the develop.

## 1.12 RAW develop (owner request and approval 2026-12-21)

The quick edit of §1.11 works on the camera's JPEG, where white balance, look and clipped highlights
are fixed. The owner shoots RAW and JPEG pairs and wants to develop the RAW in honeycomb as in their
mobile RAW editor. First camera: Fujifilm X-T5 (RAF).

- **A picture with a RAW of a supported camera is edited from the RAW's sensor data,** in the same
  Edit, with the same panel and the same `crs:` settings; every other picture is edited as §1.11
  says.
- **What the RAW adds:** highlights and shadows from the sensor, white balance as a temperature with
  presets, a base look (*Profile*: Standard, Neutral, Vivid), noise reduction, and the lens
  corrections the camera stored in the RAW.
- **No server component:** the RAW is decoded in the browser, once per photo and device, into a
  small proxy kept on the device; it works on every install and offline for photos already
  developed.
- **Looking and culling stay as fast as today:** an unedited RAW picture shows the camera's JPEG or
  embedded preview; nothing is developed before Edit opens.
- **Export** of a developed picture up to 2560 px on every device; full size on a computer, later.

Out of scope: what §1.10 names, the camera maker's film simulations by name, developing on the
server, and writing anything into the RAW.

How: the [RAW develop concept](specs/raw-develop.md) (ADR 0125) and the one [task
list](specs/edit-tasks.md) for §1.11 and §1.12; behaviour: specs EDIT-010 to EDIT-012.

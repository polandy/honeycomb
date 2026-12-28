<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# RAW develop in the loupe (concept, design and build plan)

- Status: **approved by the owner on 2026-12-21**, with ADR 0126. Built so far: the
  decoder and its worker (R01), which nothing in the app uses yet. Its
  criteria are the specs EDIT-010 to EDIT-012 (task T00); where this concept and a spec differ, the
  spec wins. It extends the approved [photo editing concept](minimal-edit.md) (ADR 0124); that file
  describes everything the JPEG edit and the RAW develop share, this one only what is RAW-specific.
- Date: 2026-12-21. First target: Fujifilm X-T5 RAF (40 MP X-Trans, uncompressed, lossless and lossy
  compressed).
- Mockup: [`docs/dev/mockup/raw-develop/index.html`](../mockup/raw-develop/index.html), interactive,
  no build, real sensor data; sources in [`SOURCES.md`](../mockup/raw-develop/SOURCES.md).
- ADR: [0126](../adr/0126-raw-develop-in-the-browser.md) (accepted), amends 0124.
- Tasks: [`edit-tasks.md`](edit-tasks.md), the one list for the JPEG edit and the RAW develop; it
  replaces E1 to E30.

## Contents

1. [Why](#why) and [what the owner gets](#what-the-owner-gets)
2. [Try the mockup](#try-the-mockup)
3. [Research and measurements](#research-and-measurements)
4. [Options and recommendation](#options-and-recommendation)
5. [The design](#the-design)
6. [Specs](#specs)
7. [Slice plan](#slice-plan)
8. [Risks](#risks), [decisions](#decisions-self), [glossary words](#glossary-words), [out of
   scope](#out-of-scope)

## Why

The approved edit works on the rendered file: an 8-bit JPEG with the camera's look, white balance
and clipping baked in. The owner shoots RAW and JPEG pairs and wants what their mobile RAW editor
gives: pull back a bright sky, set the white balance as a temperature, lift shadows without banding.
All of that needs the sensor data. [Requirements §1.10](../01-requirements.md) excluded developing
RAW data; the owner's request of 2026-12-21 overrides that line, and task T00 rewrote it at
sign-off (§1.12).

The measured case for it, on a public X-T5 sample: in a sunlit blanket the camera's JPEG has 48 % of
the pixels clipped to white; the same region developed from the RAW has 0.6 %, and none after
*Highlights −100* ([what was checked](#what-was-checked)).

## What the owner gets

- **Edit develops the RAW** when the picture has one from a supported camera. The same panel, the
  same sliders, the same keys as for a JPEG. Three things differ: *Temp* is in Kelvin and starts at
  the camera's as-shot value, with a *White balance* list of presets; a *Profile* row chooses the
  base look; Detail starts with sharpening 40 and has *Noise reduction*.
- **Highlights and shadows come from the sensor:** about 0.7 EV more highlight range than the
  camera's JPEG at base dynamic range, and 14-bit shadows.
- **It works on the phone, without a server component:** the RAW is decoded in the browser, once per
  photo and device, into a small linear picture (the *proxy*, 2576 px wide). The first open of a
  photo takes about 2 seconds on a computer and an estimated 3 to 8 seconds on a phone; after that
  it opens at once, also offline.
- **One edit, one sidecar:** the settings are the same `crs:` properties. For a RAW they are the
  absolute ones a RAW developer reads (`crs:Temperature`, `crs:Tint`), so a Camera Raw based
  developer that opens the RAF with the shared sidecar shows the same edit with its own profile.
- **Export** up to 2560 px from the proxy at once; full size (40 MP) on a computer in a later slice.
- **Not in the first version:** lens corrections are planned as their own slice before the feature
  is switched on for everyone; the camera's film simulation looks are not rebuilt
  ([profiles](#profiles-and-what-is-legally-usable)); zooming to single sensor pixels inside Edit;
  other cameras than the X-T5 family.

## Try the mockup

Open `docs/dev/mockup/raw-develop/index.html` in a browser (a file URL works; no build, no network).
It needs WebGL2. It is the edit mockup with a RAW head: the shell, the crop, Copy settings, the info
overlay and the tooltips are the edit mockup's own files, loaded unchanged.

- **Three photos:** DSCF2041 (RAF and JPG, roofs under an evening sky), DSCF2057 (RAF only, a cat in
  low sun with a very bright blanket) and DSC_0440 (a JPEG, the edit mockup's forest path). The two
  RAFs are real X-T5 sensor data, binned to a small proxy; the shader does the white balance, the
  highlight reconstruction, the camera matrix and the curve itself.
- **Enter Edit on a RAF:** the camera's JPEG stays on screen with *Loading RAW · 41 MB*, *Decoding
  RAW*, *Building the proxy* and a progress bar (2.4 s, the time measured for a desktop browser);
  the panel waits. Then the developed picture appears. The second time it is instant. `?fast` in the
  address skips the wait, `?hold=0.6` freezes it.
- **Profile** (top of Light): Standard, Neutral, Vivid; *Camera look* is listed as later.
- **White balance** (top of Colour): As Shot, Auto, Daylight, Cloudy, Shade, Tungsten, Fluorescent,
  Flash; moving *Temp* (Kelvin) or *Tint* makes it Custom. Double-click resets to as shot.
- **Highlights:** on DSCF2057, pull *Highlights* down and watch the blanket's weave return; the
  split view shows the unedited develop on the left.
- **Before** on a RAW is the unedited develop, not the camera's JPEG, so the comparison is like for
  like.
- **The loupe and the grid** show the camera's JPEG for an unedited RAW and the developed edit for
  an edited one.
- **Copy settings** has a *Profile* group for a RAW. Paste from a RAW onto the JPEG: Light and
  Effects arrive, white balance and profile do not, and the RAW's default sharpening does not become
  an edit of the JPEG.
- **What is saved** shows the sidecar lines: `crs:WhiteBalance`, `crs:Temperature`, `crs:Tint` and
  `honeycomb:Profile` beside the shared ones.
- **Export** on a RAW explains the two speeds (2560 px at once, full size on a computer).
- On DSC_0440 the panel is the JPEG panel: *Temp* and *Tint* are increments, there is no Profile
  row.

What the mockup is not: the proxy is 840 px, not 2576 px; the develop time is simulated; the
constants of the curve and the profiles are a first fit by eye against the camera's JPEG; noise
reduction is a plain blur; the temperature slider is linear from 2000 to 12000 K, where the app uses
an even scale to 50000 K.

### What was checked

Rendered through the pinned Playwright container (the image derived from `package-lock.json`) at
427 × 952 (phone, touch, 2 device pixels per pixel) and 1440 × 900:

| Check | Result |
|---|---|
| Page errors, WebGL errors | none on both |
| Horizontal scroll in loupe, developing, edit, colour, saved, copy, recover (split), detail, JPEG edit, export, grid | 0 px on both, 21 states |
| While the RAW is developed | the panel is inert, the progress shows, the camera's JPEG stays on screen |
| Unedited develop against the camera's JPEG, sky of DSCF2041 | mean 196 against 204 of 255: the Standard profile is close to the camera's look but not equal |
| *Cloudy* on a white wall | Temp 6500 K, Tint +10; the wall turns from (112, 109, 113) to (115, 111, 104): warmer, as a higher Kelvin value must |
| *As Shot* after other values | the same pixels as before, exactly |
| Moving *Temp* | the list shows *Custom* |
| Bright blanket of DSCF2057: pixels clipped to white | camera JPEG 48.3 %, unedited develop 0.6 %, *Highlights −100* and *Exposure −0.35* 0 % |
| The same region's contrast relative to its brightness | 6 % in the camera JPEG, 10 % unedited, 12 % recovered: the weave is back |
| Unedited Edit against Before | the same pixels, for the RAW and for the JPEG |
| A RAW opened and closed without a change | no edit is saved, no mark |
| RAW settings pasted on the JPEG | Shadows +45 arrives; Temp stays 0, no Kelvin value, no profile, Sharpening stays 0 |
| What is saved for Cloudy, Vivid, Highlights −40, Shadows +45 | `HasSettings`, `Highlights2012="-40"`, `Shadows2012="+45"`, `WhiteBalance="Cloudy"`, `Temperature="6500"`, `Tint="+10"`, `honeycomb:Profile="Vivid"` |
| Edited marks in the grid | on exactly the edited photos; names end in ", edited" |
| Every visible control has a tooltip text | passes on both, the two new lists included |

The renders `phone-*.png` and `desktop-*.png` beside the mockup show `developing`, `colour`,
`recover` and `export` on both, `edit`, `copy` and `grid` on the desktop, `detail`, `saved` and
`jpeg` on the phone.

## Research and measurements

Everything marked *measured* was run for this concept on 2026-12-21 on one machine (8-core desktop
CPU of 2023, Linux) with the public samples of [`SOURCES.md`](../mockup/raw-develop/SOURCES.md). A
phone was not available; the phone figures are estimates and say so.

### Decoding an X-T5 RAF: native

LibRaw 0.22.3, one thread (`OMP_NUM_THREADS=1`), the lossless compressed sample (41 MB, 7752 × 5178
px), `dcraw_emu -timing`:

| Step | Time | Peak memory |
|---|---|---|
| Unpack (decompress to the mosaic) lossless · lossy · uncompressed | 1.13 s · 1.29 s · 0.04 s | – |
| Unpack + half-size colour (`-h`, 3876 × 2589) | 1.41 s | 161 MB |
| Unpack + linear interpolation (`-q 0`) | 2.08 s | 390 MB |
| Unpack + Markesteijn 1 pass (`-q 1`) | 4.36 s | 391 MB |
| Unpack + Markesteijn 3 passes (`-q 3`, LibRaw's default for X-Trans) | 16.7 s | 721 MB |
| The same with 16 threads | 2.9 s | 949 MB |

The passes: `src/postprocessing/dcraw_process.cpp:169` of LibRaw 0.22.0 calls
`xtrans_interpolate(quality > 2 ? 3 : 1)`. The X-T5 colour matrix is at
`src/tables/colordata.cpp:562` (one D65 matrix, shared with the X-T50).

### Decoding an X-T5 RAF: WebAssembly in real browsers

The npm package `libraw-wasm` 1.6.0 (a LibRaw build with Emscripten, one thread, in a Web Worker),
in headless Chromium, WebKit and Firefox of the pinned Playwright container, same file:

| Step | Chromium | WebKit | Firefox |
|---|---|---|---|
| Unpack only (mosaic, 82 MB of 16-bit values) | 1.52 s (lossy 1.88 s) | 1.50 s | 1.56 s |
| 3 × 3 binning to the proxy, plain JavaScript | 0.15 s | 0.10 s | 1.50 s |
| **Unpack + binning: the recommended path** | **1.7 s** | **1.6 s** | 3.1 s |
| LibRaw half-size colour instead | 1.92 s | 1.74 s | 2.38 s |
| Full size, linear | 3.3 s | – | – |
| Full size, Markesteijn 1 pass | 7.9 s | – | – |
| Full size, Markesteijn 3 passes | 22.2 s | 23.0 s | – |
| Recommended path with the CPU limited to one third (`docker --cpus=0.33`) | 6.1 s | 5.9 s | – |

- WebAssembly costs 1.3 times the native time for the unpack and 1.44 times for the demosaic, in
  line with the published average of 1.45 to 1.55 (USENIX ATC 2019).
- **Phone estimate, not measured:** a current flagship phone core is 1.3 to 2 times slower than this
  desktop core, a mid-range one 3 to 4 times; so 2.5 to 4 s and 5 to 8 s for the first open of a
  photo. The one-third run above is the stand-in for the mid-range case. Slice R01 measures it on
  the owner's phone before anything else is built on it.
- The Firefox binning time is the JavaScript loop; in the WebAssembly module (slice R01) it is a few
  tens of milliseconds everywhere.

### X-Trans: demosaic quality and speed, and why the proxy needs none

- X-Trans has a 6 × 6 colour pattern. A full-quality demosaic (Markesteijn, 3 passes) of 40 MP takes
  22 s in a browser and 720 MB natively; that is no phone workload. One pass takes 8 s and shows
  more colour artefacts on fine detail; linear interpolation is fast and soft with false colour.
- The 6 × 6 pattern is made of 3 × 3 blocks that each hold five green and four red or blue pixels.
  **Averaging each 3 × 3 block per colour gives a full-colour pixel without any interpolation:**
  7728 × 5152 becomes 2576 × 1717, free of maze and worm artefacts, with noise averaged down.
  Measured on the sample: every block has 5 green and 1 to 2 of red and blue (a pixel at exactly
  black counts as missing in the measurement). The blocks must be aligned to the pattern's phase;
  the crop-mode sample started at another phase and had blocks without red until aligned.
- 2576 px is by chance the size the reference editor uses for its own offline previews (2560 px),
  and more than a phone screen shows.
- What it costs: no view of single sensor pixels inside Edit. The loupe's zoom on the JPEG stays. A
  later slice develops the visible part at full resolution when zoomed.

### Memory limits of mobile browsers for 40 MP

| Limit | Value | Source |
|---|---|---|
| iOS Safari, one canvas | 16,777,216 px: a 39.8 MP canvas cannot exist | pqina.nl/blog/canvas-area-exceeds-the-maximum-limit |
| iOS Safari, all canvases together | 224 to 448 MB reported; 384 MB named for iOS 16.4 | bugs.webkit.org 195325 |
| WebAssembly memory | 4 GiB by specification; on iOS allocations fail far earlier, reports from about 300 MB to 1 GB, nothing published by the vendor | bugs.webkit.org 269777; not verified against the vendor |
| Tab memory on iOS | no published figure; reports of 300 to 500 MB before the tab is closed | bugs.webkit.org 300782 |
| Largest texture | 4096 to 16384 depending on the GPU; to be read at run time | `MAX_TEXTURE_SIZE` |
| Float textures in WebGL2 | sampling half-float textures with linear filtering is core; rendering **into** a float texture needs an extension and is 16-bit only on iOS | bugs.webkit.org 216010 |

What follows: never hold a full 40 MP RGB picture (240 MB as 16-bit) or a 40 MP canvas on a phone.
The recommended path holds the RAF (41 MB), the mosaic (82 MB) and the proxy (27 MB) at its peak,
about 150 MB, frees the first two at once, and keeps a 2576 px half-float texture (36 MB) while
editing. The single render pass reads the float texture and writes an ordinary 8-bit canvas, so no
float render target is needed.

### Caching the decoded proxy

- The proxy is camera RGB, linear, black subtracted, 16 bit: 26.8 MB for the full frame. Stored as
  square roots in 12 bit (as cameras store their own compressed RAW) it is 20.1 MB with a largest
  error of 0.7 % of a value; deflate brings that to 18.8 MB *(measured)*.
- So a lossless proxy is not much smaller than the RAF itself (41 MB lossless, 27 MB lossy).
  **Keeping it on the server would not save a phone the download**, only the decode. It belongs on
  the device: the browser's private file system (OPFS), which iOS and Android browsers offer with a
  quota of a large share of the free disk (webkit.org/blog/17081). `navigator.storage.persist()`
  asks the browser not to evict it.
- A lossy proxy of 1 to 2 MB is possible (the reference editor's offline previews are lossy too) and
  would make a server-kept proxy worthwhile for phones on mobile data. It needs a quality study of
  its own and is a later slice.

### Absolute white balance

- A RAW developer shows white balance as the temperature and tint of the light. The camera stores
  multipliers for red and blue (RAF tag `WB_GRGBLevels`, 0x2ff0; LibRaw `cam_mul`), and presets.
- The conversion both ways is published colour science: the camera matrix maps a light's
  chromaticity to camera RGB, whose inverse are the multipliers; the chromaticity of a temperature
  is a point on the black-body curve, and tint is the distance from that curve in the CIE 1960 uv
  diagram (DNG specification 1.6, chapter 6; Robertson 1968). The reference editor's tint unit is
  1/3000 of a uv unit, positive towards magenta.
- *Measured in the prototype:* the two samples come out as 5760 K, tint −3 and 4740 K, tint −8;
  converting those back gives the camera's multipliers within 0.1 %.
- **Where the numbers will differ from the reference editor:** it interpolates between two matrices
  (tungsten and daylight); LibRaw's table has the daylight one only. As shot is exact either way,
  because no number is written for it. A custom temperature set in honeycomb will look slightly
  different in the reference editor and the other way round, most at tungsten. Slice R03 measures
  the difference against as-shot values exported from a crs-aware tool and fits a correction if it
  is more than 150 K.
- The DNG SDK implements the same method (`dng_temperature.cpp`). Its licence text changed between
  versions and was not verified, so honeycomb writes its own implementation from the published
  formulas and copies no table from it.

### Highlight recovery

- **How much there is:** both samples carry `RawExposureBias` −0.72 EV (RAF tag 0x9650): the camera
  exposes the sensor about 0.7 EV below what its JPEG shows, and its JPEG curve clips above that. At
  the camera's dynamic range settings 200 % and 400 % the RAW is exposed one and two stops lower
  still (tags `DynamicRangeSetting` 0x1402, `DevelopmentDynamicRange` 0x1403); not measured, no
  public X-T5 sample found with them.
- **What v1 does:** nothing is clipped before the curve, so everything the sensor holds is reachable
  with *Highlights* and *Exposure*. Where a sensor channel is clipped, white balance would tint the
  pixel magenta; v1 fades such a pixel to neutral (the mockup does exactly this).
- **Later:** rebuilding colour in clipped areas from the channels that are not clipped. LibRaw has
  blend and rebuild modes (LGPL), darktable's default is "inpaint opposed" (GPL-3.0-or-later, usable
  in an AGPL-3.0-or-later work as a combined work). honeycomb would write it from the published
  description as a stage of its own.

### Profiles and what is legally usable

| Source of a look | Usable? | Why |
|---|---|---|
| The vendor's camera profiles of the reference editor (DCP files) | **no** | no licence to redistribute was found; projects that build on them do not bundle them |
| The camera maker's film simulations by name | **no** | the names are trademarks and the looks are the maker's; a profile called like one would claim to be it |
| LUT files the camera maker publishes for video | **no** | terms of use not verified; made for log video, not for stills |
| Community profiles and LUT collections | **no** | the one found is CC BY-NC-SA 4.0 (non-commercial), which does not fit AGPL; others unverified |
| The camera matrix of LibRaw's table | **yes** | part of LibRaw, LGPL-2.1 or CDDL-1.0 |
| **honeycomb's own parametric profiles** (a curve and a saturation, no data file) | **yes** | own work; v1 ships Standard, Neutral and Vivid |
| **A look fitted on the user's own RAW and JPEG pairs** | **yes** | the user's own pictures, fitted on their device, stored as their setting; nothing is distributed |

The last row is honeycomb's advantage: it culls RAW and JPEG pairs, and the JPEG of a pair is the
camera's own rendering of that RAW, film simulation included (RAF tag `FilmMode` 0x1401 says which).
A later slice fits a small colour table from a few dozen pairs per film mode and offers it as
*Camera look*. Until then, entering Edit changes the look from the camera's to *Standard*, as it
does in the reference editor; Standard is tuned to sit near the camera's default.

### Lens corrections from the RAF

- The RAF maker notes carry the lens's correction data for this shot: distortion, lateral chromatic
  aberration and vignetting, each as values at 9 radii (Exiv2
  `Exif.Fujifilm.GeometricDistortionParams`, `ChromaticAberrationParams`, `VignettingParams`; 19, 29
  and 19 numbers on this sensor generation). darktable reads them since 4.2 (`src/common/exif.cc`
  about lines 1757 to 1840 and `src/iop/lens.cc` on master, GPL-3.0-or-later). The tag ids and the
  layout were taken from those sources and not yet verified against the sample files.
- The camera's JPEG has them applied; the reference editor applies them without asking. An
  uncorrected develop of a wide lens shows barrel distortion the JPEG does not have.
- They are numbers in the photo's own file, so there is no licence question. The fallback for lenses
  without them would be the lensfun database (CC BY-SA 3.0 data, LGPL-3.0 code); not planned.
- Plan: slice R10 reads them with a small TypeScript reader and applies distortion and vignetting in
  the geometry stage and the scene head; chromatic aberration follows. The crop of an edit refers to
  the corrected frame, so R10 comes before RAW develop is switched on for everyone.

### Sources

| Topic | Source, version, date |
|---|---|
| LibRaw: X-T5 support, passes, matrix, licence | github.com/LibRaw/LibRaw tag 0.22.0: `src/postprocessing/dcraw_process.cpp:169`, `src/tables/colordata.cpp:562`, `COPYRIGHT` (LGPL-2.1 or CDDL-1.0); libraw.org/news/libraw-0-22-0-release; installed 0.22.3 |
| Lossy compressed RAF in LibRaw | `Changelog.txt`, snapshot 202101; decoding of all three X-T5 forms *measured* here |
| WebAssembly builds | npm `libraw-wasm` 1.6.0 (ISC wrapper around LibRaw, 1.4 MB module, Web Worker, one thread), *measured*; npm `flashraw` 0.7.0 (MIT or Apache-2.0, own decoder, young, 32 MB package), not measured; rawler of dnglab (LGPL-2.1, Rust, RAF listed), no published WebAssembly build found |
| WebAssembly against native | usenix.org/system/files/atc19-jangda.pdf |
| Browser limits | pqina.nl/blog/canvas-area-exceeds-the-maximum-limit, pqina.nl/blog/total-canvas-memory-use-exceeds-the-maximum-limit, bugs.webkit.org 195325, 216010, 269777, 300782, webkit.org/blog/17081/updates-to-storage-policy |
| Nextcloud side | github.com/ariselseng/camerarawpreviews (an app that runs bundled binaries; breaks where `exec` is blocked), nextcloud.github.io/app_api (ExApps need a Docker deploy daemon), github.com/nextcloud/HaRP |
| White balance | DNG specification 1.6.0.0 chapter 6 (helpx.adobe.com/content/dam/help/en/photoshop/pdf/dng_spec_1_6_0_0.pdf); Robertson 1968; Krystek 1985 for the black-body curve; exiftool.org/TagNames/FujiFilm.html for the RAF tags |
| Lens corrections | darktable master, `src/common/exif.cc`, `src/iop/lens.cc`; exiv2 tag names |
| Highlights | libraw.org/docs/API-datastruct.html (`highlight` 0 to 9); docs.darktable.org, highlight reconstruction |
| crs properties for a RAW | exiftool.org/TagNames/XMP.html, crs namespace: `WhiteBalance`, `Temperature`, `Tint`, `CameraProfile`, `Look`, `LuminanceSmoothing`, `ColorNoiseReduction`, `LensProfileEnable`; ranges to be pinned by the T03 fixture |

## Options and recommendation

### Where the RAW is decoded

| | A: in the browser (WebAssembly) | B: in the Nextcloud app (PHP calls a native decoder) | C: a helper container (ExApp or own service) |
|---|---|---|---|
| Works on every install | **yes**: nothing to install, app store as today | no: needs a decoder binary per platform or an ImageMagick with a RAW delegate; fails where `exec` is blocked (snap, hardened hosts) | no: needs Docker and the AppAPI deploy daemon |
| First open of a photo | 1.7 s desktop *(measured)*, 3 to 8 s phone *(estimate)*, plus the download of the RAF (25 to 45 MB) | fast for the device once the server has done it; a small home server needs 2 to 15 s per photo | as B |
| Phone on mobile data | downloads the RAF | downloads only a proxy, which pays only if the proxy is lossy (1 to 2 MB) | as B |
| Backend | unchanged, thin (ADR 0006); files only through `OCP\Files` (rule 1) | a native parser of untrusted files on the server, CPU load on the server, a job queue, storage for proxies | the same, in a second deployable with its own updates |
| New dependency | LibRaw as a WebAssembly module (LGPL-2.1), built and pinned by us | LibRaw or dcraw binaries for every platform | a container image |
| Effort to the first developed picture | 2 slices (R01, R02) | 4 to 5 slices and an operator guide | 5 to 6 slices and an operator guide |
| Main risk | memory on old phones; decode time on slow phones | portability and security; most installs could not use it | only a minority of installs could use it |

**Recommendation: A, with the proxy cached on the device.** It is the only option that works for
every install, it keeps the backend thin, and the measurements say it is fast enough: under 2 s on a
computer, once per photo. The proxy format is versioned and independent of who made it, so a
server-side producer (B or C) or a lossy server-kept proxy can be added later as an accelerator for
phones without changing the editor (slice R14, only if the owner's phone test asks for it).

### Which decoder

| | LibRaw, own WebAssembly build | npm `libraw-wasm` as a dependency | A Rust decoder (rawler) or a new one (flashraw) |
|---|---|---|---|
| X-T5, all three RAF forms | yes *(measured)* | yes *(measured, it is LibRaw)* | claimed; not measured |
| What we control | the pinned LibRaw tag, the exported fields (pattern phase, black levels, crop, exposure bias, white balance tables), unpack-only build, binning inside the module | nothing: it lacks the pattern phase and the black levels in its metadata and builds the whole of LibRaw | everything, at the price of owning a toolchain or a young project |
| Licence | LGPL-2.1: shipped as its own file with its licence, the build script and the pinned source reference | ISC wrapper around LGPL code, built by a third party | LGPL-2.1 (rawler); MIT or Apache-2.0 (flashraw) |
| Size | about 0.5 to 1 MB, loaded only when a RAW is edited | 1.4 MB | 0.75 MB claimed (flashraw) |

**Recommendation: LibRaw, own build** (slice R01): a small C wrapper that opens a buffer, returns
the metadata the pipeline needs, unpacks and bins. The module is built in a container pinned by
digest and committed with its checksum, so the app's build needs no Emscripten (rule 5). ADR 0126
records the dependency.

### What is developed: a proxy first

| | Proxy by 3 × 3 binning (2576 px) | LibRaw half size (3864 px) | Full demosaic (7728 px) |
|---|---|---|---|
| Time in the browser | 1.7 s | 1.9 s | 8 s (1 pass) to 22 s (3 passes) |
| Peak memory | about 150 MB | about 200 MB | 400 to 950 MB |
| Artefacts | none by construction | the half-size path of an X-Trans file is not a clean binning | depends on the passes |
| Phone | yes | yes | no |

**Recommendation: the binned proxy for everything interactive and for exports up to 2560 px; a full
demosaic only for the full-size export on a computer** (slice R12).

### How it extends the crs pipeline of the edit concept

One pipeline with two heads. The edit concept's pipeline starts by decoding the rendered file to
linear light; the RAW head replaces that start and feeds the same stages:

```text
rendered file:  sRGB decode ─ white balance (increments) ─ dehaze ─ exposure + shoulder ─ highlights, shadows ─┐
RAW proxy:      white balance (Kelvin, in camera space) ─ highlight reconstruction ─ camera matrix ─           │
                exposure ─ highlights, shadows (on scene light) ─ profile curve ─ dehaze ─────────────────────┤
                                                                                                               ▼
                 whites, blacks ─ contrast ─ texture, clarity ─ sharpening ─ vibrance, saturation ─ B&W ─ vignette
```

- The registry of ADR 0124 gains one notion: the **input kind** of a picture, `rendered` or `raw`.
  An adjustment says which kinds it serves and may have one formula per kind. Everything built from
  the registry (shader, panel, Copy and Paste, Reset, fixtures) follows.
- The settings stay `crs:`. A RAW uses the absolute white balance properties instead of the
  incremental ones, and two honeycomb properties that have no truthful crs name.
- Which E-tasks change or stay is the mapping column of [`edit-tasks.md`](edit-tasks.md): 15 stay,
  15 change (the input kind reaches them), none is merged or dropped.

## The design

Only what a RAW adds. The model, the flow, Copy settings, the thumbnails, the export and the
architecture are in [`minimal-edit.md`](minimal-edit.md), which names the input kind wherever it
matters.

### Which photos are developed

- A picture's **input kind** is `raw` when it has a RAW file of a supported camera, else `rendered`.
  Supported cameras are an explicit list, each proven by a fixture; v1 lists the X-T5. A RAW of any
  other camera is edited on its rendered file or embedded preview exactly as the edit concept says.
- The kind belongs to the picture, not to the device: every device reads the same settings the same
  way.
- An **unedited** RAW picture looks as it does today everywhere: the JPEG of the pair, or the RAW's
  embedded preview. Nothing is decoded for looking and culling.

### The develop

| # | Stage | Settings | How v1 renders it |
|---|---|---|---|
| R0 | Decode, once per photo and device | – | LibRaw unpacks the RAF in a Web Worker; black level subtracted, white level normalised, the camera's crop applied, 3 × 3 blocks averaged per colour at the pattern's phase; the result is the proxy: camera RGB, linear, 2576 × 1717 for the X-T5 |
| R1 | Lens corrections (slice R10) | none: always on, as in the camera's JPEG | distortion as a radial remap of the texture coordinate, vignetting as a radial gain, both from the RAF's own data |
| R2 | White balance | White balance, Temp, Tint | multipliers in camera space from temperature and tint; As Shot uses the camera's multipliers exactly |
| R3 | Highlight reconstruction | none | a pixel with a clipped sensor channel fades to neutral |
| R4 | Camera matrix | none | camera RGB to linear sRGB primaries, D65, from LibRaw's matrix |
| R5 | Base exposure | none | the camera's own `RawExposureBias` and dynamic range setting, so an unedited develop is as bright as the camera's JPEG |
| R6 | Exposure | Exposure | linear gain on scene light; no shoulder needed, the curve follows |
| R7 | Highlights, Shadows | Highlights, Shadows | the same masks as the rendered head, applied to scene light, so *Highlights −100* brings back what the sensor holds |
| R8 | Profile | Profile | a curve from scene light to display light (linear in the shadows, a shoulder that never clips), then the profile's contrast and saturation |
| – | Dehaze and all later stages | as in the edit concept | the shared tail |
| – | Noise reduction, in the tail before Sharpening | Noise reduction | a luminance smoothing that follows edges: flat areas get quieter, an edge keeps its contrast; 0 changes no pixel |

Each stage is an identity at its neutral value in the sense of the edit concept: an unedited develop
equals *Before*.

### Settings a RAW adds

| Control | Property | Range | Neutral |
|---|---|---|---|
| White balance | `crs:WhiteBalance` | As Shot, Auto, Daylight, Cloudy, Shade, Tungsten, Fluorescent, Flash, Custom | As Shot |
| Temp | `crs:Temperature` | 2000 … 50000 K, slider even in mired, step 50 K below 10000 K | the as-shot value |
| Tint | `crs:Tint` | −150 … +150 | the as-shot value |
| Profile | `honeycomb:Profile` | Standard, Neutral, Vivid; later Camera look | Standard |
| Sharpening | `crs:Sharpness` | 0 … 150 | **40** for a RAW (0 for a rendered file) |
| Noise reduction | `crs:LuminanceSmoothing` | 0 … 100 | 0 |
| later: Colour noise reduction | `crs:ColorNoiseReduction` | 0 … 100 | 25 |

Rules, in addition to the model's:

1. **As Shot writes no numbers.** `WhiteBalance`, `Temperature` and `Tint` are written only when the
   white balance is not As Shot; then all three, and with them `honeycomb:AsShotTemperature` and
   `honeycomb:AsShotTint`, so that a device without the proxy can show the change as a shift
   ([approximate preview](#the-flow)). They are a note about the photo, not a second copy of a
   setting.
2. **`IncrementalTemperature` and `IncrementalTint` are never written for a RAW picture,** and the
   absolute properties never for a rendered one.
3. **The profile is honeycomb's own property,** because `crs:CameraProfile` names the reference
   editor's profiles and writing "Standard" there would be untrue. A `crs:CameraProfile` or
   `crs:Look` from another program is kept byte for byte and counts as *not rendered* (the chip
   *Edited elsewhere*).
4. **Defaults of a RAW are not edits:** Sharpening 40 on a RAW writes nothing and shows no mark.
5. **Lens corrections have no setting in v1:** they are on, as in the camera's JPEG and in the
   reference editor for this mount.

### The flow

- **Enter Edit on a RAW picture.** If the proxy is on the device, the developed picture is there
  within a frame. If not, the picture on screen stays (the JPEG or embedded preview, with the saved
  edit shown approximately), a progress line on it names the step (*Loading RAW · 41 MB*, *Decoding
  RAW*, *Building the proxy*) with a bar, the panel waits, and *Cancel* leaves at any time and stops
  the download (feedback concept, level F2: a wait with progress and a way out).
- **It fails** (no connection, the file is damaged, the device runs out of memory, the camera is not
  supported after all): a line in the user's words on the stage with *Try again* and *Cancel*; raw
  error text never shows. Nothing is saved.
- **The look changes once** on entering Edit, from the camera's to the profile's. *Before* and the
  split view show the unedited develop, so they compare like with like.
- **A *RAW* chip** beside the name (on the phone, a tag on the photo) says what is being edited.
- **The loupe, the grid and every thumbnail of an edited RAW picture** show the edit from the proxy
  when the device has it, else the **approximate preview**: the rendered pipeline on the JPEG or
  embedded preview, with the white balance as a shift from as shot and the profile as its contrast
  and saturation. It cannot show recovered highlights; it never claims to. Opening Edit always
  develops.
- **Copy settings, Paste, Copy to next** between pictures of the same kind carry everything checked.
  Between a RAW and a rendered picture, white balance and profile do not travel (they mean different
  things), and a value that sat at its kind's default arrives as the target's default. The toast
  says so when something was left out: "Pasted 9 settings. White balance stays: it does not carry
  between RAW and JPEG."
- **Auto** runs the same analysis on the unedited develop and returns Kelvin and tint for a RAW.
- **Export** of a RAW picture: up to 2560 px it renders from the proxy at once. *Full size* is
  offered where the device can do it (slice R12, a computer): it shows the develop's progress with
  *Stop*. On other devices the largest size is 2560 px and the dialog says why.
- **The RAW is removed later** (Remove RAWs, or outside honeycomb): the picture becomes `rendered`.
  Its RAW settings stay in the sidecar untouched and are shown through the approximate preview; Edit
  then offers Light, Effects, Detail and crop, and shows white balance and profile read-only with
  the reason. The summary of *Remove RAWs* counts the pictures with a RAW edit.

### Architecture

```text
src/logic/edit/                    pure TypeScript (ADR 0006), shared with the JPEG edit
  schema.ts, registry.ts           InputKind, per-kind neutral values, adjustments per kind
  adjustments/white-balance-raw.ts absolute white balance: params + glsl + reference()
  adjustments/profile.ts           the profiles: curve, contrast, saturation
  adjustments/highlight-recon.ts   clipped pixels to neutral
src/logic/raw/                     pure TypeScript, no DOM, no network
  temperature.ts                   Kelvin and tint to chromaticity and back; multipliers from a camera matrix
  cameras.ts                       the supported cameras: matrix, pattern, the fixture that proves each
  proxy.ts                         the proxy: header, 12-bit square-root packing, validation, version
  binning.ts                       pattern-aligned 3 × 3 (X-Trans) binning of a mosaic (the reference for the module)
  raf-lens.ts                      the RAF's lens correction values (slice R10)
  approximate.ts                   RAW settings to the settings of the approximate preview
src/raw/                           not pure: Worker, WebAssembly, storage
  decoder/libraw.wasm              LibRaw, own build (LGPL-2.1), licence notice in REUSE.toml and LICENSES/, with its checksum
  decoder/protocol.ts              the messages, and the page's side: queue, progress, abort, typed errors
  decoder/worker.ts                the worker's side: opens, unpacks, copies the mosaic out; the binning joins with R02
  decoder/NOTICE.md                the notice the app package carries in licenses/, with the four licence texts
  develop-service.ts               fetch with progress, decode, proxy, cache; typed errors
  proxy-cache.ts                   OPFS, least recently used first out, a size limit, the pipeline version in the key
scripts/libraw-wasm/               the wrapper source, the build script, the pinned container digest and LibRaw tag
scripts/raw-measure/               one page that measures a decode on any device
```

```ts
/** What a picture is edited from. */
export type InputKind = 'rendered' | 'raw'

/** The pixels an edit session renders: an 8-bit rendered picture or a linear proxy. */
export interface EditSource {
  readonly kind: InputKind
  readonly width: number
  readonly height: number
  /** raw only: what the head needs. */
  readonly camera?: { readonly matrix: Matrix3; readonly asShot: WhiteBalance; readonly baseExposure: number }
}

/** develop-service.ts */
export function develop(file: RawFileRef, onProgress: (p: DevelopProgress) => void, signal: AbortSignal): Promise<Proxy>
export type DevelopError = 'offline' | 'not-found' | 'unsupported-camera' | 'damaged' | 'out-of-memory' | 'no-storage'

/** temperature.ts */
export function multipliers(wb: WhiteBalance, camera: Matrix3): Rgb
export function asShot(cameraMultipliers: Rgb, camera: Matrix3): WhiteBalance
```

- **The server learns nothing new.** The browser fetches the RAW through the route that already
  serves an original to its owner, with a progress callback and an abort signal; PHP stores and
  lists as before.
- **The decoder worker** decodes one file at a time; further opens wait in order.
  - The file's buffer moves to the worker when its turn comes, so the caller's is detached; an open
    aborted while it waits leaves it alone. The mosaic comes back as a copy that no later open
    changes.
  - An abort of the running open ends the worker, because a decode cannot be interrupted and
    WebAssembly memory returns only with its worker. The next open starts a new one.
  - The `abort` message is for the time before the decode begins: the worker drops that open and
    answers `aborted`. The client does not need it, as it ends the worker.
  - An open fails with one of the decoder's codes (`not-raw`, `unsupported-camera`, `damaged`,
    `out-of-memory`), with `aborted`, or with `module-failed` when the module does not load or the
    worker crashes; the cause is kept for the log (only its kind when the browser cannot send it to
    the page), and the next open tries again. A mosaic the browser has no memory to copy is
    `out-of-memory`.
- **The renderer** (T09) takes an `EditSource`: an 8-bit texture or a half-float texture, and builds
  the head for its kind from the registry. The reference renderer (T05) does the same on a pixel
  grid, so the RAW head is tested like every other stage: formula against shader, pixel by pixel.
- **Tests never decode 40 MP:** unit tests run on mosaic tiles of a few hundred pixels cut from the
  public samples, with their metadata, and on a proxy fixture; the module itself is proven by one
  sample check on the public samples, fetched by checksum into a cache (`scripts/raw-samples.sh`).
  Its own workflow (`raw-samples.yml`) runs it; everywhere else it is skipped while the cache is empty.

### Limits of the first version

- Edit shows at most the proxy's 2576 px; the view of single sensor pixels comes with slice R15.
- The approximate preview differs from the develop where highlights were recovered or the white
  balance moved far.
- Temperature numbers are comparable to the reference editor's, not equal.
- No camera look: Standard is near the camera's default rendering, not the chosen film simulation.
- Full-size export only on a computer, and only with slice R12.

## Specs

The draft criteria of this concept became three specs with the owner's approval (task T00); they are
binding, this document is their background:

- [EDIT-010](edit/EDIT-010-raw-develop.md): which pictures are developed, the proxy, the wait and
  the failures.
- [EDIT-011](edit/EDIT-011-raw-white-balance-profile-highlights.md): white balance, profile,
  highlights and lens corrections.
- [EDIT-012](edit/EDIT-012-raw-previews-paste-export.md): thumbnails and the approximate preview,
  paste between input kinds, export.

T00 also amended EDIT-001 to EDIT-004 and EDIT-006 to EDIT-008 where the input kind reaches them,
and removed EDIT-004.18. Against the draft, two things were settled while writing the specs: a
device that refuses to store the proxy develops all the same, so there are three failure sentences,
not four (EDIT-010.7, .8); and lens corrections have a criterion of their own (EDIT-011.13).

## Slice plan

The one ordered list with dependencies, allowed paths and the mapping of E1 to E30 is
[`edit-tasks.md`](edit-tasks.md). This section is the detail of the RAW slices, in the form of the
edit concept's steps: each is one pull request, test first, deterministic, with the repository's
gates green.

Order, as the owner set it on 2026-12-21: **R01 runs early, right after T00,** because its
measurement on real devices decides whether the rest stands. **Every other slice runs after the
shared tasks T01 to T30.** Then R02 and R03 start, R04 joins them to the reference renderer, R05 to
the WebGL renderer, R06 makes the service, R07 puts it into
Edit. R08 to R11 follow in any order. **RAW develop is switched on for users after R10** (lens
corrections), because the crop of an edit refers to the corrected frame. R17 fits the look and R18
writes the documentation. R12 to R16 are later slices, each on its own.

Each criterion has one owning slice; the list is the same as in `TODO.md`. *Builds on* names the
shared tasks whose seams a slice uses; by the owner's order they are all merged before it starts.

### R01: LibRaw as a WebAssembly module

- **Goal:** a pinned, reproducible WebAssembly build of LibRaw with a C wrapper that opens a buffer,
  returns the metadata (camera, sizes, the camera's crop, pattern and its phase, black and white
  levels, as-shot and preset multipliers, the matrix, `RawExposureBias`, the dynamic range setting)
  and the unpacked mosaic; a Web Worker around it; and the time and memory of one develop measured
  on a phone.
- **Files:** `scripts/libraw-wasm/` (wrapper, build script, container digest, LibRaw tag),
  `src/raw/decoder/` (the module, its checksum, `worker.ts`),
  `scripts/raw-samples.sh` (fetches the public samples by SHA-256 into a cache),
  `REUSE.toml` and `LICENSES/` (the module's licence notice and texts), a workflow of its own.
- **R01a, the module and the sample check, is done**
  ([`scripts/libraw-wasm/README.md`](../../../scripts/libraw-wasm/README.md)). What it settled:
  - LibRaw reads the file straight from the caller's bytes, so the module holds the mosaic and under
    3 MB more. Peak for the lossless sample: 127.5 MB, file included.
  - The crop is the camera's own from the file (top 21, 5152 rows on the X-T5), not LibRaw's, which
    starts at the next repeat of the pattern (top 24, 5149 rows). Colours and black levels are
    counted from the mosaic's first pixel, so they carry their phase.
  - A crop without an origin, or one that leaves the mosaic, is not used: the visible area takes its
    place.
  - Only a sensor with a pattern of three colours is decoded; any other count is refused as
    `unsupported-camera`. The colours are read as red, green and blue and are not checked: LibRaw
    drops the colour names of a DNG or TIFF and calls every three-colour sensor `RGBG`, so a
    three-colour cyan, magenta and yellow one is decoded with wrong colours.
  - The module takes 512 MB at most; a file that needs more is refused as `out-of-memory`,
    and so is every file while the browser grants the module no memory to start.
  - LibRaw grants version 2.1 of the LGPL without "or later", so the module is `LGPL-2.1-only`.
- **R01b, the worker, the licence notice and the measuring page, is done.** The worker is described
  under [Architecture](#architecture); nothing in the app starts it yet. The app package carries the
  notice and the licence texts already, before the module ships. The desktop numbers are under
  [Risks](#risks); the rows of the owner's phone and tablet are still empty.
- **Tests first:** the worker's protocol against a fake module (open, progress, abort, one job at a
  time, every error typed); the sample check: for each of the three RAF forms and the crop-mode
  file, the metadata equals a recorded JSON and the mosaic's checksum equals the one LibRaw's own
  tool gives.
- **Accepted when:** the three forms decode in Chromium, WebKit and Firefox in the pinned container;
  the module is under 1 MB; a rebuild from the script gives the committed checksum; the pull request
  states the develop time and peak memory on the owner's phone and tablet.
- **Criteria:** none of its own; it is the ground EDIT-010.9 stands on.
- **Depends on:** T00; first of the photo-editing tasks.
- **Model:** opus. A toolchain, a licence obligation and memory handling in C leave little room for
  trial and error; the judgement is in what to export and how to keep the peak low.

### R02: From the mosaic to the proxy

- **Goal:** pattern-aligned binning (3 × 3 for X-Trans), black and white level, the camera's crop,
  and the proxy container: a header (version, camera, size, as-shot values, base exposure, source
  etag) and 12-bit square-root packing, with validation on read; the binning inside the module (R01)
  is tested against this one.
- **Files:** `src/logic/raw/binning.ts`, `proxy.ts`, `cameras.ts`; mosaic tile fixtures under
  `tests/fixtures/raw/`.
- **Tests first:** a synthetic mosaic of a uniform grey gives a uniform proxy at every pattern
  phase; a tile of each public sample gives the recorded proxy tile; a round trip through the
  container changes no value by more than 0.7 %; a damaged or newer-versioned container is rejected
  with a typed error; zero, one-pixel and odd sizes.
- **Criteria:** EDIT-010.9.
- **Depends on:** T30.
- **Model:** sonnet. Pure array arithmetic with exact fixtures; nothing to design.

### R03: Temperature, tint and the camera matrix

- **Goal:** `temperature.ts`: Kelvin and tint to chromaticity (black-body curve, tint as distance in
  uv), multipliers from a camera matrix, as shot from the camera's multipliers, the presets; the
  matrix from camera RGB to linear sRGB.
- **Tests first:** the two public samples give 5760 K, −3 and 4740 K, −8 within 20 K and 1 tint;
  multipliers and back within 0.2 %; monotonic over 2000 to 50000 K; the mired scale of the slider;
  values at and beyond the range's ends; a table of as-shot values exported from a crs-aware tool
  for the owner's files, with the difference reported per file (the tolerance is set from it, and a
  correction is fitted if the median is above 150 K).
- **Criteria:** EDIT-011.4; the maths of EDIT-011.1 to .3, which R07 owns. The measured difference
  to the reference editor is written into this document.
- **Depends on:** T30; the comparison needs the owner's export of as-shot values (it can follow in
  the same slice or in R17).
- **Model:** opus. Colour science with sign and scale traps; the reference values decide, and
  reading them needs judgement.

### R04: The RAW head in the reference renderer

- **Goal:** the stages R2 to R8 of [the develop](#the-develop) as registry adjustments with their
  reference functions: absolute white balance, highlight reconstruction, base exposure, exposure,
  highlights and shadows on scene light, the three profiles; and noise reduction in the tail.
- **Files:** `src/logic/edit/adjustments/white-balance-raw.ts`, `highlight-recon.ts`, `profile.ts`,
  `noise-reduction.ts`, the per-kind variants in `exposure.ts` and `tone-regions.ts`,
  `reference.ts`.
- **Tests first:** neutral settings equal Before on a proxy fixture; each stage alone against
  hand-computed pixels; a clipped pixel is neutral at three white balances; *Highlights −100* on the
  blanket fixture leaves under 1 % clipped; the unedited develop of a fixture at each dynamic range
  setting against its camera JPEG; noise reduction on a noisy flat patch and on a step edge; the
  registry's conventions test (every adjustment has a reference test and a fixture) covers the new
  files.
- **Criteria:** EDIT-011.8, .9, .12, .14.
- **Depends on:** R02, R03. Builds on T05, T06, T08.
- **Model:** opus. The order of scene and display stages is where a RAW pipeline goes wrong; the
  mockup's shader is the starting point, not the answer.

### R05: A linear source in the WebGL renderer

- **Goal:** the renderer accepts an `EditSource` of kind `raw`: uploads the proxy as a half-float
  texture, builds the head from the registry, renders into the same 8-bit canvas; thumbnails use the
  same path.
- **Tests first:** shader against reference on the proxy fixtures, pixel by pixel, within the
  tolerance of T09; no float render target is requested; a lost context is restored with the proxy;
  the largest texture the device reports is respected.
- **Criteria:** EDIT-002.2 and .7 for a proxy. An e2e in the pinned container develops a proxy
  fixture and matches the reference; the frame-time counter of T09 reports the RAW frame.
- **Depends on:** R04. Builds on T09.
- **Model:** opus. Texture formats differ per device; the failure paths are the work.

### R06: The develop service and the proxy cache

- **Goal:** `develop()`: fetch the RAW with progress and abort, decode in the worker, build the
  proxy, store it in OPFS under file id, etag and pipeline version; least recently used first out
  under a size limit (default 1 GB, a per-user setting); typed errors for every failure; one develop
  at a time, the visible photo first.
- **Tests first:** with a fake fetch and a fake worker: progress in order, abort at each step leaves
  no file and no memory held, each failure maps to its error, a second request for the same photo
  joins the first, eviction order, a changed etag misses, a newer pipeline version misses, storage
  refused falls back to memory only.
- **Criteria:** EDIT-010.5, .6, .8. It also provides the progress and the typed failures that
  EDIT-010.4 and .7 show, which R07 owns.
- **Depends on:** R01, R02.
- **Model:** opus. Concurrency, cancellation and storage failure are easy to get almost right.

### R07: RAW in Edit

- **Goal:** the input kind in the edit session; the wait, the failure and the chip; the Profile,
  White balance and Noise reduction rows and the Kelvin slider (from T12's components); Before as
  the unedited develop. Behind a switch that is off for users until R10.
- **Tests first:** component tests for the rows and the wait; e2e on phone and desktop with a proxy
  fixture served by the test server, 0 px horizontal scroll, the tooltips; one opt-in e2e that
  decodes a public sample for real.
- **Criteria:** EDIT-010.1 to .4, .7, .10; EDIT-011.1 to .3, .5, .6, .10; EDIT-004.15 for a RAW
  picture. (EDIT-011.7 is T19's, EDIT-011.11 T03's.)
- **Accepted when:** the mockup's flow works in the app on a real RAF; screenshots on the pull
  request.
- **Depends on:** R05, R06. Builds on T12, T13, T15.
- **Model:** opus. It joins every seam and owns the states between them.

### R08: Auto and Auto white balance for a RAW

- **Goal:** Auto's statistics from the unedited develop; its white balance result as Kelvin and
  tint; the *Auto* entry of the White balance list.
- **Tests first:** the fixtures of T10 for a RAW: a neutral scene stays As Shot, a warm cast returns
  a lower temperature, limits hold.
- **Criteria:** EDIT-003.9.
- **Depends on:** R04. Builds on T10. **Model:** sonnet: the analysis exists, this maps its result.

### R09: The approximate preview

- **Goal:** `approximate.ts`: RAW settings to rendered settings (white balance as a mired shift from
  the as-shot note, the profile as contrast and saturation); thumbnails and the loupe choose proxy
  or approximate preview; the read-only rows for a picture whose RAW is gone; the line in the
  summary of *Remove RAWs*.
- **Tests first:** the mapping per setting; the source choice with and without a proxy; a fixture
  pair where the approximate and the developed thumbnail differ by less than a stated ΔE for edits
  without highlight recovery.
- **Criteria:** EDIT-012.1, .2, .9, .10; EDIT-007.8 for the source.
- **Depends on:** R06, R07. Builds on T18. **Model:** opus: it decides what "close enough" means and
  must say where it is not.

### R10: Lens corrections from the RAF

- **Goal:** `raf-lens.ts` reads the distortion, vignetting and chromatic aberration values;
  distortion in the geometry stage, vignetting in the scene head; the crop convention on the
  corrected frame. With it merged, RAW develop is switched on for users.
- **Tests first:** the values of the two public samples against a recorded table (written from a
  metadata tool's output, which also settles the tag ids); a synthetic grid straightens; the
  corrected develop of the 18 mm sample aligns with the camera's JPEG within 2 px at the proxy's
  size; a RAF without the values is developed uncorrected.
- **Criteria:** EDIT-011.13.
- **Depends on:** R04, R05, R07. **Model:** opus: undocumented data, verified only by alignment with
  the camera's JPEG.

### R11: Export of a RAW up to 2560 px

- **Goal:** the export renders from the proxy; sizes and the line for *Full size*; capture metadata
  from the RAW.
- **Tests first:** the logic of the sizes and of the metadata, and one e2e.
- **Criteria:** EDIT-012.5, .6, .8.
- **Depends on:** R07. Builds on T24, T25. **Model:** sonnet: the export exists; this adds a source
  and two sentences.

### R17: Fit the RAW look

- **Goal:** fixtures of developed RAFs with exports of a crs-aware tool, compared by the tool of
  T20; the constants of the RAW head and the Standard profile fitted so an unedited develop sits
  near the camera's default rendering.
- **Criteria:** EDIT-002.8 for the RAW fixtures.
- **Tests first:** the look test of EDIT-002.8 with the RAW fixtures; the tolerance file gains their
  limits and only goes down afterwards.
- **Depends on:** R04, the owner's exports. **Model:** fable or opus: a fit with a judgement about
  what "close" means.

### R18: RAW documentation

- **Goal:** the RAW part of the user chapter on editing, the release notes, EDIT-010 to EDIT-012 set
  to implemented.
- **Depends on:** R07 to R11, R17. **Model:** sonnet: the facts are in the specs by then.

### Later slices

| Slice | What | Depends on | Model |
|---|---|---|---|
| R12 | Full-size export on a computer: full demosaic in the module (Markesteijn, 1 pass by default), rendered in tiles, memory probed first, progress and *Stop* (EDIT-012.7) | R11 | opus: memory and tiling |
| R13 | *Camera look*: a colour table fitted per film mode from the user's own pairs, stored as a user setting, offered as a profile | R07, R17 | fable or opus: a fitting problem with a quality judgement |
| R14 | A lossy proxy kept on the server for phones on mobile data: format study, endpoint, storage, its own ADR | R06 | opus |
| R15 | Quality: colour reconstruction in clipped highlights, noise reduction that keeps more detail, colour noise reduction, the visible part at full resolution when zoomed | R07 | opus, one pull request each |
| R16 | More cameras: one fixture and one line in `cameras.ts` per model; 2 × 2 binning for Bayer sensors | R07 | sonnet |

## Risks

| Risk | How likely | What limits it |
|---|---|---|
| The develop is too slow or runs out of memory on the owner's phone | medium | R01 measures it before anything is built on it; the peak is about 150 MB; if it fails, R14 (server-kept proxy) moves forward |
| Downloading 25 to 45 MB per photo is too much on mobile data | medium on the road, none at home | one download per photo and device; the cache; R14 |
| The look differs from the camera's JPEG | certain, as in every RAW developer | Standard tuned near the camera's default (R17); *Camera look* (R13) |
| Temperature numbers differ from the reference editor's | certain, small | measured in R03, written down; As Shot is exact |
| LibRaw's LGPL obligations in an AGPL app | low | LGPL-2.1 allows it; the module is its own file with licence, source reference and build script (ADR 0126) |
| The undocumented RAF fields (lens data, dynamic range) are read wrongly | medium | each is settled by a fixture against the camera's JPEG before use; a RAF without usable values is developed without them |
| Fixtures: the public samples are 25 to 85 MB | – | tiles and proxies as fixtures in the repository; the full files only by checksum in a cached CI job |
| The browser evicts the cache | low | the proxy is rebuilt on the next open; `persist()` is requested |
| Two pipelines to keep in step | medium | one registry, one tail; the RAW head is three adjustments and two variants |

### Decode time on real devices

Measured with the page of `scripts/raw-measure/`
([how to build and use it](../../../scripts/libraw-wasm/README.md#measure-on-a-device)): the app's
worker, median of three runs in one worker. Binning is not included; it comes with R02. Page memory
is what the browser reports, and most report none.

| Device | Browser | File | Size | Decode | Copy of the mosaic | Module memory | Page memory |
|---|---|---|---|---|---|---|---|
| Desktop, 2026-12-23 | Chromium | DSCF0021.RAF | 43.1 MB | 1.88 s | 0.05 s | 84.4 MB | 91.7 MB |
| Desktop, 2026-12-23 | Chromium | DSCF0023.RAF | 85.7 MB | 0.06 s | 0.03 s | 84.3 MB | 91.7 MB |
| Desktop, 2026-12-23 | WebKit | DSCF0021.RAF | 43.1 MB | 1.78 s | 0.05 s | 84.4 MB | not reported |
| Desktop, 2026-12-23 | WebKit | DSCF0023.RAF | 85.7 MB | 0.06 s | 0.02 s | 84.3 MB | not reported |
| Desktop, 2026-12-23 | Firefox | DSCF0021.RAF | 43.1 MB | 1.89 s | 0.05 s | 84.4 MB | not reported |
| Desktop, 2026-12-23 | Firefox | DSCF0023.RAF | 85.7 MB | 0.08 s | 0.05 s | 84.3 MB | not reported |
| Phone | | | | | | | |
| Tablet | | | | | | | |

`DSCF0021.RAF` is the lossless sample, the slowest to decode; `DSCF0023.RAF` the uncompressed one,
with the highest peak: file plus module memory, 170 MB. The three desktop browsers ran side by side
in the pinned Playwright container. For the phone and the tablet, the two copied lines replace the
empty row, with the device in the first column.

## Decisions (self)

Decided by recommendation, as the task asks; the owner can overturn any of them at sign-off.

1. **Decode in the browser,** not on the server and not in a helper container; the proxy format
   leaves the door open for both later.
2. **LibRaw, own WebAssembly build,** pinned and committed with its checksum; no npm wrapper.
3. **The proxy is a 3 × 3 binned, linear camera RGB picture** (2576 px for the X-T5), not a
   demosaiced one; no full-resolution view inside Edit in v1.
4. **The proxy is cached on the device** (OPFS), not on the server: lossless it is nearly as large
   as the RAF.
5. **A picture with a supported RAW is always edited from the RAW.** There is no switch per photo or
   per device; the kind belongs to the picture.
6. **Supported cameras are an explicit list;** v1 is the X-T5. Any other RAW is edited as the edit
   concept says.
7. **An unedited RAW picture is never developed for viewing;** the look changes once, on entering
   Edit.
8. **Before is the unedited develop,** not the camera's JPEG.
9. **White balance of a RAW is absolute** (`crs:WhiteBalance`, `crs:Temperature`, `crs:Tint`); the
   incremental properties are for rendered pictures only. This narrows decision 2 of the edit
   concept.
10. **As Shot writes no numbers;** a custom white balance also writes the as-shot values as
    `honeycomb:AsShotTemperature` and `honeycomb:AsShotTint` for the approximate preview.
11. **Own white balance maths from published formulas;** no table or code from the DNG SDK.
12. **The profile is `honeycomb:Profile`,** not `crs:CameraProfile`.
13. **v1 profiles are honeycomb's own: Standard, Neutral, Vivid.** No vendor profile, no film
    simulation name, no third-party LUT.
14. **Highlight reconstruction v1 is "fade to neutral";** there is no setting for it.
15. **Sharpening starts at 40 for a RAW** and that default is not an edit.
16. **Lens corrections are always on and have no setting;** RAW develop is switched on for users
    only after R10.
17. **Between a RAW and a rendered picture, white balance and profile are not pasted.**
18. **Thumbnails and the loupe use the proxy when the device has it, else the approximate preview;**
    no edited image is stored on the server (ADR 0124 stays).
19. **Export from the proxy up to 2560 px everywhere; full size only on a computer, later.**
20. **Tests use tiles and proxies cut from public CC0 samples;** the full files are fetched by
    checksum in one CI job, never committed and never inside a test.
21. **One task list:** E1 to E30 and the RAW slices are one list, [`edit-tasks.md`](edit-tasks.md);
    the edit concept's step sections stay as the detail of the tasks that kept their content.
22. **The EDIT specs and the requirements were not changed in the concept's branch;** T00 did it
    after approval, as E0 did.
23. **(Owner, 2026-12-21.) The queue:** R01 runs right after T00, every other RAW slice after T30.
    So no shared task waits for a RAW slice: the RAW half of the look fit and of the documentation
    are R17 and R18, and the proxy maths (R02) no longer runs beside the first edit tasks.

## Glossary words

In the glossary since T00.

- **Develop:** render a picture from its RAW's sensor data. Only inside Edit and for an edited
  picture.
- **Proxy:** the small linear picture a RAW is decoded to once per device; a cache, never a file of
  the user's.
- **Profile:** the base look a RAW is developed with (Standard, Neutral, Vivid).
- **As Shot:** the white balance the camera stored with the RAW.
- **Approximate preview:** a RAW edit shown on the rendered file where the proxy is not on the
  device.

## Out of scope

Local edits of any kind, tone curve and colour mix (they are *Later* rows of the edit concept, for
both kinds), the camera maker's film simulations by name, vendor camera profiles, a lens database,
noise reduction by a trained model, HDR output, DNG export, writing anything into the RAW,
developing Immich assets (ADR 0041), and developing on the server.

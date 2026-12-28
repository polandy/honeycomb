<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Sample pictures of the RAW develop mockup

The mockup embeds two real RAW photographs in `samples.js` as data URIs, so it runs from a file URL
without a network. Both are Fujifilm X-T5 RAF files from the public sample archive raw.pixls.us,
which lists them as dedicated to the public domain (CC0 1.0); `samples.js` declares that licence in
its header. Neither is from the owner's library. The third picture, the forest path, is the JPEG
sample of the edit mockup and is loaded from `../minimal-edit/samples.js` ([its
sources](../minimal-edit/SOURCES.md)).

| Sample | Shown as | File in the archive (`https://raw.pixls.us/data/Fujifilm/X-T5/`) | SHA-256 | Licence |
|---|---|---|---|---|
| `rooftops` | DSCF2041, RAF and JPG | `DSCF0021.RAF`, 14 bit, lossless compressed, 40 MP, 41 MB | `b2a067e7fda16338f15c2532caa12b238b2415dc1c75a96a6d24d3445cfd0ae3` | CC0 1.0 |
| `cat` | DSCF2057, RAF only | `DSCF4964_70-300.RAF`, 14 bit, compressed, 16:9 crop mode, 25 MB | `b77b0352a02c5a9272f5e4ee0bfb9ba270cf7482a727f5ffb91cf1d41a280e2c` | CC0 1.0 |

## What was done to them

Each sample is three small pictures of 840 × 560 px:

- `base` and `shadow`: the sensor data itself. LibRaw 0.22.3 unpacked the RAF without demosaicing,
  white balance or colour conversion (`dcraw_emu -disinterp -r 1 1 1 1 -o 0 -4 -H 1`); each block of
  3 × 3 sensor pixels was averaged per colour into one camera RGB pixel (2584 × 1726 for the full
  frame), then scaled to 840 px. The values are stored as square roots in an 8-bit JPEG (quality 90,
  no chroma subsampling); `shadow` holds the same values eight times brighter, so the dark tones
  keep their precision. The mockup's shader reads both and does everything else itself: white
  balance, highlights, the camera matrix, the curve.
- `jpeg`: the preview the camera embedded in the RAF (4416 × 2944 px), scaled to 840 px. It is what
  honeycomb shows for an unedited photo, and it stands in for the JPEG of the pair.

The file names shown in the mockup (`DSCF2041` …), the dates and the ratings are invented. The
as-shot white balance (5760 K, tint −3 and 4740 K, tint −8) is computed from the multipliers the
camera stored, with the mockup's own formula. The renders `phone-*.png` and `desktop-*.png` in this
folder are screenshots of the mockup with these pictures, made in the pinned Playwright container.

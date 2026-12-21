<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0125 – RAW files are developed in the browser, from a proxy decoded by LibRaw

- Status: accepted
- Date: 2026-12-21; approved by the owner on the same day after testing the mockup
- Amends: [0124](0124-edit-pipeline-crs-settings-and-adjustment-registry.md) (its decision 2: white
  balance is no longer incremental for every picture; its rule of no new dependency)
- Extends: [0006](0006-thin-php-backend-logic-in-typescript.md) (logic in TypeScript),
  [0032](0032-sidecar-is-the-source-of-truth.md) (the sidecar is the source of truth)
- Concept: [RAW develop in the loupe](../specs/raw-develop.md) with its
  [mockup](../mockup/raw-develop/index.html); tasks in [`edit-tasks.md`](../specs/edit-tasks.md)

## Context

ADR 0124 edits a rendered picture: an 8-bit JPEG whose white balance, look and clipping are fixed.
The owner shoots RAW and JPEG pairs (first camera: a 40 MP X-Trans body) and wants to develop the
RAW in honeycomb as in a mobile RAW editor: highlights from the sensor, white balance as a
temperature, a base look. Requirements §1.10 excluded that; the owner's request of 2026-12-21 lifts
it.

Measured for the concept on public samples: unpacking a lossless compressed 40 MP RAF takes 1.5 s as
WebAssembly in a desktop browser, a full-quality demosaic 22 s and 720 MB, a 3 × 3 binning of the
X-Trans pattern to a 2576 px linear picture 0.15 s. A region the camera's JPEG clips to 48 % holds
detail in the RAW.

## Considered

- **Decoding in the Nextcloud app** (PHP calling a native decoder or an ImageMagick delegate): it
  would spare a phone the download, but needs a binary per platform, fails where `exec` is blocked,
  parses untrusted files in native code on the server and thickens the backend against ADR 0006.
- **A helper container** (an ExApp or an own service): clean for the decoder, but needs Docker and a
  deploy daemon, which most home installs do not have, and is a second thing to deploy and update.
- **A full demosaic in the browser:** 8 to 22 s and several hundred megabytes for 40 MP; not a phone
  workload, and not needed for an edit view of at most 2576 px.
- **An npm wrapper of LibRaw as a dependency:** quick to start with, but a third party's build of
  LGPL code that does not expose the pattern phase and the black levels the pipeline needs.
- **Storing the proxy on the server:** lossless it is 19 to 27 MB against a RAF of 27 to 41 MB, so
  it would save a phone the decode but not the download.
- **The reference editor's camera profiles, the camera maker's film simulations, third-party LUTs:**
  no licence to ship them was found; the names are trademarks.

## Decision

1. **Input kind.** A picture with a RAW of a supported camera is edited from the RAW's sensor data
   (`raw`); every other picture from its rendered file (`rendered`), as ADR 0124 says. The kind
   belongs to the picture, not to the device. Supported cameras are an explicit list, each proven by
   a fixture.
2. **Decoder.** LibRaw, LGPL-2.1, built by honeycomb as a WebAssembly module from a pinned tag in a
   container pinned by digest, with a small C wrapper (open, metadata, unpack, bin). The module is
   committed with its checksum and its licence file and loaded only when a RAW is edited; the build
   script and the source reference are in the repository. This is the one new dependency of the edit
   feature.
3. **Proxy.** The RAW is decoded once per device in a Web Worker into a proxy: camera RGB, linear,
   black subtracted, binned per colour at the pattern's phase (3 × 3 for X-Trans), in a versioned
   container. No demosaic is involved. The proxy is a cache in the browser's private file system,
   keyed by file id, etag and pipeline version, least recently used first out under a size limit.
   The server stores no proxy and no developed image.
4. **Pipeline.** The registry of ADR 0124 gains the input kind. A RAW gets a scene-referred head
   (white balance in camera space, highlight reconstruction, camera matrix, exposure, highlights and
   shadows on scene light, the profile's curve) in front of the same display-referred stages; the
   reference function of each stage stays the truth the shader is tested against.
5. **Settings.** Still `crs:`, in every sidecar of the picture. A RAW picture uses
   `crs:WhiteBalance`, `crs:Temperature` and `crs:Tint` and never the incremental properties; a
   rendered picture the other way round. As Shot writes no numbers. Two honeycomb properties are
   added because no crs property says it truthfully: `honeycomb:Profile` (the base look) and, only
   beside a custom white balance, `honeycomb:AsShotTemperature` and `honeycomb:AsShotTint` (a note
   about the photo that lets a device without the proxy show the change).
6. **White balance maths** is honeycomb's own implementation of the published method (black-body
   curve, tint as distance in uv, one daylight camera matrix from LibRaw's table); nothing is taken
   from the DNG SDK.
7. **Profiles** are honeycomb's own parametric looks (Standard, Neutral, Vivid). A look fitted from
   the user's own RAW and JPEG pairs may follow as a user setting. No vendor profile, film
   simulation or third-party LUT is shipped.
8. **Lens corrections** come from the values the camera stored in the RAW, are always applied and
   have no setting.
9. **Previews.** An unedited RAW picture is never developed for viewing. An edited one is shown from
   the proxy where the device has it, else as an approximate preview: the rendered pipeline on the
   rendered file with the white balance as a shift.
10. **Export** renders from the proxy up to 2560 px; a full-size export develops the RAW at full
    resolution on devices that can, as a later slice.
11. **The backend is unchanged** apart from what ADR 0124 already adds: the browser fetches the RAW
    through the route that serves an original to its owner.

## Consequences

- RAW develop works on every install without a server component, and offline for photos already
  developed on the device.
- The first open of a photo costs the download of the RAW and 2 s on a computer, an estimated 3 to 8
  s on a phone; task R01 measures it on real devices before anything is built on it. If it is not
  good enough, a server-kept lossy proxy is the next step and needs its own ADR.
- Edit shows at most the proxy's size; single sensor pixels are not visible inside Edit in the first
  version.
- The look of an unedited develop differs from the camera's JPEG, as in every RAW developer; the
  picture changes once on entering Edit.
- Temperature numbers are comparable to a crs-aware tool's, not equal; As Shot is exact. A Camera
  Raw based developer shows honeycomb's edit of a RAW with its own profile.
- Thumbnails of an edited RAW picture can differ between a device that has the proxy and one that
  has not, most where highlights were recovered.
- LGPL obligations: the module stays a separate file with its licence text, and anyone can rebuild
  or replace it from the script in the repository.
- Tests never decode a whole RAW: they use tiles and proxies cut from public CC0 samples; the full
  samples are fetched by checksum in one CI job.
- The honeycomb properties are ignored by other programs, which is the safe failure of ADR 0124:
  they show the photo with their own profile.

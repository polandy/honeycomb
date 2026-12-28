<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0124 – Photo edits are crs settings in the sidecar, rendered by a registry of adjustments

- Status: accepted
- Amended by: [0126](0126-raw-develop-in-the-browser.md) (accepted 2026-12-21: an input kind per
  picture; a RAW is developed from its sensor data with absolute white balance, so decision 2 holds
  for rendered pictures only, and decision 10 gains one dependency)
- Date: 2026-12-20; approved by the owner on 2026-12-21 after testing the mockup
- Refined on 2026-12-25 (task T26): the answer of `POST /api/v1/exports` carries the new file's etag
  beside its id, path and name, so *Undo* takes back only the unchanged copy. An export in the
  background is no row in the job list of the feedback concept (ADR 0086): it is one request of
  seconds, and its toast tells the end
- Extends: [0006](0006-thin-php-backend-logic-in-typescript.md) (logic in TypeScript),
  [0089](0089-patch-existing-sidecars-in-place.md) (sidecars are patched),
  [0032](0032-sidecar-is-the-source-of-truth.md) (the sidecar is the source of truth)
- Concept: [photo editing in the loupe](../specs/minimal-edit.md) with its
  [mockup](../mockup/minimal-edit/index.html)

## Context

The owner wants the quick editing of their old mobile editor inside the culling flow, because an
edit often decides whether a photo is kept: the same sliders with the same ranges, Auto, crop and
straighten, before and after, copy to the next photo. Requirements §1.10 excludes editing; the
owner's request of 2026-12-20 overrides it, and the requirements changed with this ADR's acceptance
(§1.10 narrowed, §1.11 added, 2026-12-21).

Constraints that shape the choice: originals are never changed (rule 1); the PHP backend stays thin
(ADR 0006); sidecars are patched, never rewritten (ADR 0089); digiKam compatibility comes first in
honeycomb's XMP; the edit should be readable by other tools; and the feature will grow (curve,
colour mixer, grain), so adding an adjustment must not mean touching five layers.

Alternatives considered:

- **A honeycomb-only struct in the sidecar** (the first draft, beside crs values): simple to read
  back, but no other tool understands it, and with a crs copy beside it two sources of truth can
  disagree.
- **Rendering on the server** (a PHP or sidecar-process renderer): gives edited previews to every
  client, but puts image processing into the backend, needs a new dependency, and makes every slider
  move a request.
- **Writing an edited copy of the file:** destructive in spirit, doubles storage, and loses the
  edit's parameters.
- **A darktable history stack:** readable by darktable only, versioned per module, and far larger
  than the settings the owner asked for.

## Decision

1. **Storage:** an edit is a set of properties in the Camera Raw settings namespace (`crs:`, process
   version 2012 and later) in every sidecar of the picture, written through the existing patch
   writer and `PUT /api/v1/sidecars`. Only non-neutral values are written; properties honeycomb does
   not render are kept byte for byte. There is no honeycomb-only copy. Quarter turns and flips stay
   `tiff:Orientation` (LOUPE-004).
2. **White balance** is stored as increments (`IncrementalTemperature`, `IncrementalTint`), because
   honeycomb renders an already rendered image and never decodes RAW data.
3. **Model:** a pure TypeScript module (`src/logic/edit/`) owns the schema (names, ranges, steps,
   neutral values), validation and the conversion to and from crs properties.
4. **Pipeline:** an ordered registry of adjustments. Each adjustment is one file holding its
   parameters, a GLSL snippet and a pure TypeScript reference function of the same formula. The
   WebGL2 shader, its uniforms, the panel rows, Copy and Paste, Reset and the fixture list are
   generated from the registry. A new adjustment is one file and one registration.
5. **Rendering** happens in the browser on the existing preview tiers. The TypeScript reference is
   the truth: the shader is tested against it pixel by pixel, and the reference is fitted to renders
   exported from a crs-aware tool, with a ratcheting CIEDE2000 tolerance per fixture.
6. **Auto** is a deterministic analysis of the picture's histogram that returns ordinary slider
   values.
7. **Cache:** `honeycomb_xmp_cache` gains one nullable column holding the picture's edit as short
   JSON (a new migration), so grids render edited tiles without reading sidecars. The server stores
   no edited image.
8. **Thumbnails:** every thumbnail of an edited picture is rendered in the browser by the same
   pipeline and kept in a bounded cache under a key of file id, source version, edit digest, size
   tier and pipeline version; it is made again exactly when that key changes. Nothing is written for
   a thumbnail, so the original and Nextcloud's previews stay untouched.
9. **Export:** the browser renders the full-size JPEG through the same pipeline and adds the
   original's capture metadata in a pure TypeScript module; the copy carries no `crs:` settings.
   It is either downloaded or sent to one new endpoint, `POST /api/v1/exports`, which stores the
   bytes as a **new** file through `OCP\Files`, create-only: a taken name gets the next free
   counter, chosen by the server, and no existing file is ever replaced.
10. **No new dependency.** The export endpoint is the only new one.

## Consequences

- With honeycomb's default sidecar naming only honeycomb shows the edit; digiKam shows the original
  and lists the values in its metadata view; a Camera Raw based developer shows the edit for a RAW
  with the shared sidecar, with its own white balance. A tool that ignores the settings shows the
  untouched original, which is the safe failure.
- The look can come close to a crs renderer but not be identical: the vendor's formulas are
  unpublished and the source is an 8-bit rendered image. How close is a measured number per slider,
  not a promise.
- A digiKam write that drops foreign properties also drops the edit in that sidecar (the risk of ADR
  0067); the pair's other sidecar and the sidecar backup cover it.
- The crop convention, the process version string and the sign of the angle are settled from a
  fixture written by a crs-aware tool before the first real sidecar is written (step E2).
- Editing needs WebGL2; without it the Edit action explains that editing is not available and
  everything else works as before.
- Edited thumbnails cost one render each and a bounded cache in the browser; unedited pictures
  cost nothing new. Outside honeycomb (Nextcloud Files, Photos, shares) thumbnails show the
  original; an exported copy is the way to carry the edited pixels there.
- The export's largest size is bounded by the device's canvas limit, and the upload by the server's
  request size limit; both are measured and reported in the user's words, not worked around with a
  server-side renderer.
- A rejected alternative for export: rendering on the server would lift both limits but needs an
  image library in the backend and a second implementation of the look.
- The cache column is a published migration and cannot be changed afterwards (rule 11); its content
  is versioned by the XMP reader version.

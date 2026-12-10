# 0096 – Face regions from the photo's XMP for the compare's face and eye jump

- Status: accepted
- Date: 2026-12-10
- Extends: [0023](0023-embedded-xmp-endpoint.md), [0017](0017-sidecar-endpoints.md)

## Context

Phase 2 of the two-photo compare (SERIES-010) jumps both photos to the next face (`J`) or its eyes
(`Shift J`). That needs face boxes, which honeycomb has none of. The mockup listed three sources:

| Option | For | Against |
|---|---|---|
| Immich's face boxes (ADR 0041) | Immich detects faces anyway | The compare runs on Nextcloud files only; Immich pictures have no series or compare yet |
| An on-device detector (e.g. MediaPipe BlazeFace) | Every photo, real eye points | About 9 MB of WebAssembly and a model as a new dependency, and the page's CSP would have to allow WebAssembly |
| Face regions in the photo's XMP (MWG regions) | Read by code honeycomb already has; no dependency | Only where a tool or camera wrote them |

## Decision

- **Face boxes come from the Metadata Working Group regions** (`mwg-rs:Regions`, `mwg-rs:RegionList`)
  of type `Face` in the picture's XMP: its existing sidecars first, else the XMP embedded in its
  JPEG. They are read through the existing read-only endpoints (sidecar lookup, ADR 0017; embedded
  XMP lookup, ADR 0023) and the existing XMP parser. Nothing is written.
- **Area:** `stArea:x`, `y` (the centre), `w`, `h` in the unit `normalized`, taken as shares of the
  photo as shown; an area in another unit, outside the photo or of no size is left out.
- **Eyes** have no landmarks in MWG regions: the eye box is the face box's band from 20 % to 55 % of
  its height, where the eyes sit in a face box from forehead to chin.
- **Jump order:** faces in reading order, top row first, left to right within a row; faces whose
  centres lie within half the smaller box height count as one row. `J` and `Shift J` each cycle
  through the faces of A (of B when A has none); each side jumps to its own face of that number,
  a side with fewer faces to the leader's box at the same share of its photo.
- The faces load once when the compare opens. With none in either photo, *Face* and *Eyes* stay
  disabled and say why; a failed lookup counts as none and says so in the status.
- An on-device detector stays possible later as its own ADR; it would fill the same face list.

## Consequences

- No new dependency, table or endpoint; the photo files are only read.
- Photos straight from most cameras carry no face regions, so the jump helps after a tool
  (Lightroom, digiKam, Picasa, Apple Photos export) has tagged faces, or with cameras that write
  MWG regions.
- Writers disagree whether regions apply before or after the EXIF orientation; honeycomb takes
  them as shown, as Lightroom and digiKam write them.

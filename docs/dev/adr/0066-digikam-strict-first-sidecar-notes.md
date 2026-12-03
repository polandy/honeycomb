# 0066 – digiKam first: setup note, stale-sidecar warning and rating −1

- Status: accepted
- Date: 2026-12-02
- Extends: [0032](0032-sidecar-is-the-source-of-truth.md), [0040](0040-flags-per-picture-in-the-database.md)

## Context

With digiKam's defaults it writes into the JPEG and ignores sidecars, so after honeycomb's first
sidecar write the two stop seeing each other's changes. `xmp:Rating` −1 counts as rejected, but
digiKam shows no label for it. The owner decided: digiKam compatibility first (review 2026-12-02,
X2, X3).

## Decision

- **Say it once:** at the first saved sidecar write a note names digiKam's two sidecar switches;
  `xmp_setup_seen` in the view state keeps it from showing again.
- **Warn, never decide:** a JPEG newer than all its sidecars is read for its embedded XMP; when it
  states another decision, the info panel warns. The embedded XMP neither decides nor adds tags.
- **Rating −1 is marked:** a reject from `xmp:Rating` −1 alone, without `darktable:xmp_version`,
  keeps rating −1 in the cache row (no migration, `XMP_READER` 2) and is listed apart in the delete
  summary.

## Consequences

Cache rows of the old reader are read again once. A new view-state key joins the set mirrored in PHP
and TypeScript.

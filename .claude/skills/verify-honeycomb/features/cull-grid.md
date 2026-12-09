---
name: cull-grid
paths:
  - "src/grid/**"
  - "src/cull/**"
  - "src/loupe/**"
  - "src/logic/**"
  - "src/shared/**"
  - "src/browse/**"
  - "src/components/**"
  - "src/api/**"
  - "src/app/**"
  - "lib/Controller/**"
  - "lib/Domain/**"
  - "lib/Service/**"
  - "lib/Preview/**"
  - "lib/Db/**"
  - "lib/Migration/**"
  - "lib/AppInfo/**"
  - "appinfo/**"
  - "vite.config.*"
  - "package-lock.json"
---
# Cull grid

The user culls a folder: its RAW+JPEG pairs and lone JPEGs show as tiles in a grid with the Picked,
Unflagged and Rejected filters (specs GRID-001, LISTING-003).

## Sub-features

- Folder listing into pairs and singles (`IMG_0001` RAW+JPG pair, `IMG_0002, JPG only`)
- Thumbnails through the preview tiers
- Decision filters and the "photos decided" counter
- Search in Browse (field, scope, status strip with Stop, *Search the rest*, *Try again*; photo
  results in the grid, the loupe over the results, *Show in folder* and the *← Results* chip;
  SEARCH-001, SEARCH-002, SEARCH-003): not part of the journey, covered by
  `tests/e2e/search-field.spec.ts`, `tests/e2e/search-run.spec.ts` and
  `tests/e2e/search-results.spec.ts`

## How to get to it (user POV)

From the Folders screen of a library root press *Cull this folder*; the Cull view opens with the
grid.

## Driving it with Playwright (journey `cull-grid`)

Preconditions: as `library-setup`; the journey continues from its step 3.

1. Click the button *Cull this folder*; observable: the `grid` named "Photos" appears.
2. Wait for `gridcell` "IMG_0001" and `gridcell` "IMG_0002, JPG only"; observable: exactly 2 tiles,
   the first with RAW and JPG badges, the second with a struck-through RAW badge, counter "0 of 2
   photos decided" (`03-grid-two-tiles.png`).
3. Check `result.json` has `"verdict": "pass"` and no console errors.

## Gotchas

- The stand-in RAW is a TIFF header around the JPEG, as in `tests/e2e/files.ts`: its tile shows the
  embedded preview, not a real RAW decode.
- Thumbnails may still be loading in the screenshot; the assertion is on the tiles, not the pixels.
- `result.json` lists two browser console errors on a pass (a 404 resource and "could not load
  recommendation preview"), logged before the grid shows; they are the known baseline of an empty
  instance. A new console error beyond these is a finding.

<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Edit and RAW develop: the task list

- Status: **approved by the owner on 2026-12-21** together with [`raw-develop.md`](raw-develop.md)
  and ADR 0126. The orchestrator queues from this list; it replaces the steps E1 to E30 of the edit
  concept, and `TODO.md` holds one item per open task.
- Date: 2026-12-21.
- One design, two documents: [`minimal-edit.md`](minimal-edit.md) describes everything the JPEG edit
  and the RAW develop share; [`raw-develop.md`](raw-develop.md) only what a RAW adds. This file is
  the one build order for both.
- **The owner's order (2026-12-21):** R01, the measurement on real devices, runs early, right after
  T00. Every other RAW slice (R02 to R18) runs after the last shared task: *after T30* in the
  *After* column means that T01 to T30 are merged.

## How to read it

- **ID:** `T` tasks are the edit concept's steps, renumbered in build order; `R` tasks are the RAW
  slices. An ID is never reused.
- **After:** the tasks that must be merged first. Tasks with the same prerequisites can run side by
  side.
- **Allowed paths:** the source a task may change. Every task may also touch its own tests under
  `tests/`, its e2e test, the spec files of its criteria, its `TODO.md` line and, where the doc duty
  map names one, that document. A task that needs a path outside its row stops and says so instead
  of widening its scope. Paths not yet in the repository are the ones the concept's architecture
  names.
- **Model and reason:** the model that can do the task without design judgement, as in the edit
  concept.
- **Was:** the old step and what happened to it: **kept** (content unchanged, only the number),
  **changed** (the input kind reaches it; the row says how), or new. No step is merged or dropped:
  with the RAW slices after T30, the RAW half of the look fit and of the documentation are slices of
  their own (R17, R18).
- **Detail:** for a kept or changed T task, the step section of the same old number in
  [`minimal-edit.md`](minimal-edit.md#build-plan), read together with this row; for an R task, its
  section in [`raw-develop.md`](raw-develop.md#slice-plan). The criteria a task implements are in
  its `TODO.md` item: the *Criteria* column of the edit concept's plan, plus the criteria of
  EDIT-010 to EDIT-012 and the ones T00 added to EDIT-001 to EDIT-008.
- Every task is one pull request, test first, deterministic, with the repository's gates green
  (`docs/dev/02-workflow.md`).

## The shared tasks

| ID | Title | After | Allowed paths | Model and reason | Was |
|---|---|---|---|---|---|
| T00 | Sign-off documents for the one design | owner approval (given 2026-12-21) | `docs/**`, `TODO.md` | opus: turns two concepts into checkable criteria without leaving a contradiction | E0 **changed**: done once for the JPEG edit, done again for the one design (see [what T00 writes](#what-t00-writes)) |
| T01 | Settings schema and registry, with the input kind | T00 | `src/logic/edit/schema.ts`, `registry.ts` | sonnet: the interfaces are given below and in the edit concept; nothing to design | E1 **changed**: `InputKind`, a neutral value per kind, adjustments per kind, the RAW parameters |
| T02 | Geometry | T01 | `src/logic/edit/geometry.ts` | sonnet: closed-form maths with exact tests | E4 **kept** |
| T03 | crs serialisation, per input kind | T01, T02 | `src/logic/edit/crs.ts`, `tests/fixtures/edit/**`, `docs/dev/06-xmp-interop.md` | opus: a format other programs read; the fixture decides, and reading it needs judgement | E2 **changed**: incremental white balance for rendered pictures, absolute for RAW; `honeycomb:Profile` and the as-shot note; the defaults of a RAW |
| T04 | Edit in the sidecar write path | T03 | `src/logic/xmp/edit-merge.ts`, `src/logic/xmp/merge.ts`, `src/logic/sidecar-sync.ts`, the sidecar sync composable | opus: conflict, retry and read-only paths of an existing writer | E3 **kept** |
| T05 | Reference renderer with a head per input kind; Exposure, Contrast | T01 | `src/logic/edit/reference.ts`, `colour.ts`, `aux.ts`, `adjustments/exposure.ts`, `contrast.ts`, `index.ts` | opus: sets the pipeline every later stage relies on | E5 **changed**: the pipeline is head (per kind) and tail (shared); the rendered head is what E5 described |
| T06 | Highlights, Shadows, Whites, Blacks | T05 | `src/logic/edit/adjustments/tone-regions.ts`, `end-points.ts` | sonnet: four formulas against fixtures | E6 **kept** |
| T07 | White balance as increments, Vibrance, Saturation, Black and white | T05 | `src/logic/edit/adjustments/white-balance.ts`, `vibrance.ts`, `grayscale.ts` | sonnet: formulas against fixtures | E7 **kept** (the absolute white balance is R04) |
| T08 | Effects and Detail | T06 | `src/logic/edit/adjustments/dehaze.ts`, `local-contrast.ts`, `sharpen.ts`, `vignette.ts` | opus: stages with blurred maps and size-relative radii | E8 **kept** |
| T09 | WebGL renderer from the registry, for any edit source | T08 | `src/edit/gl-program.ts`, `renderer.ts` | opus: shader generation, context loss, frame time | E9 **changed**: draws an `EditSource` (8-bit now, half-float in R05) and builds the head for its kind |
| T10 | Auto | T01, T05 | `src/logic/edit/stats.ts`, `auto.ts` | sonnet: a deterministic analysis with fixtures | E10 **kept** (Auto for a RAW is R08) |
| T11 | History, clipboard and session | T01 | `src/logic/edit/history.ts`, `clipboard.ts`, `copy-selection.ts`, `session.ts` | sonnet: pure state with a clear rule list | E11 **changed**: the paste rule between input kinds; the session knows its kind |
| T12 | Panel components | T01 | `src/edit/EditPanel.vue`, `EditGroup.vue`, `EditSlider.vue`, `EditSelectRow.vue` | opus: touch, keyboard and tooltip behaviour of shared components | E12 **changed**: rows per input kind, a list row (Profile, White balance), a slider with an uneven scale (Kelvin) |
| T13 | Edit in the loupe | T04, T09, T11, T12 | `src/edit/EditScreen.vue`, `EditStage.vue`, `use-edit-session.ts`, the loupe screen's switch | opus: joins every seam | E13 **changed**: the session gets its pixels from an edit source that may arrive later (the seam R07 fills) |
| T14 | Crop | T02, T13 | `src/edit/CropOverlay.vue`, the crop tools | opus: pointer handling on phone and desktop | E14 **kept** |
| T15 | Before and after | T13 | `src/edit/EditStage.vue`, the split handle | sonnet: one render with other settings | E15 **changed**: Before is the unedited render of the picture's own source |
| T16 | Copy settings dialog, Paste, Copy to next | T11, T13 | `src/edit/CopySettingsDialog.vue`, the grid's selection actions | opus: a dialog with tri-state groups and a job over a selection | E16 **changed**: the groups a picture offers depend on its kind (Profile); the toast names what did not travel |
| T17 | Edit in the XMP cache | T03 | `lib/Migration/**`, `lib/Db/**`, `lib/Service/Sidecar/**`, `tests/fixtures/schema/**`, `docs/dev/state-matrix.md` | opus: a published migration cannot be changed afterwards | E17 **changed**: the short JSON carries the RAW properties and the as-shot note |
| T18 | Edited thumbnails in grid and filmstrip, the mark | T09, T17 | `src/edit/tile-renderer.ts`, `EditedThumb.vue`, the grid tile, the filmstrip | opus: a shared render queue and a cache key that must never show the wrong picture | E18 **changed**: the thumbnail asks for its source (rendered now; proxy or approximate preview in R09); the source is part of the cache key |
| T19 | Settings from other programs | T13 | `src/logic/edit/crs.ts` (foreign list), the *Edited elsewhere* chip | sonnet: a list and a chip | E19 **changed**: on a RAW picture, an absolute white balance from another program is rendered, not foreign; `crs:CameraProfile` and `crs:Look` are foreign |
| T20 | Reference fixtures and the comparison | T08, the owner's exports | `scripts/edit-fit/**`, `tests/fixtures/edit/**` | opus: builds the measuring tool the fit relies on | E20 **changed**: the comparison takes the input kind as a parameter, so R17 adds the RAW fixtures without a second tool |
| T21 | Fit the look | T10, T20 | the constants in `src/logic/edit/adjustments/**` | fable or opus: a fitting problem with a judgement about what "close" means | E21 **kept** (the fit of the RAW head and the Standard profile is R17) |
| T22 | Documentation and release notes | T01 to T21, T23 to T30 | `docs/**` | sonnet: the facts are in the specs by then | E22 **kept** (the RAW part of the user chapter is R18) |
| T23 | Edited thumbnails in every other view | T18 | the views that show a thumbnail | sonnet: one component used in more places | E23 **kept** |
| T24 | Export logic: name, size, JPEG metadata | T01, T02 | `src/logic/edit/export-name.ts`, `export-size.ts`, `export-metadata.ts` | opus: writes EXIF by hand | E24 **changed**: the offered sizes come from the edit source; the capture metadata of a RAW picture comes from the RAW |
| T25 | Export dialog, full-size render, download | T09, T13, T24 | `src/edit/ExportDialog.vue`, `src/edit/export-render.ts` | opus: canvas limits and the busy states | E25 **changed**: renders whatever source the picture has; the line for a size that is not available |
| T26 | Export into a Nextcloud folder | T25 | `lib/Controller/**` (the export controller), `lib/Service/Export/**`, `appinfo/routes.php` | opus: a create-only endpoint with path rechecks | E26 **kept** |
| T27 | Export of a selection | T16, T26 | the grid's selection actions, the export job | opus: a job with progress, Stop and partial failure | E27 **kept** |
| T28 | A tooltip on every control | T00 | the components named by the gaps APP-002.12 to .16 | opus: touches many views | E28 **kept** |
| T29 | Info overlay logic | T00 | `src/logic/info-overlay/**` | sonnet: a histogram and a state machine | E29 **kept** |
| T30 | Info overlay in the loupe and in Edit | T13, T29 | `src/loupe/**` (the overlay), `src/edit/EditStage.vue` | opus: gestures beside pinch and pan | E30 **kept** |

## The RAW slices

| ID | Title | After | Allowed paths | Model and reason | Was |
|---|---|---|---|---|---|
| R01 | LibRaw as a WebAssembly module, measured on a phone | T00; first in the queue | `scripts/libraw-wasm/**`, `scripts/raw-samples.sh`, `src/raw/decoder/**`, `LICENSES/**`, `REUSE.toml`, the CI workflow of the sample check | opus: toolchain, licence duty and memory in C | new |
| R02 | From the mosaic to the proxy | T30 | `src/logic/raw/binning.ts`, `proxy.ts`, `cameras.ts`, `tests/fixtures/raw/**` | sonnet: array arithmetic with exact fixtures | new |
| R03 | Temperature, tint and the camera matrix | T30 | `src/logic/raw/temperature.ts`, `cameras.ts` | opus: colour science with sign and scale traps | new |
| R04 | The RAW head in the reference renderer, noise reduction | R02, R03 | `src/logic/edit/adjustments/white-balance-raw.ts`, `highlight-recon.ts`, `profile.ts`, `noise-reduction.ts`, the per-kind parts of `exposure.ts` and `tone-regions.ts`, `reference.ts` | opus: the order of scene and display stages | new |
| R05 | A linear source in the WebGL renderer | R04 | `src/edit/gl-program.ts`, `renderer.ts`, `tile-renderer.ts` | opus: texture formats and failure paths per device | new |
| R06 | The develop service and the proxy cache | R01, R02 | `src/raw/develop-service.ts`, `proxy-cache.ts`, the per-user setting of the cache size | opus: concurrency, cancellation, storage failure | new |
| R07 | RAW in Edit | R05, R06 | `src/edit/**` (the wait, the chip, the RAW rows), `use-edit-session.ts` | opus: joins every seam and owns the states between them | new |
| R08 | Auto and Auto white balance for a RAW | R04 | `src/logic/edit/auto.ts`, `stats.ts` | sonnet: maps an existing result | new |
| R09 | The approximate preview | R06, R07 | `src/logic/raw/approximate.ts`, `src/edit/tile-renderer.ts`, `EditedThumb.vue`, the loupe's picture source | opus: decides what "close enough" is and says where it is not | new |
| R10 | Lens corrections from the RAF; switches RAW develop on for users | R04, R05, R07 | `src/logic/raw/raf-lens.ts`, `src/logic/edit/geometry.ts`, the scene head | opus: undocumented data, proven by alignment with the camera's JPEG | new |
| R11 | Export of a RAW up to 2560 px | R07 | `src/logic/edit/export-size.ts`, `src/edit/ExportDialog.vue`, `export-render.ts` | sonnet: adds a source and two sentences | new |
| R12 | *later:* full-size export on a computer | R11 | `scripts/libraw-wasm/**`, `src/raw/**`, `src/edit/export-render.ts` | opus: memory and tiling | new |
| R13 | *later:* Camera look fitted from the user's pairs | R07, R17 | `src/logic/raw/look-fit.ts`, the profile adjustment, a per-user setting | fable or opus: a fit with a quality judgement | new |
| R14 | *later:* a lossy proxy kept on the server | R06 | an ADR first; then `lib/**` and `src/raw/**` as the ADR says | opus: a new storage and endpoint | new |
| R15 | *later:* quality: highlight colour, noise reduction that keeps more detail, full resolution when zoomed | R07 | `src/logic/edit/adjustments/**`, `src/raw/**` | opus, one pull request each | new |
| R16 | *later:* more cameras | R07 | `src/logic/raw/cameras.ts`, `binning.ts`, `tests/fixtures/raw/**` | sonnet: one fixture and one line per model | new |
| R17 | Fit the RAW look: fixtures of developed RAFs, the head's constants, the Standard profile | R04, the owner's exports | `scripts/edit-fit/**`, `tests/fixtures/edit/**`, the constants in `src/logic/edit/adjustments/**` | fable or opus: a fit with a judgement about what "close" means | new (the RAW half of E20 and E21) |
| R18 | RAW documentation and release notes; EDIT-010 to EDIT-012 set to implemented | R07 to R11, R17 | `docs/**` | sonnet: the facts are in the specs by then | new (the RAW half of E22) |

## Order

```text
T00 ─┬─ R01                                    (device measurement, first in the queue)
     └─ T01 ─┬─ T02 ─ T03 ─┬─ T04 ──────────────┐
             ├─ T05 ─┬─ T06 ─ T08 ─ T09 ────────┼─ T13 ─┬─ T14, T15, T16, T19, T30
             │       ├─ T07                     │       └─ T25 ─ T26 ─ T27
             │       └─ T10                     │
             ├─ T11 ────────────────────────────┤
             ├─ T12 ────────────────────────────┘
             └─ T24 (also after T02)
     T03 ─ T17 ─┐
     T09 ───────┴─ T18 ─ T23
     T28, T29 after T00;  T20 after T08;  T21 after T10, T20;  T22 last of the T tasks

after T30 (T01 to T30 merged):
R02 ─┬─ R06 (with R01) ──────────┐
R03 ─┴─ R04 ─┬─ R05 ─────────────┴─ R07 ─┬─ R09, R11
             └─ R08, R17                 └─ R10 (switches RAW develop on)
R18 last
```

- **R01 first of the photo-editing tasks.** It builds the decoder and measures one develop on the
  owner's phone and tablet. It touches no path of a T task, so it runs beside T01. If it fails the
  limits of [the risks](raw-develop.md#risks), the owner decides before any other R slice starts;
  the T tasks go on unchanged, because the JPEG edit depends on no R task.
- **Then the shared tasks,** T01 to T30. With them the JPEG edit is complete as the edit concept
  planned it, and every seam a RAW needs (input kind, edit source, per-kind neutral values) is in
  place and tested with the rendered kind.
- **Then the RAW slices,** R02 to R11, R17 and R18. RAW develop is switched on for users when R10
  (lens corrections) is merged.
- **Later slices** (R12 to R16) are queued one by one when the owner asks for them.

## What T00 writes

T00 is the sign-off pull request of both concepts (done on 2026-12-21). It changes only documents:

| Document | Change |
|---|---|
| `docs/dev/01-requirements.md` §1.10, §1.11, new §1.12 | §1.10 no longer excludes developing RAW data, lens corrections from the camera's own data and profiles; local edits stay excluded. §1.11 drops them from its out-of-scope line and points to §1.12, which holds the RAW develop scope |
| `docs/dev/04-glossary.md` | Develop, Proxy, Profile, As Shot, Approximate preview |
| ADR 0126 | set to accepted; ADR 0124's header names it |
| `docs/dev/specs/edit/EDIT-001` | the settings table per input kind; white balance properties per kind; the RAW defaults; `honeycomb:Profile` and the as-shot note |
| `EDIT-002` | the pipeline as head and tail; the RAW head's stages |
| `EDIT-003` | Auto's input and white balance result for a RAW (EDIT-003.9) |
| `EDIT-004` | .18 (the note "The preview is rendered from the JPEG…") is removed: a RAW picture is developed and shows the *RAW* chip instead |
| `EDIT-006` | what travels between input kinds |
| `EDIT-007` | the source of a thumbnail: proxy or approximate preview |
| `EDIT-008` | the sizes and the source of a RAW export |
| new `EDIT-010`, `EDIT-011`, `EDIT-012` | from the concept's spec draft, status accepted ([the specs](raw-develop.md#specs)) |
| `docs/dev/06-xmp-interop.md` | the properties a RAW edit writes |
| `docs/dev/specs/README.md`, `docs/dev/doc-duty.map` | the index and the new paths |
| this file, `raw-develop.md`, `minimal-edit.md` | the status lines, and the owner's order of the queue |
| `TODO.md` | the items "Photo editing E1" to "E30" are replaced by one item per task of this list, with its ID, prerequisites, criteria and model |

## Old steps to new tasks

| Old | New | What happened |
|---|---|---|
| E0 | T00 | changed: runs again for the one design |
| E1 | T01 | changed |
| E2 | T03 | changed |
| E3 | T04 | kept |
| E4 | T02 | kept |
| E5 | T05 | changed |
| E6 | T06 | kept |
| E7 | T07 | kept |
| E8 | T08 | kept |
| E9 | T09 | changed |
| E10 | T10 | kept |
| E11 | T11 | changed |
| E12 | T12 | changed |
| E13 | T13 | changed |
| E14 | T14 | kept |
| E15 | T15 | changed |
| E16 | T16 | changed |
| E17 | T17 | changed |
| E18 | T18 | changed |
| E19 | T19 | changed |
| E20 | T20 | changed; its RAW half is R17 |
| E21 | T21 | kept; its RAW half is R17 |
| E22 | T22 | kept; its RAW half is R18 |
| E23 | T23 | kept |
| E24 | T24 | changed |
| E25 | T25 | changed |
| E26 | T26 | kept |
| E27 | T27 | kept |
| E28 | T28 | kept |
| E29 | T29 | kept |
| E30 | T30 | kept |

Of E1 to E30: 15 kept, 15 changed, none merged, none dropped. New: R01 to R11, R17 and R18 for the
first version, R12 to R16 later.

## Interfaces the changed tasks share

The seams of the edit concept's [architecture](minimal-edit.md#the-seams), with the input kind. T01
owns them; every other task reads them.

```ts
/** What a picture is edited from: its rendered file, or the sensor data of its RAW. */
export type InputKind = 'rendered' | 'raw'

export interface ParamSpec {
  // … as in the edit concept, and:
  /** The kinds this parameter exists for; absent means both. */
  readonly inputs?: readonly InputKind[]
  /** The neutral value where it differs per kind (Sharpening: 0 rendered, 40 raw; Temp: as shot). */
  readonly neutralFor?: (kind: InputKind, source: SourceFacts) => number
}

export interface Adjustment {
  // … as in the edit concept, and:
  readonly inputs: readonly InputKind[]
  /** 'scene' stages run in the RAW head, before the profile's curve. */
  readonly domain: 'scene' | 'linear' | 'gamma'
}

/** What the model needs to know about a picture's source; no pixels. */
export interface SourceFacts { readonly kind: InputKind; readonly asShot?: WhiteBalance }

export function neutral(source: SourceFacts): EditSettings
export function readEdit(props: ReadonlyMap<string, string>, size: Size, source: SourceFacts): EditRead
export function writeEdit(settings: EditSettings, size: Size, source: SourceFacts): ReadonlyMap<string, string | null>
```

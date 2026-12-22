<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# LibRaw as a WebAssembly module

honeycomb decodes RAW files in the browser with [LibRaw](https://www.libraw.org) (ADR 0126). This
folder builds the module that `src/raw/decoder/` holds. The app's own build needs no Emscripten: the
built files are committed with their checksum.

| File | What it is |
|---|---|
| `wrapper.cpp` | The C interface: open a file, hand out its metadata and its unpacked mosaic |
| `source.sh` | The pins: the compiler image by digest, the LibRaw tag and its commit |
| `build.sh`, `compile.sh` | The build, outside and inside the container |
| `check.sh`, `browser-check.ts` | The sample check in the pinned Playwright container |
| `reference.sh` | Compares the recorded mosaic checksums with LibRaw's own `unprocessed_raw` |

## Rebuild

Needs Docker, git and the network for the first run (compiler image, LibRaw source).

```sh
scripts/libraw-wasm/build.sh --check   # a fresh build has the committed checksum
scripts/libraw-wasm/build.sh           # writes src/raw/decoder/libraw.{wasm,mjs,sha256}
```

The container has no network, and the source is checked against its commit, so the same pins give the
same bytes. To use a changed or newer LibRaw, set `LIBRAW_REPOSITORY`, `LIBRAW_TAG` and
`LIBRAW_COMMIT` in `source.sh`, rebuild, then rebuild the app (`npm run build`).

## Sample check

```sh
samples=$(scripts/raw-samples.sh)              # four public X-T5 files, 180 MB, CC0 1.0
scripts/libraw-wasm/check.sh "$samples"        # Vitest, then Chromium, WebKit and Firefox
scripts/libraw-wasm/reference.sh "$samples"    # the recorded checksums are LibRaw's own
```

The samples live in `~/.cache/honeycomb/raw-samples` (or `HONEYCOMB_RAW_SAMPLES`), never in the
repository. Without them `tests/js/raw/sample-check.test.ts` is skipped and says so;
`HONEYCOMB_RAW_SAMPLES_REQUIRED=1`, which `check.sh` sets, makes it fail instead. The workflow
`raw-samples.yml` runs all of this when the module, the wrapper or a sample changes.

## What the wrapper does

- **It exports no picture processing.** Demosaic, colour conversion and the file writers are not
  compiled in; LibRaw's own placeholder files stand in for them.
- **It keeps the peak low.** LibRaw reads the file piece by piece from the caller's `Uint8Array`, so
  the file is never copied into the module. The mosaic is handed out as a view of the module's
  memory, valid until the next `open` or `close`. Copy it before sending it to another thread.
- **WebAssembly memory never shrinks.** `close` frees it for the next file; only ending the worker
  gives it back to the browser. The module takes 512 MB at most.
- **It corrects two things LibRaw shifts.** LibRaw moves the crop and the visible area to the next
  repeat of the colour pattern. The wrapper reports the camera's own crop, and counts the black
  levels from the file's own margins, so each level belongs to the right colour.
- **It checks the crop.** A crop without an origin, or one that leaves the mosaic, is replaced by the
  visible area.
- **An aspect ratio set in the camera is not applied to the crop;** no public sample has one.

| Sample (X-T5) | File | Module | Peak | Decode in Chromium, WebKit, Firefox |
|---|---|---|---|---|
| uncompressed | 85.7 MB | 84.3 MB | 170.0 MB | 0.2 s, 0.2 s, 0.2 s |
| lossless compressed | 43.1 MB | 84.4 MB | 127.5 MB | 2.8 s, 2.2 s, 2.5 s |
| lossy compressed | 28.0 MB | 84.5 MB | 112.6 MB | 2.7 s, 2.3 s, 2.5 s |
| crop mode | 25.7 MB | 66.3 MB | 92.0 MB | 1.4 s, 1.4 s, 1.4 s |

Measured on 2026-12-22 on a desktop computer, the three browsers side by side in the container. The
peak is the file plus the module's memory, without the browser itself.

## Licence

| Part | Licence |
|---|---|
| LibRaw 0.22.3 | LGPL-2.1-only (its other choice is CDDL-1.0); it grants version 2.1 without "or later" |
| The wrapper, `module.ts` | AGPL-3.0-or-later |
| Emscripten's loader and runtime, musl | MIT |
| LLVM's C++ and compiler libraries | Apache-2.0 with the LLVM exception |

The LGPL asks that a user can get the library's source, change it and use the changed version:

- **Source:** LibRaw is unchanged; `source.sh` names the repository, the tag and the commit.
- **Replace it:** the module is a file of its own, and the scripts here rebuild it from any LibRaw.
- **Notice:** `REUSE.toml` names the authors and licences, `LICENSES/` holds the texts.

`scripts/package.sh` packs no `LICENSES/` folder. The module is in no app package yet; the change
that first ships it adds this notice and the licence texts to the package.

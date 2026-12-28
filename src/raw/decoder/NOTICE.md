<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Notice for honeycomb's RAW decoder

honeycomb decodes RAW files in the browser with a WebAssembly module, `libraw.wasm`, and its loader,
`libraw.mjs`. The module is LibRaw, compiled with Emscripten, behind a small wrapper by the honeycomb
contributors. It uses the LibRaw library, which is covered by the GNU Lesser General Public License.

| Part | Copyright | Licence | Text |
|---|---|---|---|
| LibRaw 0.22.3 | 2008-2025 LibRaw LLC (<info@libraw.org>); 1997-2018 Dave Coffin; 2016-2019 Alexey Danilchenko; 2005 Adobe Systems Incorporated | LGPL-2.1-only | `LGPL-2.1-only.txt` |
| Emscripten's loader and runtime | 2010-2014 Emscripten authors | MIT | `MIT.txt` |
| musl, the C library | 2005-2020 Rich Felker, et al. | MIT | `MIT.txt` |
| LLVM's C++ and compiler libraries | LLVM Project contributors | Apache-2.0 WITH LLVM-exception | `Apache-2.0.txt`, `LLVM-exception.txt` |
| The wrapper | 2026 honeycomb contributors | AGPL-3.0-or-later | `LICENSE` of honeycomb |

The texts lie beside this file in the app package (`licenses/`) and in `LICENSES/` of the source.

## Source

- **LibRaw, unchanged:** <https://github.com/LibRaw/LibRaw>, tag `0.22.3`, commit
  `cf02d66eb5c19d4e46df7aee0582e47a4918509a`.
- **The wrapper and the build:** `scripts/libraw-wasm/` in honeycomb's source,
  <https://github.com/polandy/honeycomb>.

## Use another LibRaw

You may change LibRaw and use honeycomb with your version. The module is a file of its own:

1. Get honeycomb's source and name your LibRaw (repository, tag, commit) in
   `scripts/libraw-wasm/source.sh`.
2. Run `scripts/libraw-wasm/build.sh`, which writes the module to `src/raw/decoder/`.
3. Run `npm ci` and `npm run build`, and put the new `js/` in place of the app's.

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The app's decoder worker with a clock and the module inlined.
import wasm from '../../src/raw/decoder/libraw.wasm?url&inline'
import { createRawDecoder } from '../../src/raw/decoder/module.ts'
import { serveDecoder } from '../../src/raw/decoder/worker.ts'
import { measureDecoder } from './measured-decoder.ts'

// Decoded by hand: the page's policy allows no fetch, not even of a data URL.
const bytes = Uint8Array.from(atob(wasm.slice(wasm.indexOf(',') + 1)), (character) => character.charCodeAt(0))

serveDecoder(self, async () => measureDecoder(createRawDecoder(await WebAssembly.compile(bytes)), () => performance.now(), (measurement) => self.postMessage(measurement)))

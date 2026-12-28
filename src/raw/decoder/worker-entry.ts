// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createRawDecoder } from './module.ts'
import { serveDecoder } from './worker.ts'

const loadModule = async () => WebAssembly.compile(await (await fetch(new URL('./libraw.wasm', import.meta.url))).arrayBuffer())
serveDecoder(self, async () => createRawDecoder(await loadModule()))

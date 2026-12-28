// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from 'node:fs'

/** Compiles the committed module, the build product the app ships. */
export function compileLibRaw(): Promise<WebAssembly.Module> {
	// eslint-disable-next-line tests/no-source-read -- a binary build product that is executed, not source text
	return WebAssembly.compile(readFileSync(new URL('../../../src/raw/decoder/libraw.wasm', import.meta.url)))
}

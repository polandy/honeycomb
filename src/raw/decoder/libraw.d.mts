// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The types of the generated loader; the functions are the exports of scripts/libraw-wasm/wrapper.cpp.

/** One instance of the module; the HEAP views are replaced whenever its memory grows. */
export interface LibRawModule {
	source: Uint8Array | null
	readonly HEAPU16: Uint16Array
	readonly HEAPF64: Float64Array
	UTF8ToString(pointer: number): string
	_raw_open(length: number): number
	_raw_close(): void
	_raw_metadata(): number
	_raw_make(): number
	_raw_model(): number
	_raw_mosaic(): number
}

export interface LibRawOptions {
	instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance) => void): object
}

export default function createLibRaw(options: LibRawOptions): Promise<LibRawModule>

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RawDecoder } from '../../src/raw/decoder/module.ts'

/** What one develop cost, sent beside the worker's own answers. */
export interface Measurement {
	readonly kind: 'measured'
	readonly decodeMs: number
	readonly copyMs: number
	readonly moduleBytes: number
}

/** The decoder with a clock: serveDecoder copies the mosaic between `open` and `close`. */
export function measureDecoder(decoder: RawDecoder, now: () => number, report: (measurement: Measurement) => void): RawDecoder {
	let opened: { readonly at: number, readonly decodeMs: number, readonly moduleBytes: number } | null = null
	return {
		async open(file) {
			opened = null
			const began = now()
			const picture = await decoder.open(file)
			const at = now()
			opened = { at, decodeMs: at - began, moduleBytes: picture.mosaic.buffer.byteLength }
			return picture
		},
		close() {
			if (opened !== null) {
				report({ kind: 'measured', decodeMs: opened.decodeMs, copyMs: now() - opened.at, moduleBytes: opened.moduleBytes })
				opened = null
			}
			decoder.close()
		},
	}
}

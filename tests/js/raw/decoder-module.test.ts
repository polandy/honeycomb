// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DngOptions } from './dng-builder.ts'

import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import createLibRaw from '../../../src/raw/decoder/libraw.mjs'
import { createRawDecoder, DecodeError } from '../../../src/raw/decoder/module.ts'
import { buildDng, LINEAR_RAW } from './dng-builder.ts'
import { compileLibRaw } from './libraw-module.ts'

const WIDTH = 64
const HEIGHT = 48
const DNG: DngOptions = {
	width: WIDTH,
	height: HEIGHT,
	values: Uint16Array.from({ length: WIDTH * HEIGHT }, (_, index) => index),
	activeArea: [3, 5, 47, 63],
}

// The active area from its next whole pattern on, as LibRaw aligns it.
const VISIBLE = { left: 6, top: 4, width: 57, height: 43 }

let compiled: WebAssembly.Module

beforeAll(async () => {
	compiled = await compileLibRaw()
})

describe('createRawDecoder', () => {
	it('hands out the metadata and the untouched sensor values of a mosaic', async () => {
		const { metadata, mosaic } = await createRawDecoder(compiled).open(buildDng(DNG))

		expect([...mosaic]).toEqual([...DNG.values])
		expect(metadata).toMatchObject({ make: 'Honeycomb', model: 'Testcam', width: WIDTH, height: HEIGHT, whiteLevel: 4000 })
	})

	it('counts colours and black levels from the first sensor pixel when the active area starts at an odd one', async () => {
		const { metadata } = await createRawDecoder(compiled).open(buildDng(DNG))

		// The DNG states red 100, green 101, green 102, blue 103 from row 3, column 5.
		expect(metadata.pattern).toEqual({ size: 2, colors: [2, 3, 1, 0], blackLevels: [103, 102, 101, 100] })
	})

	it('states neither exposure bias, dynamic range nor presets for a camera that writes none', async () => {
		const { metadata } = await createRawDecoder(compiled).open(buildDng(DNG))

		expect(metadata).toMatchObject({ exposureBias: null, dynamicRange: null, presets: [] })
	})

	it('hands out the crop the file states, inside the visible area', async () => {
		const { metadata } = await createRawDecoder(compiled).open(buildDng({ ...DNG, cropOrigin: [4, 2], cropSize: [40, 30] }))

		// Both start at the active area's odd corner in the file; LibRaw moves only its visible area.
		expect(metadata.crop).toEqual({ left: 9, top: 5, width: 40, height: 30 })
		expect(metadata.visible).toEqual(VISIBLE)
	})

	// LibRaw checks the crop of a DNG, but takes the one in a Sony RAW as it stands.
	it.each([
		['no crop', {}],
		['a crop size without an origin', { cropSize: [40, 30] }],
		['a crop past the right edge', { cropOrigin: [30, 2], cropSize: [40, 30] }],
		['a crop past the bottom edge', { cropOrigin: [4, 20], cropSize: [40, 30] }],
	] as const)('takes the visible area as the crop of a file with %s', async (_name, crop) => {
		const { metadata } = await createRawDecoder(compiled).open(buildDng({ ...DNG, make: 'SONY', dngVersion: false, ...crop }))

		expect(metadata.crop).toEqual(VISIBLE)
	})

	it.each([
		['a file of another kind', new TextEncoder().encode('This is a text file, not a photo. '.repeat(500)), 'not-raw'],
		['an empty file', new Uint8Array(), 'damaged'],
		['a RAF cut after its header', readFileSync(new URL('../../fixtures/raw-headers/fujifilm-x-t5.raf', import.meta.url)), 'damaged'],
		['a mosaic cut short', buildDng(DNG).subarray(0, 4000), 'damaged'],
		['a RAW without a mosaic', buildDng({ ...DNG, values: new Uint16Array(WIDTH * HEIGHT * 3), photometric: LINEAR_RAW, samplesPerPixel: 3 }), 'unsupported-camera'],
		['a sensor with four colours', buildDng({ ...DNG, planeColors: [3, 4, 5, 1], cfaPattern: [3, 4, 5, 1] }), 'unsupported-camera'],
		['a mosaic beyond the memory limit', buildDng({ ...DNG, width: 20000, height: 16000, activeArea: [0, 0, 16000, 20000] }), 'out-of-memory'],
	] as const)('refuses %s with a typed error and decodes the next file', async (_name, file, code) => {
		const decoder = createRawDecoder(compiled)

		await expect(decoder.open(file)).rejects.toEqual(new DecodeError(code))

		const { mosaic } = await decoder.open(buildDng(DNG))
		expect([...mosaic]).toEqual([...DNG.values])
	})

	// LibRaw keeps no colour names of a DNG, so the rule counts the colours only.
	it('decodes a sensor with three colours, whichever the file names', async () => {
		const { mosaic } = await createRawDecoder(compiled).open(buildDng({ ...DNG, planeColors: [3, 4, 5], cfaPattern: [3, 4, 4, 5] }))

		expect([...mosaic]).toEqual([...DNG.values])
	})

	it('reports a crash of the module as a damaged file and takes a new instance for the next one', async () => {
		const crash = new WebAssembly.RuntimeError('unreachable')
		const throwCrash = () => {
			throw crash
		}
		let instances = 0
		const decoder = createRawDecoder(compiled, async (options) => {
			const libraw = await createLibRaw(options)
			instances++
			return instances > 1 ? libraw : Object.assign(libraw, { _raw_open: throwCrash })
		})

		const error = await decoder.open(buildDng(DNG)).catch((reason: unknown) => reason)
		expect(error).toEqual(new DecodeError('damaged'))
		expect(error).toHaveProperty('cause', crash)

		const { mosaic } = await decoder.open(buildDng(DNG))
		expect([...mosaic]).toEqual([...DNG.values])
		expect(instances).toBe(2)
	})

	it('reports an instance that cannot start as out of memory and tries again for the next file', async () => {
		const refused = new RangeError('could not allocate memory')
		const load = vi.fn(createLibRaw).mockRejectedValueOnce(refused)
		const decoder = createRawDecoder(compiled, load)

		const error = await decoder.open(buildDng(DNG)).catch((reason: unknown) => reason)
		expect(error).toEqual(new DecodeError('out-of-memory'))
		expect(error).toHaveProperty('cause', refused)

		const { mosaic } = await decoder.open(buildDng(DNG))
		expect([...mosaic]).toEqual([...DNG.values])
	})

	it('reuses the memory of the open picture for the next file', async () => {
		const decoder = createRawDecoder(compiled)
		const big = buildDng({ ...DNG, width: 2000, height: 1500, values: new Uint16Array(2000 * 1500), activeArea: [0, 0, 1500, 2000] })

		const first = (await decoder.open(big)).mosaic.buffer.byteLength
		const second = (await decoder.open(big)).mosaic.buffer.byteLength

		expect(second).toBe(first)
	})

	it('frees the open picture on close, not before', async () => {
		const free = vi.fn()
		const decoder = createRawDecoder(compiled, async (options) => Object.assign(await createLibRaw(options), { _raw_close: free }))

		await decoder.open(buildDng(DNG))
		expect(free).not.toHaveBeenCalled()

		decoder.close()
		expect(free).toHaveBeenCalledTimes(1)
	})

	it('closes before anything was opened', () => {
		expect(() => createRawDecoder(compiled).close()).not.toThrow()
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DngOptions } from './dng-builder.ts'

import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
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

	it.each([
		['a file of another kind', new TextEncoder().encode('This is a text file, not a photo. '.repeat(500)), 'not-raw'],
		['an empty file', new Uint8Array(), 'damaged'],
		['a RAF cut after its header', readFileSync(new URL('../../fixtures/raw-headers/fujifilm-x-t5.raf', import.meta.url)), 'damaged'],
		['a mosaic cut short', buildDng(DNG).subarray(0, 4000), 'damaged'],
		['a RAW without a mosaic', buildDng({ ...DNG, values: new Uint16Array(WIDTH * HEIGHT * 3), photometric: LINEAR_RAW, samplesPerPixel: 3 }), 'unsupported-camera'],
		['a mosaic beyond the memory limit', buildDng({ ...DNG, width: 20000, height: 16000, activeArea: [0, 0, 16000, 20000] }), 'out-of-memory'],
	] as const)('refuses %s with a typed error and decodes the next file', async (_name, file, code) => {
		const decoder = createRawDecoder(compiled)

		await expect(decoder.open(file)).rejects.toEqual(new DecodeError(code))

		const { mosaic } = await decoder.open(buildDng(DNG))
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

	it('reuses the freed memory after close', async () => {
		const decoder = createRawDecoder(compiled)
		const big = buildDng({ ...DNG, width: 2000, height: 1500, values: new Uint16Array(2000 * 1500), activeArea: [0, 0, 1500, 2000] })
		const first = (await decoder.open(big)).mosaic.buffer.byteLength

		decoder.close()
		const second = (await decoder.open(big)).mosaic.buffer.byteLength

		expect(second).toBe(first)
	})

	it('closes before anything was opened', () => {
		expect(() => createRawDecoder(compiled).close()).not.toThrow()
	})
})

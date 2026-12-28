// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { createRawDecoder, DecodeError } from '../../../src/raw/decoder/module.ts'
import { compileLibRaw } from './libraw-module.ts'
import { haveSamples, MISSING_SAMPLES, readSample, SAMPLE_FORMS, samplePath } from './samples.ts'

// A 40 MP decode takes seconds of pure computing, near the default limit on a small CI runner.
const DECODE_LIMIT_MS = 60_000
const MEMORY_SLACK = 8 * 1024 * 1024

const available = haveSamples()
const sha256 = (values: Uint16Array) => createHash('sha256').update(values).digest('hex')

describe.skipIf(!available)(available ? 'the public X-T5 samples' : `the public X-T5 samples (skipped: ${MISSING_SAMPLES})`, () => {
	let compiled: WebAssembly.Module

	beforeAll(async () => {
		compiled = await compileLibRaw()
	})

	it.each(SAMPLE_FORMS)('decodes the %s file to the recorded metadata and LibRaw\'s own mosaic, without a second copy in memory', async (form) => {
		const sample = readSample(form)

		const { metadata, mosaic } = await createRawDecoder(compiled).open(readFileSync(samplePath(sample)))

		expect(metadata).toEqual(sample.metadata)
		expect(sha256(mosaic)).toBe(sample.mosaicSha256)
		// The module's memory never shrinks, so its size is the peak.
		expect(mosaic.buffer.byteLength).toBeLessThan(mosaic.byteLength + MEMORY_SLACK)
	}, DECODE_LIMIT_MS)

	it.each(SAMPLE_FORMS)('refuses the %s file cut in the middle and decodes the next file', async (form) => {
		const next = readSample('uncompressed')
		const file = readFileSync(samplePath(readSample(form)))
		const decoder = createRawDecoder(compiled)

		await expect(decoder.open(file.subarray(0, file.length / 2))).rejects.toEqual(new DecodeError('damaged'))

		const { metadata, mosaic } = await decoder.open(readFileSync(samplePath(next)))
		expect(metadata).toEqual(next.metadata)
		expect(sha256(mosaic)).toBe(next.mosaicSha256)
	}, DECODE_LIMIT_MS)
})

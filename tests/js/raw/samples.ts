// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The public RAW samples of scripts/raw-samples.sh, each with what the decoder has to return for it.
import type { RawMetadata } from '../../../src/raw/decoder/module.ts'

import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

/** A sample as recorded in tests/fixtures/raw-samples/<form>.json. */
export interface Sample {
	readonly file: string
	/** SHA-256 of the mosaic as little-endian 16-bit values, from LibRaw's own tool (scripts/libraw-wasm/reference.sh). */
	readonly mosaicSha256: string
	readonly metadata: RawMetadata
}

export const SAMPLE_FORMS = ['uncompressed', 'lossless', 'lossy', 'crop-mode'] as const

/** The cache scripts/raw-samples.sh fills. */
const CACHE = process.env.HONEYCOMB_RAW_SAMPLES || join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'honeycomb/raw-samples')
const REQUIRED = process.env.HONEYCOMB_RAW_SAMPLES_REQUIRED === '1'
export const MISSING_SAMPLES = `no RAW samples in ${CACHE}: run scripts/raw-samples.sh`

/** Reads the recorded result of one form. */
export function readSample(form: typeof SAMPLE_FORMS[number]): Sample {
	return JSON.parse(readFileSync(new URL(`../../fixtures/raw-samples/${form}.json`, import.meta.url), 'utf8'))
}

/** The path of a sample in the cache. */
export const samplePath = (sample: Sample) => join(CACHE, sample.file)

/** Whether the sample check can run; throws where it must, so a run that needs the samples cannot pass by skipping. */
export function haveSamples(): boolean {
	const complete = SAMPLE_FORMS.every((form) => existsSync(samplePath(readSample(form))))
	if (!complete && REQUIRED) {
		throw new Error(MISSING_SAMPLES)
	}
	return complete
}

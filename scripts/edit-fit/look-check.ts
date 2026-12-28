// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Compares the reference renderer with the stored references; compare.ts and the look test call it (docs/dev/edit-look.md).
import type { PixelGrid } from '../../src/logic/edit/aux.ts'
import type { InputKind } from '../../src/logic/edit/schema.ts'
import type { Fixture, SampleName } from './fixtures.ts'
import type { Rgb8 } from './png.ts'

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compareRenders } from '../../src/logic/edit/colour.ts'
import { renderReference } from '../../src/logic/edit/reference.ts'
import { registry } from '../../src/logic/edit/registry.ts'
import { CLARITY_ID, DEHAZE_ID, HIGHLIGHTS_ID, RAW, SHADOWS_ID, SHARPENING_ID, TEXTURE_ID } from '../../src/logic/edit/schema.ts'
import { fixturesOf, isLook } from './fixtures.ts'
import { CHANNELS, PngError, readPng } from './png.ts'

/** The highest mean and 95th percentile of ΔE00 that pass. */
export interface Limit {
	readonly mean: number
	readonly p95: number
}

/** How close one fixture is. */
export interface LookResult {
	readonly id: string
	readonly mean: number
	readonly p95: number
	readonly limit: Limit
	readonly ok: boolean
}

/** The fixtures that share a limit. */
export type LimitGroup = 'basic' | 'regions' | 'detail' | 'combined'

/** Thrown for files of the comparison that are missing or wrong; the message names the file. */
export class LookError extends Error {}

/** The step-by-step guide every missing file leads to. */
export const RUNBOOK = 'docs/dev/edit-look.md'
/** Where the samples, the references and the limits live. */
export const EDIT_FIXTURES = 'tests/fixtures/edit'
const SAMPLES_NAME = 'samples'
/** The extension of a stored picture. */
export const PNG = '.png'

/** The limits before the first fit (docs/dev/specs/edit/EDIT-002-render-and-look.md). */
export const TARGETS: Readonly<Record<LimitGroup, Limit>> = {
	basic: { mean: 3, p95: 8 },
	regions: { mean: 4, p95: 10 },
	detail: { mean: 5, p95: 12 },
	combined: { mean: 4, p95: 10 },
}
const GROUPS: readonly LimitGroup[] = ['basic', 'regions', 'detail', 'combined']

/** The settings with wider limits; one that is not listed gets the strictest. */
const GROUP_OF: Readonly<Record<string, LimitGroup>> = {
	[HIGHLIGHTS_ID]: 'regions',
	[SHADOWS_ID]: 'regions',
	[TEXTURE_ID]: 'detail',
	[CLARITY_ID]: 'detail',
	[DEHAZE_ID]: 'detail',
	[SHARPENING_ID]: 'detail',
}

/** White in 8 bits. */
export const MAX_VALUE = 255
/** The long edge both sides are compared at, and the blur that hides how each was resampled and sharpened. */
const MEASURED_EDGE = 512
const BLUR_SIGMA = 2
/** Beyond three sigma a Gaussian adds nothing an 8-bit value shows. */
const BLUR_REACH = 3 * BLUR_SIGMA

/** Where the sample pictures of an input kind are; those of a rendered file directly, any other kind below them. */
export function sampleFolder(folder: string, kind: InputKind): string {
	return join(folder, SAMPLES_NAME, kind === RAW ? kind : '')
}

/** Where the references of an input kind are. */
export function referenceFolder(folder: string, kind: InputKind): string {
	return join(folder, 'reference', kind)
}

/** Where the pixels of a sample are, as the import decoded them. */
export function samplePixels(folder: string, kind: InputKind, sample: SampleName): string {
	return join(referenceFolder(folder, kind), SAMPLES_NAME, `${sample}${PNG}`)
}

/** The file of the limits. */
export function toleranceFile(folder: string): string {
	return join(folder, 'tolerance.json')
}

/** A size as a message shows it. */
export function sizeText({ width, height }: { readonly width: number, readonly height: number }): string {
	return `${width} × ${height}`
}

/** The group whose limits hold a fixture. */
export function limitGroupOf(fixture: Fixture): LimitGroup {
	if (isLook(fixture)) {
		return 'combined'
	}
	return Object.keys(fixture.settings.values).map((id) => GROUP_OF[id]).find((group) => group !== undefined) ?? 'basic'
}

/** The 8-bit picture as the renderer reads it. */
export function toGrid({ width, height, data }: Rgb8, kind: InputKind): PixelGrid {
	return { source: { kind }, width, height, data: new Float32Array(data).map((value) => value / MAX_VALUE) }
}

/** A render as the 8-bit picture an export holds. */
export function toRgb8({ width, height, data }: PixelGrid): Rgb8 {
	return { width, height, data: new Uint8Array(data.map((value) => Math.round(value * MAX_VALUE))) }
}

/** For each place of a line, which places of the source it takes and how much of each. */
type Weights = readonly (readonly { readonly index: number, readonly weight: number }[])[]

/** Each place of the shorter line as the mean of the span it covers. */
function shrinking(from: number, to: number): Weights {
	const step = from / to
	return Array.from({ length: to }, (_, place) => {
		const [start, end] = [place * step, Math.min(from, (place + 1) * step)]
		const first = Math.floor(start)
		return Array.from({ length: Math.ceil(end) - first }, (_unused, offset) => {
			const index = first + offset
			return { index, weight: (Math.min(index + 1, end) - Math.max(index, start)) / (end - start) }
		})
	})
}

/** A Gaussian around each place; past the ends the last value repeats. */
function blurring(length: number): Weights {
	const kernel = Array.from({ length: 2 * BLUR_REACH + 1 }, (_, index) => Math.exp(-((index - BLUR_REACH) ** 2) / (2 * BLUR_SIGMA ** 2)))
	const sum = kernel.reduce((total, weight) => total + weight, 0)
	return Array.from({ length }, (_, place) => kernel.map((weight, index) => (
		{ index: Math.min(length - 1, Math.max(0, place + index - BLUR_REACH)), weight: weight / sum }
	)))
}

interface Plane {
	readonly width: number
	readonly height: number
	readonly data: Float64Array
}

/** The rows weighted, with rows and columns swapped, so that a second call does the columns. */
function weightedRows({ width, height, data }: Plane, weights: Weights): Plane {
	const out = new Float64Array(weights.length * height * CHANNELS)
	weights.forEach((sources, place) => {
		for (let row = 0; row < height; row += 1) {
			for (const { index, weight } of sources) {
				for (let channel = 0; channel < CHANNELS; channel += 1) {
					out[(place * height + row) * CHANNELS + channel]! += weight * data[(row * width + index) * CHANNELS + channel]!
				}
			}
		}
	})
	return { width: height, height: weights.length, data: out }
}

/** The size a picture is compared at. */
function measuredSize({ width, height }: Rgb8): { readonly width: number, readonly height: number } {
	const scale = Math.min(1, MEASURED_EDGE / Math.max(width, height))
	const edge = (length: number) => Math.max(1, Math.round(length * scale))
	return { width: edge(width), height: edge(height) }
}

/** A picture as both sides are compared: at most 512 px, blurred by 2 px, in 8 bits. */
export function measured(picture: Rgb8): Rgb8 {
	const { width, height } = measuredSize(picture)
	const passes = [shrinking(picture.width, width), shrinking(picture.height, height), blurring(width), blurring(height)]
	const { data } = passes.reduce(weightedRows, { ...picture, data: new Float64Array(picture.data) })
	return { width, height, data: new Uint8Array(data.map(Math.round)) }
}

/** The picture in a stored PNG; a missing or unreadable one is an error that names it. */
function storedPicture(path: string): Rgb8 {
	if (!existsSync(path)) {
		throw new LookError(`${path} is missing. ${RUNBOOK} says how to make the references.`)
	}
	try {
		return readPng(readFileSync(path))
	} catch (error) {
		if (error instanceof PngError) {
			throw new LookError(`${path} ${error.message}`, { cause: error })
		}
		throw error
	}
}

/** Whether a read value is a limit. */
function isLimit(value: unknown): value is Limit {
	return typeof value === 'object' && value !== null
		&& 'mean' in value && Number.isFinite(value.mean) && 'p95' in value && Number.isFinite(value.p95)
}

/** The content of the limits file, or null where there is none. */
export function readTolerance(folder: string): Record<string, unknown> | null {
	const path = toleranceFile(folder)
	if (!existsSync(path)) {
		return null
	}
	const content: unknown = JSON.parse(readFileSync(path, 'utf8'))
	if (typeof content !== 'object' || content === null) {
		throw new LookError(`${path} holds no limits`)
	}
	return Object.fromEntries(Object.entries(content))
}

/** The limits of an input kind, all four groups. */
function limitsOf(folder: string, kind: InputKind): ReadonlyMap<LimitGroup, Limit> {
	const path = toleranceFile(folder)
	const tolerance = readTolerance(folder)
	if (tolerance === null) {
		throw new LookError(`${path} is missing. ${RUNBOOK} says how to make it.`)
	}
	const groups = new Map(Object.entries(tolerance[kind] ?? {}))
	return new Map(GROUPS.map((group) => {
		const limit: unknown = groups.get(group)
		if (!isLimit(limit)) {
			throw new LookError(`${path} has no mean and p95 for ${kind}, ${group}`)
		}
		return [group, limit]
	}))
}

/** Fails for a file among the references that belongs to no fixture. */
function refuseStrangers(references: string, fixtures: readonly Fixture[]): void {
	const known = new Set([SAMPLES_NAME, ...fixtures.map(({ id }) => `${id}${PNG}`)])
	const stranger = readdirSync(references).find((name) => !known.has(name))
	if (stranger !== undefined) {
		throw new LookError(`${join(references, stranger)} belongs to no fixture`)
	}
}

/** How close every fixture of a kind is to its reference below the folder; never skips one. */
export function checkLook(kind: InputKind, folder: string): readonly LookResult[] {
	const references = referenceFolder(folder, kind)
	if (!existsSync(references)) {
		throw new LookError(`${references} is missing. ${RUNBOOK} says how to make the references.`)
	}
	const fixtures = fixturesOf(registry, kind)
	const limits = limitsOf(folder, kind)
	refuseStrangers(references, fixtures)
	const samples = new Map([...new Set(fixtures.map(({ sample }) => sample))]
		.map((sample) => [sample, storedPicture(samplePixels(folder, kind, sample))]))
	return fixtures.map((fixture) => {
		const { id, sample, settings } = fixture
		const path = join(references, `${id}${PNG}`)
		const reference = storedPicture(path)
		const picture = samples.get(sample)!
		const expected = measuredSize(picture)
		if (sizeText(reference) !== sizeText(expected)) {
			throw new LookError(`${path} is ${sizeText(reference)}, its sample gives ${sizeText(expected)}`)
		}
		const render = measured(toRgb8(renderReference(toGrid(picture, kind), settings)))
		const { mean, p95 } = compareRenders(toGrid(render, kind), toGrid(reference, kind))
		const limit = limits.get(limitGroupOf(fixture))!
		return { id, mean, p95, limit, ok: mean <= limit.mean && p95 <= limit.p95 }
	})
}

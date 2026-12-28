// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { EditSettings } from '../../../../src/logic/edit/schema.ts'
import type { ImageStats } from '../../../../src/logic/edit/stats.ts'

import { describe, expect, it } from 'vitest'
import { auto } from '../../../../src/logic/edit/auto.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'
import { neutral, PARAMS } from '../../../../src/logic/edit/schema.ts'
import { imageStats } from '../../../../src/logic/edit/stats.ts'

type Bins = Readonly<Record<number, number>>

const UNEDITED = neutral({ kind: 'rendered' })
const NO_NEUTRAL = { count: 0, r: 0, g: 0, b: 0 }
const AUTO_IDS = [
	'exposure',
	'contrast',
	'highlights',
	'shadows',
	'whites',
	'blacks',
	'incrementalTemperature',
	'incrementalTint',
	'vibrance',
	'saturation',
]

function statsOf(bins: Bins, rest: Partial<ImageStats> = {}): ImageStats {
	const histogram = Array.from({ length: 256 }, (_, bin) => bins[bin] ?? 0)
	const count = histogram.reduce((sum, bin) => sum + bin, 0)
	return { count, histogram, meanSaturation: 0.5, neutral: NO_NEUTRAL, ...rest }
}

/** A grey picture with the histogram of the bins. */
function greys(bins: Bins): PixelGrid {
	const levels = Object.entries(bins).flatMap(([bin, count]) => new Array<number>(count).fill(Number(bin) / 255))
	const data = Float32Array.from(levels.flatMap((level) => [level, level, level]))
	return { source: { kind: 'rendered' }, width: levels.length, height: 1, data }
}

const moved = (settings: EditSettings) => AUTO_IDS.map((id) => settings.values[id])

const DARK: Bins = { 10: 100, 40: 500, 90: 300, 140: 100 }
const FLAT: Bins = { 105: 100, 115: 200, 120: 400, 130: 200, 140: 100 }
const BRIGHT: Bins = { 60: 10, 120: 290, 150: 300, 200: 200, 250: 200 }

describe('auto', () => {
	// Percentile p is the first bin whose running count reaches p of 1000; after Exposure a value g is g * 2^(ev / 2.2).
	// spec: EDIT-003.6
	it('gives the expected values for a dark histogram', () => {
		// p0.5 = p10 = 10, p25 = p50 = 40, p75 = p90 = 90, p99.5 = 140.
		// Exposure 0.6 * 2.2 * log2(0.46 * 255 / 40) = 2.05, clamped to 2; gain 2^(2 / 2.2) = 1.87786.
		// Highlights: p90 = 0.663 <= 0.78, 0. Shadows: (0.22 - 0.0736) / 0.22 * 50 = 33.
		// Whites: p99.5 capped at 1, (0.97 - 1) / 0.2 = -0.15. Blacks: (0.03 - 0.0736) / (0.14 * 0.9264^4) = -0.42, -40.
		// Contrast: (0.30 - 0.368) / 0.30 * 50 = -11, -10.
		// Temp: -ln(0.20 / 0.25) / 0.8 * 0.6 * 100 = 17. Tint: ln(0.20 / sqrt(0.05)) / 0.375 * 0.6 * 100 = -18.
		// Vibrance: (0.35 - 0.2) / 0.35 * 40 = 17.
		const stats = statsOf(DARK, { meanSaturation: 0.2, neutral: { count: 20, r: 4, g: 4, b: 5 } })

		expect(moved(auto(stats, UNEDITED))).toEqual([2, -10, 0, 33, -15, -40, 17, -18, 17, 0])
	})

	// spec: EDIT-003.6
	it('gives the expected values for a flat histogram', () => {
		// p0.5 = p10 = 105, p25 = 115, p50 = 120, p75 = p90 = 130, p99.5 = 140.
		// Exposure 1.32 * log2(0.46 * 255 / 120) = -0.04, below 0.10, 0.
		// Highlights and Shadows 0. Whites and Blacks far from 0.97 and 0.03, +40 and -40.
		// Contrast: (0.30 - 15 / 255) / 0.30 * 50 = 40, capped at 30. Saturation 0.5 >= 0.35, Vibrance 0.
		expect(moved(auto(statsOf(FLAT), UNEDITED))).toEqual([0, 30, 0, 0, 40, -40, 0, 0, 0, 0])
	})

	// spec: EDIT-003.6
	it('gives the expected values for a bright histogram', () => {
		// p0.5 = 60, p10 = p25 = 120, p50 = 150, p75 = 200, p90 = p99.5 = 250.
		// Exposure 1.32 * log2(0.46 * 255 / 150) = -0.47, on the step -0.45; gain 2^(-0.45 / 2.2) = 0.86781.
		// Highlights: -(0.8508 - 0.78) / 0.22 * 60 = -19. Shadows: p10 = 0.408 >= 0.22, 0.
		// Whites: (0.97 - 0.8508) / (0.2 * 0.8508^3) = 0.97, +40. Blacks: (0.03 - 0.204) far below, -40.
		// Contrast: (0.30 - 0.2723) / 0.30 * 50 = 5.
		// Temp: -ln(0.5 / 0.4) / 0.8 * 60 = -17. Tint: ln(0.45 / sqrt(0.2)) / 0.375 * 60 = 1.
		const stats = statsOf(BRIGHT, { meanSaturation: 0.7, neutral: { count: 500, r: 250, g: 225, b: 200 } })

		expect(moved(auto(stats, UNEDITED))).toEqual([-0.45, 5, -19, 0, 40, -40, -17, 1, 0, 0])
	})

	it('stops Exposure where the brightest half percent would pass 1.5 times white', () => {
		// The median 40 asks for +2; p99.5 = 230 allows log2(1.5 / (230 / 255)^2.2) = 0.91, on the step 0.90.
		expect(auto(statsOf({ 40: 900, 230: 100 }), UNEDITED).values.exposure).toBe(0.9)
	})

	it('leaves an Exposure below 0.10 and moves one of 0.10', () => {
		// 1.32 * log2(117.3 / 123) = -0.09, on the step -0.10; 1.32 * log2(117.3 / 121) = -0.06, on the step -0.05.
		expect(auto(statsOf({ 110: 1, 123: 8, 130: 1 }), UNEDITED).values.exposure).toBe(-0.1)
		expect(auto(statsOf({ 110: 1, 121: 8, 130: 1 }), UNEDITED).values.exposure).toBe(0)
	})

	// spec: EDIT-003.6
	it('never gives a darker picture a lower Exposure', () => {
		const exposures = Array.from({ length: 10 }, (_, step) => {
			const bins = Object.fromEntries(Object.entries(DARK).map(([bin, count]) => [Number(bin) + step * 10, count]))
			return auto(statsOf(bins), UNEDITED).values.exposure ?? Number.NaN
		})

		expect(exposures).toEqual([...exposures].sort((a, b) => b - a))
		expect(exposures[0]).toBeGreaterThan(exposures[9] ?? Number.NaN)
	})

	// spec: EDIT-003.6
	it.each([DARK, FLAT, BRIGHT])('moves Exposure by less than 0.15 on its own settings (%#)', (bins) => {
		const first = auto(statsOf(bins), UNEDITED)
		const second = auto(statsOf(bins), first)

		expect(Math.abs((second.values.exposure ?? Number.NaN) - (first.values.exposure ?? Number.NaN))).toBeLessThan(0.15)
	})

	// Bins 106 and 130 are the outermost within a third of a stop: 2.2 * log2(0.46 * 255 / bin) = 0.32 and -0.33.
	// spec: EDIT-003.6
	it.each([1, 2, 5, 15])('leaves less than 0.15 of Exposure in its rendering of a narrow tone band near the target (%i bins)', (width) => {
		const medians = Array.from({ length: 25 }, (_, index) => 106 + index)
		const left = medians.map((median) => {
			const src = greys({ [median - width]: 10, [median]: 80, [median + width]: 10 })
			const first = auto(imageStats(src), UNEDITED)
			// The hardest case: the flattest picture gets the most Contrast.
			expect(first.values.contrast).toBe(30)
			return Math.abs(auto(imageStats(renderReference(src, first)), UNEDITED).values.exposure ?? Number.NaN)
		})

		expect(Math.max(...left)).toBeLessThan(0.15)
	})

	// spec: EDIT-003.6
	it.each([DARK, FLAT, BRIGHT])('clips less than 0.5 % of the pixels at either end (%#)', (bins) => {
		const src = greys(bins)
		const { data } = renderReference(src, auto(imageStats(src), UNEDITED))
		const share = (isClipped: (value: number) => boolean) => data.filter(isClipped).length / data.length

		expect(share((value) => value <= 0.001)).toBeLessThan(0.005)
		expect(share((value) => value >= 0.999)).toBeLessThan(0.005)
	})

	it.each([DARK, FLAT, BRIGHT])('keeps every value in range and on its step (%#)', (bins) => {
		const stats = statsOf(bins, { meanSaturation: 0, neutral: { count: 500, r: 500, g: 50, b: 20 } })
		const { values } = auto(stats, UNEDITED)

		for (const id of AUTO_IDS) {
			const spec = PARAMS.find((param) => param.id === id)
			const value = values[id] ?? Number.NaN
			expect(value).toBeGreaterThanOrEqual(spec?.min ?? Number.NaN)
			expect(value).toBeLessThanOrEqual(spec?.max ?? Number.NaN)
			expect(value / (spec?.step ?? Number.NaN)).toBeCloseTo(Math.round(value / (spec?.step ?? Number.NaN)), 6)
		}
		expect(values.saturation).toBe(0)
	})

	it('limits Temp and Tint to 25 and Vibrance to 28', () => {
		const stats = statsOf(FLAT, { meanSaturation: 0, neutral: { count: 500, r: 100, g: 10, b: 20 } })
		const { values } = auto(stats, UNEDITED)

		expect([values.incrementalTemperature, values.incrementalTint, values.vibrance]).toEqual([-25, -25, 28])
	})

	// spec: EDIT-003.4
	it.each([
		[19, [0, 0]],
		[20, [17, -18]],
	])('moves Temp and Tint from 2 %% near-neutral pixels on: %i of 1000', (count, expected) => {
		const stats = statsOf(FLAT, { neutral: { count, r: count * 0.2, g: count * 0.2, b: count * 0.25 } })
		const current = { ...UNEDITED, values: { ...UNEDITED.values, incrementalTemperature: 40, incrementalTint: 40 } }
		const { values } = auto(stats, current)

		expect([values.incrementalTemperature, values.incrementalTint]).toEqual(expected)
	})

	// spec: EDIT-003.3
	it('keeps Temp, Tint and Vibrance of a black and white picture', () => {
		const stats = statsOf(DARK, { meanSaturation: 0, neutral: { count: 500, r: 100, g: 100, b: 125 } })
		const current: EditSettings = { ...UNEDITED, grayscale: true, values: { incrementalTemperature: 12, incrementalTint: -7, vibrance: 9 } }
		const result = auto(stats, current)

		expect(result.grayscale).toBe(true)
		expect([result.values.incrementalTemperature, result.values.incrementalTint, result.values.vibrance]).toEqual([12, -7, 9])
		expect(result.values.exposure).toBe(2)
	})

	// spec: EDIT-003.2
	it('replaces only Light and Colour of an edited picture', () => {
		const kept = { texture: 10, clarity: -20, dehaze: 30, vignette: -40, vignetteMidpoint: 60, sharpening: 70 }
		const current: EditSettings = {
			values: { ...UNEDITED.values, ...kept, exposure: -3, contrast: 80, saturation: 50 },
			grayscale: false,
			crop: { cx: 1, cy: -2, w: 100, h: 80, angle: 3.5 },
		}
		const result = auto(statsOf(FLAT), current)

		expect(result).toEqual({
			...current,
			values: { ...current.values, ...auto(statsOf(FLAT), UNEDITED).values, ...kept },
		})
		expect([result.values.exposure, result.values.contrast, result.values.saturation]).toEqual([0, 30, 0])
	})

	// spec: EDIT-003.5
	it('gives the same output for the same input', () => {
		const stats = statsOf(BRIGHT, { neutral: { count: 500, r: 250, g: 225, b: 200 } })

		expect(auto(stats, UNEDITED)).toEqual(auto(stats, UNEDITED))
	})

	it.each<[string, Bins]>([
		['empty', {}],
		['all black', { 0: 100 }],
		['all white', { 255: 100 }],
		['one pixel', { 128: 1 }],
	])('gives the neutral edit for a picture without tonal range: %s', (_name, bins) => {
		const current = { ...UNEDITED, values: { ...UNEDITED.values, exposure: 1, vibrance: 20 } }

		expect(auto(imageStats(greys(bins)), current)).toEqual(UNEDITED)
	})
})

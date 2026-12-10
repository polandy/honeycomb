// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { clippingMasks, histogram, HISTOGRAM_BINS, luminance } from '../../../src/logic/histogram.ts'

/** RGBA pixels of the given grey levels. */
const greys = (...levels: number[]) => Uint8ClampedArray.from(levels.flatMap((level) => [level, level, level, 255]))

describe('luminance', () => {
	// spec: SERIES-010.12
	it('weighs green most, as the eye does', () => {
		expect(luminance(255, 255, 255)).toBe(255)
		expect(luminance(0, 255, 0)).toBe(182)
		expect(luminance(255, 0, 0)).toBe(53)
		expect(luminance(0, 0, 255)).toBe(18)
	})
})

describe('histogram', () => {
	// spec: SERIES-010.12
	it('counts the luminance in 64 bins with the shares of clipped highlights and shadows', () => {
		const result = histogram(greys(0, 7, 8, 128, 249, 250, 255, 255))

		expect(result.bins).toHaveLength(HISTOGRAM_BINS)
		expect(result.bins[0]).toBe(1)
		expect(result.bins[1]).toBe(1)
		expect(result.bins[2]).toBe(1)
		expect(result.bins[32]).toBe(1)
		expect(result.bins[62]).toBe(2)
		expect(result.bins[63]).toBe(2)
		expect(result.max).toBe(2)
		expect(result.highlights).toBe(37.5)
		expect(result.shadows).toBe(25)
	})

	// spec: SERIES-010.12
	it('gives zero shares for no pixels', () => {
		expect(histogram(new Uint8ClampedArray(0))).toEqual({ bins: Array.from({ length: HISTOGRAM_BINS }, () => 0), max: 0, highlights: 0, shadows: 0 })
	})
})

describe('clippingMasks', () => {
	// spec: SERIES-010.12
	it('marks exactly the clipped highlights and shadows', () => {
		const masks = clippingMasks(greys(0, 128, 255))

		expect([...masks.highlights]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255])
		expect([...masks.shadows]).toEqual([0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0])
	})
})

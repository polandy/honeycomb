// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'

import { describe, expect, it } from 'vitest'
import { imageStats } from '../../../../src/logic/edit/stats.ts'

type Pixel = readonly [number, number, number]

/** A one-row picture of the given 8-bit pixels. */
function grid(pixels: readonly Pixel[]): PixelGrid {
	const data = Float32Array.from(pixels.flat(), (value) => value / 255)
	return { source: { kind: 'rendered' }, width: pixels.length, height: 1, data }
}

/** The sRGB value as linear light. */
const linear = (value: number) => ((value / 255 + 0.055) / 1.055) ** 2.4

describe('image statistics', () => {
	it('counts the pixels and bins their gamma luminance', () => {
		// 0.2126 * 255 = 54.2 is bin 54.
		const stats = imageStats(grid([[0, 0, 0], [255, 255, 255], [255, 0, 0], [255, 255, 255]]))

		expect(stats.count).toBe(4)
		expect(stats.histogram).toHaveLength(256)
		expect([stats.histogram[0], stats.histogram[54], stats.histogram[255]]).toEqual([1, 1, 2])
		expect(stats.histogram.reduce((sum, bin) => sum + bin, 0)).toBe(4)
	})

	it('takes the mean saturation, with a near black as grey', () => {
		// (200 - 100) / 200 = 0.5; the brightest channel 5 counts as 0; 6 counts as (6 - 0) / 6 = 1.
		const stats = imageStats(grid([[200, 100, 100], [5, 0, 0], [6, 0, 0], [80, 80, 80]]))

		expect(stats.meanSaturation).toBeCloseTo((0.5 + 0 + 1 + 0) / 4, 6)
	})

	it('sums the near-neutral mid-tones in linear light', () => {
		const stats = imageStats(grid([[128, 120, 115], [100, 100, 100]]))

		expect(stats.neutral.count).toBe(2)
		expect(stats.neutral.r).toBeCloseTo(linear(128) + linear(100), 6)
		expect(stats.neutral.g).toBeCloseTo(linear(120) + linear(100), 6)
		expect(stats.neutral.b).toBeCloseTo(linear(115) + linear(100), 6)
	})

	it.each<[string, Pixel, number]>([
		['saturation just below 0.18', [150, 124, 124], 1],
		['saturation above 0.18', [150, 122, 122], 0],
		['luminance just above 0.2', [52, 52, 52], 1],
		['luminance below 0.2', [50, 50, 50], 0],
		['luminance just below 0.9', [229, 229, 229], 1],
		['luminance above 0.9', [230, 230, 230], 0],
	])('near-neutral: %s', (_name, pixel, count) => {
		expect(imageStats(grid([pixel])).neutral.count).toBe(count)
	})

	it('has nothing to say about an empty grid', () => {
		const stats = imageStats(grid([]))

		expect(stats).toEqual({ count: 0, histogram: new Array(256).fill(0), meanSaturation: 0, neutral: { count: 0, r: 0, g: 0, b: 0 } })
	})
})

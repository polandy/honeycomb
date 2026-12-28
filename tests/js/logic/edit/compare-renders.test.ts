// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { compareRenders } from '../../../../src/logic/edit/colour.ts'

const BLACK: Rgb = [0, 0, 0]
const WHITE: Rgb = [1, 1, 1]
const RED: Rgb = [1, 0, 0]
const GREEN: Rgb = [0, 1, 0]
const BLUE: Rgb = [0, 0, 1]
const EDGE = 10

/** A 10 × 10 grid of one colour whose first `count` pixels have another. */
function gridOf(colour: Rgb, count = 0, other: Rgb = colour): PixelGrid {
	const pixels = Array.from({ length: EDGE * EDGE }, (_, index) => index < count ? other : colour)
	return { source: { kind: 'rendered' }, width: EDGE, height: EDGE, data: Float32Array.from(pixels.flat()) }
}

describe('compareRenders', () => {
	it('is 0 for equal grids', () => {
		expect(compareRenders(gridOf(RED, 30, BLUE), gridOf(RED, 30, BLUE))).toEqual({ mean: 0, p95: 0 })
	})

	it.each([
		['black and white', BLACK, WHITE, 100],
		['red and green', RED, GREEN, 86.61],
		['red and blue', RED, BLUE, 52.88],
		['green and blue', GREEN, BLUE, 83.19],
	] as const)('gives the published difference of %s', (_name, first, second, published) => {
		const { mean, p95 } = compareRenders(gridOf(first), gridOf(second))

		expect(mean).toBeCloseTo(published, 1)
		expect(p95).toBeCloseTo(published, 1)
	})

	it('spreads one changed pixel in 100 over the mean and leaves it out of the 95th percentile', () => {
		const { mean, p95 } = compareRenders(gridOf(BLACK), gridOf(BLACK, 1, WHITE))

		expect(mean).toBeCloseTo(1, 6)
		expect(p95).toBe(0)
	})

	it.each([[5, 0], [6, 100]])('with %i changed pixels in 100 has the 95th percentile %i', (count, expected) => {
		expect(compareRenders(gridOf(BLACK), gridOf(BLACK, count, WHITE)).p95).toBeCloseTo(expected, 6)
	})

	it('refuses grids of different sizes, also with the same number of pixels', () => {
		const flat = { ...gridOf(RED), width: 20, height: 5 }

		expect(() => compareRenders(gridOf(RED), flat)).toThrow('Two renders of different sizes: 10 × 10 and 20 × 5.')
	})

	it('refuses grids without a pixel, which would compare as equal', () => {
		const empty = { ...gridOf(RED), width: 0, height: 0, data: new Float32Array() }

		expect(() => compareRenders(empty, empty)).toThrow('Two renders without a pixel.')
	})
})

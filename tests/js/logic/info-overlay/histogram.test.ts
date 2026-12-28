// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { HISTOGRAM_BINS } from '../../../../src/logic/histogram.ts'
import { rgbHistogram } from '../../../../src/logic/info-overlay/histogram.ts'

/** RGBA pixels, one per colour. */
function picture(...colours: [number, number, number][]): Uint8ClampedArray {
	return new Uint8ClampedArray(colours.flatMap((colour) => [...colour, 255]))
}

/** The bins with `count` pixels at each given index and none elsewhere. */
function bins(filled: Record<number, number> = {}): number[] {
	return Array.from({ length: HISTOGRAM_BINS }, (_, bin) => filled[bin] ?? 0)
}

describe('rgbHistogram', () => {
	// spec: EDIT-009.5
	it('fills only red\'s last bin and the others\' first for a pure red picture', () => {
		expect(rgbHistogram(picture([255, 0, 0], [255, 0, 0]))).toEqual({ r: bins({ 63: 2 }), g: bins({ 0: 2 }), b: bins({ 0: 2 }), peak: 0 })
	})

	// spec: EDIT-009.5
	it('gives zeros and a peak of 0 for an empty picture', () => {
		expect(rgbHistogram(new Uint8ClampedArray(0))).toEqual({ r: bins(), g: bins(), b: bins(), peak: 0 })
	})

	// spec: EDIT-009.5
	it('leaves clipped shadows and highlights out of the peak', () => {
		const result = rgbHistogram(picture([255, 255, 255], [255, 255, 255], [255, 255, 255], [0, 0, 0], [0, 0, 0], [100, 100, 100]))

		expect(result.r).toEqual(bins({ 0: 2, 25: 1, 63: 3 }))
		expect(result.peak).toBe(1)
	})

	// spec: EDIT-009.5
	it('takes the highest inner bin of any of the three channels as the peak', () => {
		const result = rgbHistogram(picture([128, 4, 251], [128, 8, 251], [128, 12, 251]))

		expect(result.r).toEqual(bins({ 32: 3 }))
		expect(result.g).toEqual(bins({ 1: 1, 2: 1, 3: 1 }))
		expect(result.b).toEqual(bins({ 62: 3 }))
		expect(result.peak).toBe(3)
	})

	it.each([
		['green', [0, 100, 0]],
		['blue', [0, 0, 100]],
	] as const)('finds the peak in %s alone', (_, colour) => {
		expect(rgbHistogram(picture([...colour], [...colour])).peak).toBe(2)
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Lab } from '../../../../src/logic/edit/colour.ts'
import type { Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { deltaE00, luminance, perChannel, toLab, toLinear, toSrgb } from '../../../../src/logic/edit/colour.ts'

const grey = (value: number): Rgb => [value, value, value]

function expectClose(actual: readonly number[], expected: readonly number[], digits: number): void {
	expect(actual).toHaveLength(expected.length)
	expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, digits))
}

describe('perChannel', () => {
	it('keeps the channel order', () => {
		expect(perChannel([1, 2, 3], (value) => value * 10)).toEqual([10, 20, 30])
	})
})

describe('the sRGB curve', () => {
	it.each([
		[0, 0],
		[0.04, 0.04 / 12.92],
		[0.5, 0.214041],
		[1, 1],
	])('decodes %f to %f', (encoded, linear) => {
		expectClose(toLinear(grey(encoded)), grey(linear), 6)
	})

	it('decodes each channel on its own', () => {
		expectClose(toLinear([1, 0.5, 0]), [1, 0.214041, 0], 6)
	})

	it('encodes back every 8-bit value', () => {
		for (let level = 0; level <= 255; level += 1) {
			expectClose(toSrgb(toLinear(grey(level / 255))), grey(level / 255), 12)
		}
	})

	it('clips what lies outside black and white', () => {
		expectClose(toSrgb([-0.1, 0, 1.5]), [0, 0, 1], 12)
	})
})

describe('luminance', () => {
	it.each([
		[[1, 0, 0], 0.2126],
		[[0, 1, 0], 0.7152],
		[[0, 0, 1], 0.0722],
		[[0.3, 0.3, 0.3], 0.3],
	] as const)('of linear %j is %f', (rgb, expected) => {
		expect(luminance(rgb)).toBeCloseTo(expected, 12)
	})
})

describe('toLab', () => {
	it.each([
		['black', [0, 0, 0], [0, 0, 0]],
		['white', [1, 1, 1], [100, 0, 0]],
		['mid-grey', [0.18, 0.18, 0.18], [49.4961, 0, 0]],
		['a grey on the straight part', [0.005, 0.005, 0.005], [4.5165, 0, 0]],
		['red', [1, 0, 0], [53.24, 80.09, 67.20]],
		['green', [0, 1, 0], [87.73, -86.18, 83.18]],
		['blue', [0, 0, 1], [32.30, 79.19, -107.86]],
	] as const)('places %s', (_name, linear, lab) => {
		expectClose(toLab(linear), lab, 1)
	})

	it('gives a grey no colour', () => {
		expectClose(toLab(grey(0.4)).slice(1), [0, 0], 10)
	})
})

// Sharma, Wu, Dalal: The CIEDE2000 Color-Difference Formula (2005), table 1.
const PUBLISHED_PAIRS: readonly (readonly [Lab, Lab, number])[] = [
	[[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
	[[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
	[[50, 2.8361, -74.0200], [50, 0, -82.7485], 3.4412],
	[[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0000],
	[[50, -1.1848, -84.8006], [50, 0, -82.7485], 1.0000],
	[[50, -0.9009, -85.5211], [50, 0, -82.7485], 1.0000],
	[[50, 0, 0], [50, -1, 2], 2.3669],
	[[50, -1, 2], [50, 0, 0], 2.3669],
	[[50, 2.4900, -0.0010], [50, -2.4900, 0.0009], 7.1792],
	[[50, 2.4900, -0.0010], [50, -2.4900, 0.0010], 7.1792],
	[[50, 2.4900, -0.0010], [50, -2.4900, 0.0011], 7.2195],
	[[50, 2.4900, -0.0010], [50, -2.4900, 0.0012], 7.2195],
	[[50, -0.0010, 2.4900], [50, 0.0009, -2.4900], 4.8045],
	[[50, -0.0010, 2.4900], [50, 0.0010, -2.4900], 4.8045],
	[[50, -0.0010, 2.4900], [50, 0.0011, -2.4900], 4.7461],
	[[50, 2.5, 0], [50, 0, -2.5], 4.3065],
	[[50, 2.5, 0], [73, 25, -18], 27.1492],
	[[50, 2.5, 0], [61, -5, 29], 22.8977],
	[[50, 2.5, 0], [56, -27, -3], 31.9030],
	[[50, 2.5, 0], [58, 24, 15], 19.4535],
	[[50, 2.5, 0], [50, 3.1736, 0.5854], 1.0000],
	[[50, 2.5, 0], [50, 3.2972, 0], 1.0000],
	[[50, 2.5, 0], [50, 1.8634, 0.5757], 1.0000],
	[[50, 2.5, 0], [50, 3.2592, 0.3350], 1.0000],
	[[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
	[[63.0109, -31.0961, -5.8663], [62.8187, -29.7946, -4.0864], 1.2630],
	[[61.2901, 3.7196, -5.3901], [61.4292, 2.2480, -4.9620], 1.8731],
	[[35.0831, -44.1164, 3.7933], [35.0232, -40.0716, 1.5901], 1.8645],
	[[22.7233, 20.0904, -46.6940], [23.0331, 14.9730, -42.5619], 2.0373],
	[[36.4612, 47.8580, 18.3852], [36.2715, 50.5065, 21.2231], 1.4146],
	[[90.8027, -2.0831, 1.4410], [91.1528, -1.6435, 0.0447], 1.4441],
	[[90.9257, -0.5406, -0.9208], [88.6381, -0.8985, -0.7239], 1.5381],
	[[6.7747, -0.2908, -2.4247], [5.8714, -0.0985, -2.2286], 0.6377],
	[[2.0776, 0.0795, -1.1350], [0.9033, -0.0636, -0.5514], 0.9082],
]

describe('deltaE00', () => {
	it.each(PUBLISHED_PAIRS)('of %j and %j is %f, both ways round', (a, b, expected) => {
		expect(deltaE00(a, b)).toBeCloseTo(expected, 4)
		expect(deltaE00(b, a)).toBeCloseTo(expected, 4)
	})

	it('is 0 for one colour', () => {
		expect(deltaE00([50, 10, -10], [50, 10, -10])).toBe(0)
	})
})

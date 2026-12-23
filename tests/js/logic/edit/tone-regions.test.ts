// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { toneRegions } from '../../../../src/logic/edit/adjustments/tone-regions.ts'
import { toLinear, toSrgb } from '../../../../src/logic/edit/colour.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'

const LEVELS = 256
const AMOUNTS = [-100, -50, 0, 50, 100]
/** Each slider with a column inside its region. */
const SLIDERS = [['highlights', 200], ['shadows', 64]] as const

/** A rendered grey picture whose encoded value depends on the column. */
function picture(width: number, height: number, level: (x: number) => number): PixelGrid {
	const data = Float32Array.from({ length: width * height * 3 }, (_, index) => level(Math.floor(index / 3) % width))
	return { source: { kind: 'rendered' }, width, height, data }
}

const reds = (grid: PixelGrid) => Array.from(grid.data.subarray(0, grid.width * 3)).filter((_, index) => index % 3 === 0)
const render = (src: PixelGrid, values: Record<string, number>) => reds(renderReference(src, { values, grayscale: false, crop: null }))
const flat = (value: number, values: Record<string, number>) => render(picture(1, 1, () => value), values)[0] ?? Number.NaN
const ctx = (blurLarge?: number): PixelContext => ({ x: 0, y: 0, width: 1, height: 1, aux: blurLarge === undefined ? {} : { blurLarge } })

describe('tone regions', () => {
	it('has the Highlights and Shadows sliders, for both input kinds, and reads the large blur', () => {
		expect(toneRegions.params.map((spec) => spec.crs)).toEqual(['Highlights2012', 'Shadows2012'])
		expect(toneRegions.inputs).toEqual(['rendered', 'raw'])
		expect(toneRegions.domain).toBe('linear')
		expect(toneRegions.needs).toEqual(['blurLarge'])
	})

	it('changes nothing at 0 or without a value, bit for bit', () => {
		for (let level = 0; level < LEVELS; level += 1) {
			const value = level / (LEVELS - 1)
			const rgb: Rgb = [value, value / 2, value / 3]

			expect(toneRegions.reference(rgb, { highlights: 0, shadows: 0 }, ctx(value))).toEqual(rgb)
			expect(toneRegions.reference(rgb, {}, ctx(value))).toEqual(rgb)
		}
	})

	it('gains by the slider inside its own region of the mask', () => {
		const black = toneRegions.reference([1e-9, 1e-9, 1e-9], { shadows: 100 }, ctx(0))[0]
		const white = toneRegions.reference([1, 1, 1], { highlights: -100 }, ctx(1))[0]

		expect(black / 1e-9).toBeCloseTo(2 ** 1.6, 6)
		expect(white).toBeCloseTo(2 ** -0.9, 12)
	})

	it('compensates the blurred map for Exposure', () => {
		const dark: Rgb = [0.01, 0.01, 0.01]
		const lifted = (values: Record<string, number>) => toneRegions.reference(dark, values, ctx(0.3))[0]

		expect(lifted({ shadows: 100, exposure: 2 })).toBeLessThan(lifted({ shadows: 100 }))
		expect(lifted({ shadows: 100, exposure: -2 })).toBeGreaterThan(lifted({ shadows: 100 }))
	})

	it('refuses a context without the map it needs', () => {
		expect(() => toneRegions.reference([0, 0, 0], {}, ctx())).toThrow('The stage toneRegions needs the map blurLarge.')
	})

	// spec: EDIT-002.3
	it.each(SLIDERS)('moves a ramp monotonically with %s and stays in range', (id, inside) => {
		const src = picture(LEVELS, 1, (x) => x / (LEVELS - 1))
		const renders = AMOUNTS.map((amount) => render(src, { [id]: amount }))

		for (let index = 0; index < LEVELS; index += 1) {
			const bySlider = renders.map((result) => result[index] ?? Number.NaN)
			expect(bySlider).toEqual([...bySlider].sort((a, b) => a - b))
		}
		for (const result of renders) {
			expect(result).toHaveLength(LEVELS)
			expect(result).toEqual([...result].sort((a, b) => a - b))
			expect(result.every((value) => value >= 0 && value <= 1)).toBe(true)
		}
		expect((renders.at(-1)?.[inside] ?? 0) - (renders[0]?.[inside] ?? 0)).toBeGreaterThan(0.01)
	})

	// spec: EDIT-002.4
	it('lifts a 10 % grey with Shadows +100 and leaves a 90 % grey', () => {
		expect(flat(0.1, { shadows: 100 })).toBeGreaterThan(0.15)
		expect(Math.abs(flat(0.9, { shadows: 100 }) - 0.9)).toBeLessThan(0.009)
	})

	// spec: EDIT-002.4
	it('darkens a 90 % grey with Highlights -100 and leaves a 10 % grey', () => {
		expect(flat(0.9, { highlights: -100 })).toBeLessThan(0.8)
		expect(Math.abs(flat(0.1, { highlights: -100 }) - 0.1)).toBeLessThan(0.001)
	})

	// spec: EDIT-002.4
	it('keeps the contrast of a step edge and halos no wider than the large map', () => {
		const width = 480
		const edge = width / 2
		const [dark, bright] = [0.15, 0.7]
		// Two passes of radius 1/24 of the long edge, plus one cell of the quarter-size map.
		const reach = 2 * width / 24 + 4
		const settings = { shadows: 100 }
		const out = render(picture(width, 8, (x) => x < edge ? dark : bright), settings)
		const [flatDark, flatBright] = [flat(dark, settings), flat(bright, settings)]

		expect((out[edge] ?? 0) - (out[edge - 1] ?? 1)).toBeGreaterThanOrEqual(flatBright - flatDark)
		expect(Math.abs((out[edge - 1] ?? flatDark) - flatDark)).toBeGreaterThan(0.01)
		out.forEach((value, x) => {
			if (Math.abs(x + 0.5 - edge) > reach) {
				expect(value).toBeCloseTo(x < edge ? flatDark : flatBright, 6)
			}
		})
	})

	it('is the formula of the mockup on a mid-tone', () => {
		const rgb = toLinear([0.4, 0.4, 0.4])
		const smooth = (from: number, to: number, value: number) => {
			const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
			return t * t * (3 - 2 * t)
		}
		const mask = 0.35 * rgb[0] ** (1 / 2.2) + 0.65 * 0.5
		const gain = 2 ** (1.6 * 0.5 * (1 - smooth(0, 0.55, mask)) + 0.9 * -0.5 * smooth(0.45, 1, mask))
		const [red] = toneRegions.reference(rgb, { shadows: 50, highlights: -50 }, ctx(0.5))

		expect(toSrgb([red, red, red])[0]).toBeCloseTo(toSrgb([rgb[0] * gain, 0, 0])[0], 12)
	})
})

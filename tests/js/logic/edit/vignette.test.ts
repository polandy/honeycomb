// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { Crop, PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { vignette } from '../../../../src/logic/edit/adjustments/vignette.ts'
import { writeEdit } from '../../../../src/logic/edit/crs.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'

const COLOUR: Rgb = [0.1, 0.7, 0.33]
const LEVEL = 0.5
/** Odd, so that one pixel is the centre. */
const WIDTH = 61
const HEIGHT = 41

const BARE: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const ctx = (x: number, y = 0): PixelContext => ({ ...BARE, frame: { x, y } })
/** The gain in stops at a place in the crop, on the diagonal: 0 at the centre, 1 at a corner. */
const stops = (values: Record<string, number>, place: number) => Math.log2(vignette.reference([1, 1, 1], values, ctx(place, place))[0])

/** The red values of a flat grey picture with the settings, by pixel. */
function render(values: Record<string, number>, crop: Crop | null = null): (x: number, y: number) => number {
	const src: PixelGrid = { source: { kind: 'rendered' }, width: WIDTH, height: HEIGHT, data: new Float32Array(WIDTH * HEIGHT * 3).fill(LEVEL) }
	const { data } = renderReference(src, { values, grayscale: false, crop })
	return (x, y) => data[(y * WIDTH + x) * 3] ?? Number.NaN
}

/** The place on the diagonal where the vignette passes a share of its full strength. */
function placeOf(share: number, values: Record<string, number>): number {
	const places = Array.from({ length: 1001 }, (_, index) => index / 1000)
	const full = stops(values, 1)
	return places.find((place) => stops(values, place) / full >= share) ?? Number.NaN
}

describe('vignette', () => {
	it('has Vignette with Midpoint and Feather in linear light, for both input kinds', () => {
		expect(vignette.params.map((spec) => spec.crs)).toEqual(['PostCropVignetteAmount', 'PostCropVignetteMidpoint', 'PostCropVignetteFeather'])
		expect(vignette.inputs).toEqual(['rendered', 'raw'])
		expect(vignette.domain).toBe('linear')
		expect(vignette.needs).toEqual([])
	})

	it('changes nothing at 0 or without a value, bit for bit, whatever Midpoint and Feather are', () => {
		for (const values of [{}, { vignette: 0 }, { vignette: 0, vignetteMidpoint: 0, vignetteFeather: 100 }]) {
			expect(vignette.reference(COLOUR, values, ctx(1, 1))).toEqual(COLOUR)
		}
	})

	it('darkens a corner by 2.5 stops and brightens it by 1.5', () => {
		const shape = { vignetteMidpoint: 0, vignetteFeather: 0 }

		expect(stops({ vignette: -100, ...shape }, 1)).toBeCloseTo(-2.5, 12)
		expect(stops({ vignette: 100, ...shape }, 1)).toBeCloseTo(1.5, 12)
	})

	it('is the formula of the mockup between the centre and the corner, with 50 for a missing Midpoint and Feather', () => {
		const t = (Math.hypot(0.9, 0.3) / Math.SQRT2 - 0.4 * 0.7) / (0.4 + 0.3 * 0.6 + 0.25 - 0.4 * 0.7)
		const gain = 2 ** (2.5 * -0.5 * t * t * (3 - 2 * t))

		expect(vignette.reference(COLOUR, { vignette: -50, vignetteMidpoint: 40, vignetteFeather: 30 }, ctx(-0.9, 0.3))[1]).toBeCloseTo(0.7 * gain, 12)
		expect(stops({ vignette: -50 }, 0.6)).toBe(stops({ vignette: -50, vignetteMidpoint: 50, vignetteFeather: 50 }, 0.6))
	})

	it('refuses a context without its place in the crop', () => {
		expect(() => vignette.reference(COLOUR, {}, BARE)).toThrow('The stage vignette needs the place in the crop.')
	})

	it('names the properties a reader needs beside it, the same ones a save writes', () => {
		const companions = vignette.companions?.({ vignette: -20 }) ?? new Map()
		const saved = writeEdit({ values: { vignette: -20 }, grayscale: false, crop: null }, { width: 3, height: 2 }, { kind: 'rendered' }, new Set())

		expect([...companions]).toEqual([
			['crs:PostCropVignetteStyle', '1'],
			['crs:PostCropVignetteRoundness', '0'],
			['crs:PostCropVignetteHighlightContrast', '0'],
		])
		for (const [name, value] of companions) {
			expect(saved.get(name)).toBe(value)
		}
		expect(vignette.companions?.({ vignette: 0 }).size).toBe(0)
		expect(vignette.companions?.({}).size).toBe(0)
	})

	// spec: EDIT-002.6
	it.each([-100, 100])('is symmetric in both axes, 0 at the centre and monotone with the radius at %i', (amount) => {
		const at = render({ vignette: amount })
		const [middleX, middleY] = [(WIDTH - 1) / 2, (HEIGHT - 1) / 2]

		for (let y = 0; y < HEIGHT; y += 1) {
			for (let x = 0; x < WIDTH; x += 1) {
				expect(at(x, y)).toBe(at(WIDTH - 1 - x, y))
				expect(at(x, y)).toBe(at(x, HEIGHT - 1 - y))
			}
		}
		for (const shape of [0, 50, 100]) {
			const values = { vignette: amount, vignetteMidpoint: shape, vignetteFeather: shape }
			expect(vignette.reference(COLOUR, values, ctx(0))).toEqual(COLOUR)
			const strengths = Array.from({ length: 101 }, (_, index) => Math.sign(amount) * stops(values, index / 100))
			expect(strengths).toEqual([...strengths].sort((a, b) => a - b))
			expect(strengths.at(-1)).toBeGreaterThan(0.5)
		}
		expect(at(middleX, middleY)).toBeCloseTo(LEVEL, 6)
		expect(Math.sign(amount) * (at(0, 0) - LEVEL)).toBeGreaterThan(0.1)
	})

	// spec: EDIT-002.6
	it('moves the falloff outward with a larger Midpoint', () => {
		const half = [10, 50, 90].map((vignetteMidpoint) => placeOf(0.5, { vignette: -100, vignetteMidpoint, vignetteFeather: 20 }))

		expect(half[1]).toBeGreaterThan((half[0] ?? Number.NaN) + 0.05)
		expect(half[2]).toBeGreaterThan((half[1] ?? Number.NaN) + 0.05)
	})

	// spec: EDIT-002.6
	it('widens the falloff with a larger Feather', () => {
		const widths = [0, 20, 50].map((vignetteFeather) => {
			const values = { vignette: -100, vignetteMidpoint: 30, vignetteFeather }
			return placeOf(0.9, values) - placeOf(0.1, values)
		})

		expect(widths[1]).toBeGreaterThan((widths[0] ?? Number.NaN) + 0.05)
		expect(widths[2]).toBeGreaterThan((widths[1] ?? Number.NaN) + 0.05)
	})

	// spec: EDIT-002.6
	it('follows the crop, not the photo', () => {
		const at = render({ vignette: -100 }, { cx: 10, cy: -5, w: 21, h: 11, angle: 0 })

		expect(at(40, 15)).toBeCloseTo(LEVEL, 6)
		expect(at(30, 20)).toBeLessThan(at(36, 17))
		expect(at(30, 10)).toBeCloseTo(at(50, 20), 6)
		expect(at(30, 20)).toBeLessThan(LEVEL - 0.1)
	})

	it('turns with the crop', () => {
		const at = render({ vignette: -100 }, { cx: 0, cy: 0, w: 30, h: 10, angle: 30 })
		const reach = 14
		const along = (degrees: number) => at(30 + Math.round(reach * Math.cos(degrees * Math.PI / 180)), 20 + Math.round(reach * Math.sin(degrees * Math.PI / 180)))

		// The long side of the frame lies 30 degrees clockwise in the photo, as its corners in the sidecar do.
		expect(along(30)).toBeGreaterThan(along(-30) + 0.1)
	})

	it('takes the whole picture for an empty crop', () => {
		expect(render({ vignette: -100 }, { cx: 0, cy: 0, w: 0, h: 0, angle: 0 })(3, 4)).toBe(render({ vignette: -100 })(3, 4))
	})

	// spec: EDIT-002.3
	it('brightens the edge monotonically with the slider and stays in range', () => {
		const edges = [-100, -50, 0, 50, 100].map((amount) => render({ vignette: amount })(0, 0))

		for (let index = 1; index < edges.length; index += 1) {
			expect(edges[index]).toBeGreaterThan((edges[index - 1] ?? Number.NaN) + 0.02)
		}
		expect(edges.every((value) => value >= 0 && value <= 1)).toBe(true)
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { localContrast } from '../../../../src/logic/edit/adjustments/local-contrast.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'

const AMOUNTS = [-100, -50, 0, 50, 100]
const SLIDERS = ['texture', 'clarity'] as const
const COLOUR: Rgb = [0.1, 0.7, 0.33]
const WIDTH = 480
const HEIGHT = 4
const EDGE = WIDTH / 2

/** A rendered grey picture whose encoded value depends on the column. */
function picture(level: (x: number) => number): PixelGrid {
	const data = Float32Array.from({ length: WIDTH * HEIGHT * 3 }, (_, index) => level(Math.floor(index / 3) % WIDTH))
	return { source: { kind: 'rendered' }, width: WIDTH, height: HEIGHT, data }
}

/** The first row of the render, one value per pixel. */
function render(src: PixelGrid, values: Record<string, number>): number[] {
	const { data } = renderReference(src, { values, grayscale: false, crop: null })
	return Array.from(data.subarray(0, WIDTH * 3)).filter((_, index) => index % 3 === 0)
}

const BARE: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const ctx = (luminance: number, blurSmall: number, blurLarge: number): PixelContext => ({ ...BARE, luminance, aux: { blurSmall, blurLarge } })

describe('local contrast', () => {
	it('has the Texture and Clarity sliders on encoded values, for both input kinds, and reads both blurs', () => {
		expect(localContrast.params.map((spec) => spec.crs)).toEqual(['Texture', 'Clarity2012'])
		expect(localContrast.inputs).toEqual(['rendered', 'raw'])
		expect(localContrast.domain).toBe('gamma')
		expect(localContrast.needs).toEqual(['blurSmall', 'blurLarge'])
	})

	it('changes nothing at 0 or without a value, bit for bit', () => {
		expect(localContrast.reference(COLOUR, { texture: 0, clarity: 0 }, ctx(0.6, 0.2, 0.9))).toEqual(COLOUR)
		expect(localContrast.reference(COLOUR, {}, ctx(0.6, 0.2, 0.9))).toEqual(COLOUR)
	})

	it('adds the formulas of the mockup to every channel', () => {
		const [y, small, large] = [0.6, 0.5, 0.3]
		const texture = 0.5 * 1.4 * (y - small)
		const clarity = -0.25 * 0.9 * (y - large) * (1 - (2 * y - 1) ** 2)
		const out = localContrast.reference(COLOUR, { texture: 50, clarity: -25 }, ctx(y, small, large))

		out.forEach((channel, index) => expect(channel).toBeCloseTo((COLOUR[index] ?? Number.NaN) + texture + clarity, 12))
	})

	it('leaves black and white alone with Clarity, not with Texture', () => {
		for (const y of [0, 1]) {
			expect(localContrast.reference(COLOUR, { clarity: 100 }, ctx(y, 0.5, 0.5))).toEqual(COLOUR)
			expect(localContrast.reference(COLOUR, { texture: 100 }, ctx(y, 0.5, 0.5))).not.toEqual(COLOUR)
		}
	})

	it.each([
		['the luminance', { ...BARE, aux: { blurSmall: 0, blurLarge: 0 } }],
		['the small map', { ...ctx(0, 0, 0), aux: { blurLarge: 0 } }],
		['the large map', { ...ctx(0, 0, 0), aux: { blurSmall: 0 } }],
	])('refuses a context without %s', (_name, incomplete) => {
		expect(() => localContrast.reference(COLOUR, {}, incomplete)).toThrow('The stage localContrast needs the luminance, blurSmall and blurLarge.')
	})

	// spec: EDIT-002.6
	it.each(SLIDERS)('keeps a flat field flat with %s, also after Exposure', (id) => {
		for (const level of [0, 0.3, 1]) {
			for (const exposure of [0, 1]) {
				const [plain = Number.NaN] = render(picture(() => level), { exposure, contrast: 10 })
				for (const amount of [-100, -50, 50, 100]) {
					const values = render(picture(() => level), { exposure, contrast: 10, [id]: amount })
					expect(Math.max(...values.map((value) => Math.abs(value - plain)))).toBeLessThan(1e-6)
				}
			}
		}
	})

	// spec: EDIT-002.3
	it.each(SLIDERS)('raises the contrast across an edge monotonically with %s and stays in range', (id) => {
		const renders = AMOUNTS.map((amount) => render(picture((x) => x < EDGE ? 0.35 : 0.65), { [id]: amount }))
		const steps = renders.map((row) => (row[EDGE] ?? Number.NaN) - (row[EDGE - 1] ?? Number.NaN))

		for (let index = 1; index < steps.length; index += 1) {
			expect(steps[index]).toBeGreaterThan((steps[index - 1] ?? Number.NaN) + 0.02)
		}
		expect(renders.flat().every((value) => value >= 0 && value <= 1)).toBe(true)
	})

	it('reaches farther from an edge with Clarity than with Texture', () => {
		const src = picture((x) => x < EDGE ? 0.35 : 0.65)
		const reach = (id: string) => render(src, { [id]: 100 }).filter((value, x) => Math.abs(value - (x < EDGE ? 0.35 : 0.65)) > 0.005).length

		expect(reach('texture')).toBeGreaterThan(0)
		expect(reach('clarity')).toBeGreaterThan(3 * reach('texture'))
	})
})

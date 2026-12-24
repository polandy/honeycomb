// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { sharpen } from '../../../../src/logic/edit/adjustments/sharpen.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'

const COLOUR: Rgb = [0.1, 0.7, 0.33]
const WIDTH = 16
const EDGE = WIDTH / 2

const BARE: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const ctx = (luminance: number, neighbours: number): PixelContext => ({ ...BARE, luminance, neighbours })

/** The first row of a rendered grey picture whose encoded value depends on the column. */
function render(level: (x: number) => number, values: Record<string, number>): number[] {
	const data = Float32Array.from({ length: WIDTH * 4 * 3 }, (_, index) => level(Math.floor(index / 3) % WIDTH))
	const src: PixelGrid = { source: { kind: 'rendered' }, width: WIDTH, height: 4, data }
	const out = renderReference(src, { values, grayscale: false, crop: null })
	return Array.from(out.data.subarray(0, WIDTH * 3)).filter((_, index) => index % 3 === 0)
}

describe('sharpening', () => {
	it('has the Sharpening slider on encoded values, for both input kinds, without a map', () => {
		expect(sharpen.params.map((spec) => spec.crs)).toEqual(['Sharpness'])
		expect(sharpen.inputs).toEqual(['rendered', 'raw'])
		expect(sharpen.domain).toBe('gamma')
		expect(sharpen.needs).toEqual([])
	})

	it('changes nothing at 0 or without a value, bit for bit', () => {
		expect(sharpen.reference(COLOUR, { sharpening: 0 }, ctx(0.8, 0.2))).toEqual(COLOUR)
		expect(sharpen.reference(COLOUR, {}, ctx(0.8, 0.2))).toEqual(COLOUR)
	})

	it.each([[150, 1.5], [60, 0.6]])('adds the formula of the mockup to every channel at %i', (amount, strength) => {
		const out = sharpen.reference(COLOUR, { sharpening: amount }, ctx(0.5, 0.4))

		out.forEach((channel, index) => expect(channel).toBeCloseTo((COLOUR[index] ?? Number.NaN) + strength * 0.1, 12))
	})

	it.each([['the luminance', { ...BARE, neighbours: 0 }], ['the neighbours', { ...BARE, luminance: 0 }]])('refuses a context without %s', (_name, incomplete) => {
		expect(() => sharpen.reference(COLOUR, {}, incomplete)).toThrow('The stage sharpen needs the luminance and the neighbours.')
	})

	// spec: EDIT-002.6
	it('keeps a flat field flat, also after Exposure', () => {
		for (const level of [0, 0.3, 0.8, 1]) {
			for (const exposure of [0, 1]) {
				const [plain = Number.NaN] = render(() => level, { exposure, contrast: 10 })
				for (const amount of [50, 100, 150]) {
					render(() => level, { exposure, contrast: 10, sharpening: amount }).forEach((value) => expect(value).toBeCloseTo(plain, 6))
				}
			}
		}
	})

	// spec: EDIT-002.3
	it('raises the contrast across an edge monotonically with the slider, beside the edge only, and stays in range', () => {
		const level = (x: number) => x < EDGE ? 0.3 : 0.6
		const renders = [0, 50, 100, 150].map((amount) => render(level, { sharpening: amount }))
		const steps = renders.map((row) => (row[EDGE] ?? Number.NaN) - (row[EDGE - 1] ?? Number.NaN))

		for (let index = 1; index < steps.length; index += 1) {
			expect(steps[index]).toBeGreaterThan((steps[index - 1] ?? Number.NaN) + 0.02)
		}
		renders.at(-1)?.forEach((value, x) => {
			if (x < EDGE - 1 || x > EDGE) {
				expect(value).toBeCloseTo(level(x), 6)
			}
		})
		expect(render((x) => x < EDGE ? 0 : 1, { sharpening: 150 }).every((value) => value >= 0 && value <= 1)).toBe(true)
	})
})

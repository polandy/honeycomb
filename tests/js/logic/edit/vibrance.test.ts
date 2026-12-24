// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { vibrance } from '../../../../src/logic/edit/adjustments/vibrance.ts'
import { luminance } from '../../../../src/logic/edit/colour.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'

const CTX: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const AMOUNTS = [-100, -50, 0, 50, 100]
const DULL: Rgb = [0.3, 0.25, 0.22]
const VIVID: Rgb = [0.6, 0.1, 0.05]
const COLOURS: readonly Rgb[] = [DULL, VIVID, [1, 0, 0], [0, 0.9, 1], [0.5, 0.5, 0.5], [0, 0, 0], [1, 1, 1]]

const render = (rgb: Rgb, values: Record<string, number>, ctx = CTX) => vibrance.reference(rgb, values, ctx)
const saturationOf = (rgb: Rgb) => Math.max(...rgb) <= 0 ? 0 : (Math.max(...rgb) - Math.min(...rgb)) / Math.max(...rgb)

describe('vibrance', () => {
	it('has Vibrance and Saturation in one stage, for both input kinds', () => {
		expect(vibrance.params.map((spec) => spec.crs)).toEqual(['Vibrance', 'Saturation'])
		expect(vibrance.inputs).toEqual(['rendered', 'raw'])
	})

	it('returns the colour bit for bit at 0 and without a value', () => {
		for (const rgb of [...COLOURS, [0.1, 0.7, 0.33] as const]) {
			expect(render(rgb, { vibrance: 0, saturation: 0 })).toEqual(rgb)
			expect(render(rgb, {})).toEqual(rgb)
		}
	})

	// spec: EDIT-002.5
	it('moves a dull colour\'s saturation by a larger share than a vivid one\'s with Vibrance', () => {
		const share = (rgb: Rgb) => saturationOf(render(rgb, { vibrance: 50 })) / saturationOf(rgb) - 1

		expect(share(DULL)).toBeGreaterThan(2 * share(VIVID))
		expect(share(VIVID)).toBeGreaterThan(0)
	})

	// spec: EDIT-002.3
	it.each(['vibrance', 'saturation'])('moves every colour monotonically with %s and stays in range', (id) => {
		const renders = AMOUNTS.map((amount) => renderReference(
			{ source: { kind: 'rendered' }, width: COLOURS.length, height: 1, data: Float32Array.from(COLOURS.flat()) },
			{ values: { [id]: amount }, grayscale: false, crop: null },
		))
		for (const [pixel, rgb] of COLOURS.entries()) {
			const moved = renders.map(({ data }) => saturationOf([data[pixel * 3] ?? 0, data[pixel * 3 + 1] ?? 0, data[pixel * 3 + 2] ?? 0]))
			expect(moved, String(rgb)).toEqual([...moved].sort((a, b) => a - b))
		}
		for (const { data } of renders) {
			expect(data.every((value) => value >= 0 && value <= 1)).toBe(true)
		}
		expect(renders[0]?.data[0]).not.toBeCloseTo(renders.at(-1)?.data[0] ?? Number.NaN, 2)
	})

	it('scales the distance from the luminance by both factors', () => {
		const saturation = (0.3 - 0.22) / 0.3
		const factor = (1 + 0.5 * (1 - saturation)) * 1.2
		const grey = luminance(DULL)

		render(DULL, { vibrance: 50, saturation: 20 }).forEach((channel, index) => {
			expect(channel).toBeCloseTo(grey + ((DULL[index] ?? 0) - grey) * factor, 12)
		})
	})

	it('never yields a negative channel', () => {
		expect(render([1, 0, 0], { vibrance: 100, saturation: 100 }).slice(1)).toEqual([0, 0])
	})

	// spec: EDIT-002.5
	it('changes nothing while Black and white is on', () => {
		expect(render(VIVID, { vibrance: 100, saturation: -100 }, { ...CTX, grayscale: true })).toEqual(VIVID)
	})
})

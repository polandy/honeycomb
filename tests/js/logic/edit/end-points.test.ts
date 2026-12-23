// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { endPoints } from '../../../../src/logic/edit/adjustments/end-points.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'

const CTX: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const LEVELS = 256
const AMOUNTS = [-100, -50, 0, 50, 100]
const MID_GREY = 0.46

const level = (value: number, values: Record<string, number>) => endPoints.reference([value, value, value], values, CTX)[0]

function ramp(): PixelGrid {
	const data = Float32Array.from({ length: LEVELS * 3 }, (_, index) => Math.floor(index / 3) / (LEVELS - 1))
	return { source: { kind: 'rendered' }, width: LEVELS, height: 1, data }
}

function render(values: Record<string, number>): number[] {
	const { data } = renderReference(ramp(), { values, grayscale: false, crop: null })
	return Array.from(data).filter((_, index) => index % 3 === 0)
}

describe('end points', () => {
	it('has the Whites and Blacks sliders, for both input kinds, on encoded values', () => {
		expect(endPoints.params.map((spec) => spec.crs)).toEqual(['Whites2012', 'Blacks2012'])
		expect(endPoints.inputs).toEqual(['rendered', 'raw'])
		expect(endPoints.domain).toBe('gamma')
		expect(endPoints.needs).toEqual([])
	})

	it('changes nothing at 0 or without a value, bit for bit', () => {
		for (let index = 0; index < LEVELS; index += 1) {
			const value = index / (LEVELS - 1)
			const rgb: Rgb = [value, value / 2, value / 3]

			expect(endPoints.reference(rgb, { whites: 0, blacks: 0 }, CTX)).toEqual(rgb)
			expect(endPoints.reference(rgb, {}, CTX)).toEqual(rgb)
		}
	})

	// spec: EDIT-002.3
	it.each(['whites', 'blacks'])('moves a ramp monotonically with %s and stays in range', (id) => {
		const renders = AMOUNTS.map((amount) => render({ [id]: amount }))

		for (let index = 0; index < LEVELS; index += 1) {
			const bySlider = renders.map((result) => result[index] ?? Number.NaN)
			expect(bySlider).toEqual([...bySlider].sort((a, b) => a - b))
		}
		for (const result of renders) {
			expect(result).toHaveLength(LEVELS)
			expect(result).toEqual([...result].sort((a, b) => a - b))
			expect(result.every((value) => value >= 0 && value <= 1)).toBe(true)
		}
		expect(renders.at(-1)).not.toEqual(renders[0])
	})

	// spec: EDIT-002.4
	it.each([
		['whites', 1, 0.2],
		['blacks', 0, 0.14],
	])('moves the end point of %s and leaves a mid grey nearly alone', (id, end, reach) => {
		for (const amount of [-100, 100]) {
			const moved = level(end, { [id]: amount }) - end
			expect(moved).toBeCloseTo(Math.sign(amount) * reach, 12)
			expect(Math.abs(level(MID_GREY, { [id]: amount }) - MID_GREY)).toBeLessThan(Math.abs(moved) / 4)
		}
	})

	it('applies Blacks to what Whites made, held within 0 to 1', () => {
		const whites = level(0.9, { whites: 50 })
		expect(level(0.9, { whites: 50, blacks: 100 })).toBeCloseTo(whites + 0.14 * (1 - whites) ** 4, 12)

		const low = level(0.5, { whites: -100 })
		expect(level(0.5, { whites: -100, blacks: 100 })).toBeCloseTo(low + 0.14 * (1 - low) ** 4, 12)
		// Above white, Blacks sees white and adds nothing.
		expect(level(1, { whites: 100, blacks: 100 })).toBeCloseTo(1.2, 12)
	})

	it('treats each channel on its own', () => {
		expect(endPoints.reference([0.1, 0.5, 0.9], { whites: 40 }, CTX))
			.toEqual([level(0.1, { whites: 40 }), level(0.5, { whites: 40 }), level(0.9, { whites: 40 })])
	})
})

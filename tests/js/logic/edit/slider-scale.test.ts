// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { PARAMS } from '../../../../src/logic/edit/schema.ts'
import { scaleOf } from '../../../../src/logic/edit/slider-scale.ts'

/** The parameter of an id. */
function param(id: string) {
	return PARAMS.find((spec) => spec.id === id)!
}

/** Every value of a parameter, from one end to the other. */
function valuesOf(id: string): number[] {
	const { min, max, step, digits } = param(id)
	return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => Number((min + index * step).toFixed(digits)))
}

describe('a linear scale', () => {
	it('puts the ends and the middle of the range at the ends and the middle of the track', () => {
		const scale = scaleOf(param('exposure'))

		expect([-5, 0, 5].map(scale.toPosition)).toEqual([0, 0.5, 1])
		expect([0, 0.5, 1].map(scale.toValue)).toEqual([-5, 0, 5])
		expect(scale.steps).toBe(200)
	})

	it.each(['exposure', 'contrast', 'sharpening'])('returns every value of %s from its position', (id) => {
		const scale = scaleOf(param(id))
		const values = valuesOf(id)

		expect(values).toHaveLength(scale.steps + 1)
		expect(values.map((value) => scale.toValue(scale.toPosition(value)))).toEqual(values)
	})

	it('snaps a position between two steps and stays within the range', () => {
		const scale = scaleOf(param('contrast'))

		expect(scale.toValue(0.503)).toBe(1)
		expect(scale.toValue(-0.2)).toBe(-100)
		expect(scale.toValue(1.2)).toBe(100)
		expect(scale.toPosition(500)).toBe(1)
	})
})

describe('the Kelvin scale', () => {
	const scale = scaleOf(param('temperature'))

	it('reaches both ends and gives the range below 10000 K more room', () => {
		expect([2000, 6500, 10000, 50000].map(scale.toPosition)).toEqual([0, 0.5, 0.75, 1])
		expect([0, 0.5, 0.75, 1].map(scale.toValue)).toEqual([2000, 6500, 10000, 50000])
	})

	it('returns every step from its position and rises from step to step', () => {
		const values = valuesOf('temperature')
		const positions = values.map(scale.toPosition)

		expect(values).toHaveLength(961)
		expect(positions.map(scale.toValue)).toEqual(values)
		expect(positions.every((position, index) => index === 0 || position > positions[index - 1]!)).toBe(true)
	})
})

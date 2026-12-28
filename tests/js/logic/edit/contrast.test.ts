// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { contrast } from '../../../../src/logic/edit/adjustments/contrast.ts'

const CTX: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const RAMP = Array.from({ length: 101 }, (_, index) => index / 100)
const AMOUNTS = Array.from({ length: 41 }, (_, index) => (index - 20) * 5)
const PIVOT = 0.46

const render = (rgb: Rgb, amount: number) => contrast.reference(rgb, { contrast: amount }, CTX)
const level = (value: number, amount: number) => render([value, value, value], amount)[0]

describe('contrast', () => {
	it('has the Contrast slider, for both input kinds', () => {
		expect(contrast.params.map((spec) => spec.crs)).toEqual(['Contrast2012'])
		expect(contrast.inputs).toEqual(['rendered', 'raw'])
	})

	it('changes nothing at 0 or without a value', () => {
		for (const value of RAMP) {
			expect(level(value, 0)).toBeCloseTo(value, 12)
		}
		expect(contrast.reference([0.1, 0.5, 0.9], {}, CTX)).toEqual(render([0.1, 0.5, 0.9], 0))
	})

	it('darkens below and brightens above the pivot with the slider, and keeps the order and range of a ramp', () => {
		for (const value of RAMP.slice(1, -1).filter((entry) => entry !== PIVOT)) {
			const direction = Math.sign(value - PIVOT)
			const bySlider = AMOUNTS.map((amount) => direction * level(value, amount))
			expect(bySlider.every((result, index) => index === 0 || result > (bySlider[index - 1] ?? 1))).toBe(true)
		}
		for (const amount of AMOUNTS) {
			const ramp = RAMP.map((value) => level(value, amount))
			expect(ramp.every((result, index) => index === 0 || result > (ramp[index - 1] ?? 1))).toBe(true)
			expect([ramp[0], ramp.at(-1)]).toEqual([0, 1])
		}
	})

	it('holds the pivot and treats each channel on its own', () => {
		expect(level(PIVOT, 100)).toBeCloseTo(PIVOT, 12)
		expect(level(PIVOT, -100)).toBeCloseTo(PIVOT, 12)
		expect(render([0.2, PIVOT, 0.8], 50)).toEqual([level(0.2, 50), level(PIVOT, 50), level(0.8, 50)])
	})
})

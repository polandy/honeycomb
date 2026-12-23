// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { exposure } from '../../../../src/logic/edit/adjustments/exposure.ts'

const CTX: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const RAMP = Array.from({ length: 101 }, (_, index) => index / 100)
const STOPS = Array.from({ length: 41 }, (_, index) => (index - 20) / 4)
const MID_GREY = 0.18

const render = (rgb: Rgb, ev: number) => exposure.reference(rgb, { exposure: ev }, CTX)
const level = (value: number, ev: number) => render([value, value, value], ev)[0]

describe('exposure', () => {
	it('has the Exposure slider, for a rendered picture', () => {
		expect(exposure.params.map((spec) => spec.crs)).toEqual(['Exposure2012'])
		expect(exposure.inputs).toEqual(['rendered'])
	})

	it('changes nothing at 0 or without a value', () => {
		for (const value of RAMP) {
			expect(level(value, 0)).toBeCloseTo(value, 12)
		}
		expect(exposure.reference([0.1, 0.5, 0.9], {}, CTX)).toEqual(render([0.1, 0.5, 0.9], 0))
	})

	it('brightens with the slider and keeps the order and range of a ramp', () => {
		for (const value of RAMP.slice(1, -1)) {
			const bySlider = STOPS.map((ev) => level(value, ev))
			expect(bySlider.every((result, index) => index === 0 || result > (bySlider[index - 1] ?? 1))).toBe(true)
		}
		for (const ev of STOPS) {
			const ramp = RAMP.map((value) => level(value, ev))
			expect(ramp.every((result, index) => index === 0 || result > (ramp[index - 1] ?? 1))).toBe(true)
			expect(ramp[0]).toBe(0)
			expect(ramp.at(-1)).toBeCloseTo(Math.min(1, 2 ** ev), 12)
		}
	})

	it('doubles the light per stop below the shoulder, channel by channel', () => {
		expect(level(MID_GREY, 1)).toBeCloseTo(2 * MID_GREY, 12)
		expect(level(MID_GREY, -1)).toBeCloseTo(MID_GREY / 2, 12)
		const [red, green, blue] = render([0.1, 0.2, 0.3], 1)
		expect([red, green, blue].map((channel) => Number(channel.toFixed(12)))).toEqual([0.2, 0.4, 0.6])
	})

	it('rolls highlights off instead of clipping them', () => {
		expect(level(0.6, 1)).toBeGreaterThan(0.8)
		expect(level(0.6, 1)).toBeLessThan(level(0.8, 1))
		expect(level(0.8, 1)).toBeLessThan(1)
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { whiteBalance } from '../../../../src/logic/edit/adjustments/white-balance.ts'
import { luminance, toLinear, toSrgb } from '../../../../src/logic/edit/colour.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'
import { registry } from '../../../../src/logic/edit/registry.ts'

const CTX: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const AMOUNTS = [-100, -50, 50, 100]
const GREYS = Array.from({ length: 101 }, (_, index) => index / 100)
const COLOURS: readonly Rgb[] = [[0.6, 0.3, 0.1], [0.05, 0.2, 0.7], [0.5, 0.5, 0.5], [1, 0, 0], [0, 0, 0]]
const IDS = ['incrementalTemperature', 'incrementalTint']

const render = (rgb: Rgb, temp: number, tint = 0) => whiteBalance.reference(rgb, { incrementalTemperature: temp, incrementalTint: tint }, CTX)

describe('white balance', () => {
	it('has Temp and Tint as increments, for a rendered picture only', () => {
		expect(whiteBalance.params.map((spec) => spec.crs)).toEqual(['IncrementalTemperature', 'IncrementalTint'])
		expect(whiteBalance.inputs).toEqual(['rendered'])
		expect(registry.ordered('rendered')[0]).toBe(whiteBalance)
		expect(registry.ordered('raw')).not.toContain(whiteBalance)
		expect(registry.params('raw').map((spec) => spec.id).filter((id) => IDS.includes(id))).toEqual([])
	})

	it('returns the colour bit for bit at 0 and without a value', () => {
		for (const rgb of [...COLOURS, [0.1, 0.7, 0.33] as const]) {
			expect(render(rgb, 0)).toEqual(rgb)
			expect(whiteBalance.reference(rgb, {}, CTX)).toEqual(rgb)
		}
	})

	// spec: EDIT-002.5
	it.each(AMOUNTS)('keeps the luminance of a grey within 1 % at %i, for Temp and for Tint', (amount) => {
		for (const value of GREYS) {
			for (const out of [render([value, value, value], amount), render([value, value, value], 0, amount)]) {
				expect(Math.abs(luminance(out) - value)).toBeLessThanOrEqual(value * 0.01)
			}
		}
	})

	// spec: EDIT-002.5
	it.each(AMOUNTS)('undoes Temp %i with its opposite within 1 of 255', (amount) => {
		for (const rgb of [...GREYS.map((value): Rgb => [value, value, value]), ...COLOURS]) {
			const back = toSrgb(render(render(toLinear(rgb), amount), -amount))

			back.forEach((channel, index) => expect(Math.abs(channel - (rgb[index] ?? Number.NaN)) * 255).toBeLessThan(1))
		}
	})

	// spec: EDIT-002.3
	it.each([
		['incrementalTemperature', [1, 0, -1]],
		['incrementalTint', [1, -1, 1]],
	])('moves a black-to-white ramp monotonically with %s and keeps it in range', (id, directions) => {
		const data = Float32Array.from(GREYS.flatMap((value) => [value, value, value]))
		const renders = [-100, -50, 0, 50, 100].map((amount) => renderReference(
			{ source: { kind: 'rendered' }, width: GREYS.length, height: 1, data },
			{ values: { [id]: amount }, grayscale: false, crop: null },
		).data)

		for (const render of renders) {
			expect(render.every((value) => value >= 0 && value <= 1)).toBe(true)
		}
		for (const index of data.keys()) {
			const direction = directions[index % 3] ?? 0
			const moved = renders.map((render) => direction * (render[index] ?? Number.NaN))
			expect(moved).toEqual([...moved].sort((a, b) => a - b))
		}
		// The mid grey really moves between the ends, each channel its own way.
		const middle = 50 * 3
		directions.forEach((direction, channel) => {
			const change = (renders.at(-1)?.[middle + channel] ?? Number.NaN) - (renders[0]?.[middle + channel] ?? Number.NaN)
			// Temp claims no direction for green.
			if (direction !== 0) {
				expect(direction * change).toBeGreaterThan(0.01)
			}
		})
	})

	// spec: EDIT-002.3
	it('raises red against blue with Temp, and makes a grey more magenta with Tint, more so further along', () => {
		const ratios = [-100, -50, 0, 50, 100].map((amount) => {
			const [red, , blue] = render([0.2, 0.2, 0.2], amount)
			const [r, g, b] = render([0.2, 0.2, 0.2], 0, amount)
			return { temp: red / blue, magenta: (r + b) / 2 / g }
		})

		expect(ratios[2]).toEqual({ temp: 1, magenta: 1 })
		for (const key of ['temp', 'magenta'] as const) {
			const moved = ratios.map((ratio) => ratio[key])
			expect(moved.every((value, index) => index === 0 || value > (moved[index - 1] ?? value))).toBe(true)
		}
	})

	it('applies the gains of the mockup to a grey', () => {
		const [red, green, blue] = render([0.2, 0.2, 0.2], 50, -100)

		expect(red / green).toBeCloseTo(Math.exp(0.2 - 0.125 - 0.25), 12)
		expect(blue / green).toBeCloseTo(Math.exp(-0.2 - 0.125 - 0.25), 12)
	})

	it('keeps the luminance of every colour', () => {
		for (const rgb of COLOURS) {
			expect(luminance(render(rgb, 100, 100))).toBeCloseTo(luminance(rgb), 12)
		}
	})
})

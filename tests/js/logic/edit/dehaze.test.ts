// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { dehaze } from '../../../../src/logic/edit/adjustments/dehaze.ts'
import { whiteBalance } from '../../../../src/logic/edit/adjustments/white-balance.ts'
import { toLinear, toSrgb } from '../../../../src/logic/edit/colour.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'

const AMOUNTS = [-100, -50, 0, 50, 100]
const COLOUR: Rgb = [0.1, 0.7, 0.33]
const AIR: Rgb = [0.8, 0.85, 0.9]
const LEVELS = 256
/** How much of the scene the synthetic haze lets through. */
const CLEAR = 0.5

const grey = (value: number): Rgb => [value, value, value]
const ctx = (darkChannel: number, airlight: Rgb = AIR): PixelContext => ({ x: 0, y: 0, width: 1, height: 1, aux: { darkChannel, airlight } })
const render = (src: PixelGrid, amount: number) => renderReference(src, { values: { dehaze: amount }, grayscale: false, crop: null })

/** A one-row picture of linear colours. */
function row(pixels: readonly Rgb[]): PixelGrid {
	return { source: { kind: 'rendered' }, width: pixels.length, height: 1, data: Float32Array.from(pixels.flatMap((rgb) => toSrgb(rgb))) }
}

/** A linear ramp from black to 0.6 seen through a haze of the colour AIR. */
function hazedRamp(): PixelGrid {
	return row(Array.from({ length: LEVELS }, (_, level) => {
		const [r, g, b] = AIR.map((air) => level / (LEVELS - 1) * 0.6 * CLEAR + air * (1 - CLEAR))
		return [r ?? 0, g ?? 0, b ?? 0]
	}))
}

/** The difference in linear light between the ends of a one-row picture. */
function contrastOf({ data, width }: PixelGrid): number {
	const red = (x: number) => toLinear(grey(data[x * 3] ?? Number.NaN))[0]
	return red(width - 1) - red(0)
}

describe('dehaze', () => {
	it('has the Dehaze slider in linear light, for both input kinds, and reads the haze maps', () => {
		expect(dehaze.params.map((spec) => spec.crs)).toEqual(['Dehaze'])
		expect(dehaze.inputs).toEqual(['rendered', 'raw'])
		expect(dehaze.domain).toBe('linear')
		expect(dehaze.needs).toEqual(['darkChannel', 'airlight'])
	})

	it('changes nothing at 0, without a value or where there is no haze, bit for bit', () => {
		expect(dehaze.reference(COLOUR, { dehaze: 0 }, ctx(0.7))).toEqual(COLOUR)
		expect(dehaze.reference(COLOUR, {}, ctx(0.7))).toEqual(COLOUR)
		expect(dehaze.reference(COLOUR, { dehaze: 100 }, ctx(0))).toEqual(COLOUR)
	})

	it.each([
		['the formula of the mockup', 50, 0.6, 1 - 0.7 * 0.5 * 0.6],
		['added haze', -100, 1, 1.7],
		['the lower clamp of the transmission', 100, 2, 0.25],
		['the upper clamp of the transmission', -100, 3, 2.5],
	])('divides the distance from the airlight by the transmission: %s', (_name, amount, dark, transmission) => {
		const out = dehaze.reference(AIR, { dehaze: amount }, ctx(dark, grey(0.75)))

		out.forEach((channel, index) => expect(channel).toBeCloseTo(((AIR[index] ?? Number.NaN) - 0.75) / transmission + 0.75, 12))
	})

	it.each([
		['Temp +100', { incrementalTemperature: 100 }],
		['Temp -100', { incrementalTemperature: -100 }],
		['Tint +100', { incrementalTint: 100 }],
		['Temp and Tint', { incrementalTemperature: 60, incrementalTint: -40 }],
	])('keeps the white-balanced colour of haze at the airlight with %s', (_name, balance: Record<string, number>) => {
		const haze = whiteBalance.reference(AIR, balance, ctx(1))
		const src = row(Array.from({ length: 4 }, () => AIR))
		const plain = renderReference(src, { values: balance, grayscale: false, crop: null })

		expect(Math.max(...haze.map((channel, index) => Math.abs(channel - (AIR[index] ?? Number.NaN))))).toBeGreaterThan(0.1)
		for (const amount of [-100, 50, 100]) {
			const values = { ...balance, dehaze: amount }
			dehaze.reference(haze, values, ctx(1)).forEach((channel, index) => expect(channel).toBeCloseTo(haze[index] ?? Number.NaN, 12))
			renderReference(src, { values, grayscale: false, crop: null }).data.forEach((value, index) => expect(value).toBeCloseTo(plain.data[index] ?? Number.NaN, 6))
		}
	})

	it('stops at black', () => {
		expect(dehaze.reference(grey(0.01), { dehaze: 100 }, ctx(1))).toEqual([0, 0, 0])
	})

	it.each([
		['darkChannel', { airlight: AIR }],
		['airlight', { darkChannel: 0 }],
	])('refuses a context without %s', (_name, aux) => {
		expect(() => dehaze.reference(COLOUR, {}, { ...ctx(0), aux })).toThrow('The stage dehaze needs darkChannel and airlight.')
	})

	// spec: EDIT-002.6
	it('raises the contrast of a hazed ramp with +100 and lowers it with -100', () => {
		const src = hazedRamp()
		const before = contrastOf(src)

		expect(contrastOf(render(src, 100))).toBeGreaterThan(1.3 * before)
		expect(contrastOf(render(src, -100))).toBeLessThan(0.85 * before)
	})

	// spec: EDIT-002.3
	it('raises the contrast of a hazed ramp monotonically with the slider', () => {
		const contrasts = AMOUNTS.map((amount) => contrastOf(render(hazedRamp(), amount)))

		for (let index = 1; index < contrasts.length; index += 1) {
			expect(contrasts[index]).toBeGreaterThan((contrasts[index - 1] ?? Number.NaN) + 0.01)
		}
	})

	// spec: EDIT-002.3
	// spec: EDIT-002.6
	it.each([
		['a black picture', () => row([grey(0), grey(0), grey(0)])],
		['a nearly black picture', () => row([grey(0.001), [0.002, 0, 0.001], grey(0)])],
		['a white picture', () => row([grey(1), grey(1), grey(1)])],
		['a ramp', () => row(Array.from({ length: LEVELS }, (_, level) => grey(level / (LEVELS - 1))))],
		['a hazed ramp', hazedRamp],
		['strong colours', () => row([[1, 0, 0.3], [0.02, 0.9, 1], [0, 0, 1]])],
	])('gives a value within 0 to 1 for %s', (_name, make) => {
		for (const amount of AMOUNTS) {
			const { data } = render(make(), amount)
			// A value that is not a number fails both comparisons.
			expect(Array.from(data).filter((value) => !(value >= 0 && value <= 1))).toEqual([])
		}
	})

	it.each([['black', 0], ['white', 1]])('leaves a %s picture as it is', (_name, level) => {
		for (const amount of AMOUNTS) {
			render(row([grey(level), grey(level)]), amount).data.forEach((value) => expect(value).toBeCloseTo(level, 6))
		}
	})
})

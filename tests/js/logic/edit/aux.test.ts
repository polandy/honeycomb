// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { Rgb } from '../../../../src/logic/edit/schema.ts'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildAux } from '../../../../src/logic/edit/aux.ts'
import { toLinear } from '../../../../src/logic/edit/colour.ts'

/** A grey or coloured picture from a function of the position. */
function picture(width: number, height: number, level: (x: number, y: number) => number): PixelGrid {
	const data = Float32Array.from({ length: width * height * 3 }, (_, index) => {
		const pixel = Math.floor(index / 3)
		return level(pixel % width, Math.floor(pixel / width))
	})
	return { source: { kind: 'rendered' }, width, height, data }
}

const MAPS = ['blurSmall', 'blurLarge', 'darkChannel'] as const

/** A picture of the given size that shows the same scene at any size: a shaded hard step. */
function scene(width: number, height: number): PixelGrid {
	return picture(width, height, (x, y) => ((x + 0.5) / width < 0.5 ? 0.2 : 0.8) * (y + 0.5) / height)
}

afterEach(() => void vi.unstubAllGlobals())

describe('buildAux', () => {
	it.each([[1000, 600], [97, 61], [1, 1], [3, 500]])('gives a uniform map for a uniform grid of %i x %i', (width, height) => {
		const maps = buildAux(picture(width, height, () => 0.6))

		for (const [x, y] of [[0, 0], [width - 1, height - 1], [Math.floor(width / 2), Math.floor(height / 2)]] as const) {
			expect(maps.at(x, y).blurSmall).toBeCloseTo(0.6, 6)
			expect(maps.at(x, y).blurLarge).toBeCloseTo(0.6, 6)
		}
	})

	it('maps the luminance of the encoded values', () => {
		const grid: PixelGrid = { source: { kind: 'rendered' }, width: 1, height: 1, data: Float32Array.of(1, 0.5, 0) }

		expect(buildAux(grid).at(0, 0).blurLarge).toBeCloseTo(0.2126 + 0.7152 * 0.5, 6)
	})

	it.each([[0, 0], [0, 4], [4, 0]])('does not throw for an empty grid of %i x %i', (width, height) => {
		expect(() => buildAux(picture(width, height, () => 0))).not.toThrow()
		expect(buildAux(picture(width, height, () => 0)).at(0, 0)).toEqual({})
	})

	it('gives the haze maps of a uniform grid: its colour as the airlight, and no pixel hazier than that', () => {
		const maps = buildAux(picture(97, 61, () => 0.9)).at(40, 30)
		const [linear] = toLinear([0.9, 0.9, 0.9])

		expect(maps.darkChannel).toBeCloseTo(1, 6)
		expect(maps.airlight).toHaveLength(3)
		;(maps.airlight as Rgb).forEach((channel) => expect(channel).toBeCloseTo(linear, 6))
	})

	it.each([['black', 0], ['nearly black', 0.01]])('keeps the airlight of a %s picture at 0.5 per channel', (_name, level) => {
		const maps = buildAux(picture(8, 6, () => level)).at(3, 3)

		expect(maps.airlight).toEqual([0.5, 0.5, 0.5])
		expect(maps.darkChannel).toBeCloseTo(2 * toLinear([level, level, level])[0], 9)
	})

	it('takes the airlight from the haziest pixels, not from the brightest colour', () => {
		// One tenth pale haze, the rest a saturated yellow with a black blue channel.
		const [width, height] = [480, 120]
		const data = Float32Array.from({ length: width * height * 3 }, (_, index) => {
			const isHaze = Math.floor(index / 3) % width < width / 10
			return isHaze ? 0.85 : [1, 1, 0][index % 3] ?? 0
		})
		const maps = buildAux({ source: { kind: 'rendered' }, width, height, data })
		const [haze] = toLinear([0.85, 0.85, 0.85])

		;(maps.at(0, 0).airlight as Rgb).forEach((channel) => expect(channel).toBeCloseTo(haze, 6))
		expect(maps.at(5, 60).darkChannel).toBeCloseTo(1, 2)
		expect(maps.at(300, 60).darkChannel).toBe(0)
		expect(maps.at(300, 60).airlight).toEqual(maps.at(0, 0).airlight)
	})

	it('spreads a dark spot in the dark channel over its surroundings', () => {
		const maps = buildAux(picture(480, 120, (x, y) => Math.hypot(x - 240, y - 60) < 8 ? 0 : 0.9))

		expect(maps.at(240, 60).darkChannel).toBeLessThan(0.5)
		expect(maps.at(254, 60).darkChannel).toBeLessThan(0.95)
		expect(maps.at(400, 60).darkChannel).toBeCloseTo(1, 6)
	})

	it('blurs a step less in the small map than in the large one', () => {
		const maps = buildAux(picture(480, 8, (x) => x < 240 ? 0 : 1))
		const near = maps.at(250, 4)

		expect(maps.at(239, 4).blurSmall).toBeGreaterThan(0.1)
		expect(maps.at(239, 4).blurSmall).toBeLessThan(0.5)
		expect(near.blurSmall).toBe(1)
		expect(near.blurLarge).toBeLessThan(0.9)
		expect(maps.at(0, 4).blurLarge).toBe(0)
	})

	it('blurs a horizontal edge of a portrait picture as it does a vertical edge of a landscape one', () => {
		const landscape = buildAux(picture(480, 8, (x) => x < 240 ? 0 : 1))
		const portrait = buildAux(picture(8, 480, (_x, y) => y < 240 ? 0 : 1))

		for (let along = 0; along < 480; along += 1) {
			for (const map of MAPS) {
				expect(portrait.at(4, along)[map]).toBeCloseTo(Number(landscape.at(along, 4)[map]), 6)
			}
		}
	})

	it.each([
		[256, 171, ['blurSmall', 'blurLarge'], 0.02],
		// Beside a hard edge the coarse grid of a small picture places the darkest value less exactly.
		[256, 171, ['darkChannel'], 0.1],
		[480, 120, MAPS, 0.02],
		[600, 100, MAPS, 0.02],
	] as const)('agrees for a picture of %i x %i and the same at double size, %j within %d', (width, height, names, limit) => {
		const single = buildAux(scene(width, height))
		const double = buildAux(scene(2 * width, 2 * height))
		let worst = 0

		for (let y = 0; y < height; y += 1) {
			for (let x = 0; x < width; x += 1) {
				const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx = 0, dy = 0]) => double.at(2 * x + dx, 2 * y + dy))
				const here = single.at(x, y)
				for (const map of names) {
					const mean = corners.reduce((sum, corner) => sum + Number(corner[map]), 0) / corners.length
					worst = Math.max(worst, Math.abs(mean - Number(here[map])))
				}
			}
		}
		expect(worst).toBeLessThan(limit)
	})

	// The values the maps had before they were built in place, so that no kept thumbnail or export changes.
	it.each<[number, number, number, number, number[]]>([
		[97, 61, 0, 0, [0.29468929043223835, 0.22612949245424746, 0.07193956958768835, 0.6033416992779654, 0.6045716063411739, 0.6219010528631603]],
		[97, 61, 32, 30, [0.5297633270433778, 0.39927770097078613, 0.23693861705237493, 0.6033416992779654, 0.6045716063411739, 0.6219010528631603]],
		[97, 61, 96, 60, [0.744163686348781, 0.7750937024462887, 0.9822236751179506, 0.6033416992779654, 0.6045716063411739, 0.6219010528631603]],
		[601, 401, 0, 0, [0.20253626666713961, 0.2111225095706444, 0.056510970287240794, 0.6087945047502551, 0.6087900307769326, 0.6089733680941581]],
		[601, 401, 200, 200, [0.4027206379411311, 0.39995661388959763, 0.20905662759825605, 0.6087945047502551, 0.6087900307769326, 0.6089733680941581]],
		[601, 401, 600, 400, [0.7859773654870098, 0.7857736500758556, 0.944580260302069, 0.6087945047502551, 0.6087900307769326, 0.6089733680941581]],
		[300, 500, 0, 0, [0.21662073893438677, 0.22194321654049015, 0.05975821240431336, 0.6086846792791681, 0.6083833144649646, 0.6064664267179889]],
		[300, 500, 100, 250, [0.39618745112836923, 0.4005857747391205, 0.20538948473935292, 0.6086846792791681, 0.6083833144649646, 0.6064664267179889]],
		[300, 500, 299, 499, [0.7844470036910809, 0.7743340463604397, 0.9044857836340665, 0.6086846792791681, 0.6083833144649646, 0.6064664267179889]],
	])('gives a coloured picture of %i x %i the same values as ever at %i, %i', (width, height, x, y, values) => {
		const data = Float32Array.from({ length: width * height * 3 }, (_, index) => ((index * 7919) % 256) / 255 * 0.4 + 0.6 * ((index % (width * 3)) / (width * 3)))
		const { blurSmall, blurLarge, darkChannel, airlight } = buildAux({ source: { kind: 'rendered' }, width, height, data }).at(x, y)

		;[blurSmall, blurLarge, darkChannel, ...airlight as Rgb].forEach((value, index) => expect(value).toBeCloseTo(values[index]!, 12))
	})

	it('makes as many planes for a high picture as for a low one, and none per row', () => {
		const planesFor = (height: number) => {
			const grid = scene(40, height)
			let planes = 0
			vi.stubGlobal('Float64Array', class extends Float64Array {
				constructor(...args: ConstructorParameters<typeof Float64Array>) {
					super(...args)
					planes += 1
				}
			})
			buildAux(grid)
			vi.unstubAllGlobals()
			return planes
		}

		expect(planesFor(40)).toBeGreaterThan(0)
		expect(planesFor(160)).toBe(planesFor(40))
	})
})

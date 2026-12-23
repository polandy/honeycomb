// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'

import { describe, expect, it } from 'vitest'
import { buildAux } from '../../../../src/logic/edit/aux.ts'

/** A grey or coloured picture from a function of the position. */
function picture(width: number, height: number, level: (x: number, y: number) => number): PixelGrid {
	const data = Float32Array.from({ length: width * height * 3 }, (_, index) => {
		const pixel = Math.floor(index / 3)
		return level(pixel % width, Math.floor(pixel / width))
	})
	return { source: { kind: 'rendered' }, width, height, data }
}

const MAPS = ['blurSmall', 'blurLarge'] as const

/** A picture of the given size that shows the same scene at any size: a shaded hard step. */
function scene(width: number, height: number): PixelGrid {
	return picture(width, height, (x, y) => ((x + 0.5) / width < 0.5 ? 0.2 : 0.8) * (y + 0.5) / height)
}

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

	it.each([[256, 171], [480, 320], [600, 400]])('agrees within 2 percent for a picture of %i x %i and the same at double size', (width, height) => {
		const single = buildAux(scene(width, height))
		const double = buildAux(scene(2 * width, 2 * height))
		let worst = 0

		for (let y = 0; y < height; y += 1) {
			for (let x = 0; x < width; x += 1) {
				for (const map of MAPS) {
					const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx = 0, dy = 0]) => Number(double.at(2 * x + dx, 2 * y + dy)[map]))
					const mean = corners.reduce((sum, value) => sum + value, 0) / corners.length
					worst = Math.max(worst, Math.abs(mean - Number(single.at(x, y)[map])))
				}
			}
		}
		expect(worst).toBeLessThan(0.02)
	})
})

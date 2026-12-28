// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { Adjustment, InputKind, ParamSpec } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { fixturesOf, SAMPLES } from '../../../../scripts/edit-fit/fixtures.ts'
import { adjustments } from '../../../../src/logic/edit/adjustments/index.ts'
import { compareRenders } from '../../../../src/logic/edit/colour.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'
import { createRegistry, registry } from '../../../../src/logic/edit/registry.ts'
import { isNeutral } from '../../../../src/logic/edit/schema.ts'

const RENDERED: InputKind = 'rendered'
const fixtures = fixturesOf(registry, RENDERED)
const valuesOf = (id: string) => fixtures.find((fixture) => fixture.id === id)?.settings.values

const GRAIN: ParamSpec = { id: 'grain', crs: 'GrainAmount', label: 'Grain', min: 0, max: 100, step: 1, neutral: 0, digits: 0, signed: false }
const grain: Adjustment = { id: 'grain', group: 'effects', domain: 'gamma', inputs: [RENDERED], params: [GRAIN], needs: [], glsl: 'return c;', reference: (rgb) => rgb }

/** Coloured detail from dark to bright, large enough for the small blur, so that every setting has something to change. */
function detailed(): PixelGrid {
	const [width, height] = [128, 4]
	const data = Float32Array.from({ length: width * height * 3 }, (_, index) => {
		const pixel = Math.floor(index / 3)
		const ramp = (pixel % width) / width
		return 0.05 + 0.75 * ramp + ((pixel * 7 + (index % 3) * 5) % 11) / 60
	})
	return { source: { kind: RENDERED }, width, height, data }
}

describe('fixturesOf', () => {
	it('has two fixtures per setting with two sides, at a medium value', () => {
		expect(valuesOf('contrast-low')).toEqual({ contrast: -50 })
		expect(valuesOf('contrast-high')).toEqual({ contrast: 50 })
		expect(valuesOf('exposure-low')).toEqual({ exposure: -1 })
		expect(valuesOf('exposure-high')).toEqual({ exposure: 1 })
	})

	it('has one fixture for a setting with one side', () => {
		expect(fixtures.filter(({ id }) => id.startsWith('sharpening')).map(({ id }) => id)).toEqual(['sharpening-high'])
		expect(valuesOf('sharpening-high')).toEqual({ sharpening: 75 })
	})

	it('moves a sub-slider together with its parent, without which it changes nothing', () => {
		expect(valuesOf('vignetteMidpoint-low')).toEqual({ vignette: -50, vignetteMidpoint: 25 })
		expect(valuesOf('vignetteFeather-high')).toEqual({ vignette: -50, vignetteFeather: 75 })
	})

	it('has black and white, a vignette with Midpoint and Feather, and six combined looks', () => {
		expect(fixtures.filter(({ id }) => id === 'grayscale').map(({ settings }) => settings))
			.toEqual([{ values: {}, grayscale: true, crop: null }])
		expect(valuesOf('vignette-shaped')).toEqual({ vignette: -50, vignetteMidpoint: 25, vignetteFeather: 25 })
		const looks = fixtures.filter(({ id }) => id.startsWith('look-'))
		expect(looks).toHaveLength(6)
		looks.forEach(({ settings }) => expect(Object.keys(settings.values).length).toBeGreaterThanOrEqual(4))
	})

	it('moves every registered setting', () => {
		const moved = new Set(fixtures.flatMap(({ settings }) => Object.keys(settings.values)))

		expect([...moved].sort()).toEqual(registry.params(RENDERED).map(({ id }) => id).sort())
	})

	it('gives ids that stay different as file names on a disk that ignores case', () => {
		expect(new Set(fixtures.map(({ id }) => id.toLowerCase())).size).toBe(fixtures.length)
	})

	it('uses every sample', () => {
		expect(new Set(fixtures.map(({ sample }) => sample))).toEqual(new Set(SAMPLES))
	})

	it('has no fixture that leaves its picture as it is', () => {
		const grid = detailed()
		const idle = fixtures.filter(({ settings }) => isNeutral(settings, grid.source)
			|| compareRenders(grid, renderReference(grid, settings)).mean === 0)

		expect(idle.map(({ id }) => id)).toEqual([])
	})

	it('has a new adjustment without another change, and leaves the others as they are', () => {
		const more = fixturesOf(createRegistry([...adjustments, grain]), RENDERED)

		expect(more.find(({ id }) => id === 'grain-high')?.settings).toEqual({ values: { grain: 50 }, grayscale: false, crop: null })
		expect(more.filter(({ id }) => id !== 'grain-high')).toEqual(fixtures)
	})

	it('has no fixture for what is not registered', () => {
		const few = fixturesOf(createRegistry([grain]), RENDERED)

		expect(few.map(({ id }) => id)).toEqual(['grain-high'])
	})

	it('takes the input kind: a RAW starts from its own neutral values and has its own settings', () => {
		const raw = fixturesOf(registry, 'raw')

		expect(raw.every(({ kind }) => kind === 'raw')).toBe(true)
		// Sharpening rests at 40 of 150 on a RAW.
		expect(raw.filter(({ id }) => id.startsWith('sharpening')).map(({ settings }) => settings.values)).toEqual([{ sharpening: 20 }, { sharpening: 95 }])
		expect(raw.some(({ settings }) => 'incrementalTemperature' in settings.values || 'exposure' in settings.values)).toBe(false)
	})
})

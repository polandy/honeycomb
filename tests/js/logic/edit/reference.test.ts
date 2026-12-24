// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { Adjustment, EditSettings, PixelContext, Rgb, SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { toLinear, toSrgb } from '../../../../src/logic/edit/colour.ts'
import { HeadNotAvailableError, renderReference } from '../../../../src/logic/edit/reference.ts'
import { createRegistry } from '../../../../src/logic/edit/registry.ts'
import { neutral } from '../../../../src/logic/edit/schema.ts'

const RENDERED: SourceFacts = { kind: 'rendered' }
const LEVELS = 256
const MID_GREY = 0.18

/** A one-row picture of the given pixels. */
function row(pixels: readonly Rgb[], source: SourceFacts = RENDERED): PixelGrid {
	return { source, width: pixels.length, height: 1, data: Float32Array.from(pixels.flat()) }
}

const grey = (value: number): Rgb => [value, value, value]
const ramp = () => row(Array.from({ length: LEVELS }, (_, level) => grey(level / (LEVELS - 1))))
const colours = () => row([[1, 0, 0.3], [0.02, 0.9, 1], [0.7, 0.5, 0.1]])
const edit = (values: Record<string, number>): EditSettings => ({ values, grayscale: false, crop: null })
const reds = (grid: PixelGrid) => Array.from(grid.data).filter((_, index) => index % 3 === 0)

function stage(id: string, domain: Adjustment['domain'], reference: Adjustment['reference']): Adjustment {
	return { id, group: 'light', domain, inputs: ['rendered'], params: [], needs: [], glsl: '', reference }
}

describe('renderReference', () => {
	// spec: EDIT-002.1
	it.each([
		['every value neutral', neutral(RENDERED)],
		['no value at all', edit({})],
	])('returns the input bit for bit with %s', (_name, settings) => {
		for (const src of [ramp(), colours()]) {
			const out = renderReference(src, settings)

			expect(out).toEqual(src)
			expect(out.data).not.toBe(src.data)
		}
	})

	it('changes no 8-bit level when only the crop differs from neutral', () => {
		const src = ramp()
		const out = renderReference(src, { ...neutral(RENDERED), crop: { cx: 0, cy: 0, w: 10, h: 1, angle: 0 } })

		expect(reds(out).map((value) => Math.round(value * 255))).toEqual(Array.from({ length: LEVELS }, (_, level) => level))
	})

	it('renders an empty picture', () => {
		expect(renderReference(row([]), edit({ exposure: 1 }))).toEqual(row([]))
	})

	// spec: EDIT-002.3
	it('doubles a linear mid-grey with Exposure +1 and leaves the input alone', () => {
		const src = row([toSrgb(grey(MID_GREY))])
		const before = Float32Array.from(src.data)
		const [red = 0, green = 0, blue = 0] = renderReference(src, edit({ exposure: 1 })).data

		toLinear([red, green, blue]).forEach((channel) => expect(channel).toBeCloseTo(2 * MID_GREY, 6))
		expect(src.data).toEqual(before)
	})

	// spec: EDIT-002.3
	it.each([
		['exposure', [-5, -2, -1, 0, 1, 2, 5], () => 1],
		['contrast', [-100, -50, 0, 50, 100], (value: number) => Math.sign(value - 0.46)],
	] as const)('moves a ramp monotonically with %s and stays in range', (id, positions, directionAt) => {
		const src = reds(ramp())
		const renders = positions.map((position) => reds(renderReference(ramp(), edit({ [id]: position }))))

		for (const [index, value] of src.entries()) {
			const moved = renders.map((render) => directionAt(value) * (render[index] ?? Number.NaN))
			expect(moved).toEqual([...moved].sort((a, b) => a - b))
		}
		for (const render of renders) {
			expect(render).toEqual([...render].sort((a, b) => a - b))
			expect(render.every((value) => value >= 0 && value <= 1)).toBe(true)
		}
		// A mid-tone below the pivot really moves between the ends.
		expect(renders[0]?.[90]).not.toBeCloseTo(renders.at(-1)?.[90] ?? Number.NaN, 2)
	})

	// spec: EDIT-002.3
	it.each([
		['both up', { exposure: 5, contrast: 100 }],
		['both down', { exposure: -5, contrast: -100 }],
		['against each other', { exposure: 5, contrast: -100 }],
	])('keeps every colour in range with %s', (_name, values) => {
		const { data } = renderReference(colours(), edit(values))

		expect(data).toHaveLength(9)
		expect(data.every((value) => value >= 0 && value <= 1)).toBe(true)
	})

	it('runs the stages in registration order, each in its domain, clipped after a gamma stage', () => {
		const seen: [string, number][] = []
		const probe = (id: string, domain: Adjustment['domain'], result: number) => stage(id, domain, ([red]) => {
			seen.push([id, Number(red.toFixed(4))])
			return grey(result)
		})
		const stages = createRegistry([
			probe('first', 'linear', 4),
			probe('second', 'linear', 0.214041),
			probe('third', 'gamma', 1.5),
			probe('fourth', 'gamma', -1),
			probe('last', 'linear', 0.214041),
		])
		const out = renderReference(row([grey(0.5)]), edit({ exposure: 1 }), stages)

		expect(seen).toEqual([['first', 0.214], ['second', 4], ['third', 0.5], ['fourth', 1], ['last', 0]])
		expect(out.data[0]).toBeCloseTo(0.5, 5)
	})

	it('hands a stage the position of its pixel and every value of the edit', () => {
		const seen: [PixelContext, Readonly<Record<string, number>>][] = []
		const stages = createRegistry([stage('probe', 'linear', (rgb, values, ctx) => {
			seen.push([ctx, values])
			return rgb
		})])
		const src: PixelGrid = { source: RENDERED, width: 2, height: 2, data: new Float32Array(12) }
		renderReference(src, edit({ exposure: 1 }), stages)

		expect(seen.map(([ctx]) => [ctx.x, ctx.y])).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]])
		expect(seen[0]).toEqual([{ x: 0, y: 0, width: 2, height: 2, grayscale: false, aux: { blurSmall: 0, blurLarge: 0 } }, { ...neutral(RENDERED).values, exposure: 1 }])
	})

	it.each([
		['neutral settings', edit({})],
		['an edit', edit({ contrast: 10 })],
	])('has no head for a RAW yet, with %s', (_name, settings) => {
		const src = row([grey(0.5)], { kind: 'raw' })

		expect(() => renderReference(src, settings)).toThrow(HeadNotAvailableError)
		expect(() => renderReference(src, settings)).toThrow('head not available for the input kind raw')
	})
})

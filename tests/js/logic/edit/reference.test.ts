// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { Adjustment, Crop, EditSettings, PixelContext, Rgb, SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { toLinear, toSrgb } from '../../../../src/logic/edit/colour.ts'
import { HeadNotAvailableError, renderReference } from '../../../../src/logic/edit/reference.ts'
import { createRegistry, registry } from '../../../../src/logic/edit/registry.ts'
import { neutral, paramsOf } from '../../../../src/logic/edit/schema.ts'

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
const cropped = (crop: Crop | null, values: Record<string, number> = {}): EditSettings => ({ values, grayscale: false, crop })
const reds = (grid: PixelGrid) => Array.from(grid.data).filter((_, index) => index % 3 === 0)

function stage(id: string, domain: Adjustment['domain'], reference: Adjustment['reference']): Adjustment {
	return { id, group: 'light', domain, inputs: ['rendered'], params: [], needs: [], glsl: '', reference }
}

/** What a stage is handed at every pixel. */
function contextsOf(src: PixelGrid, values: Record<string, number> = {}, crop: Crop | null = null): readonly PixelContext[] {
	const seen: PixelContext[] = []
	const stages = createRegistry([stage('probe', 'linear', (rgb, _values, ctx) => {
		seen.push(ctx)
		return rgb
	})])
	// A slider away from neutral, so that the stages run.
	renderReference(src, { values: { contrast: 1, ...values }, grayscale: false, crop }, undefined, stages)
	return seen
}

/** The same coloured scene at any size, sixteen times as wide as high: a hazy shade, a hard edge and stripes. */
function scene(width: number): PixelGrid {
	const height = width / 16
	const data = Float32Array.from({ length: width * height * 3 }, (_, index) => {
		const pixel = Math.floor(index / 3)
		const u = (pixel % width + 0.5) / width
		const v = (Math.floor(pixel / width) + 0.5) / height
		const shade = 0.35 + 0.3 * v + (u > 0.6 ? 0.2 : 0)
		return shade + 0.08 * Math.sin(2 * Math.PI * 60 * u) - 0.05 * (index % 3)
	})
	return { source: RENDERED, width, height, data }
}

/** The picture at half the size, each pixel the mean of four. */
function halved({ source, width, height, data }: PixelGrid): PixelGrid {
	const half = { source, width: width / 2, height: height / 2 }
	const at = (x: number, y: number, channel: number) => data[(y * width + x) * 3 + channel] ?? Number.NaN
	return {
		...half,
		data: Float32Array.from({ length: half.width * half.height * 3 }, (_, index) => {
			const pixel = Math.floor(index / 3)
			const [x, y, channel] = [2 * (pixel % half.width), 2 * Math.floor(pixel / half.width), index % 3]
			return (at(x, y, channel) + at(x + 1, y, channel) + at(x, y + 1, channel) + at(x + 1, y + 1, channel)) / 4
		}),
	}
}

/** The mean absolute difference of two pictures of one size. */
function meanDifference(a: PixelGrid, b: PixelGrid): number {
	expect(a.data).toHaveLength(b.data.length)
	return a.data.reduce((sum, value, index) => sum + Math.abs(value - (b.data[index] ?? Number.NaN)), 0) / a.data.length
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
		const out = renderReference(row([grey(0.5)]), edit({ exposure: 1 }), undefined, stages)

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
		renderReference(src, edit({ exposure: 1 }), undefined, stages)

		expect(seen.map(([ctx]) => [ctx.x, ctx.y])).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]])
		expect(seen[0]).toEqual([{
			x: 0,
			y: 0,
			width: 2,
			height: 2,
			grayscale: false,
			luminance: 0,
			neighbours: 0,
			frame: { x: -0.5, y: -0.5 },
			aux: { blurSmall: 0, blurLarge: 0, darkChannel: 0, airlight: [0.5, 0.5, 0.5] },
		}, { ...neutral(RENDERED).values, exposure: 1 }])
	})

	it('hands a stage the encoded luminance of the source pixel and of its four neighbours, which repeat at the edge', () => {
		const levels = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1]
		const src: PixelGrid = { source: RENDERED, width: 3, height: 3, data: Float32Array.from(levels.flatMap(grey)) }
		const seen = contextsOf(src, { exposure: 1 })

		expect(seen[4]?.luminance).toBeCloseTo(0.5, 6)
		expect(seen[4]?.neighbours).toBeCloseTo((0.2 + 0.4 + 0.6 + 0.8) / 4, 6)
		expect(seen[0]?.neighbours).toBeCloseTo((0.1 + 0.2 + 0.1 + 0.4) / 4, 6)
		expect(seen[8]?.neighbours).toBeCloseTo((0.8 + 1 + 0.6 + 1) / 4, 6)
	})

	it.each([
		[512, 1],
		[1024, 1],
		[1536, 1.5],
		[2048, 2],
	])('looks for the neighbours in a picture of %i px one pixel of the 1024 px preview away, at least one of its own', (width, distance) => {
		const spot = 200
		const seen = contextsOf(row(Array.from({ length: width }, (_, x) => grey(x === spot ? 1 : 0))))
		// Above and below lie outside this one-row picture, so the pixel itself stands in for them.
		const at = (offset: number) => 4 * (seen[spot + offset]?.neighbours ?? Number.NaN)
		const part = distance % 1

		expect(at(Math.floor(distance))).toBeCloseTo(1 - part, 6)
		expect(at(-Math.floor(distance))).toBeCloseTo(1 - part, 6)
		expect(at(Math.floor(distance) + 1)).toBeCloseTo(part, 6)
		expect(at(Math.floor(distance) + 2)).toBeCloseTo(0, 6)
	})

	it('hands a stage its place in the crop, from the centre to the edges at 1', () => {
		const src: PixelGrid = { source: RENDERED, width: 8, height: 4, data: new Float32Array(96) }
		const whole = contextsOf(src)
		const cropped = contextsOf(src, {}, { cx: 2, cy: 1, w: 4, h: 2, angle: 0 })
		const turned = contextsOf(src, {}, { cx: 0, cy: 0, w: 4, h: 2, angle: 90 })

		expect(whole[0]?.frame).toEqual({ x: -0.875, y: -0.75 })
		expect(whole.at(-1)?.frame).toEqual({ x: 0.875, y: 0.75 })
		expect(cropped[2 * 8 + 4]?.frame).toEqual({ x: -0.75, y: -0.5 })
		expect(cropped.at(-1)?.frame).toEqual({ x: 0.75, y: 0.5 })
		// A pixel half right of and one and a half below the centre, on the turned axes.
		expect(turned[3 * 8 + 4]?.frame?.x).toBeCloseTo(1.5 / 2, 9)
		expect(turned[3 * 8 + 4]?.frame?.y).toBeCloseTo(-0.5, 9)
	})

	it('names every parameter of a rendered picture in exactly one registered stage', () => {
		const named = registry.ordered('rendered').flatMap((adjustment) => adjustment.params.map((spec) => spec.id))

		expect(named.toSorted()).toEqual(paramsOf('rendered').map((spec) => spec.id).toSorted())
	})

	it.each(paramsOf('rendered').map((spec) => [spec.id, spec] as const))('changes the picture with the slider %s', (id, spec) => {
		// Midpoint and Feather shape a vignette that is there.
		const base: Record<string, number> = spec.parent === undefined ? {} : { [spec.parent]: -100 }
		const before = renderReference(scene(256), edit(base))
		const after = renderReference(scene(256), edit({ ...base, [id]: spec.max }))

		expect(meanDifference(before, after)).toBeGreaterThan(1 / 255)
	})

	it.each([
		['texture', 1],
		['clarity', 3],
		['dehaze', 3],
		['vignette', 3],
		['sharpening', 0.5],
	])('gives the same look at 512 px and at 1024 px with %s at +60', (id, effect) => {
		const [small, large] = [scene(512), scene(1024)]
		const settings = edit({ [id]: 60 })
		const [out, outLarge] = [renderReference(small, settings), renderReference(large, settings)]

		expect(meanDifference(out, halved(outLarge))).toBeLessThanOrEqual(2 / 255)
		// The slider does something here, so that equal looks are no accident.
		expect(meanDifference(out, small)).toBeGreaterThan(effect / 255)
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

describe('renderReference with an output size', () => {
	/** Four by two pixels, every channel another number. */
	const wide: PixelGrid = { source: RENDERED, width: 4, height: 2, data: Float32Array.from({ length: 24 }, (_, index) => index / 23) }
	const rgbAt = ({ width, data }: PixelGrid, x: number, y: number) => Array.from(data.slice((y * width + x) * 3, (y * width + x) * 3 + 3))
	const expectClose = (actual: PixelGrid, expected: readonly number[]) => {
		expect(actual.data).toHaveLength(expected.length)
		actual.data.forEach((value, index) => expect(value, `value ${index}`).toBeCloseTo(expected[index] ?? Number.NaN, 6))
	}

	it('gives the input bit for bit at its own size without a crop', () => {
		expect(renderReference(wide, edit({}), { width: 4, height: 2 })).toEqual(wide)
	})

	it('gives the left half for a crop of the left half', () => {
		const out = renderReference(wide, cropped({ cx: -1, cy: 0, w: 2, h: 2, angle: 0 }), { width: 2, height: 2 })

		expect(out).toEqual({
			source: RENDERED,
			width: 2,
			height: 2,
			data: Float32Array.from([[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([x = 0, y = 0]) => rgbAt(wide, x, y))),
		})
	})

	it('turns the picture counter-clockwise under the frame for a positive angle', () => {
		const [red, green, blue, white]: Rgb[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]]
		const square: PixelGrid = { source: RENDERED, width: 2, height: 2, data: Float32Array.from([red, green, blue, white].flatMap((rgb) => rgb ?? [])) }
		const size = { width: 2, height: 2 }
		const turned = (angle: number) => renderReference(square, cropped({ cx: 0, cy: 0, w: 2, h: 2, angle }), size)

		expectClose(turned(90), [green, white, red, blue].flatMap((rgb) => rgb ?? []))
		expectClose(turned(-90), [blue, red, white, green].flatMap((rgb) => rgb ?? []))
	})

	it('samples bilinearly at half the size', () => {
		const out = renderReference(wide, edit({}), { width: 2, height: 1 })
		const mean = (left: number, channel: number) => [[left, 0], [left + 1, 0], [left, 1], [left + 1, 1]]
			.reduce((sum, [x = 0, y = 0]) => sum + (rgbAt(wide, x, y)[channel] ?? Number.NaN), 0) / 4

		expectClose(out, [0, 2].flatMap((left) => [0, 1, 2].map((channel) => mean(left, channel))))
	})

	it('repeats the edge between the outermost pixels and the border', () => {
		const out = renderReference(row([[0, 0, 0], [1, 1, 1]]), edit({}), { width: 8, height: 1 })

		expect(reds(out)).toEqual([0, 0, 0.125, 0.375, 0.625, 0.875, 1, 1])
	})

	it('leaves a place outside the photo black', () => {
		const out = renderReference(row([[1, 1, 1]]), cropped({ cx: 0.5, cy: 0, w: 2, h: 1, angle: 0 }, { exposure: 1 }), { width: 2, height: 1 })

		expect(Array.from(out.data)).toEqual([1, 1, 1, 0, 0, 0])
	})

	it('runs the stages on what the crop shows, with the vignette on the crop', () => {
		const flat: PixelGrid = { source: RENDERED, width: 8, height: 4, data: new Float32Array(96).fill(0.5) }
		const crop: Crop = { cx: -2, cy: 0, w: 4, h: 4, angle: 0 }
		const out = reds(renderReference(flat, cropped(crop, { vignette: -100 }), { width: 4, height: 4 }))

		expect(out).toEqual([...out].reverse())
		expect(out[0]).toBeLessThan(out[5] ?? Number.NaN)
		// The same places drawn on the whole picture.
		const whole = reds(renderReference(flat, cropped(crop, { vignette: -100 })))
		expect(out.slice(0, 4)).toEqual(whole.slice(0, 4))
	})

	it('gives an empty picture for no output and black for no input', () => {
		expect(renderReference(wide, edit({ exposure: 1 }), { width: 0, height: 0 }).data).toHaveLength(0)
		expect(renderReference(row([]), edit({ exposure: 1 }), { width: 1, height: 1 }).data).toEqual(new Float32Array(3))
	})

	it('has no head for a RAW yet', () => {
		expect(() => renderReference(row([grey(0.5)], { kind: 'raw' }), edit({}), { width: 1, height: 1 })).toThrow(HeadNotAvailableError)
	})
})

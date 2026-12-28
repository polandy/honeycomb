// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'
import type { PixelContext, Rgb } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { grayscale } from '../../../../src/logic/edit/adjustments/grayscale.ts'
import { luminance } from '../../../../src/logic/edit/colour.ts'
import { renderReference } from '../../../../src/logic/edit/reference.ts'
import { registry } from '../../../../src/logic/edit/registry.ts'

const CTX: PixelContext = { x: 0, y: 0, width: 1, height: 1, aux: {} }
const ON: PixelContext = { ...CTX, grayscale: true }
/** Every hue at several strengths, black and white included. */
const RAMP: readonly Rgb[] = [0, 0.25, 0.5, 0.75, 1].flatMap((r) => [0, 0.25, 0.5, 0.75, 1]
	.flatMap((g) => [0, 0.25, 0.5, 0.75, 1].map((b): Rgb => [r, g, b])))

const picture = (): PixelGrid => ({ source: { kind: 'rendered' }, width: RAMP.length, height: 1, data: Float32Array.from(RAMP.flat()) })
const render = (values: Record<string, number>, isOn: boolean) => Array.from(renderReference(picture(), { values, grayscale: isOn, crop: null }).data)

describe('black and white', () => {
	it('is a stage without a slider, last of the colour stages, for both input kinds', () => {
		expect(grayscale.params).toEqual([])
		expect(grayscale.inputs).toEqual(['rendered', 'raw'])
		expect(registry.byGroup('colour', 'rendered').map((stage) => stage.id)).toEqual(['whiteBalance', 'vibrance', 'grayscale'])
		expect(registry.byGroup('colour', 'raw').map((stage) => stage.id)).toEqual(['vibrance', 'grayscale'])
	})

	it('returns the colour bit for bit while off', () => {
		for (const rgb of RAMP) {
			expect(grayscale.reference(rgb, {}, CTX)).toEqual(rgb)
			expect(grayscale.reference(rgb, {}, { ...CTX, grayscale: false })).toEqual(rgb)
		}
	})

	it('turns a colour into the grey of its luminance while on', () => {
		for (const rgb of RAMP) {
			const value = luminance(rgb)
			expect(grayscale.reference(rgb, {}, ON)).toEqual([value, value, value])
		}
	})

	// spec: EDIT-002.5
	it('equals Saturation -100 within 1 of 255', () => {
		const byStage = render({}, true)
		const bySlider = render({ saturation: -100 }, false)

		expect(byStage).not.toEqual(render({}, false))
		byStage.forEach((value, index) => expect(Math.abs(value - (bySlider[index] ?? Number.NaN)) * 255).toBeLessThan(1))
	})

	// spec: EDIT-002.5
	it('wins over Saturation and Vibrance', () => {
		expect(render({ saturation: 100, vibrance: 100 }, true)).toEqual(render({}, true))
		expect(render({ saturation: -50, vibrance: -100 }, true)).toEqual(render({}, true))
	})
})

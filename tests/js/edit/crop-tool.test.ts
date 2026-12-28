// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AspectId } from '../../../src/edit/crop-shape.ts'
import type { Crop } from '../../../src/logic/edit/schema.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'

import { describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { useCropTool } from '../../../src/edit/crop-tool.ts'
import { fit, isValid, maxRect } from '../../../src/logic/edit/geometry.ts'

const LANDSCAPE: Size = { width: 600, height: 400 }
const PORTRAIT: Size = { width: 400, height: 600 }
const WIDE: Size = { width: 1200, height: 400 }
const crop = (cx: number, cy: number, w: number, h: number, angle = 0): Crop => ({ cx, cy, w, h, angle })

/** The tools over a crop that follows them. */
function tools(start: Crop | null = null, photo: Size | null = LANDSCAPE) {
	const kept = shallowRef(start)
	const size = shallowRef(photo)
	const changes: (Crop | null)[] = []
	const reset = vi.fn(() => {
		kept.value = null
	})
	const tool = useCropTool({
		crop: () => kept.value,
		size: () => size.value,
		change: (next) => {
			changes.push(next)
			kept.value = next
		},
		turn: vi.fn(),
		flip: vi.fn(),
		reset,
	})
	const shape = () => tool.frame.value!.w / tool.frame.value!.h
	return { tool, kept, size, changes, reset, shape }
}

describe('the aspect chips', () => {
	// spec: EDIT-005.3
	it.each([
		['original', 1.5],
		['1:1', 1],
		['4:3', 4 / 3],
		['3:2', 1.5],
		['16:9', 16 / 9],
	] as const)('%s gives the largest valid frame at the current angle', (id, ratio) => {
		for (const angle of [0, 5, -45]) {
			const { tool, shape } = tools(fit(crop(50, 20, 200, 100, angle), LANDSCAPE))

			tool.pick(id)

			expect(shape()).toBeCloseTo(ratio, 9)
			expect(tool.frame.value).toEqual(maxRect(ratio, angle, LANDSCAPE))
			expect(isValid(tool.frame.value!, LANDSCAPE)).toBe(true)
			expect(tool.chip.value).toBe(id)
			expect(tool.aspect.value).toBeCloseTo(ratio, 9)
		}
	})

	// spec: EDIT-005.3
	it('Free leaves the frame as it is and lets go of its shape', () => {
		const { tool, kept } = tools()
		tool.pick('1:1')
		const square = kept.value

		tool.pick('free')

		expect(kept.value).toEqual(square)
		expect([tool.chip.value, tool.aspect.value]).toEqual(['free', null])
	})

	// spec: EDIT-005.3
	it('stand upright on a portrait photo and on an upright frame, and lie on a very wide one', () => {
		const portrait = tools(null, PORTRAIT)
		portrait.tool.pick('16:9')
		expect(portrait.shape()).toBeCloseTo(9 / 16, 9)
		portrait.tool.pick('1:1')
		portrait.tool.pick('4:3')
		expect(portrait.shape()).toBeCloseTo(3 / 4, 9)
		portrait.tool.pick('original')
		expect(portrait.kept.value).toBeNull()

		const wide = tools(null, WIDE)
		wide.tool.pick('4:3')
		expect(wide.kept.value).toEqual(maxRect(4 / 3, 0, WIDE))
	})

	// spec: EDIT-005.3
	it('the swap turns the shape of any frame, chip or not, as large as fits', () => {
		const chip = tools()
		chip.tool.pick('4:3')
		chip.tool.swap()
		expect([chip.kept.value!.w, chip.kept.value!.h]).toEqual([expect.closeTo(300, 9), 400])
		expect(chip.tool.chip.value).toBe('4:3')
		expect(chip.tool.aspect.value).toBeCloseTo(3 / 4, 9)

		const free = tools(crop(10, 10, 200, 100, 8))
		free.tool.swap()
		expect(free.shape()).toBeCloseTo(0.5, 9)
		expect(free.kept.value).toEqual(maxRect(0.5, 8, LANDSCAPE))
		expect(free.tool.chip.value).toBe('free')
	})

	it('lets go of a shape an undo took away', () => {
		const { tool, kept } = tools()
		tool.pick('1:1')

		kept.value = crop(0, 0, 200, 100)

		expect([tool.chip.value, tool.aspect.value]).toEqual(['free', null])
	})
})

describe('Straighten', () => {
	// spec: EDIT-005.4
	it('keeps the shape and stays valid from -45 to +45 degrees in steps of 0.1', () => {
		const { tool, shape } = tools(crop(120, 60, 300, 200))
		for (let step = -450; step <= 450; step++) {
			tool.straighten(step / 10)
			expect(tool.frame.value!.angle).toBe(step / 10)
			expect(shape()).toBeCloseTo(1.5, 9)
			expect(isValid(tool.frame.value!, LANDSCAPE)).toBe(true)
		}
	})

	// spec: EDIT-005.4
	it('gives the frame its size again on the way back, over many moves', () => {
		const start = crop(120, 60, 300, 200)
		const { tool, kept } = tools(start)

		for (const angle of [10, 30, 45, 20, -45, -3, 0]) {
			tool.straighten(angle)
		}

		expect(kept.value).toEqual(start)
	})

	// spec: EDIT-005.4
	it('begins with no crop and ends with none', () => {
		const { tool, kept } = tools()
		tool.straighten(5)
		expect(kept.value?.w).toBeLessThan(600)

		tool.straighten(0)

		expect(kept.value).toBeNull()
	})

	it('starts from the frame another control made', () => {
		const { tool, kept } = tools(crop(0, 0, 600, 300))
		tool.straighten(20)
		tool.drag(crop(0, 0, 100, 100, 20))

		tool.straighten(0)

		expect(kept.value).toEqual(crop(0, 0, 100, 100))
	})

	it('starts from the whole photo after a turn', () => {
		const { tool, size, kept } = tools()
		tool.straighten(5)
		tool.straighten(0)
		size.value = PORTRAIT

		tool.straighten(5)

		expect(kept.value).toEqual(fit(crop(0, 0, 400, 600, 5), PORTRAIT))
	})
})

describe('the crop that is kept', () => {
	it('is none for the whole photo at no angle, and one for the whole shape at an angle', () => {
		const { tool, changes } = tools(crop(0, 0, 200, 200))

		tool.drag(crop(0, 0, 600, 400))
		tool.drag(crop(0, 0, 599.8, 399.8))
		tool.drag(crop(0, 0, 599, 400))

		expect(changes).toEqual([null, null, crop(0, 0, 599, 400)])
	})

	// spec: EDIT-005.6
	it('is taken away by Reset crop, with the picked chip', () => {
		const { tool, reset } = tools()
		tool.pick('16:9')

		tool.reset()

		expect(reset).toHaveBeenCalledOnce()
		expect(tool.chip.value).toBe('free')
		tool.pick('16:9')
		tool.start()
		expect(tool.chip.value).toBe('free')
	})

	it('waits for the photo', () => {
		const { tool, changes } = tools(null, null)

		const act: AspectId = '1:1'
		tool.pick(act)
		tool.straighten(5)
		tool.swap()

		expect([changes, tool.frame.value, tool.aspect.value]).toEqual([[], null, null])
	})
})

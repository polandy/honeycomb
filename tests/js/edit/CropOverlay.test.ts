// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Crop } from '../../../src/logic/edit/schema.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CropOverlay from '../../../src/edit/CropOverlay.vue'

const SIZE = { width: 600, height: 400 }
const START = 'start'
const END = 'end'
const crop = (cx: number, cy: number, w: number, h: number, angle = 0): Crop => ({ cx, cy, w, h, angle })
/** The frame a drag starts with, sent as it is when the pointer has just crossed the slop. */
const BEGUN = crop(0, 0, 200, 100)

/** The frame on a stage of 1000 × 800 at half size; it follows its own changes, and `log` holds what it said. */
function mountOverlay(props: Partial<InstanceType<typeof CropOverlay>['$props']> = {}) {
	const log: (string | Crop)[] = []
	const captured: number[] = []
	const wrapper = mount(CropOverlay, {
		attachTo: document.body,
		props: {
			crop: BEGUN,
			size: SIZE,
			aspect: null,
			view: { stage: { width: 1000, height: 800 }, centre: { x: 0, y: 0 }, scale: 0.5 },
			dragging: false,
			waitText: null,
			onChange: (next: Crop) => {
				log.push(next)
				void wrapper.setProps({ crop: next })
			},
			onGestureStart: () => void log.push(START),
			onGestureEnd: () => void log.push(END),
			...props,
		},
	})
	const root = wrapper.element as HTMLElement // cast: the root is a div
	root.setPointerCapture = (id) => void captured.push(id)
	/** Sends a pointer event to what is named, or to the overlay outside the frame. */
	const pointer = (type: string, x: number, y: number, { on, ...init }: PointerEventInit & { on?: string } = {}) => {
		const target = on === undefined ? root : wrapper.get(on).element
		target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y, ...init }))
	}
	/** Drags from the named part: past the slop, then by the way. */
	const drag = (on: string | undefined, x: number, y: number) => {
		pointer('pointerdown', 500, 400, on === undefined ? {} : { on })
		pointer('pointermove', 500, 404)
		pointer('pointermove', 500 + x, 404 + y)
		pointer('pointerup', 500 + x, 404 + y)
	}
	const handle = (name: string) => `[aria-label="${name}"]`
	return { wrapper, log, captured, pointer, drag, handle }
}

describe('the handles', () => {
	// spec: EDIT-005.8
	it('are eight named buttons of 44 px in the tab order, clockwise from the top left', () => {
		const { wrapper } = mountOverlay()
		const handles = wrapper.findAll<HTMLElement>('[role=button]')

		expect(handles.map((each) => each.attributes('aria-label'))).toEqual(['Top left corner', 'Top edge', 'Top right corner', 'Right edge', 'Bottom right corner', 'Bottom edge', 'Bottom left corner', 'Left edge'])
		for (const each of handles) {
			expect(each.attributes('tabindex')).toBe('0')
			expect(Math.min(parseFloat(each.element.style.width), parseFloat(each.element.style.height))).toBeGreaterThanOrEqual(44)
			expect(each.attributes()).toMatchObject({ 'data-tip': each.attributes('aria-label'), 'data-tip-hover-only': '' })
		}
	})

	// spec: EDIT-005.1
	it('stop at the edge of the photo when dragged far outside, as one gesture', () => {
		const { log, drag, handle, captured } = mountOverlay()

		drag(handle('Bottom right corner'), 9000, 9000)

		expect(log).toEqual([START, BEGUN, crop(100, 75, 400, 250), END])
		expect(captured).toEqual([1])
	})

	// spec: EDIT-005.1
	it('keep the frame at its smallest size', () => {
		const { log, drag, handle } = mountOverlay()

		drag(handle('Right edge'), -9000, 0)

		expect(log.at(-2)).toEqual(crop(-76, 0, 48, 100))
	})

	// spec: EDIT-005.1
	it('move the free side of a corner whose other side is at the edge', () => {
		const { log, drag, handle } = mountOverlay({ crop: crop(0, 0, 600, 400) })

		drag(handle('Top left corner'), -50, 50)

		expect(log.at(-2)).toEqual(crop(0, 50, 600, 300))
	})

	// spec: EDIT-005.3
	it('keep the shape of a picked aspect', () => {
		const { log, drag, handle } = mountOverlay({ aspect: 2 })

		drag(handle('Bottom right corner'), 20, 0)

		expect(log.at(-2)).toEqual(crop(20, 10, 240, 120))
	})

	// spec: EDIT-005.8
	it('move by the arrow keys, each press one gesture, and leave other keys alone', async () => {
		const { wrapper, log, handle } = mountOverlay()
		const left = wrapper.get(handle('Left edge'))

		await left.trigger('keydown', { key: 'ArrowRight' })
		await left.trigger('keydown', { key: 'ArrowLeft', shiftKey: true })
		expect(log).toEqual([START, crop(3, 0, 194, 100), END, START, crop(-12, 0, 224, 100), END])

		const [arrow, tab, step] = [new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }), new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }), new KeyboardEvent('keydown', { key: 'ArrowUp', ctrlKey: true, cancelable: true })]
		;[arrow, tab, step].forEach((event) => left.element.dispatchEvent(event))
		expect([arrow, tab, step].map((event) => event.defaultPrevented)).toEqual([true, false, false])
	})
})

describe('a drag', () => {
	// spec: EDIT-005.2
	it('inside the frame moves it and stops at the edge of the photo', () => {
		const { log, drag } = mountOverlay()

		drag('.crop-overlay__inside', 9000, 10)

		expect(log).toEqual([START, BEGUN, crop(200, 20, 200, 100), END])
	})

	it('follows the first move at once, less the way that made it a drag', () => {
		const { log, pointer, handle } = mountOverlay()
		pointer('pointerdown', 500, 400, { on: handle('Bottom edge') })
		pointer('pointermove', 500, 424)
		pointer('pointerup', 500, 424)

		expect(log).toEqual([START, crop(0, 20, 200, 140), END])
	})

	it('outside the frame does nothing, and neither does a press that hardly moves', () => {
		const { log, drag, pointer, handle } = mountOverlay()

		drag(undefined, 100, 100)
		pointer('pointerdown', 500, 400, { on: handle('Top edge') })
		pointer('pointermove', 502, 401)
		pointer('pointerup', 502, 401)
		pointer('pointerdown', 500, 400, { on: handle('Top edge'), button: 2, pointerType: 'mouse' })
		pointer('pointermove', 500, 450)

		expect(log).toEqual([])
	})

	it('ends when a second finger comes, whose pinch leaves the frame alone', () => {
		const { log, pointer, handle } = mountOverlay()
		pointer('pointerdown', 500, 400, { on: handle('Bottom edge') })
		pointer('pointermove', 500, 404)
		pointer('pointermove', 500, 414)
		const frame = log.at(-1)

		pointer('pointerdown', 600, 400, { on: '.crop-overlay__inside', pointerId: 2, isPrimary: false })
		pointer('pointermove', 700, 400, { pointerId: 2, isPrimary: false })
		pointer('pointermove', 500, 500)
		pointer('pointerup', 700, 400, { pointerId: 2, isPrimary: false })
		pointer('pointermove', 500, 550)
		pointer('pointerup', 500, 550)
		expect(log).toEqual([START, BEGUN, frame, END])

		// A new first finger is not mistaken for a second one.
		pointer('pointerdown', 500, 400, { on: handle('Bottom edge'), pointerId: 5 })
		pointer('pointermove', 500, 404, { pointerId: 5 })
		expect(log.at(-2)).toBe(START)
	})

	it.each(['pointercancel', 'lostpointercapture'])('ends once when the browser takes the pointer (%s)', (type) => {
		const { log, pointer, handle } = mountOverlay()
		pointer('pointerdown', 500, 400, { on: handle('Bottom edge') })
		pointer('pointermove', 500, 404)

		pointer(type, 500, 404)
		pointer('pointerup', 500, 404)

		expect(log).toEqual([START, BEGUN, END])
	})

	it('ends when a save starts, and none begins until it is over', async () => {
		const { wrapper, log, pointer, drag, handle } = mountOverlay()
		pointer('pointerdown', 500, 400, { on: handle('Bottom edge') })
		pointer('pointermove', 500, 404)

		await wrapper.setProps({ waitText: 'Saving…' })
		pointer('pointerup', 500, 404)
		drag(handle('Bottom edge'), 0, 20)
		await wrapper.get(handle('Bottom edge')).trigger('keydown', { key: 'ArrowUp' })

		expect(log).toEqual([START, BEGUN, END])
		expect(wrapper.get(handle('Bottom edge')).attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Saving…' })
	})

	it('ends when the tool closes', () => {
		const { wrapper, log, pointer, handle } = mountOverlay()
		pointer('pointerdown', 500, 400, { on: handle('Bottom edge') })
		pointer('pointermove', 500, 404)

		wrapper.unmount()

		expect(log).toEqual([START, BEGUN, END])
	})
})

describe('the look of the frame', () => {
	it('shows the thirds during a gesture only and dims what lies outside the frame', async () => {
		const { wrapper } = mountOverlay()
		expect(wrapper.findAll('.crop-overlay__third')).toHaveLength(0)
		expect(wrapper.get<HTMLElement>('.crop-overlay__shade').element.style.clipPath).toContain('450px 375px, 550px 375px, 550px 425px, 450px 425px')

		await wrapper.setProps({ dragging: true })

		expect(wrapper.findAll('.crop-overlay__third')).toHaveLength(4)
	})
})

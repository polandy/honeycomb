// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EditSlider from '../../../src/edit/EditSlider.vue'
import { PARAMS } from '../../../src/logic/edit/schema.ts'

/** The width of the stubbed track: 2 px per step of a slider from −100 to 100. */
const TRACK = 400
const START = 'start'
const END = 'end'

/** A slider that follows its own changes, and the log of what it said. */
function mountSlider(id: string, value: number, { neutral = 0, disabled = false } = {}) {
	const log: (string | number)[] = []
	const captured: number[] = []
	const wrapper = mount(EditSlider, {
		attachTo: document.body,
		props: {
			spec: PARAMS.find((spec) => spec.id === id)!,
			value,
			neutral,
			disabled,
			onChange: (next: number) => {
				log.push(next)
				void wrapper.setProps({ value: next })
			},
			onGestureStart: () => void log.push(START),
			onGestureEnd: () => void log.push(END),
		},
	})
	const row = wrapper.element as HTMLElement // cast: the root is the label
	row.setPointerCapture = (pointer) => void captured.push(pointer)
	const rail = wrapper.get('.edit-slider__rail').element
	rail.getBoundingClientRect = () => new DOMRect(0, 0, TRACK, 4)
	/** Sends a pointer event to the row; a move holds the button unless told otherwise. */
	const pointer = (type: string, clientX: number, init: PointerEventInit & { time?: number } = {}) => {
		const event = new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, pointerType: 'touch', clientX, clientY: 20, buttons: type === 'pointermove' ? 1 : 0, ...init })
		Object.defineProperty(event, 'timeStamp', { value: init.time ?? 0 })
		row.dispatchEvent(event)
	}
	return { wrapper, log, captured, pointer, input: wrapper.get('input'), fill: wrapper.get<HTMLElement>('.edit-slider__fill') }
}

describe('EditSlider', () => {
	// spec: EDIT-004.5
	it('shows and speaks the same value text in a column of a fixed width', async () => {
		const { wrapper, input } = mountSlider('contrast', 0)
		const column = wrapper.get<HTMLElement>('.edit-slider__value')

		for (const [value, text] of [[0, '0'], [-12, '−12'], [-100, '−100']] as const) {
			await wrapper.setProps({ value })
			expect(column.text()).toBe(text)
			expect(input.attributes('aria-valuetext')).toBe(text)
			expect(column.element.style.minWidth).toBe('5ch')
		}
		expect(input.attributes('aria-label')).toBe('Contrast')
	})

	// spec: EDIT-004.5
	it.each([
		['ArrowRight', false, 11],
		['ArrowUp', false, 11],
		['ArrowLeft', false, 9],
		['ArrowDown', false, 9],
		['ArrowRight', true, 20],
		['ArrowLeft', true, 0],
		['Home', false, -100],
		['End', false, 100],
	])('moves by %s (Shift: %s) as one gesture', async (key, shiftKey, value) => {
		const { log, input } = mountSlider('contrast', 10)

		await input.trigger('keydown', { key, shiftKey })

		expect(log).toEqual([START, value, END])
	})

	// spec: EDIT-004.5
	it('steps Exposure by 0.05 and stops at the end of the range', async () => {
		const { log, input } = mountSlider('exposure', 4.9)

		await input.trigger('keydown', { key: 'ArrowRight' })
		await input.trigger('keydown', { key: 'ArrowRight', shiftKey: true })
		await input.trigger('keydown', { key: 'ArrowRight' })

		expect(log).toEqual([START, 4.95, END, START, 5, END])
	})

	it('leaves other keys and key combinations to the page', async () => {
		const { log, input } = mountSlider('contrast', 10)
		const pass = (init: KeyboardEventInit) => input.element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))

		expect(pass({ key: 'ArrowRight' })).toBe(false)
		expect(pass({ key: 'a' })).toBe(true)
		expect(pass({ key: 'ArrowRight', altKey: true })).toBe(true)
		expect(log).toEqual([START, 11, END])
	})

	// spec: EDIT-004.6
	it('returns to the neutral value of the kind on a double-click, as one gesture', async () => {
		const { wrapper, log } = mountSlider('sharpening', 90, { neutral: 40 })

		await wrapper.trigger('dblclick')

		expect(log).toEqual([START, 40, END])
	})

	// spec: EDIT-004.6
	it('returns to neutral once on a double tap, although the browser sends a double-click too', async () => {
		const { wrapper, log, pointer } = mountSlider('contrast', 30)

		for (const time of [1000, 1200]) {
			pointer('pointerdown', 50, { time })
			pointer('pointerup', 50, { time })
		}
		await wrapper.trigger('dblclick')

		expect(log).toEqual([START, 0, END])
	})

	// spec: EDIT-004.6
	it('takes two slow taps for no double tap', () => {
		const { log, pointer } = mountSlider('contrast', 30)

		for (const time of [1000, 2000, 2100]) {
			pointer('pointerdown', 50, { time })
			pointer('pointerup', 50, { time })
		}

		expect(log).toEqual([START, 0, END])
	})

	// spec: EDIT-004.5
	it('drags from where the value is, as one gesture that follows the pointer out of the row', () => {
		const { wrapper, log, captured, pointer, input } = mountSlider('contrast', 10)

		pointer('pointerdown', 100)
		pointer('pointermove', 110)
		pointer('pointermove', 112)
		pointer('pointermove', 150)
		pointer('pointermove', 5000)
		pointer('pointerup', 5000)
		pointer('pointermove', 120)

		expect(log).toEqual([START, 13, 14, 33, 100, END])
		expect(captured).toEqual([1])
		expect(document.activeElement).toBe(input.element)
		wrapper.unmount()
	})

	// spec: EDIT-004.5
	it('forgets a press that was released outside the row, also when a new one is dragged in', () => {
		const { wrapper, log, captured, pointer } = mountSlider('contrast', 0)

		pointer('pointerdown', 100, { pointerType: 'mouse' })
		document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse' }))
		pointer('pointermove', 150, { pointerType: 'mouse', buttons: 0 })
		pointer('pointermove', 200, { pointerType: 'mouse' })
		wrapper.unmount()

		expect(log).toEqual([])
		expect(captured).toEqual([])
	})

	// spec: EDIT-004.5
	it('moves nothing and ends a drag once no button is held, although no release was seen', () => {
		const pressed = mountSlider('contrast', 0)
		pressed.pointer('pointerdown', 100)
		pressed.pointer('pointermove', 150, { buttons: 0 })
		pressed.pointer('pointermove', 200)
		const dragged = mountSlider('contrast', 0)
		dragged.pointer('pointerdown', 100)
		dragged.pointer('pointermove', 110)
		dragged.pointer('pointermove', 200, { buttons: 0 })

		expect(pressed.log).toEqual([])
		expect(dragged.log).toEqual([START, 3, END])
	})

	// spec: EDIT-004.5
	it.each(['pointercancel', 'lostpointercapture'])('ends the gesture once on %s', (type) => {
		const { wrapper, log, pointer } = mountSlider('contrast', 0)

		pointer('pointerdown', 100)
		pointer('pointermove', 110)
		pointer('pointermove', 130)
		pointer(type, 130)
		pointer('pointerup', 130)
		wrapper.unmount()

		expect(log).toEqual([START, 3, 13, END])
	})

	it('keeps dragging when the row takes the capture a finger gave to the word under it', () => {
		const { wrapper, log, pointer } = mountSlider('contrast', 0)

		pointer('pointerdown', 100)
		pointer('pointermove', 110)
		wrapper.get('.edit-slider__label').element.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 1 }))
		pointer('pointermove', 164)
		pointer('pointerup', 164)

		expect(log).toEqual([START, 3, 30, END])
	})

	it('leaves no gesture open when a save starts or the row goes away', async () => {
		const saving = mountSlider('contrast', 0)
		saving.pointer('pointerdown', 100)
		saving.pointer('pointermove', 110)
		await saving.wrapper.setProps({ disabled: true })
		const gone = mountSlider('contrast', 0)
		gone.pointer('pointerdown', 100)
		gone.pointer('pointermove', 110)
		gone.wrapper.unmount()

		expect(saving.log).toEqual([START, 3, END])
		expect(gone.log).toEqual([START, 3, END])
	})

	it('leaves a mostly vertical move to the scroller and ignores a second finger', () => {
		const { log, pointer } = mountSlider('contrast', 0)

		pointer('pointerdown', 100)
		pointer('pointermove', 110, { clientY: 60 })
		pointer('pointercancel', 110)
		pointer('pointerdown', 100, { pointerId: 2, isPrimary: false })
		pointer('pointermove', 200, { pointerId: 2, isPrimary: false })
		expect(log).toEqual([])

		pointer('pointerdown', 100)
		pointer('pointermove', 110)
		expect(log).toEqual([START, 3])
	})

	// spec: EDIT-004.5
	it.each([
		['contrast', 50, 0, '50%', '25%'],
		['contrast', -50, 0, '25%', '25%'],
		['contrast', 0, 0, '50%', '0%'],
		['sharpening', 75, 0, '0%', '50%'],
		['sharpening', 75, 45, '30%', '20%'],
		['sharpening', 0, 45, '0%', '30%'],
	])('fills %s at %d from neutral %d', (id, value, neutral, left, width) => {
		const { fill } = mountSlider(id, value, { neutral })

		expect(fill.element.style.left).toBe(left)
		expect(fill.element.style.width).toBe(width)
	})

	// spec: EDIT-004.5
	it('puts Kelvin on its uneven track and still steps by 50', async () => {
		const { log, input, pointer } = mountSlider('temperature', 6500, { neutral: 6500 })

		expect(input.element.value).toBe('480')
		await input.trigger('keydown', { key: 'ArrowRight' })
		pointer('pointerdown', 100)
		pointer('pointermove', 204)

		expect(log).toEqual([START, 6550, END, START, 10550])
	})

	it('takes the move of a screen reader as one gesture, at least one step', async () => {
		const { log, input } = mountSlider('temperature', 2000, { neutral: 5500 })

		input.element.value = '1'
		await input.trigger('input')
		input.element.value = '960'
		await input.trigger('input')

		expect(log).toEqual([START, 2050, END, START, 50000, END])
	})

	it('stays readable and focusable, but does nothing, while a save runs', async () => {
		const { wrapper, log, input, pointer } = mountSlider('contrast', 30, { disabled: true })

		await input.trigger('keydown', { key: 'ArrowRight' })
		pointer('pointerdown', 100)
		pointer('pointermove', 150)
		pointer('pointerup', 150)
		await wrapper.trigger('dblclick')
		input.element.value = '0'
		await input.trigger('input')

		expect(log).toEqual([])
		expect(input.element.value).toBe('130')
		expect(input.attributes('aria-disabled')).toBe('true')
		expect(input.attributes('disabled')).toBeUndefined()
		expect(wrapper.get('.edit-slider__value').text()).toBe('+30')
		expect(wrapper.attributes('data-tip')).toBe('Saving…')
	})

	it('has a tooltip on hover and focus only, and no native title', () => {
		const { wrapper } = mountSlider('contrast', 0)

		expect(wrapper.attributes('data-tip')).toBe('Contrast: double-click to reset')
		expect(wrapper.attributes('data-tip-hover-only')).toBe('')
		expect(wrapper.html()).not.toContain('title=')
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import SplitHandle from '../../../src/edit/SplitHandle.vue'
import { pointer } from '../components/loupe-pointer.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()

const BOX = { left: 10, right: 290, top: 20, bottom: 220 }

function mountHandle(position = 0.5, x = 150) {
	const { wrapper, live } = mountWithEdit(SplitHandle, { position, x, box: BOX, width: 300, beforeLow: false })
	const slider = wrapper.find('[role=slider]')
	const moves = () => (wrapper.emitted('slide') ?? []).map(([to]) => to)
	const key = (name: string, shiftKey = false) => slider.trigger('keydown', { key: name, shiftKey })
	return { wrapper, live, slider, moves, key }
}

describe('SplitHandle', () => {
	// spec: EDIT-004.16, APP-002.13
	it('is a slider over the photo with its place, named, tooltipped and in the tab order', () => {
		const { slider } = mountHandle()

		expect(slider.attributes()).toMatchObject({ 'aria-label': 'Before and after divider', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '50', tabindex: '0', 'data-tip': 'Before and after divider', 'data-tip-hover-only': '' })
		expect(slider.attributes('title')).toBeUndefined()
		expect(slider.attributes('style')).toContain('left: 150px')
		expect(slider.attributes('style')).toContain('top: 20px')
		expect(slider.attributes('style')).toContain('height: 200px')
	})

	// spec: EDIT-004.16
	it.each([['ArrowRight', false, 0.52], ['ArrowLeft', false, 0.48], ['ArrowUp', false, 0.52], ['ArrowDown', false, 0.48], ['ArrowRight', true, 0.6], ['ArrowLeft', true, 0.4], ['Home', false, 0], ['End', false, 1]] as const)('moves by %s (Shift %s) to %s', async (name, shift, to) => {
		const { key, moves } = mountHandle()
		await key(name, shift)

		expect(moves()).toEqual([to])
	})

	// spec: EDIT-009.8
	it('names Before at the top, or at the bottom while the info overlay has the top, and After always at the top', async () => {
		const { wrapper, live } = mountHandle()
		const top = (which: string) => (wrapper.get<HTMLElement>(`.split-handle__label--${which}`).element.style.top)
		expect([top('before'), top('after')]).toEqual(['20px', '20px'])

		live.beforeLow = true
		await nextTick()
		expect([top('before'), top('after')]).toEqual(['220px', '20px'])
		expect(wrapper.get('.split-handle__label--before').classes()).toContain('split-handle__label--low')
	})

	it('stays between the ends, and leaves other keys alone', async () => {
		const { key, moves, slider } = mountHandle(0.95)
		await key('ArrowRight', true)
		expect(moves()).toEqual([1])

		const event = new KeyboardEvent('keydown', { key: 'a', cancelable: true })
		slider.element.dispatchEvent(event)
		expect(event.defaultPrevented).toBe(false)
		expect(moves()).toEqual([1])
	})

	it('follows a drag by the share of the photo it crosses, and only while down', async () => {
		const { slider, moves } = mountHandle()
		await pointer(slider, 'pointermove', { x: 150, time: 0 })
		await pointer(slider, 'pointerdown', { x: 100, time: 10 })
		await pointer(slider, 'pointermove', { x: 175, time: 20 })
		await pointer(slider, 'pointermove', { x: 900, time: 30 })
		await pointer(slider, 'pointerup', { x: 900, time: 40 })
		await pointer(slider, 'pointermove', { x: 100, time: 50 })

		expect(moves()).toEqual([0.75, 1])
	})

	it('labels each half while the photo reaches into it', async () => {
		const { wrapper, live } = mountHandle()
		expect(wrapper.text()).toBe('BeforeAfter')

		live.x = 10
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toBe('After')
		live.x = 290
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toBe('Before')
	})
})

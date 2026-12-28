// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import CompareButtons from '../../../src/edit/CompareButtons.vue'
import { pointer } from '../components/loupe-pointer.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()

function mountButtons(props: Record<string, unknown> = {}) {
	const { wrapper, live } = mountWithEdit(CompareButtons, { waitText: null, held: false, split: false, layout: 'rail', ...props })
	const button = (name: string) => wrapper.find(`button[aria-label="${name}"]`)
	const holds = () => (wrapper.emitted('hold') ?? []).map(([down]) => down)
	return { wrapper, live, button, holds }
}

describe('the Before and Split view buttons', () => {
	it('name themselves with their keys, show the Before tooltip on hover and focus only, and say the split is on', async () => {
		const { button, live } = mountButtons()

		expect(button('Before').attributes()).toMatchObject({ 'data-tip': 'Before', 'data-tip-key': 'Y', 'data-tip-hover-only': '' })
		expect(button('Split view').attributes()).toMatchObject({ 'data-tip': 'Split view', 'aria-pressed': 'false' })
		expect(button('Before').attributes('title')).toBeUndefined()

		live.split = true
		await nextTick()
		expect(button('Split view').attributes('aria-pressed')).toBe('true')
	})

	// spec: EDIT-004.15
	it.each(['pointerup', 'pointercancel', 'lostpointercapture'])('holds from the press of Before until %s', async (end) => {
		const { button, holds } = mountButtons()
		await pointer(button('Before'), 'pointerdown', { x: 0, time: 0 })
		expect(holds()).toEqual([true])

		await pointer(button('Before'), end, { x: 0, time: 10 })
		expect(holds()).toEqual([true, false])
	})

	it.each([' ', 'Enter'])('holds while %j is down on Before, once for a repeating key', async (key) => {
		const { button, holds } = mountButtons()
		await button('Before').trigger('keydown', { key })
		await button('Before').trigger('keydown', { key, repeat: true })
		await button('Before').trigger('keyup', { key })

		expect(holds()).toEqual([true, false])
	})

	it('ends the hold when Before loses the focus, and ignores the right mouse button', async () => {
		const { button, holds } = mountButtons()
		button('Before').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2, pointerType: 'mouse' }))
		await button('Before').trigger('blur')

		expect(holds()).toEqual([false])
	})

	it('switches the split', async () => {
		const { wrapper, button } = mountButtons()
		await button('Split view').trigger('click')

		expect(wrapper.emitted('toggle')).toHaveLength(1)
	})

	// spec: EDIT-004.21
	it('is aria-disabled while the photo loads, says why and does nothing', async () => {
		const { wrapper, button, holds } = mountButtons({ waitText: 'Loading…', layout: 'stage' })
		await pointer(button('Before'), 'pointerdown', { x: 0, time: 0 })
		await button('Before').trigger('keydown', { key: ' ' })
		await button('Split view').trigger('click')

		for (const name of ['Before', 'Split view']) {
			expect(button(name).attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Loading…' })
		}
		expect(holds()).toEqual([])
		expect(wrapper.emitted('toggle')).toBeUndefined()
	})
})

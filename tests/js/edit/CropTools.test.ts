// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CropTools from '../../../src/edit/CropTools.vue'

/** The crop tools with a picked chip that follows them. */
function mountTools(props: Partial<InstanceType<typeof CropTools>['$props']> = {}) {
	const wrapper = mount(CropTools, {
		attachTo: document.body,
		props: {
			aspect: 'free',
			angle: 0,
			waitText: null,
			onPickAspect: (aspect: InstanceType<typeof CropTools>['$props']['aspect']) => void wrapper.setProps({ aspect }),
			...props,
		},
	})
	const button = (name: string) => wrapper.findAll('button').find((each) => each.attributes('aria-label') === name || each.text() === name)!
	const chips = () => wrapper.findAll('[role=radiogroup] [role=radio]')
	return { wrapper, button, chips }
}

describe('the aspect chips', () => {
	// spec: EDIT-005.3
	it('are a radio group in which one is picked and holds the Tab stop', async () => {
		const { wrapper, chips, button } = mountTools({ aspect: '1:1' })

		expect(wrapper.get('[role=radiogroup]').attributes('aria-label')).toBe('Aspect ratio')
		expect(chips().map((chip) => chip.text())).toEqual(['Free', 'Original', '1:1', '4:3', '3:2', '16:9'])
		expect(chips().map((chip) => [chip.attributes('aria-checked'), chip.attributes('tabindex')])).toEqual([['false', '-1'], ['false', '-1'], ['true', '0'], ['false', '-1'], ['false', '-1'], ['false', '-1']])

		await button('16:9').trigger('click')
		await button('Swap upright and landscape').trigger('click')
		expect(wrapper.emitted('pickAspect')).toEqual([['16:9']])
		expect(wrapper.emitted('swap')).toHaveLength(1)
	})

	// spec: EDIT-005.8
	it('are picked by the arrow keys, which stay in the group at its ends', async () => {
		const { wrapper, chips } = mountTools({ aspect: '3:2' })
		const press = (key: string) => {
			const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
			chips()[4]!.element.dispatchEvent(event)
			return event.defaultPrevented
		}

		expect(press('ArrowRight')).toBe(true)
		await wrapper.vm.$nextTick()
		expect(document.activeElement).toBe(chips()[5]!.element)
		expect(press('ArrowRight')).toBe(true)
		expect(press('Tab')).toBe(false)

		expect(wrapper.emitted('pickAspect')).toEqual([['16:9']])
	})
})

describe('the other crop tools', () => {
	// spec: EDIT-005.4
	it('Straighten shows the angle and sets it within one gesture', async () => {
		const { wrapper } = mountTools({ angle: 1.6 })
		const slider = wrapper.get<HTMLInputElement>('input[type=range]')
		expect(slider.attributes()).toMatchObject({ 'aria-label': 'Straighten', 'aria-valuetext': '+1.6°', max: '900' })

		await slider.trigger('keydown', { key: 'ArrowLeft' })
		await slider.trigger('keydown', { key: 'Home' })

		expect(wrapper.emitted('straighten')).toEqual([[1.5], [-45]])
		expect([wrapper.emitted('gestureStart')?.length, wrapper.emitted('gestureEnd')?.length]).toEqual([2, 2])
	})

	// spec: EDIT-005.5, EDIT-005.6
	it('turn, flip and reset', async () => {
		const { wrapper, button } = mountTools()

		for (const name of ['Left', 'Right', 'Flip', 'Reset crop']) {
			await button(name).trigger('click')
		}

		expect(wrapper.emitted('turn')).toEqual([['left'], ['right']])
		expect([wrapper.emitted('flip')?.length, wrapper.emitted('reset')?.length]).toEqual([1, 1])
	})

	it('do nothing while a save runs, and say why', async () => {
		const { wrapper, chips } = mountTools({ waitText: 'Saving…' })
		const buttons = wrapper.findAll('button')
		expect(buttons).toHaveLength(11)
		expect(buttons.filter((each) => each.attributes('aria-disabled') !== 'true' || each.attributes('data-tip') !== 'Saving…')).toEqual([])

		for (const each of buttons) {
			await each.trigger('click')
		}
		await chips()[0]!.trigger('keydown', { key: 'ArrowRight' })
		await wrapper.get('input').trigger('keydown', { key: 'ArrowRight' })

		expect(['pickAspect', 'swap', 'turn', 'flip', 'reset', 'straighten'].filter((name) => wrapper.emitted(name))).toEqual([])
	})
})

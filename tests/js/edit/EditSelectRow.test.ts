// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import EditSelectRow from '../../../src/edit/EditSelectRow.vue'

const NAMES = ['Standard', 'Neutral', 'Vivid']

function mountRow(value: number, disabled = false) {
	const wrapper = mount(EditSelectRow, { attachTo: document.body, props: { label: 'Profile', names: NAMES, value, disabled } })
	const box = wrapper.get<HTMLInputElement>('[role=combobox]')
	return { wrapper, box, select: wrapper.getComponent(NcSelect) }
}

/** The keys that open the list, with the code the select reads. */
const OPENING = [['ArrowDown', 40], ['ArrowUp', 38], ['Enter', 13], [' ', 32]] as const

/** Presses a key in the list as a browser does, with `keypress` unless prevented; tells whether the page still gets to see it. */
function press(box: HTMLInputElement, key: string, keyCode: number): boolean {
	let seen = false
	const see = () => {
		seen = true
	}
	window.addEventListener('keydown', see)
	if (box.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }))) {
		box.dispatchEvent(new KeyboardEvent('keypress', { key, keyCode, bubbles: true, cancelable: true }))
	}
	window.removeEventListener('keydown', see)
	return seen
}

describe('EditSelectRow', () => {
	// spec: EDIT-004.4
	it('names the list and shows the current choice among all of them', () => {
		const { wrapper, select } = mountRow(1)

		expect(wrapper.attributes('aria-label')).toBe('Profile')
		expect(wrapper.attributes('data-tip')).toBe('Profile')
		expect(wrapper.get('.vs__selected').text()).toBe('Neutral')
		expect(select.props()).toMatchObject({ options: NAMES.map((label, value) => ({ label, value })) })
	})

	it('emits a new choice once and the current one not at all', () => {
		const { wrapper, select } = mountRow(1)

		select.vm.$emit('update:modelValue', { label: 'Neutral', value: 1 })
		select.vm.$emit('update:modelValue', { label: 'Vivid', value: 2 })

		expect(wrapper.emitted('change')).toEqual([[2]])
	})

	it('keeps the choice readable, but fixed, while a save runs', () => {
		const { wrapper, select } = mountRow(2, true)

		select.vm.$emit('update:modelValue', { label: 'Standard', value: 0 })

		expect(wrapper.emitted('change')).toBeUndefined()
		expect(wrapper.attributes('aria-disabled')).toBe('true')
		expect(wrapper.attributes('data-tip')).toBe('Saving…')
		expect(wrapper.get('.vs__selected').text()).toBe('Vivid')
	})

	// spec: EDIT-004.21
	it('stays focusable while a save runs, and says so on the list itself', async () => {
		const { wrapper, box } = mountRow(2, true)

		box.element.focus()
		expect(document.activeElement).toBe(box.element)
		expect(box.attributes('disabled')).toBeUndefined()
		expect(box.attributes('aria-disabled')).toBe('true')
		expect(box.element.closest('[data-tip]')?.getAttribute('data-tip')).toBe('Saving…')

		await wrapper.setProps({ disabled: false })
		expect(document.activeElement).toBe(box.element)
		expect(box.attributes('aria-disabled')).toBeUndefined()
	})

	it.each(OPENING)('opens by the key "%s", but not while a save runs or after it', async (key, code) => {
		const { wrapper, box } = mountRow(2, true)

		press(box.element, key, code)
		await wrapper.setProps({ disabled: false })
		expect(box.attributes('aria-expanded')).toBe('false')

		press(box.element, key, code)
		await nextTick()
		expect(box.attributes('aria-expanded')).toBe('true')
	})

	it.each(['.vs__selected-options', '.vs__open-indicator-button'])('opens by a press on %s, but not while a save runs or after it', async (part) => {
		const { wrapper, box } = mountRow(2, true)

		await wrapper.get(part).trigger('mousedown')
		await wrapper.setProps({ disabled: false })
		expect(box.attributes('aria-expanded')).toBe('false')

		await wrapper.get(part).trigger('mousedown')
		expect(box.attributes('aria-expanded')).toBe('true')
	})

	it('leaves Escape and Tab to the page while a save runs', () => {
		const { box } = mountRow(2, true)

		expect(press(box.element, 'Escape', 27)).toBe(true)
		expect(press(box.element, 'Tab', 9)).toBe(true)
	})

	it('closes an open list when a save starts', async () => {
		const { wrapper, box } = mountRow(2)
		await wrapper.get('.vs__open-indicator-button').trigger('mousedown')

		await wrapper.setProps({ disabled: true })

		expect(box.attributes('aria-expanded')).toBe('false')
	})
})

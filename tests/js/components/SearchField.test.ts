// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import SearchField from '../../../src/components/SearchField.vue'

/** The field with `text`, the phone's field open or not. */
const field = (text = '', fieldOpen = false, focusAsked = false) => mount(SearchField, { props: { text, fieldOpen, focusAsked }, attachTo: document.body })

describe('SearchField', () => {
	it('is a text field labelled Search folders and photos with a magnifier button Search for a phone', () => {
		const wrapper = field()
		const input = wrapper.find('input')

		expect(wrapper.find('[role=search]').exists()).toBe(true)
		expect(input.attributes('aria-label')).toBe('Search folders and photos')
		expect(input.attributes('placeholder')).toBe('Search folders and photos')
		expect(input.attributes('enterkeyhint')).toBe('search')
		expect(wrapper.find('.search-field__open').attributes('aria-label')).toBe('Search')
		expect(wrapper.find('.search-field__clear').exists()).toBe(false)
		wrapper.unmount()
	})

	it('hands on every keystroke and Enter', async () => {
		const wrapper = field()
		const input = wrapper.find('input')

		await input.setValue('dolo')
		await input.trigger('keydown', { key: 'Enter' })

		expect(wrapper.emitted('update:text')).toEqual([['dolo']])
		expect(wrapper.emitted('submit')).toEqual([[]])
		wrapper.unmount()
	})

	it('offers Clear search while the field holds text', async () => {
		const wrapper = field('dolo')

		await wrapper.find('.search-field__clear').trigger('click')

		expect(wrapper.find('.search-field__clear').attributes('aria-label')).toBe('Clear search')
		expect(wrapper.emitted('clear')).toEqual([[]])
		wrapper.unmount()
	})

	it('asks for the field on a press of the magnifier and focuses it once open', async () => {
		const wrapper = field()

		await wrapper.find('.search-field__open').trigger('click')
		expect(wrapper.emitted('openField')).toEqual([[]])
		await wrapper.setProps({ fieldOpen: true })
		await nextTick()

		expect(document.activeElement).toBe(wrapper.find('input').element)
		expect(wrapper.classes()).toContain('search-field--open')
		wrapper.unmount()
	})

	// spec: SEARCH-001.1
	it('shows the hint key / while the field is empty', () => {
		const empty = field()
		const typed = field('dolo')

		expect(empty.find('kbd').text()).toBe('/')
		expect(empty.find('kbd').attributes('aria-hidden')).toBe('true')
		expect(typed.find('kbd').exists()).toBe(false)
		empty.unmount()
		typed.unmount()
	})

	it('hands on Esc', async () => {
		const wrapper = field('dolo')

		await wrapper.find('input').trigger('keydown', { key: 'Escape' })

		expect(wrapper.emitted('escape')).toEqual([[]])
		wrapper.unmount()
	})

	// spec: KEYS-001.14
	it('takes the focus it is asked for, also when it shows only then, and says so', async () => {
		const wrapper = field('', true, true)
		await nextTick()

		expect(document.activeElement).toBe(wrapper.find('input').element)
		expect(wrapper.emitted('focused')).toEqual([[]])
		wrapper.unmount()
	})

	it('takes the focus when asked while shown', async () => {
		const wrapper = field('dolo')
		await wrapper.setProps({ focusAsked: true })
		await nextTick()

		expect(document.activeElement).toBe(wrapper.find('input').element)
		expect(wrapper.emitted('focused')).toEqual([[]])
		wrapper.unmount()
	})

	// spec: SEARCH-003.10
	it('hands Down on to the results and keeps the caret where it is', async () => {
		const wrapper = field('dolo')

		const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
		wrapper.find('input').element.dispatchEvent(event)

		expect(wrapper.emitted('down')).toEqual([[]])
		expect(event.defaultPrevented).toBe(true)
		wrapper.unmount()
	})

	it('focuses its text field when the results hand Up back', () => {
		const wrapper = field('dolo')

		wrapper.vm.focus()

		expect(document.activeElement).toBe(wrapper.find('input').element)
		wrapper.unmount()
	})
})

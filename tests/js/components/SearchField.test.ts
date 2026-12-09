// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import SearchField from '../../../src/components/SearchField.vue'

/** The field with `text`, the phone's field open or not. */
const field = (text = '', fieldOpen = false) => mount(SearchField, { props: { text, fieldOpen }, attachTo: document.body })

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

	it('hands on Esc', async () => {
		const wrapper = field('dolo')

		await wrapper.find('input').trigger('keydown', { key: 'Escape' })

		expect(wrapper.emitted('escape')).toEqual([[]])
		wrapper.unmount()
	})
})

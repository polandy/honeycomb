// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FilterSheet from '../../../src/components/FilterSheet.vue'

function mountSheet(open = true) {
	return mount(FilterSheet, { props: { open, id: 'filters', count: '1,234 photos' }, slots: { default: '<button type="button">Inside</button>' }, attachTo: document.body })
}

describe('FilterSheet', () => {
	// spec: IMMICH-007.5
	it('is a non-modal dialog named Filters with the matching count and Done', () => {
		const wrapper = mountSheet()
		const sheet = wrapper.find('[role="dialog"]')

		expect(sheet.attributes('aria-label')).toBe('Filters')
		expect(sheet.attributes('aria-modal')).toBe('false')
		expect(sheet.attributes('id')).toBe('filters')
		expect(wrapper.find('.filter-sheet__title').text()).toBe('Filters · 1,234 photos')
		expect(wrapper.find('.filter-sheet__body').text()).toBe('Inside')
		wrapper.unmount()
	})

	// spec: IMMICH-007.5
	it('closes with Done, with Esc and with a swipe down of the handle, not with a short or upward one', async () => {
		const wrapper = mountSheet()
		const handle = wrapper.find('.filter-sheet__handle')

		await wrapper.findAll('button').find((button) => button.text() === 'Done')!.trigger('click')
		await wrapper.find('[role="dialog"]').trigger('keydown', { key: 'Escape' })
		await wrapper.find('[role="dialog"]').trigger('keydown', { key: 'Enter' })
		await handle.trigger('pointerdown', { clientY: 500 })
		await handle.trigger('pointerup', { clientY: 520 })
		await handle.trigger('pointerdown', { clientY: 500 })
		await handle.trigger('pointerup', { clientY: 300 })
		await handle.trigger('pointerup', { clientY: 900 })
		await handle.trigger('pointerdown', { clientY: 500 })
		await handle.trigger('pointerup', { clientY: 560 })

		expect(wrapper.emitted('close')).toHaveLength(3)
		wrapper.unmount()
	})

	// spec: IMMICH-007.5
	it('holds no focusable control while closed', () => {
		const wrapper = mountSheet(false)

		expect(wrapper.find('[role="dialog"]').classes()).not.toContain('filter-sheet--open')
		expect(wrapper.find('[role="dialog"]').attributes('inert')).toBeDefined()
		wrapper.unmount()
	})
})

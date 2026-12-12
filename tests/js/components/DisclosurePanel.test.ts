// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DisclosurePanel from '../../../src/components/DisclosurePanel.vue'

function mountPanel(open: boolean) {
	return mount(DisclosurePanel, { props: { open, id: 'filters' }, slots: { default: '<button type="button">Inside</button>' } })
}

describe('DisclosurePanel', () => {
	// spec: IMMICH-007.4
	it('keeps its content in the page and opens it by its grid row, so the height animates in CSS', () => {
		const wrapper = mountPanel(true)

		expect(wrapper.attributes('id')).toBe('filters')
		expect(wrapper.classes()).toContain('disclosure--open')
		expect(wrapper.find('.disclosure__inner').attributes('inert')).toBeUndefined()
		expect(wrapper.text()).toBe('Inside')
	})

	// spec: IMMICH-007.4
	it('holds no focusable control while closed', async () => {
		const wrapper = mountPanel(true)

		await wrapper.setProps({ open: false })

		expect(wrapper.classes()).not.toContain('disclosure--open')
		expect(wrapper.find('.disclosure__inner').attributes('inert')).toBeDefined()
		expect(wrapper.find('button').exists()).toBe(true)
	})
})

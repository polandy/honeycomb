// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SearchStrip from '../../../src/components/SearchStrip.vue'

/** The strip with the scope Library, the folder 2026 selected. */
const strip = (props: Partial<InstanceType<typeof SearchStrip>['$props']> = {}) => mount(SearchStrip, { props: { scope: 'library', folder: '2026', short: false, ...props } })

describe('SearchStrip', () => {
	// spec: SEARCH-001.3
	it('shows the group Search in with Library pressed by default', () => {
		const group = strip().find('[role=group]')

		expect(group.attributes('aria-label')).toBe('Search in')
		expect(group.findAll('button').map((button) => [button.text(), button.attributes('aria-pressed')])).toEqual([
			['Library', 'true'],
			['This folder', 'false'],
		])
	})

	it('names the selected folder on This folder and asks for the scope pressed', async () => {
		const wrapper = strip()
		const [library, folder] = wrapper.findAll('[role=group] button')

		expect(folder!.attributes('aria-label')).toBe('This folder: 2026')
		await folder!.trigger('click')
		await library!.trigger('click')

		expect(wrapper.emitted('update:scope')).toEqual([['folder']])
	})

	it('disables This folder while the tree has no folder selected', () => {
		const [, folder] = strip({ folder: null }).findAll('[role=group] button')

		expect(folder!.attributes('disabled')).toBeDefined()
	})

	it('asks for 2 characters while the field holds fewer', () => {
		expect(strip({ short: true }).find('.search-strip__text').text()).toBe('Type at least 2 characters')
		expect(strip().find('.search-strip__text').text()).toBe('Finds folders by name and photos by file name')
	})
})

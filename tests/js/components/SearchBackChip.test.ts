// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SearchBackChip from '../../../src/components/SearchBackChip.vue'

describe('SearchBackChip', () => {
	// spec: SEARCH-003.9
	it('names the query, marks a running search with … and asks to go back', async () => {
		const wrapper = mount(SearchBackChip, { props: { query: 'dolo', running: true } })

		expect(wrapper.text()).toBe('← Results “dolo” …')
		await wrapper.find('button').trigger('click')

		expect(wrapper.emitted('back')).toEqual([[]])
	})

	it('drops the … once the run has ended', () => {
		expect(mount(SearchBackChip, { props: { query: 'dolo', running: false } }).text()).toBe('← Results “dolo”')
	})
})

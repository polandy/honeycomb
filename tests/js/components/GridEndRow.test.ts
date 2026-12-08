// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GridEndRow from '../../../src/components/GridEndRow.vue'

describe('GridEndRow', () => {
	// spec: BROWSE-003.4, GRID-001.36
	it('reads End of the folder with Next folder and its key, asking for the next folder on a press', async () => {
		const wrapper = mount(GridEndRow, { props: { folder: '2026-10-12 Dolomites', next: '2026-10-13 Seiser Alm' } })

		expect(wrapper.text()).toMatch(/^End of 2026-10-12 Dolomites\s*Next folder: 2026-10-13 Seiser Alm ›\s*Alt\+↓$/)
		expect(wrapper.find('button kbd').text()).toBe('Alt+↓')
		await wrapper.find('button').trigger('click')
		expect(wrapper.emitted('next')).toHaveLength(1)
	})
})

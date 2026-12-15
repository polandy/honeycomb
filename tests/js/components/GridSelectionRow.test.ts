// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GridSelectionRow from '../../../src/components/GridSelectionRow.vue'

function mountRow(props: Partial<{ selected: number, filtersOpen: boolean, activeFilters: number }> = {}) {
	return mount(GridSelectionRow, {
		props: { selected: 3, filtersOpen: false, activeFilters: 0, ...props },
		global: { stubs: { NcActions: { template: '<div class="stub-actions"><slot /></div>', props: ['menuName'] }, NcActionButton: { template: '<button @click="$emit(\'click\')"><slot /></button>', emits: ['click'] } } },
	})
}

describe('GridSelectionRow', () => {
	// spec: GRID-003.20
	it('offers Select all (filtered) and None in the count menu, and Done', async () => {
		const wrapper = mountRow()
		const buttons = wrapper.findAll('button')

		expect(wrapper.find('.stub-actions').text()).toContain('None')
		await buttons.find((found) => found.text() === 'Select all (filtered)')!.trigger('click')
		await buttons.find((found) => found.text() === 'None')!.trigger('click')
		await buttons.find((found) => found.text() === 'Done')!.trigger('click')

		expect(wrapper.emitted('selectAll')).toEqual([[]])
		expect(wrapper.emitted('selectNone')).toEqual([[]])
		expect(wrapper.emitted('done')).toEqual([[]])
	})
	// spec: GRID-003.20
	it('opens and closes the filters, and counts the active ones', async () => {
		const open = mountRow({ filtersOpen: true, activeFilters: 2 })
		const filters = open.find('.grid-selection-row__filters')

		expect(filters.attributes('aria-expanded')).toBe('true')
		expect(filters.attributes('aria-label')).toBe('Filter: 2 active')
		expect(filters.text()).toContain('2')
		await filters.trigger('click')
		expect(open.emitted('update:filtersOpen')).toEqual([[false]])
		expect(mountRow().find('.grid-selection-row__filters').text()).not.toMatch(/\d/)
	})
})

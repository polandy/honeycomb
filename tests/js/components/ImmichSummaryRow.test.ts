// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ImmichSummaryRow from '../../../src/components/ImmichSummaryRow.vue'

function mountRow(others: string[], away = false, count: number | null = 1234) {
	return mount(ImmichSummaryRow, { props: { summary: { time: 'Jul 2014', others }, count, away, controls: 'filters', expanded: false } })
}

describe('ImmichSummaryRow', () => {
	// spec: IMMICH-007.5
	it('names the time, the other filters and the matching count, and opens the filters on a tap', async () => {
		const wrapper = mountRow(['Pixel 2', '≥ 3★'])
		const open = wrapper.find('button')

		expect(wrapper.find('.immich-summary__time').text()).toBe('Jul 2014')
		expect(wrapper.find('.immich-summary__more').text()).toBe('Pixel 2 · ≥ 3★')
		expect(wrapper.find('.immich-summary__count').text()).toBe('1,234 photos')
		expect(open.attributes('aria-label')).toBe('Filters: Jul 2014 · Pixel 2 · ≥ 3★')
		expect(open.attributes('aria-controls')).toBe('filters')
		expect(open.attributes('aria-expanded')).toBe('false')
		await open.trigger('click')

		expect(wrapper.emitted('open')).toHaveLength(1)
	})

	// spec: IMMICH-007.5
	it('says Filters without other filters and no count while counting', () => {
		const wrapper = mountRow([], false, null)

		expect(wrapper.find('.immich-summary__more').text()).toBe('Filters')
		expect(wrapper.find('.immich-summary__count').text()).toBe('')
	})

	// spec: IMMICH-007.6
	it('slides away while the grid scrolls down', () => {
		expect(mountRow([], true).classes()).toContain('immich-summary--away')
		expect(mountRow([], false).classes()).not.toContain('immich-summary--away')
	})
})

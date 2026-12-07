// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import GridSkeleton from '../../../src/components/GridSkeleton.vue'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'

describe('GridSkeleton', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: GRID-001.13
	it('draws hidden skeleton tiles at the tile size and tells screen readers it is loading', () => {
		const wrapper = mount(GridSkeleton, { props: { tileSize: 200 } })

		expect(wrapper.attributes('aria-busy')).toBe('true')
		expect(wrapper.get('[role="status"]').text()).toBe(`${TRANSLATED_MARK}Loading photos…`)
		const tiles = wrapper.findAll('.grid-skeleton__tile')
		expect(tiles.length).toBeGreaterThan(0)
		expect(tiles.every((tile) => tile.attributes('aria-hidden') === 'true')).toBe(true)
		expect(wrapper.attributes('style')).toContain('--grid-skeleton-size: 200px')
	})

	// spec: LISTING-003.30
	it('names the step with the folders listed so far and a determinate bar of the folders', () => {
		const wrapper = mount(GridSkeleton, { props: { tileSize: 200, progress: { done: 1, total: 3 } } })

		expect(wrapper.get('.run-progress__line').text()).toBe(`${TRANSLATED_MARK}${TRANSLATED_MARK}Listing photos: 1 of 3 folders…`)
		const bar = wrapper.get('[role="progressbar"]')
		expect([bar.attributes('aria-valuenow'), bar.attributes('aria-valuemax'), bar.attributes('aria-valuetext')]).toEqual(['1', '3', `${TRANSLATED_MARK}${TRANSLATED_MARK}1 of 3 folders`])
	})

	// spec: LISTING-003.29
	it('offers Stop beside the bar and tells when it is pressed', async () => {
		const wrapper = mount(GridSkeleton, { props: { tileSize: 200, progress: { done: 0, total: 1 } } })

		await wrapper.get('button').trigger('click')

		expect(wrapper.get('button').text()).toBe(`${TRANSLATED_MARK}Stop`)
		expect(wrapper.emitted('stop')).toHaveLength(1)
	})

	it('shows no step and no Stop without a progress', () => {
		const wrapper = mount(GridSkeleton, { props: { tileSize: 200 } })

		expect(wrapper.find('.run-progress').exists()).toBe(false)
		expect(wrapper.find('button').exists()).toBe(false)
	})
})

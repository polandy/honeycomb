// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CleanUp } from '../../../src/logic/stats-work.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import StatisticsCleanup from '../../../src/components/StatisticsCleanup.vue'

const FILLED: CleanUp = {
	freedBytes: 3000,
	duplicates: { copies: 1204, bytes: 2000 },
	rows: [{ part: 'trash', count: 4, bytes: 2000 }, { part: 'raws', count: 2, bytes: 1000 }, { part: 'deleted', count: 1, bytes: 0 }],
}

const show = (cleanUp: CleanUp) => mount(StatisticsCleanup, { props: { cleanUp } })

describe('StatisticsCleanup', () => {
	// spec: STATS-001.101
	it('names the removed duplicates under the rows, apart from the bar', () => {
		const wrapper = show(FILLED)

		expect(wrapper.find('.statistics-cleanup__duplicates').text()).toBe('Duplicates removed: 1204 copies, 2 kB')
		expect(wrapper.findAll('.statistics-rows__row')).toHaveLength(3)
		expect(wrapper.findAll('.statistics-cleanup__split i')).toHaveLength(2)
	})

	// spec: STATS-001.101
	it('says copy for one removed duplicate', () => {
		const wrapper = show({ ...FILLED, duplicates: { copies: 1, bytes: 1000 } })

		expect(wrapper.find('.statistics-cleanup__duplicates').text()).toContain('1 copy,')
	})

	// spec: STATS-001.101
	it('shows no duplicates line without a removed copy', () => {
		const wrapper = show({ ...FILLED, duplicates: null })

		expect(wrapper.find('.statistics-cleanup__duplicates').exists()).toBe(false)
	})

	// spec: STATS-001.101
	it('says nothing freed without rows, with no bar and no total', () => {
		const wrapper = show({ freedBytes: 0, duplicates: null, rows: [] })

		expect(wrapper.text()).toContain('Nothing freed in this period.')
		expect(wrapper.find('.statistics-cleanup__freed').exists()).toBe(false)
		expect(wrapper.find('.statistics-cleanup__split').exists()).toBe(false)
	})

	// spec: STATS-001.101
	it('draws no bar for rows without bytes', () => {
		const wrapper = show({ freedBytes: 0, duplicates: null, rows: [{ part: 'raws', count: 2, bytes: 0 }] })

		expect(wrapper.find('.statistics-cleanup__split').exists()).toBe(false)
		expect(wrapper.findAll('.statistics-rows__row')).toHaveLength(1)
	})
})

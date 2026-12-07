// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CommonDecision } from '../../../src/logic/decision-change.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SelectionBar from '../../../src/components/SelectionBar.vue'

const MIXED: CommonDecision = { rating: undefined, colourLabel: undefined, flag: undefined, keepRaw: undefined, canKeepRaw: true }

describe('SelectionBar', () => {
	// spec: GRID-003.16
	it('keeps Move and Delete for a read-only selection while the decisions are greyed', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: true, seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const enabled = wrapper.findAll('button').filter((found) => found.attributes('disabled') === undefined).map((found) => found.text())

		expect(enabled).toEqual(['Move…', 'Delete…'])
		expect(wrapper.find('.action-bar__note').exists()).toBe(true)
	})
	// spec: MOVE-004.41
	it('disables Move and Delete with the reason while a move runs', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, moveBlocked: 'Moving is running', deleteBlocked: 'Moving is running', seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const blocked = wrapper.findAll('button').filter((found) => found.attributes('title') === 'Moving is running')

		expect(blocked.map((found) => [found.text(), found.attributes('disabled') !== undefined])).toEqual([['Move…', true], ['Delete…', true]])
	})
	// spec: MOVE-004.41
	it('keeps Delete usable when only Move waits', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, moveBlocked: 'Moving is running', deleteBlocked: null, seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const enabled = wrapper.findAll('button').filter((found) => found.attributes('disabled') === undefined).map((found) => found.text())

		expect(enabled).toContain('Delete…')
		expect(enabled).not.toContain('Move…')
	})
	// spec: DELETE-002.37, MOVE-004.31
	it('shows no Move or Delete while originals are protected', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, originalsProtected: true, seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const labels = wrapper.findAll('button').map((found) => found.text())

		expect(labels).not.toContain('Move…')
		expect(labels).not.toContain('Delete…')
		expect(labels.length).toBeGreaterThan(0)
	})
})

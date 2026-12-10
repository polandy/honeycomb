// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CommonDecision } from '../../../src/logic/decision-change.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DownloadButton from '../../../src/components/DownloadButton.vue'
import SelectionBar from '../../../src/components/SelectionBar.vue'

const MIXED: CommonDecision = { rating: undefined, colourLabel: undefined, flag: undefined, keepRaw: undefined, canKeepRaw: true }

describe('SelectionBar', () => {
	// spec: GRID-003.16
	it('keeps Move and Delete for a read-only selection while the decisions are greyed', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: true, seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const enabled = wrapper.findAll('button').filter((found) => found.attributes('disabled') === undefined).map((found) => found.text())

		expect(enabled).toEqual(['Compare', 'Download', 'Move…', 'Delete…'])
		expect(wrapper.find('.action-bar__note').exists()).toBe(true)
	})
	// spec: MOVE-004.41
	it('disables Move and Delete with the reason while a move runs', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, moveBlocked: 'Moving is running', deleteBlocked: 'Moving is running', seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const blocked = wrapper.findAll('button').filter((found) => found.attributes('title') === 'Moving is running')

		expect(blocked.map((found) => [found.text(), found.attributes('disabled') !== undefined])).toEqual([['Remove RAWs…', true], ['Move…', true], ['Delete…', true]])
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

describe('SelectionBar: Compare', () => {
	const OFFER = { selected: [], touched: [], inSeries: [], loose: [] }
	const mountBar = (selected: number) => mount(SelectionBar, { props: { common: MIXED, selected, readOnly: false, seriesOffer: OFFER }, global: { stubs: { SeriesMenu: true } } })
	const compare = (wrapper: ReturnType<typeof mountBar>) => wrapper.findAll('button').find((found) => found.text() === 'Compare')!

	// spec: SERIES-010.13
	it.each([0, 1, 3])('offers Compare only for exactly two selected, not for %i', (selected) => {
		expect(compare(mountBar(selected)).attributes('disabled')).toBeDefined()
	})

	// spec: SERIES-010.13
	it('asks to compare the two selected', async () => {
		const wrapper = mountBar(2)

		await compare(wrapper).trigger('click')

		expect(wrapper.emitted('compare')).toEqual([[]])
	})
})

describe('SelectionBar: Remove RAWs', () => {
	const OFFER = { selected: [], touched: [], inSeries: [], loose: [] }
	const mountBar = (props: Record<string, unknown>) => mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, seriesOffer: OFFER, ...props }, global: { stubs: { SeriesMenu: true } } })
	const button = (wrapper: ReturnType<typeof mountBar>) => wrapper.findAll('button').find((found) => found.text() === 'Remove RAWs…')

	// spec: DELETE-003.16
	it('sits after Download, emits removeRaws and is held while no selected RAW can go', async () => {
		const wrapper = mountBar({ rawRemovable: 1 })
		const labels = wrapper.findAll('button').map((found) => found.text())
		expect(labels.indexOf('Remove RAWs…')).toBe(labels.indexOf('Download') + 1)

		await button(wrapper)!.trigger('click')
		expect(wrapper.emitted('removeRaws')).toHaveLength(1)
		expect(button(mountBar({ rawRemovable: 0 }))!.attributes('disabled')).toBeDefined()
		expect(button(mountBar({ rawRemovable: 1, deleteBlocked: 'Moving is running' }))!.attributes('disabled')).toBeDefined()
	})

	// spec: DELETE-003.18
	it('is not shown while originals are protected', () => {
		expect(button(mountBar({ rawRemovable: 1, originalsProtected: true }))).toBeUndefined()
	})
})

describe('SelectionBar: Download', () => {
	const OFFER = { selected: [], touched: [], inSeries: [], loose: [] }
	const mountBar = (props: Record<string, unknown>) => mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, seriesOffer: OFFER, ...props }, global: { stubs: { SeriesMenu: true } } })
	const labels = (wrapper: ReturnType<typeof mountBar>) => wrapper.findAll('button').map((found) => found.text())

	// spec: DOWNLOAD-001.12
	it('comes before Move and Delete, and stays while the originals are protected', () => {
		expect(labels(mountBar({})).filter((label) => ['Download', 'Move…', 'Delete…'].includes(label))).toEqual(['Download', 'Move…', 'Delete…'])
		expect(labels(mountBar({ originalsProtected: true }))).toContain('Download')
	})

	// spec: DOWNLOAD-001.12
	it('is disabled with nothing selected', () => {
		const download = mountBar({ selected: 0 }).findAll('button').find((found) => found.text() === 'Download')

		expect(download?.attributes('disabled')).toBeDefined()
	})

	// spec: DOWNLOAD-001.12
	it('passes the chosen download on', async () => {
		const wrapper = mountBar({})

		wrapper.findComponent(DownloadButton).vm.$emit('download')

		expect(wrapper.emitted('download')).toEqual([[]])
	})

	// spec: DOWNLOAD-001.15
	it('shows the busy trigger while the download is prepared', () => {
		expect(labels(mountBar({ downloadBusy: true }))).toContain('Preparing the download…')
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CommonDecision } from '../../../src/logic/decision-change.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DownloadButton from '../../../src/components/DownloadButton.vue'
import SelectionBar from '../../../src/components/SelectionBar.vue'
import SelectionMore from '../../../src/components/SelectionMore.vue'

const MIXED: CommonDecision = { rating: undefined, colourLabel: undefined, flag: undefined, keepRaw: undefined, canKeepRaw: true }

describe('SelectionBar', () => {
	// spec: GRID-003.16
	it('keeps Move and Delete for a read-only selection while the decisions are greyed', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: true, seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const enabled = wrapper.findAll('button').filter((found) => found.attributes('aria-disabled') === undefined).map((found) => found.text())

		expect(enabled).toEqual(['Download', 'Move…', 'Copy…', 'Delete…', 'Compare'])
		expect(wrapper.find('.action-bar__note').exists()).toBe(true)
	})
	// spec: MOVE-004.41
	it('disables Move and Delete with the reason while a move runs', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, moveBlocked: 'Moving is running', deleteBlocked: 'Moving is running', seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const blocked = wrapper.findAll('button').filter((found) => found.attributes('data-tip-reason') === 'Moving is running')

		expect(blocked.map((found) => [found.text(), found.attributes('aria-disabled') !== undefined])).toEqual([['Move…', true], ['Delete…', true], ['Remove RAWs…', true]])
	})
	// spec: MOVE-004.41
	it('keeps Delete usable when only Move waits', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, moveBlocked: 'Moving is running', deleteBlocked: null, seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })
		const enabled = wrapper.findAll('button').filter((found) => found.attributes('aria-disabled') === undefined).map((found) => found.text())

		expect(enabled).toContain('Delete…')
		expect(enabled).not.toContain('Move…')
	})
	// spec: MOVE-006.26
	it('puts Copy… right after Move…, emits copy, and waits with its reason while a copy runs', async () => {
		const offer = { selected: [], touched: [], inSeries: [], loose: [] }
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, seriesOffer: offer }, global: { stubs: { SeriesMenu: true } } })
		const labels = wrapper.findAll('button').map((found) => found.text())
		expect(labels.indexOf('Copy…')).toBe(labels.indexOf('Move…') + 1)

		await wrapper.findAll('button').find((found) => found.text() === 'Copy…')!.trigger('click')
		expect(wrapper.emitted('copy')).toHaveLength(1)

		const busy = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, copyBlocked: 'A copy is running', seriesOffer: offer }, global: { stubs: { SeriesMenu: true } } })
		const copy = busy.findAll('button').find((found) => found.text() === 'Copy…')!
		expect([copy.attributes('aria-disabled') !== undefined, copy.attributes('data-tip-reason')]).toEqual([true, 'A copy is running'])
		const none = mount(SelectionBar, { props: { common: MIXED, selected: 0, readOnly: false, seriesOffer: offer }, global: { stubs: { SeriesMenu: true } } })
		expect(none.findAll('button').find((found) => found.text() === 'Copy…')!.attributes('aria-disabled')).toBe('true')
	})
	// spec: EDIT-006.12, GRID-003.22
	it('has Paste settings in More where the source offers Edit, dimmed with its reason, and passes it on', async () => {
		const offer = { selected: [], touched: [], inSeries: [], loose: [] }
		const bar = (props: Record<string, unknown>) => mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, seriesOffer: offer, ...props }, global: { stubs: { SeriesMenu: true, SelectionMore: true } } })
		expect(bar({}).findComponent(SelectionMore).props('overflow')).toEqual([])

		const wrapper = bar({ pasteOffered: true, pasteBlocked: 'Copy settings first' })
		expect(wrapper.findComponent(SelectionMore).props()).toMatchObject({ overflow: ['pasteSettings'], pasteBlocked: 'Copy settings first' })
		wrapper.findComponent(SelectionMore).vm.$emit('pasteSettings')
		expect(wrapper.emitted('pasteSettings')).toHaveLength(1)
	})
	// spec: EDIT-008.16
	it('has Export in More where the source offers Edit, dimmed with its reason, and passes it on', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, exportOffered: true, exportBlocked: 'None', seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true, SelectionMore: true } } })
		expect(wrapper.findComponent(SelectionMore).props()).toMatchObject({ overflow: ['export'], exportBlocked: 'None' })
		wrapper.findComponent(SelectionMore).vm.$emit('export')

		expect(wrapper.emitted('export')).toHaveLength(1)
	})
	// spec: MOVE-006.26
	it('keeps Copy… while originals are protected, as a copy leaves them as they are', () => {
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, originalsProtected: true, seriesOffer: { selected: [], touched: [], inSeries: [], loose: [] } }, global: { stubs: { SeriesMenu: true } } })

		expect(wrapper.findAll('button').map((found) => found.text())).toContain('Copy…')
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

	// spec: SERIES-010.13, SERIES-010.22
	it.each([0, 1, 3])('offers Compare only for exactly two selected, not for %i', (selected) => {
		expect(compare(mountBar(selected)).attributes('aria-disabled')).toBe('true')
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
	it('comes last, emits removeRaws and is held while no selected RAW can go', async () => {
		const wrapper = mountBar({ rawRemovable: 1 })
		const labels = wrapper.findAll('button').map((found) => found.text())
		expect(labels.indexOf('Remove RAWs…')).toBe(labels.length - 1)

		await button(wrapper)!.trigger('click')
		expect(wrapper.emitted('removeRaws')).toHaveLength(1)
		expect(button(mountBar({ rawRemovable: 0 }))!.attributes('aria-disabled')).toBe('true')
		expect(button(mountBar({ rawRemovable: 1, deleteBlocked: 'Moving is running' }))!.attributes('aria-disabled')).toBe('true')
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

		expect(download?.attributes('aria-disabled')).toBe('true')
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

describe('SelectionBar: the one row', () => {
	const OFFER = { selected: [], touched: [], inSeries: [], loose: [] }
	const NARROW_PX = 380
	const MORE = { template: '<div class="more" />', props: ['overflow'] }

	// spec: GRID-003.22
	it('moves the rarest actions into More where the row is short, and keeps Pick, Reject and Delete', async () => {
		Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => NARROW_PX })
		try {
			const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, seriesOffer: OFFER }, global: { stubs: { SeriesMenu: true, SelectionMore: MORE } } })
			await wrapper.vm.$nextTick()
			const labels = wrapper.findAll('button').map((found) => found.text())

			expect(labels).toContain('Delete…')
			expect(labels).not.toContain('Remove RAWs…')
			expect(wrapper.findComponent(MORE).props('overflow')).toContain('removeRaws')
			expect(wrapper.findAll('.flag-buttons__button')).toHaveLength(3)
		} finally {
			Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
		}
	})

	// spec: GRID-003.22
	it('plans again when the row is resized and stops watching when it goes', async () => {
		let width = 4000
		let resized = (): void => undefined
		let disconnected = false
		vi.stubGlobal('ResizeObserver', class {
			constructor(callback: () => void) {
				resized = callback
			}

			observe = (): void => undefined
			disconnect = (): void => {
				disconnected = true
			}
		})
		Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width })
		try {
			const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, seriesOffer: OFFER }, global: { stubs: { SeriesMenu: true, SelectionMore: MORE } } })
			expect(wrapper.findAll('button').map((found) => found.text())).toContain('Remove RAWs…')
			width = NARROW_PX
			resized()
			await wrapper.vm.$nextTick()
			expect(wrapper.findAll('button').map((found) => found.text())).not.toContain('Remove RAWs…')
			wrapper.unmount()
			expect(disconnected).toBe(true)
		} finally {
			Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
			vi.unstubAllGlobals()
		}
	})

	// spec: GRID-003.22
	it('passes what More runs and what the bar runs on to its owner', async () => {
		const more = { template: '<div class="more" />', props: ['overflow'], emits: ['label', 'keepRaw', 'tag', 'download', 'move', 'removeRaws', 'series', 'compare'] }
		const wrapper = mount(SelectionBar, { props: { common: MIXED, selected: 2, readOnly: false, seriesOffer: OFFER }, global: { stubs: { SeriesMenu: true, SelectionMore: more } } })
		const menu = wrapper.findComponent(more)
		menu.vm.$emit('label', 'red')
		menu.vm.$emit('keepRaw')
		for (const name of ['tag', 'download', 'move', 'removeRaws', 'compare']) {
			menu.vm.$emit(name)
		}
		menu.vm.$emit('series', 'new')
		await wrapper.findAll('button').find((found) => found.text() === 'Delete…')!.trigger('click')

		expect(wrapper.emitted('decide')).toEqual([[{ kind: 'colourLabel', colourLabel: 'red' }], [{ kind: 'keepRaw' }]])
		expect(wrapper.emitted('series')).toEqual([['new']])
		for (const name of ['tag', 'download', 'move', 'removeRaws', 'compare', 'delete']) {
			expect(wrapper.emitted(name), name).toHaveLength(1)
		}
	})
})

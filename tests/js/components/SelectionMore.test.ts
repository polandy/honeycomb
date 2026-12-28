import type { BarAction } from '../../../src/logic/action-overflow.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CommonDecision } from '../../../src/logic/decision-change.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import SelectionMore from '../../../src/components/SelectionMore.vue'
import { mountTooltip } from './mount-tooltip.ts'

const COMMON: CommonDecision = { rating: 1, colourLabel: 'red', flag: undefined, keepRaw: undefined, canKeepRaw: true }
const OFFER = { selected: [], touched: [], inSeries: [], loose: [] }
const STUBS = {
	NcActions: { template: '<div class="more"><slot /></div>' },
	NcActionButton: { template: '<li><button :disabled="disabled" @click="$emit(\'click\')"><slot /></button></li>', props: ['disabled', 'description', 'modelValue', 'closeAfterClick'], emits: ['click'] },
	NcActionCaption: { template: '<p>{{ name }}</p>', props: ['name'] },
	NcActionSeparator: { template: '<hr>' },
}
const ALL: BarAction[] = ['removeRaws', 'series', 'compare', 'copy', 'move', 'download', 'tags', 'keepRaw', 'label']

function mountMore(props: Record<string, unknown> = {}) {
	return mount(SelectionMore, { props: { overflow: ALL, common: COMMON, selected: 2, decisionsBlocked: null, moveBlocked: null, copyBlocked: null, deleteBlocked: null, rawRemovable: 1, downloadBusy: false, seriesOffer: OFFER, ...props }, global: { stubs: STUBS }, attachTo: document.body })
}
const item = (wrapper: ReturnType<typeof mountMore>, text: string) => wrapper.findAll('button').find((found) => found.text() === text)!

enableAutoUnmount(afterEach)

describe('SelectionMore', () => {
	// spec: GRID-003.22
	it('holds nothing while every action fits the bar', () => {
		expect(mountMore({ overflow: [] }).find('.more').exists()).toBe(false)
	})
	// spec: GRID-003.22
	it('runs each overflowed action', async () => {
		const wrapper = mountMore()
		for (const text of ['Keep RAW', 'Tags', 'Download', 'Move…', 'Copy…', 'Compare', 'Remove RAWs…', 'No label']) {
			await item(wrapper, text).trigger('click')
		}

		expect(Object.keys(wrapper.emitted()).filter((name) => name !== 'click').sort()).toEqual(['compare', 'copy', 'download', 'keepRaw', 'label', 'move', 'removeRaws', 'tag'])
		expect(wrapper.emitted('label')).toEqual([[null]])
	})
	// spec: EDIT-006.12
	it('offers Paste settings, and says why it cannot run without running it', async () => {
		mountTooltip()
		const free = mountMore({ overflow: ['pasteSettings'] })
		const blocked = mountMore({ overflow: ['pasteSettings'], pasteBlocked: 'Copy settings first' })
		await item(free, 'Paste settings').trigger('click')
		await item(blocked, 'Paste settings').trigger('click')

		expect(free.emitted('pasteSettings')).toEqual([[]])
		expect(item(free, 'Paste settings').attributes('aria-disabled')).toBeUndefined()
		expect(blocked.emitted('pasteSettings')).toBeUndefined()
		expect(item(blocked, 'Paste settings').attributes('aria-disabled')).toBe('true')
		expect(item(blocked, 'Paste settings').attributes('data-tip')).toBe('Paste settings: Copy settings first')
	})
	// spec: EDIT-008.16
	it('offers Export after Paste settings, and says why it cannot run without running it', async () => {
		mountTooltip()
		const free = mountMore({ overflow: ['pasteSettings', 'export', 'removeRaws'] })
		const blocked = mountMore({ overflow: ['export'], exportBlocked: 'An export is already running.' })
		await item(free, 'Export').trigger('click')
		await item(blocked, 'Export').trigger('click')

		expect(free.findAll('button').map((found) => found.text())).toEqual(['Paste settings', 'Export', 'Remove RAWs…'])
		expect(free.emitted('export')).toEqual([[]])
		expect(item(free, 'Export').attributes('aria-disabled')).toBeUndefined()
		expect(blocked.emitted('export')).toBeUndefined()
		expect(item(blocked, 'Export').attributes('aria-disabled')).toBe('true')
		expect(item(blocked, 'Export').attributes('data-tip')).toBe('Export: An export is already running.')
	})
	// spec: MOVE-006.26
	it('greys Copy… while a copy runs and names the reason, and with no photo selected', () => {
		const running = mountMore({ copyBlocked: 'A copy is running' })
		const none = mountMore({ selected: 0 })

		expect(item(running, 'Copy…').attributes('aria-disabled')).toBe('true')
		expect(item(none, 'Copy…').attributes('aria-disabled')).toBe('true')
		expect(item(mountMore(), 'Copy…').attributes('aria-disabled')).toBeUndefined()
	})
	// spec: GRID-003.22
	it('picks a colour label and lists the series edits', async () => {
		const wrapper = mountMore({ overflow: ['label', 'series'] })
		await item(wrapper, 'Red').trigger('click')

		expect(wrapper.emitted('label')).toEqual([['red']])
		expect(wrapper.find('p').text()).toBe('Colour label')
		expect(wrapper.findAll('p').length).toBe(2)
	})
	// spec: GRID-003.16, GRID-003.22
	it('greys what the selection cannot take, with the reason where there is one', () => {
		const wrapper = mountMore({ selected: 1, decisionsBlocked: 'Read-only folder', moveBlocked: 'Moving is running', rawRemovable: 0, common: { ...COMMON, canKeepRaw: false } })
		const off = (text: string) => item(wrapper, text).attributes('aria-disabled') !== undefined

		expect([off('Keep RAW'), off('Tags'), off('Move…'), off('Compare'), off('Remove RAWs…'), off('Download')]).toEqual([true, true, true, true, true, false])
	})
})

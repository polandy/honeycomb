// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichCounts } from '../../../src/logic/immich-counts.ts'
import type { ImmichFilterChoices } from '../../../src/logic/immich-filter-choices.ts'
import type { ImmichFilters } from '../../../src/logic/immich-filters.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import ImmichFilterBar from '../../../src/components/ImmichFilterBar.vue'
import { defaultImmichFilters } from '../../../src/logic/immich-filters.ts'
import { COUNTS } from '../immich-cull-fixtures.ts'
import { NOW, UTC_CALENDAR } from '../logic/immich-fixtures.ts'

const DEFAULTS = defaultImmichFilters(NOW, UTC_CALENDAR)
const CHOICES: ImmichFilterChoices = {
	time: { row: [], year: null, months: [] },
	devices: [{ value: 'Pixel 9 Pro', count: 90 }, { value: 'SM-S918B', count: 20 }, { value: null, count: 10 }],
	kinds: [
		{ value: 'photo', count: 100, available: true },
		{ value: 'live', count: 15, available: true },
		{ value: 'video', count: 5, available: true },
		{ value: 'screenshot', count: 8, available: true },
		{ value: 'messenger', count: 0, available: true },
	],
}

function mountBar(filters: Partial<ImmichFilters> = {}, choices: ImmichFilterChoices = CHOICES, counts: ImmichCounts | null = COUNTS) {
	return mount(ImmichFilterBar, { props: { filters: { ...DEFAULTS, ...filters }, choices, changed: false, counts }, attachTo: document.body })
}

type Bar = ReturnType<typeof mountBar>

const group = (wrapper: Bar, label: string) => wrapper.findAll('[role="group"]').find((found) => found.attributes('aria-label') === label)!

describe('the one-line groups of ImmichFilterBar', () => {
	// spec: IMMICH-007.7
	it('brings a stored kind into view when the devices change, but leaves the line where the user ticked in it', async () => {
		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
			const [left, width] = this.getAttribute('aria-label') === 'Motion photos' ? [900, 100] : [0, 500]
			return new DOMRect(left, 0, width, 34)
		})
		const line = (bar: Bar) => group(bar, 'Kind').find('.filter-bar__line').element
		const newDevice: ImmichFilterChoices = { ...CHOICES, devices: [...CHOICES.devices, { value: 'Pixel 7', count: 3 }] }
		const stored = mountBar({ kinds: new Set(['live']) })
		await nextTick()
		line(stored).scrollLeft = 0
		await stored.setProps({ choices: newDevice })
		await nextTick()
		expect(line(stored).scrollLeft).toBe(500)

		const ticked = mountBar({ kinds: new Set(['live']) })
		await nextTick()
		line(ticked).scrollLeft = 120
		await group(ticked, 'Kind').find('[aria-label="Videos"]').trigger('click')
		await ticked.setProps({ filters: ticked.emitted<[ImmichFilters]>('update:filters')![0]![0], choices: newDevice })
		await nextTick()
		expect(line(ticked).scrollLeft).toBe(120)

		await ticked.setProps({ filters: { ...DEFAULTS, kinds: new Set(['live']) }, choices: CHOICES })
		await nextTick()
		expect(line(ticked).scrollLeft).toBe(620)
		vi.restoreAllMocks()
	})

	// spec: IMMICH-007.7
	it('scrolls the kind ticked while first counting only as far as the arriving numbers push it out', async () => {
		let left = 380
		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
			const label = this.getAttribute('aria-label')
			return label === 'Messenger images' ? new DOMRect(left, 0, 100, 34) : new DOMRect(label === 'Photos' ? -300 : 0, 0, label === 'Photos' ? 100 : 500, 34)
		})
		const wrapper = mountBar({ kinds: new Set(['photo']) }, { ...CHOICES, devices: [], kinds: CHOICES.kinds.map((choice) => ({ ...choice, count: null })) }, null)
		await nextTick()
		const line = group(wrapper, 'Kind').find('.filter-bar__line').element
		line.scrollLeft = 120
		await group(wrapper, 'Kind').find('[aria-label="Messenger images"]').trigger('click')
		await wrapper.setProps({ filters: wrapper.emitted<[ImmichFilters]>('update:filters')![0]![0] })
		left = 450
		await wrapper.setProps({ choices: CHOICES, counts: COUNTS })
		await nextTick()
		expect(line.scrollLeft).toBe(170)
		vi.restoreAllMocks()
	})

	// spec: IMMICH-007.7
	it('follows no unticked kind when the devices change, but the one still ticked', async () => {
		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
			const [left, width] = { Photos: [-300, 100], 'Messenger images': [450, 100] }[this.getAttribute('aria-label') ?? ''] ?? [0, 500]
			return new DOMRect(left, 0, width, 34)
		})
		const wrapper = mountBar({ kinds: new Set(['photo', 'messenger']) })
		await nextTick()
		await group(wrapper, 'Kind').find('[aria-label="Photos"]').trigger('click')
		await wrapper.setProps({ filters: wrapper.emitted<[ImmichFilters]>('update:filters')![0]![0] })
		const line = group(wrapper, 'Kind').find('.filter-bar__line').element
		line.scrollLeft = 120
		await wrapper.setProps({ choices: { ...CHOICES, devices: [{ value: 'Pixel 7', count: 3 }] } })
		await nextTick()
		expect(line.scrollLeft).toBe(170)
		vi.restoreAllMocks()
	})

	// spec: IMMICH-007.7
	it('keeps the space of the last numbers while counting again, unseen, so no chip slides in its line', async () => {
		const uncounted: ImmichFilterChoices = { ...CHOICES, kinds: CHOICES.kinds.map((choice) => ({ ...choice, count: null })), devices: CHOICES.devices.map((choice) => ({ ...choice, count: null })) }
		const numbers = (bar: Bar, label: string) => group(bar, label).findAll('.immich-filter-bar__count').map((number) => [number.text(), number.classes().includes('immich-filter-bar__count--held')])
		expect(numbers(mountBar({}, uncounted, null), 'Kind')).toEqual([])

		const wrapper = mountBar()
		await wrapper.setProps({ choices: uncounted, counts: null })
		expect(numbers(wrapper, 'Kind')).toEqual([['100', true], ['15', true], ['5', true], ['8', true], ['0', true]])
		expect(numbers(wrapper, 'Device')).toEqual([['90', true], ['20', true], ['10', true]])

		await wrapper.setProps({ choices: { ...CHOICES, devices: [{ value: 'Pixel 9 Pro', count: 7 }] }, counts: COUNTS })
		expect(numbers(wrapper, 'Device')).toEqual([['7', false]])
	})
})

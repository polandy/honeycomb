// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichCounts } from '../../../src/logic/immich-counts.ts'
import type { ImmichFilterChoices } from '../../../src/logic/immich-filter-choices.ts'
import type { ImmichFilters, TimeOption } from '../../../src/logic/immich-filters.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import ImmichFilterBar from '../../../src/components/ImmichFilterBar.vue'
import { defaultImmichFilters } from '../../../src/logic/immich-filters.ts'
import { COUNTS } from '../immich-cull-fixtures.ts'
import { NOW, UTC_CALENDAR } from '../logic/immich-fixtures.ts'

const DEFAULTS = defaultImmichFilters(NOW, UTC_CALENDAR)
const month = (year: number, monthNumber: number): TimeOption => ({ kind: 'month', year, month: monthNumber })
const year = (value: number): TimeOption => ({ kind: 'year', year: value })
const MONTH_COUNTS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1840, 120, 0]
/** The time group of 2026 chosen, with uploads in 2026, 2014 and 2011. */
const TIME = {
	row: [
		{ option: { kind: 'last-7-days' }, count: 40 },
		{ option: year(2026), count: 1960 },
		{ option: year(2014), count: 1500 },
		{ option: year(2011), count: 200 },
		{ option: { kind: 'all' }, count: 3660 },
	],
	year: 2026,
	months: [{ option: year(2026), count: 1960 }, ...MONTH_COUNTS.map((count, index) => ({ option: month(2026, index + 1), count }))],
} as const satisfies ImmichFilterChoices['time']
const CHOICES: ImmichFilterChoices = {
	time: TIME,
	devices: [{ value: 'Pixel 9 Pro', count: 90 }, { value: 'SM-S918B', count: 20 }, { value: null, count: 10 }],
	kinds: [
		{ value: 'photo', count: 100, available: true },
		{ value: 'live', count: 15, available: true },
		{ value: 'video', count: 5, available: true },
		{ value: 'screenshot', count: 8, available: true },
		{ value: 'messenger', count: 0, available: true },
	],
}
const NO_YEAR: ImmichFilterChoices = { ...CHOICES, time: { row: TIME.row, year: null, months: [] } }

function mountBar(filters: Partial<ImmichFilters> = {}, choices: ImmichFilterChoices = CHOICES, changed = false, counts: ImmichCounts | null = null) {
	return mount(ImmichFilterBar, { props: { filters: { ...DEFAULTS, ...filters }, choices, changed, counts }, attachTo: document.body })
}

type Bar = ReturnType<typeof mountBar>

const group = (wrapper: Bar, label: string) => wrapper.findAll('[role="group"]').find((found) => found.attributes('aria-label') === label)!
const chips = (wrapper: Bar, label: string) => group(wrapper, label).findAll('button').map((button) => ({ label: button.attributes('aria-label'), text: button.text(), pressed: button.attributes('aria-pressed') }))
const row = (wrapper: Bar, label: string) => group(wrapper, label).findAll('button').map((button) => ({ text: button.text(), pressed: button.attributes('aria-pressed'), disabled: button.attributes('aria-disabled') !== undefined }))
const chip = (wrapper: Bar, label: string) => wrapper.findAll('button').find((button) => button.attributes('aria-label') === label || button.text() === label)!
const emitted = (wrapper: Bar) => wrapper.emitted<[ImmichFilters]>('update:filters')!.map(([filters]) => filters)

describe('ImmichFilterBar', () => {
	// spec: IMMICH-002.39
	it('opens with the summary line, the matching count in bold', () => {
		const counts: ImmichCounts = { ...COUNTS, total: 45809, decided: 809, matching: 1234 }
		const summary = mountBar({}, CHOICES, false, counts).find('.filter-bar__summary')

		expect(summary.text()).toBe('1,234 of 45,809 photos · 809 decided')
		expect(summary.find('b').text()).toBe('1,234')
	})

	// spec: IMMICH-002.39
	it('says Counting… in the summary line until the counts arrive', () => {
		expect(mountBar().find('.filter-bar__summary').text()).toBe('Counting…')
	})

	// spec: IMMICH-002.30, IMMICH-007.1
	it('shows the year row, the month row of the chosen year, and the kind and device options with their counts', () => {
		const wrapper = mountBar()

		expect(row(wrapper, 'Year')).toEqual([
			{ text: 'Last 7 days 40', pressed: 'false', disabled: false },
			{ text: '2026 1,960', pressed: 'true', disabled: false },
			{ text: '2014 1,500', pressed: 'false', disabled: false },
			{ text: '2011 200', pressed: 'false', disabled: false },
			{ text: 'All phone uploads 3,660', pressed: 'false', disabled: false },
		])
		expect(row(wrapper, 'Month of 2026')).toEqual([
			{ text: 'All of 2026 1,960', pressed: 'false', disabled: false },
			...['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'].map((text) => ({ text: `${text} 0`, pressed: 'false', disabled: true })),
			{ text: 'Oct 1,840', pressed: 'false', disabled: false },
			{ text: 'Nov 120', pressed: 'true', disabled: false },
			{ text: 'Dec 0', pressed: 'false', disabled: true },
		])
		expect(chips(wrapper, 'Kind').map(({ text }) => text)).toEqual(['Photos 100', 'Motion photos 15', 'Videos 5', 'Screenshots 8', 'Messenger images 0'])
		expect(chips(wrapper, 'Device').map(({ text }) => text)).toEqual(['Pixel 9 Pro 90', 'SM-S918B 20', 'No camera data 10'])
	})

	// spec: IMMICH-007.2
	it('keeps the month row in its place, disabled and asking for a year, while no year is chosen', () => {
		const wrapper = mountBar({ time: { kind: 'all' } }, NO_YEAR)

		expect(row(wrapper, 'Month')).toEqual([
			{ text: 'Pick a year', pressed: 'false', disabled: true },
			...['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((text) => ({ text, pressed: 'false', disabled: true })),
		])
	})

	// spec: IMMICH-007.3
	it('keeps a chosen month counted 0 pressed and enabled, and presses the whole year with its chip', () => {
		const counted = { ...TIME, months: TIME.months.map((choice, index) => index === 3 ? { ...choice, count: 0 } : choice) }
		const wrapper = mountBar({ time: month(2026, 3) }, { ...CHOICES, time: counted })

		expect(row(wrapper, 'Month of 2026')[3]).toEqual({ text: 'Mar 0', pressed: 'true', disabled: false })
		expect(row(mountBar({ time: year(2026) }), 'Month of 2026')[0]).toEqual({ text: 'All of 2026 1,960', pressed: 'true', disabled: false })
	})

	// spec: IMMICH-007.1, IMMICH-002.30
	it('chooses a year, a month of it and the whole year, keeping the other filters, and ticks devices and kinds', async () => {
		const wrapper = mountBar({ devices: new Set(['Pixel 9 Pro']) })

		await chip(wrapper, '2014 1,500').trigger('click')
		await chip(wrapper, 'Oct 1,840').trigger('click')
		await chip(wrapper, 'All of 2026 1,960').trigger('click')
		await chip(wrapper, 'No camera data').trigger('click')
		await chip(wrapper, 'Pixel 9 Pro').trigger('click')
		await chip(wrapper, 'Videos').trigger('click')

		expect(emitted(wrapper)).toEqual([
			{ ...DEFAULTS, devices: new Set(['Pixel 9 Pro']), time: year(2014) },
			{ ...DEFAULTS, devices: new Set(['Pixel 9 Pro']), time: month(2026, 10) },
			{ ...DEFAULTS, devices: new Set(['Pixel 9 Pro']), time: year(2026) },
			{ ...DEFAULTS, devices: new Set(['Pixel 9 Pro', null]) },
			{ ...DEFAULTS, devices: new Set() },
			{ ...DEFAULTS, devices: new Set(['Pixel 9 Pro']), kinds: new Set(['video']) },
		])
		wrapper.unmount()
	})

	// spec: IMMICH-007.1
	it('moves the focus along the year row with the arrow keys, Home and End', async () => {
		const wrapper = mountBar()
		const years = group(wrapper, 'Year').findAll('button')

		years[1]!.element.focus()
		await years[1]!.trigger('keydown', { key: 'ArrowRight' })
		expect(document.activeElement).toBe(years[2]!.element)
		await years[2]!.trigger('keydown', { key: 'End' })
		expect(document.activeElement).toBe(years[4]!.element)
		await years[4]!.trigger('keydown', { key: 'Home' })
		expect(document.activeElement).toBe(years[0]!.element)
		await years[0]!.trigger('keydown', { key: 'ArrowLeft' })
		expect(document.activeElement).toBe(years[0]!.element)
		wrapper.unmount()
	})

	// spec: IMMICH-002.30, IMMICH-002.36
	it('orders the groups time, rating, kind, device, with Any selected and the comparison off', () => {
		const wrapper = mountBar()

		expect(wrapper.findAll('.filter-bar__group').map((found) => found.attributes('aria-label'))).toEqual(['Time', 'Rating', 'Kind', 'Device'])
		expect(chips(wrapper, 'Rating').map(({ text, pressed }) => ({ text, pressed }))).toEqual([
			{ text: '≥', pressed: undefined },
			{ text: 'Any', pressed: 'true' },
			...['0★', '1★', '2★', '3★', '4★', '5★'].map((text) => ({ text, pressed: 'false' })),
		])
		expect(group(wrapper, 'Rating').find('.filter-bar__comparison').attributes('aria-disabled')).toBe('true')
	})

	// spec: IMMICH-002.36
	it('picks stars, cycles the comparison and turns the rating filter off', async () => {
		const wrapper = mountBar({ rating: 2, comparison: 'at-least' })

		expect(chip(wrapper, 'At least 2 stars').attributes('aria-pressed')).toBe('true')
		await chip(wrapper, 'At least 4 stars').trigger('click')
		await group(wrapper, 'Rating').find('.filter-bar__comparison').trigger('click')
		await chip(wrapper, 'At least 2 stars').trigger('click')
		await chip(wrapper, 'Any').trigger('click')

		expect(emitted(wrapper)).toEqual([
			{ ...DEFAULTS, rating: 4, comparison: 'at-least' },
			{ ...DEFAULTS, rating: 2, comparison: 'at-most' },
			{ ...DEFAULTS, rating: null, comparison: 'at-least' },
			{ ...DEFAULTS, rating: null, comparison: 'at-least' },
		])
	})

	// spec: IMMICH-002.33
	it('shows no numbers while counting', () => {
		const counting: ImmichFilterChoices = {
			time: { row: TIME.row.map(({ option }) => ({ option, count: null })), year: 2026, months: TIME.months.map(({ option }) => ({ option, count: null })) },
			devices: [],
			kinds: CHOICES.kinds.map(({ value }) => ({ value, count: null, available: true })),
		}
		const wrapper = mountBar({}, counting)

		expect(row(wrapper, 'Year').map(({ text }) => text)).toEqual(['Last 7 days', '2026', '2014', '2011', 'All phone uploads'])
		expect(row(wrapper, 'Month of 2026').filter(({ disabled }) => disabled)).toEqual([])
		expect(chips(wrapper, 'Kind').map(({ text }) => text)).toEqual(['Photos', 'Motion photos', 'Videos', 'Screenshots', 'Messenger images'])
	})

	// spec: IMMICH-007.7
	it('scrolls a ticked device into view on opening and when the list arrives, and not when another chip is ticked', async () => {
		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
			const [left, width] = this.getAttribute('aria-label') === 'No camera data' ? [900, 100] : [0, 500]
			return new DOMRect(left, 0, width, 34)
		})
		const line = (bar: Bar) => group(bar, 'Device').find('.filter-bar__line').element
		const known = mountBar({ devices: new Set([null]) })
		await nextTick()
		expect(line(known).scrollLeft).toBe(500)

		const wrapper = mountBar({ devices: new Set([null]) }, { ...CHOICES, devices: [] })
		await nextTick()

		await wrapper.setProps({ choices: CHOICES, counts: COUNTS })
		await nextTick()
		expect(line(wrapper).scrollLeft).toBe(500)

		line(wrapper).scrollLeft = 0
		await wrapper.setProps({ filters: { ...DEFAULTS, devices: new Set([null, 'Pixel 9 Pro']) } })
		await nextTick()
		expect(line(wrapper).scrollLeft).toBe(0)
		vi.restoreAllMocks()
	})

	// spec: IMMICH-007.7
	it('keeps the place of the device group while counting, and drops it once no device is counted', async () => {
		const wrapper = mountBar({}, { ...CHOICES, devices: [] })
		expect(group(wrapper, 'Device').classes()).toContain('immich-filter-bar__group--reserved')

		await wrapper.setProps({ choices: CHOICES, counts: COUNTS })
		expect(group(wrapper, 'Device').classes()).not.toContain('immich-filter-bar__group--reserved')

		await wrapper.setProps({ choices: { ...CHOICES, devices: [] }, counts: COUNTS })
		expect(group(wrapper, 'Device')).toBeUndefined()
	})

	// spec: IMMICH-006.9
	it('offers an empty kind with its 0 and no note once the library is classified', async () => {
		const wrapper = mountBar()

		await chip(wrapper, 'Messenger images').trigger('click')

		expect(emitted(wrapper)).toEqual([{ ...DEFAULTS, kinds: new Set(['messenger']) }])
		expect(chip(wrapper, 'Messenger images').attributes('aria-disabled')).toBeUndefined()
		expect(wrapper.find('[role="status"]').exists()).toBe(false)
	})

	// spec: IMMICH-007.7
	it('keeps the space of the last numbers while counting again, unseen, so no chip slides in its line', async () => {
		const uncounted: ImmichFilterChoices = { ...CHOICES, kinds: CHOICES.kinds.map((choice) => ({ ...choice, count: null })), devices: CHOICES.devices.map((choice) => ({ ...choice, count: null })) }
		const numbers = (bar: Bar, label: string) => group(bar, label).findAll('.immich-filter-bar__count').map((number) => [number.text(), number.classes().includes('immich-filter-bar__count--held')])
		expect(numbers(mountBar({}, uncounted), 'Kind')).toEqual([])

		const wrapper = mountBar({}, CHOICES, false, COUNTS)
		await wrapper.setProps({ choices: uncounted, counts: null })
		expect(numbers(wrapper, 'Kind')).toEqual([['100', true], ['15', true], ['5', true], ['8', true], ['0', true]])
		expect(numbers(wrapper, 'Device')).toEqual([['90', true], ['20', true], ['10', true]])

		await wrapper.setProps({ choices: { ...CHOICES, devices: [{ value: 'Pixel 9 Pro', count: 7 }] }, counts: COUNTS })
		expect(numbers(wrapper, 'Device')).toEqual([['7', false]])
	})

	// spec: IMMICH-006.8
	it('shows the kinds not classified yet as Not available yet, which no click chooses, and says when they come', async () => {
		const kinds = CHOICES.kinds.map((choice) => choice.value === 'screenshot' || choice.value === 'messenger' ? { ...choice, count: null, available: false } : choice)
		const wrapper = mountBar({}, { ...CHOICES, kinds })

		expect(row(wrapper, 'Kind').slice(2)).toEqual([
			{ text: 'Videos 5', pressed: 'false', disabled: false },
			{ text: 'Screenshots Not available yet', pressed: 'false', disabled: true },
			{ text: 'Messenger images Not available yet', pressed: 'false', disabled: true },
		])
		await chip(wrapper, 'Screenshots').trigger('click')
		expect(wrapper.emitted('update:filters')).toBeUndefined()
		expect(wrapper.find('[role="status"]').text()).toBe('Classifying your library. Screenshots and Messenger images become available when the first run has finished; until then they count as Photos.')
	})

	// spec: IMMICH-002.31
	it('always shows Clear filters, disabled on the defaults and enabled once a filter differs', async () => {
		const clearOf = (wrapper: Bar) => wrapper.findAll('button').find((button) => button.text() === 'Clear filters')!
		expect(clearOf(mountBar()).attributes('aria-disabled')).toBe('true')
		const wrapper = mountBar({ kinds: new Set(['video']) }, CHOICES, true)

		expect(clearOf(wrapper).attributes('aria-disabled')).toBeUndefined()
		await clearOf(wrapper).trigger('click')

		expect(wrapper.emitted('clear')).toHaveLength(1)
		wrapper.unmount()
	})
})

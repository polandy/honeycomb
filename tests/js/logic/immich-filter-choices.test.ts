// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichCounts } from '../../../src/logic/immich-counts.ts'
import type { TimeOption } from '../../../src/logic/immich-filters.ts'

import { describe, expect, it } from 'vitest'
import { changedImmichFilters, deviceChoices, filterChoices, isDefaultImmichFilters, kindChoices, knownOptions, timeChoices } from '../../../src/logic/immich-filter-choices.ts'
import { defaultImmichFilters, timeOptions } from '../../../src/logic/immich-filters.ts'
import { NOW, UTC_CALENDAR } from './immich-fixtures.ts'

const DEFAULTS = defaultImmichFilters(NOW, UTC_CALENDAR)
const NO_UPLOADS: ImmichCounts = { total: 0, undecided: 0, decided: 0, matching: 0, flags: { picked: 0, rejected: 0, unflagged: 0 }, ratings: {}, colourLabels: {}, devices: [], kinds: { photo: 0, live: 0, video: 0 }, periods: Array.from({ length: 44 }, () => 0) }
const COUNTS: ImmichCounts = { ...NO_UPLOADS, total: 9, devices: [{ model: 'Pixel 9 Pro', count: 5 }, { model: 'SM-S918B', count: 3 }, { model: null, count: 1 }], kinds: { photo: 6, live: 2, video: 1 } }

describe('deviceChoices', () => {
	// spec: IMMICH-002.30
	it('lists the counted models in the server\'s order with their counts', () => {
		expect(deviceChoices(COUNTS, [], new Set())).toEqual([{ value: 'Pixel 9 Pro', count: 5 }, { value: 'SM-S918B', count: 3 }, { value: null, count: 1 }])
	})

	// spec: IMMICH-002.33
	it('lists nothing without uploads, but a chosen model the counts do not list, counted 0', () => {
		expect(deviceChoices(NO_UPLOADS, ['Pixel 9 Pro'], new Set())).toEqual([])
		expect(deviceChoices(NO_UPLOADS, [], new Set(['iPhone 12']))).toEqual([{ value: 'iPhone 12', count: 0 }])
	})

	// spec: IMMICH-002.33
	it('keeps the last answer\'s models and the chosen ones without numbers while counting', () => {
		expect(deviceChoices(null, ['Pixel 9 Pro', null], new Set(['iPhone 12', null]))).toEqual([{ value: 'Pixel 9 Pro', count: null }, { value: null, count: null }, { value: 'iPhone 12', count: null }])
	})
})

describe('kindChoices', () => {
	// spec: IMMICH-002.30, IMMICH-002.33
	it('lists photos, motion photos and videos with their counts, none while counting', () => {
		expect(kindChoices(COUNTS)).toEqual([{ value: 'photo', count: 6 }, { value: 'live', count: 2 }, { value: 'video', count: 1 }])
		expect(kindChoices(NO_UPLOADS).map(({ count }) => count)).toEqual([0, 0, 0])
		expect(kindChoices(null).map(({ count }) => count)).toEqual([null, null, null])
	})
})

const month = (year: number, monthNumber: number): TimeOption => ({ kind: 'month', year, month: monthNumber })
const year = (value: number): TimeOption => ({ kind: 'year', year: value })

/** The counts of each option: 2014 with 5 in July, 2011 with 2 in May, 2026 with 3 in November, 10 in all. */
function periodCounts(options: readonly TimeOption[]): number[] {
	const byYear: Record<number, number> = { 2026: 3, 2014: 5, 2011: 2 }
	const byMonth: Record<string, number> = { '2026-11': 3, '2014-7': 5, '2011-5': 2 }
	return options.map((option) => {
		switch (option.kind) {
			case 'all': return 10
			case 'last-7-days': return 1
			case 'year': return byYear[option.year] ?? 0
			case 'month': return byMonth[`${option.year}-${option.month}`] ?? 0
		}
	})
}

describe('timeChoices', () => {
	// spec: IMMICH-007.1, IMMICH-002.26
	it('shows the years with uploads newest first between the last seven days and all, and the chosen year\'s whole and twelve months', () => {
		const options = timeOptions(NOW, UTC_CALENDAR, month(2014, 7))

		const { row, year: chosen, months } = timeChoices(options, periodCounts(options), month(2014, 7), [], NOW, UTC_CALENDAR)

		expect(row).toEqual([
			{ option: { kind: 'last-7-days' }, count: 1 },
			{ option: year(2026), count: 3 },
			{ option: year(2014), count: 5 },
			{ option: year(2011), count: 2 },
			{ option: { kind: 'all' }, count: 10 },
		])
		expect(chosen).toBe(2014)
		expect(months[0]).toEqual({ option: year(2014), count: 5 })
		expect(months.slice(1).map(({ option }) => option)).toEqual(Array.from({ length: 12 }, (_, index) => month(2014, index + 1)))
		expect(months.slice(1).map(({ count }) => count)).toEqual([0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0])
	})

	// spec: IMMICH-007.3
	it('keeps a chosen year counted 0 and the current year, and hides any other year counted 0', () => {
		const options = timeOptions(NOW, UTC_CALENDAR, month(2015, 3))
		const counts = periodCounts(options).map((count, index) => options[index]!.kind === 'year' && (options[index] as { year: number }).year === 2026 ? 0 : count)

		const shown = timeChoices(options, counts, month(2015, 3), [], NOW, UTC_CALENDAR)

		expect(shown.row.map(({ option }) => option)).toEqual([{ kind: 'last-7-days' }, year(2026), year(2015), year(2014), year(2011), { kind: 'all' }])
		expect(shown.row.find(({ option }) => sameYear(option, 2015))!.count).toBe(0)
		expect(shown.months[3]).toEqual({ option: month(2015, 3), count: 0 })
		expect(timeChoices(options, counts, { kind: 'all' }, [], NOW, UTC_CALENDAR).row.map(({ option }) => option)).not.toContainEqual(year(2015))
	})

	// spec: IMMICH-007.2
	it('has no month row without a chosen year', () => {
		const options = timeOptions(NOW, UTC_CALENDAR, { kind: 'all' })

		const shown = timeChoices(options, periodCounts(options), { kind: 'all' }, [], NOW, UTC_CALENDAR)

		expect(shown.year).toBeNull()
		expect(shown.months).toEqual([])
	})

	// spec: IMMICH-002.33, IMMICH-007.2
	it('keeps the last answer\'s years without numbers while counting, so no chip moves', () => {
		const options = timeOptions(NOW, UTC_CALENDAR, year(2014))

		const shown = timeChoices(options, null, year(2014), [2026, 2011], NOW, UTC_CALENDAR)

		expect(shown.row).toEqual([
			{ option: { kind: 'last-7-days' }, count: null },
			{ option: year(2026), count: null },
			{ option: year(2014), count: null },
			{ option: year(2011), count: null },
			{ option: { kind: 'all' }, count: null },
		])
		expect(shown.months).toHaveLength(13)
		expect(shown.months.every(({ count }) => count === null)).toBe(true)
	})
})

describe('knownOptions', () => {
	// spec: IMMICH-002.33
	it('keeps the counted models and the years with uploads of an answer', () => {
		const options = timeOptions(NOW, UTC_CALENDAR, month(2026, 11))

		expect(knownOptions({ ...COUNTS, periods: periodCounts(options) }, options)).toEqual({ devices: ['Pixel 9 Pro', 'SM-S918B', null], years: [2026, 2014, 2011] })
		expect(knownOptions(NO_UPLOADS, options)).toEqual({ devices: [], years: [] })
	})
})

describe('filterChoices', () => {
	// spec: IMMICH-002.33
	it('shows the last seven days, the current year and all uploads when nothing is uploaded', () => {
		const filters = { ...DEFAULTS, time: month(2026, 9) }

		const { time, devices, kinds } = filterChoices(filters, NO_UPLOADS, timeOptions(NOW, UTC_CALENDAR, filters.time), { devices: [], years: [] }, NOW, UTC_CALENDAR)

		expect(time.row.map(({ option }) => option)).toEqual([{ kind: 'last-7-days' }, year(2026), { kind: 'all' }])
		expect(time.row.every(({ count }) => count === 0)).toBe(true)
		expect(time.months[9]).toEqual({ option: month(2026, 9), count: 0 })
		expect(devices).toEqual([])
		expect(kinds).toHaveLength(3)
	})
})

/** Whether the option is the given year. */
function sameYear(option: TimeOption, value: number): boolean {
	return option.kind === 'year' && option.year === value
}

describe('isDefaultImmichFilters', () => {
	// spec: IMMICH-002.31
	it('holds for the defaults only', () => {
		expect(isDefaultImmichFilters(DEFAULTS, NOW, UTC_CALENDAR)).toBe(true)
		expect(isDefaultImmichFilters({ ...DEFAULTS, comparison: 'exactly' }, NOW, UTC_CALENDAR)).toBe(true)
		expect(isDefaultImmichFilters({ ...DEFAULTS, time: { kind: 'all' } }, NOW, UTC_CALENDAR)).toBe(false)
		expect(isDefaultImmichFilters({ ...DEFAULTS, time: { kind: 'month', year: 2026, month: 10 } }, NOW, UTC_CALENDAR)).toBe(false)
		expect(isDefaultImmichFilters({ ...DEFAULTS, time: { kind: 'year', year: 2026 } }, NOW, UTC_CALENDAR)).toBe(false)
		expect(isDefaultImmichFilters({ ...DEFAULTS, devices: new Set([null]) }, NOW, UTC_CALENDAR)).toBe(false)
		expect(isDefaultImmichFilters({ ...DEFAULTS, kinds: new Set(['video']) }, NOW, UTC_CALENDAR)).toBe(false)
		expect(isDefaultImmichFilters({ ...DEFAULTS, flags: new Set(['picked']) }, NOW, UTC_CALENDAR)).toBe(false)
		expect(isDefaultImmichFilters({ ...DEFAULTS, rating: 0 }, NOW, UTC_CALENDAR)).toBe(false)
		expect(isDefaultImmichFilters({ ...DEFAULTS, colourLabels: new Set(['red']) }, NOW, UTC_CALENDAR)).toBe(false)
	})
})

describe('changedImmichFilters', () => {
	// spec: IMMICH-002.39
	it('counts each filter off its default once, and none on the defaults', () => {
		expect(changedImmichFilters(DEFAULTS, NOW, UTC_CALENDAR)).toBe(0)
		expect(changedImmichFilters({ ...DEFAULTS, comparison: 'exactly' }, NOW, UTC_CALENDAR)).toBe(0)
		expect(changedImmichFilters({ ...DEFAULTS, time: { kind: 'all' } }, NOW, UTC_CALENDAR)).toBe(1)
		expect(changedImmichFilters({ ...DEFAULTS, devices: new Set(['a', null]), kinds: new Set(['video']), rating: 0 }, NOW, UTC_CALENDAR)).toBe(3)
		expect(changedImmichFilters({ ...DEFAULTS, time: { kind: 'all' }, devices: new Set(['a']), kinds: new Set(['video']), flags: new Set(['picked']), rating: 3, colourLabels: new Set(['red']) }, NOW, UTC_CALENDAR)).toBe(6)
	})
})

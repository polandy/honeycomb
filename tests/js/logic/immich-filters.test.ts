// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichFilters, TimeOption } from '../../../src/logic/immich-filters.ts'

import { describe, expect, it } from 'vitest'
import { browserCalendar, chosenYear, COUNTED_YEARS, countsRequest, defaultAlbumFilters, defaultImmichFilters, requestFilters, sameTimeOption, timeOptions, timeRange } from '../../../src/logic/immich-filters.ts'
import { NOW, UTC_CALENDAR } from './immich-fixtures.ts'

const DAY = 86400
const month = (year: number, monthNumber: number): TimeOption => ({ kind: 'month', year, month: monthNumber })
const utc = (year: number, monthIndex: number) => Date.UTC(year, monthIndex, 1) / 1000
const year = (value: number): TimeOption => ({ kind: 'year', year: value })

describe('defaultImmichFilters', () => {
	// spec: IMMICH-002.11
	it('chooses the current month, every device and kind, and the default flag filter', () => {
		const filters = defaultImmichFilters(NOW, UTC_CALENDAR)

		expect(filters.time).toEqual(month(2026, 11))
		expect(filters.devices.size).toBe(0)
		expect(filters.kinds.size).toBe(0)
		expect([...filters.flags]).toEqual(['picked', 'unflagged'])
		expect(filters.rating).toBeNull()
	})
})

describe('defaultAlbumFilters', () => {
	// spec: IMMICH-005.24
	it('chooses the whole time and otherwise the library\'s defaults', () => {
		expect(defaultAlbumFilters(NOW, UTC_CALENDAR)).toEqual({ ...defaultImmichFilters(NOW, UTC_CALENDAR), time: { kind: 'all' } })
	})
})

describe('timeOptions', () => {
	// spec: IMMICH-002.26, IMMICH-007.1
	it('lists the last seven days, thirty years newest first, the chosen year\'s twelve months and all uploads', () => {
		const options = timeOptions(NOW, UTC_CALENDAR, month(2014, 7))

		expect(options).toHaveLength(44)
		expect(options[0]).toEqual({ kind: 'last-7-days' })
		expect(options[1]).toEqual(year(2026))
		expect(options[30]).toEqual(year(1997))
		expect(options.slice(31, 43)).toEqual(Array.from({ length: 12 }, (_, index) => month(2014, index + 1)))
		expect(options[43]).toEqual({ kind: 'all' })
	})

	// spec: IMMICH-002.26
	it('counts the months of the current year for the default, of a chosen year, and none without a year', () => {
		expect(timeOptions(NOW, UTC_CALENDAR, month(2026, 11)).slice(31, 43).map((option) => option.kind === 'month' && option.year)).toEqual(Array.from({ length: 12 }, () => 2026))
		expect(timeOptions(NOW, UTC_CALENDAR, year(2015)).slice(31, 33)).toEqual([month(2015, 1), month(2015, 2)])
		expect(timeOptions(NOW, UTC_CALENDAR, { kind: 'all' })).toHaveLength(32)
		expect(timeOptions(NOW, UTC_CALENDAR, { kind: 'last-7-days' })).toHaveLength(32)
	})

	// spec: IMMICH-002.25
	it('stays under the counts request\'s limit of 50 periods', () => {
		expect(timeOptions(NOW, UTC_CALENDAR, month(2026, 11)).length).toBeLessThanOrEqual(50)
		expect(COUNTED_YEARS).toBe(30)
	})
})

describe('chosenYear', () => {
	// spec: IMMICH-007.1, IMMICH-007.3
	it('names the year of a chosen year or month inside the counted thirty, none otherwise', () => {
		expect(chosenYear(year(2014), NOW, UTC_CALENDAR)).toBe(2014)
		expect(chosenYear(month(1997, 3), NOW, UTC_CALENDAR)).toBe(1997)
		expect(chosenYear(month(1996, 12), NOW, UTC_CALENDAR)).toBeNull()
		expect(chosenYear(year(2027), NOW, UTC_CALENDAR)).toBeNull()
		expect(chosenYear({ kind: 'all' }, NOW, UTC_CALENDAR)).toBeNull()
		expect(chosenYear({ kind: 'last-7-days' }, NOW, UTC_CALENDAR)).toBeNull()
	})
})

describe('sameTimeOption', () => {
	// spec: IMMICH-007.1
	it('tells a year from its months and from another year', () => {
		expect(sameTimeOption(year(2014), year(2014))).toBe(true)
		expect(sameTimeOption(year(2014), year(2015))).toBe(false)
		expect(sameTimeOption(year(2014), month(2014, 7))).toBe(false)
		expect(sameTimeOption(month(2014, 7), month(2014, 7))).toBe(true)
		expect(sameTimeOption(month(2014, 7), month(2015, 7))).toBe(false)
		expect(sameTimeOption({ kind: 'all' }, { kind: 'all' })).toBe(true)
	})
})

describe('timeRange', () => {
	// spec: IMMICH-002.11
	it('bounds a month by its first second and the next month\'s, December into January', () => {
		expect(timeRange(month(2026, 10), NOW, UTC_CALENDAR)).toEqual({ takenAfter: utc(2026, 9), takenBefore: utc(2026, 10) })
		expect(timeRange(month(2025, 12), NOW, UTC_CALENDAR)).toEqual({ takenAfter: utc(2025, 11), takenBefore: utc(2026, 0) })
	})

	// spec: IMMICH-007.1
	it('bounds a year by its first second and the next year\'s', () => {
		expect(timeRange(year(2014), NOW, UTC_CALENDAR)).toEqual({ takenAfter: utc(2014, 0), takenBefore: utc(2015, 0) })
	})

	it('bounds the last seven days from now and leaves all uploads open', () => {
		expect(timeRange({ kind: 'last-7-days' }, NOW, UTC_CALENDAR)).toEqual({ takenAfter: NOW - 7 * DAY, takenBefore: null })
		expect(timeRange({ kind: 'all' }, NOW, UTC_CALENDAR)).toEqual({ takenAfter: null, takenBefore: null })
	})

	it('bounds the last seven days in whole seconds when now has a fraction, as the server takes them', () => {
		expect(timeRange({ kind: 'last-7-days' }, NOW + 0.547, UTC_CALENDAR)).toEqual({ takenAfter: NOW - 7 * DAY, takenBefore: null })
	})
})

describe('requestFilters', () => {
	// spec: IMMICH-002.12
	it('sends the chosen models with no camera data as null, the kinds and the time range', () => {
		const filters: ImmichFilters = {
			...defaultImmichFilters(NOW, UTC_CALENDAR),
			devices: new Set(['Pixel 9 Pro', null]),
			kinds: new Set(['video'] as const),
		}

		expect(requestFilters(filters, NOW, UTC_CALENDAR)).toEqual({
			takenAfter: utc(2026, 10),
			takenBefore: utc(2026, 11),
			devices: ['Pixel 9 Pro', null],
			kinds: ['video'],
			flags: ['picked', 'unflagged'],
			rating: null,
			colourLabels: [],
		})
	})

	it('names the rating comparison as the server does', () => {
		const base = defaultImmichFilters(NOW, UTC_CALENDAR)
		const rated = (comparison: ImmichFilters['comparison']) => requestFilters({ ...base, rating: 2, comparison, colourLabels: new Set(['red'] as const) }, NOW, UTC_CALENDAR)

		expect(rated('at-least').rating).toEqual({ op: 'atLeast', value: 2 })
		expect(rated('at-most').rating).toEqual({ op: 'atMost', value: 2 })
		expect(rated('exactly').rating).toEqual({ op: 'exactly', value: 2 })
		expect(rated('exactly').colourLabels).toEqual(['red'])
	})
})

describe('countsRequest', () => {
	// spec: IMMICH-002.26
	it('counts every time option under the filters', () => {
		const filters = defaultImmichFilters(NOW, UTC_CALENDAR)
		const options = timeOptions(NOW, UTC_CALENDAR, filters.time)
		const request = countsRequest(filters, options, NOW, UTC_CALENDAR)

		expect(request.filters).toEqual(requestFilters(filters, NOW, UTC_CALENDAR))
		expect(request.periods).toHaveLength(44)
		expect(request.periods[0]).toEqual({ takenAfter: NOW - 7 * DAY, takenBefore: null })
		expect(request.periods[1]).toEqual({ takenAfter: utc(2026, 0), takenBefore: utc(2027, 0) })
		expect(request.periods[41]).toEqual({ takenAfter: utc(2026, 10), takenBefore: utc(2026, 11) })
		expect(request.periods[43]).toEqual({ takenAfter: null, takenBefore: null })
	})
})

describe('browserCalendar', () => {
	it('finds each month again from its first second, in any time zone', () => {
		for (const [year, monthNumber] of [[2025, 12], [2026, 1], [2026, 3], [2026, 10], [2026, 11]] as const) {
			expect(browserCalendar.monthOf(browserCalendar.monthStart(year, monthNumber))).toEqual({ year, month: monthNumber })
			expect(browserCalendar.monthOf(browserCalendar.monthStart(year, monthNumber) - 1)).not.toEqual({ year, month: monthNumber })
		}
	})
})

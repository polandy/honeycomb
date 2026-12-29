// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { filterSummary, monthLabel, timeLabel } from '../../src/immich/immich-filter-text.ts'
import { defaultImmichFilters } from '../../src/logic/immich-filters.ts'
import { NOW, UTC_CALENDAR } from './logic/immich-fixtures.ts'

const DEFAULTS = defaultImmichFilters(NOW, UTC_CALENDAR)

describe('immich-filter-text', () => {
	// spec: IMMICH-007.1
	it('names a year chip by its year and a month chip by its short month', () => {
		expect(timeLabel({ kind: 'year', year: 2014 })).toBe('2014')
		expect(monthLabel(7)).toBe('Jul')
		expect(monthLabel(1)).toBe('Jan')
		expect(monthLabel(12)).toBe('Dec')
	})

	// spec: IMMICH-007.5
	it('sums the filters up for the summary row: the time short, then the device, kind and rating', () => {
		expect(filterSummary(DEFAULTS)).toEqual({ time: 'Nov 2026', others: [] })
		expect(filterSummary({ ...DEFAULTS, time: { kind: 'month', year: 2014, month: 7 }, devices: new Set(['Pixel 2', null]), kinds: new Set(['video', 'screenshot', 'messenger']), rating: 3, comparison: 'at-least' })).toEqual({ time: 'Jul 2014', others: ['Pixel 2', 'No camera data', 'Videos', 'Screenshots', 'Messenger images', '≥ 3★'] })
		expect(filterSummary({ ...DEFAULTS, time: { kind: 'year', year: 2014 }, rating: 0, comparison: 'exactly' }).others).toEqual(['= 0★'])
		expect(filterSummary({ ...DEFAULTS, time: { kind: 'all' }, rating: 5, comparison: 'at-most' })).toEqual({ time: 'All phone uploads', others: ['≤ 5★'] })
		expect(filterSummary({ ...DEFAULTS, time: { kind: 'last-7-days' } }).time).toBe('Last 7 days')
		expect(filterSummary({ ...DEFAULTS, time: { kind: 'year', year: 2014 } }).time).toBe('2014')
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichFilters } from '../../../src/logic/immich-filters.ts'

import { describe, expect, it } from 'vitest'
import { filtersPatch, readImmichFilters, storedFiltersOf, storedImmichFilters } from '../../../src/logic/immich-filter-storage.ts'
import { defaultAlbumFilters, defaultImmichFilters } from '../../../src/logic/immich-filters.ts'
import { NOW, UTC_CALENDAR } from './immich-fixtures.ts'

const DEFAULTS = defaultImmichFilters(NOW, UTC_CALENDAR)
/** The first of January 2027, a month after NOW. */
const NEXT_YEAR = Date.UTC(2027, 0, 1) / 1000
const CHOSEN: ImmichFilters = { time: { kind: 'month', year: 2026, month: 10 }, devices: new Set(['Pixel 9 Pro', null]), kinds: new Set(['video']), flags: new Set(['rejected']), rating: 3, comparison: 'exactly', colourLabels: new Set(['red']) }

describe('storedImmichFilters and readImmichFilters', () => {
	// spec: IMMICH-002.32
	it('reads back the filters it stored', () => {
		const stored = JSON.parse(JSON.stringify(storedImmichFilters(CHOSEN, NOW, UTC_CALENDAR)))

		expect(readImmichFilters(stored, NOW, UTC_CALENDAR)).toEqual(CHOSEN)
	})

	// spec: IMMICH-002.32
	it('stores the current month as the current one, so it follows the calendar', () => {
		const stored = storedImmichFilters(DEFAULTS, NOW, UTC_CALENDAR)

		expect(stored.time).toBe('current')
		expect(readImmichFilters(stored, NEXT_YEAR, UTC_CALENDAR).time).toEqual({ kind: 'month', year: 2027, month: 1 })
	})

	// spec: IMMICH-002.32
	it('keeps the last seven days and all uploads', () => {
		for (const time of [{ kind: 'last-7-days' }, { kind: 'all' }] as const) {
			const stored = storedImmichFilters({ ...DEFAULTS, time }, NOW, UTC_CALENDAR)
			expect(readImmichFilters(stored, NOW, UTC_CALENDAR).time).toEqual(time)
		}
	})

	// spec: IMMICH-002.32, IMMICH-007.1
	it('keeps a chosen year and a month far back within the counted thirty years', () => {
		for (const time of [{ kind: 'year', year: 2014 }, { kind: 'month', year: 2014, month: 7 }, { kind: 'year', year: 1997 }] as const) {
			const stored = JSON.parse(JSON.stringify(storedImmichFilters({ ...DEFAULTS, time }, NOW, UTC_CALENDAR)))
			expect(readImmichFilters(stored, NOW, UTC_CALENDAR).time).toEqual(time)
		}
	})

	// spec: IMMICH-002.32, IMMICH-007.3
	it('falls back to the current month for a year or month older than the counted thirty years, or a year ahead', () => {
		for (const time of [{ year: 1996 }, { year: 1996, month: 12 }, { year: 2027 }, { year: 2014, month: 0 }, { year: 'x' }]) {
			expect(readImmichFilters({ time }, NOW, UTC_CALENDAR).time).toEqual(DEFAULTS.time)
		}
	})

	// spec: IMMICH-002.32
	it('takes the defaults for nothing stored or anything but an object', () => {
		for (const stored of [null, undefined, 'all', 3, ['all']]) {
			expect(readImmichFilters(stored, NOW, UTC_CALENDAR)).toEqual(DEFAULTS)
		}
	})

	// spec: IMMICH-002.32
	it('takes the default of each value it cannot read', () => {
		const stored = { time: { year: 1996, month: 5 }, devices: 'Pixel', kinds: ['video', 'panorama', 'screenshot'], flags: 'picked', rating: 9, comparison: 'more', colourLabels: ['red', 'teal', 7] }

		expect(readImmichFilters(stored, NOW, UTC_CALENDAR)).toEqual({ ...DEFAULTS, kinds: new Set(['video', 'screenshot']), colourLabels: new Set(['red']) })
	})

	// spec: IMMICH-005.24
	it('takes the given defaults, an album\'s, for what is not stored', () => {
		const album = defaultAlbumFilters(NOW, UTC_CALENDAR)

		expect(readImmichFilters(null, NOW, UTC_CALENDAR, album)).toEqual(album)
		expect(readImmichFilters({ kinds: ['video'], time: 'never' }, NOW, UTC_CALENDAR, album)).toEqual({ ...album, kinds: new Set(['video']) })
	})

	// spec: IMMICH-002.32
	it('drops device entries that are neither a model nor no camera data, and keeps no flag pressed', () => {
		const stored = { devices: ['Pixel 9 Pro', null, 4, ''], flags: [], time: { year: 2026, month: 13 }, rating: 2.5 }

		expect(readImmichFilters(stored, NOW, UTC_CALENDAR)).toEqual({ ...DEFAULTS, devices: new Set(['Pixel 9 Pro', null]), flags: new Set() })
	})
})

describe('storedFiltersOf', () => {
	// spec: IMMICH-002.32
	it('finds the connection\'s stored filters in the view state, null without them', () => {
		const answer = { info_panel_open: true, immich_filters: { phone: { time: 'all' } } }

		expect(storedFiltersOf(answer, 'phone')).toEqual({ time: 'all' })
		expect(storedFiltersOf(answer, 'tablet')).toBeNull()
		expect(storedFiltersOf({ immich_filters: null }, 'phone')).toBeNull()
		expect(storedFiltersOf({ immich_filters: ['x'] }, '0')).toBeNull()
		expect(storedFiltersOf(null, 'phone')).toBeNull()
	})
})

describe('storedFiltersOf an album and filtersPatch', () => {
	const ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001'

	// spec: IMMICH-005.24
	it('keeps an album\'s filters apart from its connection\'s and from the same album on another connection', () => {
		const answer = { immich_filters: { phone: { time: 'all' } }, immich_album_filters: { [`phone/${ICELAND}`]: { kinds: ['video'] }, [`tablet/${ICELAND}`]: { kinds: ['live'] } } }

		expect(storedFiltersOf(answer, 'phone', ICELAND)).toEqual({ kinds: ['video'] })
		expect(storedFiltersOf(answer, 'phone')).toEqual({ time: 'all' })
		expect(storedFiltersOf(answer, 'camera', ICELAND)).toBeNull()
		expect(storedFiltersOf({ immich_album_filters: null }, 'phone', ICELAND)).toBeNull()
	})

	// spec: IMMICH-002.32, IMMICH-005.24
	it('writes the library\'s filters per connection and an album\'s per connection and album', () => {
		const stored = storedImmichFilters(DEFAULTS, NOW, UTC_CALENDAR)

		expect(filtersPatch('phone', null, stored)).toEqual({ immich_filters: { phone: stored } })
		expect(filtersPatch('phone', ICELAND, stored)).toEqual({ immich_album_filters: { [`phone/${ICELAND}`]: stored } })
	})
})

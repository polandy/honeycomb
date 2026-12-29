// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { COUNTS, cullOn, page } from './immich-cull-fixtures.ts'
import { NOW } from './logic/immich-fixtures.ts'

const OCTOBER = { kind: 'month', year: 2026, month: 10 } as const
const OCTOBER_RANGE = { takenAfter: Date.UTC(2026, 9, 1) / 1000, takenBefore: Date.UTC(2026, 10, 1) / 1000 }

describe('useImmichCull with the filter bar', () => {
	// spec: IMMICH-002.32
	it('opens on the connection\'s stored filters from the first request', () => {
		const { cull, assets, counts } = cullOn()

		cull.open('andy-phone', { time: { year: 2026, month: 10 }, kinds: ['video'] })

		expect(assets[0]!.request.filters).toMatchObject({ ...OCTOBER_RANGE, kinds: ['video'] })
		expect(counts[0]!.request.filters.kinds).toEqual(['video'])
		expect(cull.filters.value.time).toEqual(OCTOBER)
	})

	// spec: IMMICH-002.32
	it('opens on the defaults without stored filters', () => {
		const { cull, assets } = cullOn()

		cull.open('andy-phone')

		expect(assets[0]!.request.filters).toMatchObject({ takenAfter: Date.UTC(2026, 10, 1) / 1000, kinds: [], devices: [] })
		expect(cull.filtersChanged.value).toBe(false)
	})

	// spec: IMMICH-002.30, IMMICH-002.32
	it('starts over under a new filter and keeps it for the connection', () => {
		const { cull, assets, saveFilters } = cullOn()
		cull.open('andy-phone')

		cull.setFilters({ ...cull.filters.value, time: OCTOBER, devices: new Set([null]) })

		expect(assets[1]!.request).toMatchObject({ cursor: null, filters: { ...OCTOBER_RANGE, devices: [null] } })
		expect(saveFilters).toHaveBeenCalledWith('andy-phone', expect.objectContaining({ time: { year: 2026, month: 10 }, devices: [null] }), null)
		expect(cull.filtersChanged.value).toBe(true)
	})

	// spec: IMMICH-006.8
	it('drops a stored kind that is not available again and starts over without it, though the listing refused it', async () => {
		const { cull, assets, counts, saveFilters } = cullOn()
		cull.open('andy-phone', { time: 'all', kinds: ['video', 'screenshot'] })
		assets[0]!.fail(new Error('request'))
		counts[0]!.answer({ ...COUNTS, kinds: { photo: 990, live: 0, video: 10, screenshot: null, messenger: null } })
		await flushPromises()

		expect(assets).toHaveLength(2)
		expect([assets[1]!.request.filters.kinds, counts[1]!.request.filters.kinds]).toEqual([['video'], ['video']])
		expect(saveFilters).toHaveBeenLastCalledWith('andy-phone', expect.objectContaining({ kinds: ['video'] }), null)
		expect(cull.choices.value.kinds.at(-1)).toEqual({ value: 'messenger', count: null, available: false })

		assets[1]!.answer(page(['a1']))
		counts[1]!.answer({ ...COUNTS, kinds: { photo: 990, live: 0, video: 10, screenshot: null, messenger: null } })
		await flushPromises()
		expect([cull.list.value.entries.length, assets.length]).toEqual([1, 2])
	})

	// spec: IMMICH-006.8
	it('takes a refused listing for kinds not classified while nothing is counted, and keeps them out after', async () => {
		const { cull, assets, saveFilters } = cullOn()
		cull.open('andy-phone', { time: 'all', kinds: ['photo', 'screenshot'] })
		const from = { assetId: 'a6', takenAt: NOW - 60 }
		cull.resumeFrom(from)

		assets[1]!.fail(Object.assign(new Error('status 400'), { response: { data: { error: 'request' } } }))
		await flushPromises()

		expect(assets[2]!.request).toMatchObject({ from, filters: { kinds: ['photo'] } })
		expect(saveFilters).toHaveBeenLastCalledWith('andy-phone', expect.objectContaining({ kinds: ['photo'] }), null)
		expect(cull.choices.value.kinds.map(({ available }) => available)).toEqual([true, true, true, false, false])

		assets[2]!.fail(Object.assign(new Error('status 400'), { response: { data: { error: 'request' } } }))
		await flushPromises()
		expect([assets.length, cull.list.value.next]).toEqual([3, 'failed'])
	})

	// spec: IMMICH-006.8
	it('starts over at the resumed asset when the counts drop a kind before its page came', async () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone', { time: 'all', kinds: ['photo', 'screenshot'] })
		cull.resumeFrom({ assetId: 'a6', takenAt: NOW - 60 })

		counts[1]!.answer({ ...COUNTS, kinds: { photo: 1000, live: 0, video: 0, screenshot: null, messenger: null } })
		await flushPromises()

		expect(assets[2]!.request).toMatchObject({ from: { assetId: 'a6', takenAt: NOW - 60 }, filters: { kinds: ['photo'] } })
	})

	// spec: IMMICH-002.31
	it('clears every filter back to its default, starts over and keeps the defaults', () => {
		const { cull, assets, saveFilters } = cullOn()
		cull.open('andy-phone', { time: 'all', kinds: ['video'], flags: ['rejected'] })
		expect(cull.filtersChanged.value).toBe(true)

		cull.clearFilters()

		expect(cull.filtersChanged.value).toBe(false)
		expect(assets[1]!.request.filters).toMatchObject({ takenAfter: Date.UTC(2026, 10, 1) / 1000, kinds: [], flags: ['picked', 'unflagged'] })
		expect(saveFilters).toHaveBeenLastCalledWith('andy-phone', expect.objectContaining({ time: 'current', kinds: [] }), null)
	})

	// spec: IMMICH-002.30, IMMICH-002.33
	it('offers the counted options, and keeps the last answer\'s devices without numbers while counting again', async () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone')
		expect(cull.choices.value.devices).toEqual([])
		assets[0]!.answer(page(['a1']))
		counts[0]!.answer({ ...COUNTS, devices: [{ model: 'Pixel 9 Pro', count: 600 }, { model: null, count: 400 }] })
		await flushPromises()
		expect(cull.choices.value.devices).toEqual([{ value: 'Pixel 9 Pro', count: 600 }, { value: null, count: 400 }])
		expect(cull.choices.value.kinds[0]).toEqual({ value: 'photo', count: 1000, available: true })

		cull.setFilters({ ...cull.filters.value, kinds: new Set(['video']) })

		expect(cull.choices.value.devices).toEqual([{ value: 'Pixel 9 Pro', count: null }, { value: null, count: null }])
		expect(cull.choices.value.time.row.every(({ count }) => count === null)).toBe(true)

		counts[1]!.answer({ ...COUNTS, devices: [{ model: null, count: 4 }] })
		await flushPromises()
		expect(cull.choices.value.devices).toEqual([{ value: 'Pixel 9 Pro', count: 0 }, { value: null, count: 4 }])
	})

	// spec: IMMICH-007.1, IMMICH-007.2, IMMICH-002.26
	it('counts the chosen year\'s months, keeping the other filters, and keeps the last answer\'s years while counting', async () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone', { kinds: ['video'] })
		expect(counts[0]!.request.periods).toHaveLength(44)
		assets[0]!.answer(page(['a1']))
		counts[0]!.answer({ ...COUNTS, periods: counts[0]!.request.periods.map((_, index) => index === 13 ? 7 : 1) })
		await flushPromises()
		const years = cull.choices.value.time.row.map(({ option }) => option)

		cull.setFilters({ ...cull.filters.value, time: { kind: 'year', year: 2014 } })

		expect(assets[1]!.request.filters).toMatchObject({ takenAfter: Date.UTC(2014, 0, 1) / 1000, takenBefore: Date.UTC(2015, 0, 1) / 1000, kinds: ['video'] })
		expect(counts[1]!.request.periods[31]).toEqual({ takenAfter: Date.UTC(2014, 0, 1) / 1000, takenBefore: Date.UTC(2014, 1, 1) / 1000 })
		expect(cull.choices.value.time.row.map(({ option }) => option)).toEqual(years)
		expect(cull.choices.value.time.year).toBe(2014)
		expect(cull.choices.value.time.months).toHaveLength(13)

		cull.setFilters({ ...cull.filters.value, time: { kind: 'all' } })

		expect(counts[2]!.request.periods).toHaveLength(32)
		expect(cull.choices.value.time.months).toEqual([])
	})

	// spec: IMMICH-002.32
	it('forgets the last answer\'s devices when another connection opens', async () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone')
		assets[0]!.answer(page(['a1']))
		counts[0]!.answer({ ...COUNTS, devices: [{ model: 'Pixel 9 Pro', count: 600 }] })
		await flushPromises()

		cull.open('andy-tablet')

		expect(cull.choices.value.devices).toEqual([])
	})
})

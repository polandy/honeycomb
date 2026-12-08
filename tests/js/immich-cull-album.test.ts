// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { cullOn } from './immich-cull-fixtures.ts'

const ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001'

describe('useImmichCull in an album', () => {
	// spec: IMMICH-005.22, IMMICH-005.24
	it('lists and counts the album over its whole time', () => {
		const { cull, assets, counts } = cullOn()

		cull.open('andy-phone', null, ICELAND)

		expect(assets[0]!.request).toMatchObject({ albumId: ICELAND, filters: { takenAfter: null, takenBefore: null } })
		expect(counts[0]!.request).toMatchObject({ albumId: ICELAND })
		expect(cull.filters.value.time).toEqual({ kind: 'all' })
		expect(cull.activeFilters.value).toBe(0)
	})

	// spec: IMMICH-005.23, IMMICH-005.24
	it('clears back to the album\'s defaults and keeps them for the album, not the library', () => {
		const { cull, assets, saveFilters } = cullOn()
		cull.open('andy-phone', null, ICELAND)

		cull.setFilters({ ...cull.filters.value, time: { kind: 'last-7-days' }, kinds: new Set(['video'] as const) })
		cull.clearFilters()

		expect(cull.filters.value.time).toEqual({ kind: 'all' })
		expect(cull.filters.value.kinds.size).toBe(0)
		expect(assets.at(-1)!.request).toMatchObject({ albumId: ICELAND, filters: { takenAfter: null } })
		expect(saveFilters).toHaveBeenLastCalledWith('andy-phone', expect.objectContaining({ time: 'all', kinds: [] }), ICELAND)
		expect(saveFilters).not.toHaveBeenCalledWith('andy-phone', expect.anything(), null)
	})

	// spec: IMMICH-005.24
	it('opens an album on its stored filters, the album\'s defaults for what is not stored', () => {
		const { cull, assets } = cullOn()

		cull.open('andy-phone', { kinds: ['video'] }, ICELAND)

		expect(cull.filters.value.time).toEqual({ kind: 'all' })
		expect([...cull.filters.value.kinds]).toEqual(['video'])
		expect(assets[0]!.request).toMatchObject({ albumId: ICELAND, filters: { takenAfter: null } })
	})

	// spec: IMMICH-005.24
	it('keeps the library\'s filters without an album', () => {
		const { cull, saveFilters } = cullOn()
		cull.open('andy-phone')

		cull.setFilters({ ...cull.filters.value, kinds: new Set(['video'] as const) })

		expect(saveFilters).toHaveBeenLastCalledWith('andy-phone', expect.objectContaining({ kinds: ['video'] }), null)
	})

	// spec: IMMICH-005.42
	it('says the album is gone when its listing answers unknown-album, and forgets it on the next open', async () => {
		const { cull, assets } = cullOn()
		cull.open('andy-phone', null, ICELAND)
		expect(cull.album.value).toBe(ICELAND)
		expect(cull.albumGone.value).toBe(false)

		assets[0]!.fail(Object.assign(new Error('status 404'), { response: { data: { error: 'unknown-album' } } }))

		await flushPromises()

		expect(cull.albumGone.value).toBe(true)
		cull.open('andy-phone')
		expect(cull.album.value).toBeNull()
		expect(cull.albumGone.value).toBe(false)
	})

	// spec: IMMICH-005.42
	it('keeps the album when a page fails for another reason', async () => {
		const { cull, assets } = cullOn()
		cull.open('andy-phone', null, ICELAND)

		assets[0]!.fail(Object.assign(new Error('status 502'), { response: { data: { error: 'unreachable' } } }))
		await flushPromises()

		expect(cull.albumGone.value).toBe(false)
		expect(cull.list.value).toMatchObject({ next: 'failed', failure: 'unreachable' })
	})

	// spec: IMMICH-005.22
	it('opens the library again without the album, on its current month', () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone', null, ICELAND)

		cull.open('andy-phone')

		expect(assets.at(-1)!.request).not.toHaveProperty('albumId')
		expect(counts.at(-1)!.request).not.toHaveProperty('albumId')
		expect(assets.at(-1)!.request.filters.takenAfter).not.toBeNull()
		expect(cull.filters.value.time).toMatchObject({ kind: 'month' })
	})
})

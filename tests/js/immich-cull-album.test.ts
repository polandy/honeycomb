// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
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

	// spec: IMMICH-005.23
	it('clears back to the album\'s defaults and leaves the library\'s stored filters alone', () => {
		const { cull, assets, saveFilters } = cullOn()
		cull.open('andy-phone', null, ICELAND)

		cull.setFilters({ ...cull.filters.value, time: { kind: 'last-7-days' }, kinds: new Set(['video'] as const) })
		cull.clearFilters()

		expect(cull.filters.value.time).toEqual({ kind: 'all' })
		expect(cull.filters.value.kinds.size).toBe(0)
		expect(assets.at(-1)!.request).toMatchObject({ albumId: ICELAND, filters: { takenAfter: null } })
		expect(saveFilters).not.toHaveBeenCalled()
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

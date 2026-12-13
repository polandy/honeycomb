// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichCullApi } from '../../../src/immich/immich-picture-source.ts'
import type { ImmichCounts } from '../../../src/logic/immich-counts.ts'
import type { Page } from '../../../src/logic/immich-paging.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ImmichScreen from '../../../src/components/ImmichScreen.vue'
import PhotoGrid from '../../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../../src/components/PhotoLoupe.vue'
import { useImmichCull } from '../../../src/immich/immich-cull.ts'
import { DEFAULT_SETTINGS } from '../../../src/logic/settings.ts'
import { fakeStorage, fakeViewState } from '../app-cull.ts'
import { immichEntry, NOW, UTC_CALENDAR } from '../logic/immich-fixtures.ts'

const ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001'
const NONE: ImmichCounts = { total: 0, undecided: 0, decided: 0, matching: 0, flags: { picked: 0, rejected: 0, unflagged: 0 }, ratings: {}, colourLabels: {}, devices: [], kinds: { photo: 0, live: 0, video: 0 }, periods: [] }
const page = (count: number, nextCursor: string | null): Page => ({ entries: Array.from({ length: count }, (_, at) => immichEntry(`a${at}`)), nextCursor, previousCursor: null })
const gone = () => Object.assign(new Error('status 404'), { response: { status: 404, data: { error: 'unknown-album' } } })

/** The Immich screen on an album, over a fake server whose requests wait until the test answers them. */
async function mountAlbum(albumId: string | null = ICELAND, albumName: string | null = null) {
	const assets: { answer: (page: Page) => void, fail: (error: Error) => void }[] = []
	const counts: ((counts: ImmichCounts) => void)[] = []
	const api: ImmichCullApi = {
		assets: () => new Promise((answer, fail) => assets.push({ answer, fail })),
		counts: () => new Promise((answer) => counts.push(answer)),
		saveDecisions: async (_id, rows) => rows.map((row) => row.assetId),
		imageUrl: (id, assetId, size) => `/${id}/${assetId}/${size}`,
	}
	const cull = useImmichCull({ api, now: () => NOW, calendar: UTC_CALENDAR, dayLabel: () => 'Friday, 20 November', toast: { show: vi.fn(), showError: vi.fn() }, saveFilters: vi.fn() })
	cull.open('andy-phone', null, albumId)
	const wrapper = mount(ImmichScreen, {
		props: { cull, albumName, settings: DEFAULT_SETTINGS, storage: fakeStorage({}), viewState: fakeViewState({ gesture_guide_seen: true, series_hint_seen: true }, []) },
		global: { stubs: { teleport: true } },
	})
	await flushPromises()
	return { wrapper, assets, counts, cull }
}

/** Opens the loupe on the first of three photos. */
async function openLoupe(mounted: Awaited<ReturnType<typeof mountAlbum>>) {
	mounted.assets.at(-1)!.answer(page(3, null))
	await flushPromises()
	mounted.wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
	await flushPromises()
	return mounted.wrapper.findComponent(PhotoLoupe)
}

describe('ImmichScreen: the loupe\'s context line', () => {
	// spec: LOUPE-001.41
	it('names the album, and Immich leads back to the library', async () => {
		const mounted = await mountAlbum(ICELAND, 'Iceland 2024')
		const loupe = await openLoupe(mounted)

		expect(loupe.props('context')!.segments.map((segment: { label: string }) => segment.label)).toEqual(['Immich', 'Albums', 'Iceland 2024'])
		loupe.vm.$emit('openContext', { kind: 'library' })
		await flushPromises()
		expect(mounted.wrapper.emitted('leaveAlbum')).toHaveLength(1)
		expect(mounted.wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('leads the year to the year, Immich to the whole library and the last segment to the grid', async () => {
		const mounted = await mountAlbum(null)
		mounted.cull.setFilters({ ...mounted.cull.filters.value, time: { kind: 'month', year: 2014, month: 7 } })
		await flushPromises()
		const loupe = await openLoupe(mounted)
		expect(loupe.props('context')!.segments[1]).toEqual({ label: '2014', to: { kind: 'year', year: 2014 } })

		loupe.vm.$emit('openContext', { kind: 'year', year: 2014 })
		await flushPromises()
		expect(mounted.cull.filters.value.time).toEqual({ kind: 'year', year: 2014 })
		expect(mounted.wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
		const again = await openLoupe(mounted)
		again.vm.$emit('openContext', { kind: 'library' })
		await flushPromises()
		expect(mounted.cull.filters.value.time).toEqual({ kind: 'all' })
		const third = await openLoupe(mounted)
		third.vm.$emit('openContext', { kind: 'grid' })
		await flushPromises()
		expect(mounted.cull.filters.value.time).toEqual({ kind: 'all' })
		expect(mounted.wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
		expect(mounted.wrapper.emitted('leaveAlbum')).toBeUndefined()
	})
})

describe('ImmichScreen in an album', () => {
	// spec: IMMICH-005.33
	it('says an album without photos has none yet, with no Clear filters', async () => {
		const { wrapper, cull, assets, counts } = await mountAlbum()
		cull.setFilters({ ...cull.filters.value, kinds: new Set(['video']) })
		assets[1]!.answer(page(0, null))
		counts[1]!(NONE)
		await flushPromises()

		expect(wrapper.get('.immich-screen__empty').text()).toContain('This album has no photos yet.')
		expect(wrapper.text()).not.toContain('No photos match.')
		expect(wrapper.find('.immich-screen__empty').findAll('button')).toHaveLength(0)
	})

	// spec: IMMICH-005.34
	it('says no photo matches in an album that holds some', async () => {
		const { wrapper, assets, counts } = await mountAlbum()
		assets[0]!.answer(page(0, null))
		counts[0]!({ ...NONE, total: 4 })
		await flushPromises()

		expect(wrapper.text()).toContain('No photos match. Change the time, device or flag filter.')
		expect(wrapper.text()).not.toContain('This album has no photos yet.')
	})

	it('keeps the library\'s words for an empty library', async () => {
		const { wrapper, assets, counts } = await mountAlbum(null)
		assets[0]!.answer(page(0, null))
		counts[0]!(NONE)
		await flushPromises()

		expect(wrapper.text()).toContain('No photos match. Change the time, device or flag filter.')
	})

	// spec: IMMICH-005.42
	it('keeps the pages shown when the album is gone, says so and offers the way back', async () => {
		const { wrapper, cull, assets } = await mountAlbum()
		assets[0]!.answer(page(3, 'c1'))
		await flushPromises()
		cull.loadNext(2, 1)
		assets[1]!.fail(gone())
		await flushPromises()

		expect(wrapper.findComponent(PhotoGrid).props('pictures')).toHaveLength(3)
		const footer = wrapper.get('.immich-screen__footer')
		expect(footer.text()).toContain('This album no longer exists in Immich.')
		expect(footer.text()).not.toContain('Try again')
		await footer.get('button').trigger('click')

		expect(footer.get('button').text()).toBe('Back to the source list')
		expect(wrapper.emitted('leaveAlbum')).toEqual([[]])
	})
})

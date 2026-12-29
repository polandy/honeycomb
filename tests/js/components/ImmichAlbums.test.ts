// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { AlbumList, ImmichAlbum } from '../../../src/logic/immich-albums.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImmichAlbums from '../../../src/components/ImmichAlbums.vue'
import { EMPTY_ALBUMS } from '../../../src/logic/immich-albums.ts'

enableAutoUnmount(afterEach)

const ICELAND: ImmichAlbum = { albumId: 'a1b2c3d4-0000-4000-8000-000000000001', name: 'Iceland', shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null }
const BEST_OF: ImmichAlbum = { albumId: 'a1b2c3d4-0000-4000-8000-000000000002', name: 'Best of 2024', shared: true, owned: false, updatedAt: '2026-10-01T08:00:00.000Z', coverAssetId: null }
const KIDS: ImmichAlbum = { albumId: 'a1b2c3d4-0000-4000-8000-000000000003', name: 'Kids', shared: false, owned: true, updatedAt: '2026-10-01T08:00:00.000Z', coverAssetId: null }
const listed = (albums: ImmichAlbum[], more: Partial<AlbumList> = {}): AlbumList => ({ ...EMPTY_ALBUMS, albums, started: true, ...more })

function mountAlbums(props: Record<string, unknown> = {}) {
	const observeNear = vi.fn(() => () => undefined)
	const wrapper = mount(ImmichAlbums, { props: { list: listed([ICELAND, BEST_OF, KIDS]), summaries: {}, albumId: null, observeNear, ...props } })
	return { wrapper, observeNear }
}

const rows = (wrapper: ReturnType<typeof mountAlbums>['wrapper']) => wrapper.findAll('.immich-albums__item')

describe('ImmichAlbums', () => {
	// spec: IMMICH-005.49, IMMICH-005.50
	it('badges a done album with its day in place of Complete and counts its new photos in the line', () => {
		const counted = { assetCount: 43, picked: 10, rejected: 5, undecided: 28, newestAt: 1_794_996_400 }
		const summaries = {
			[ICELAND.albumId]: { ...counted, done: { at: 1_795_000_000, assets: 40 } },
			[BEST_OF.albumId]: { ...counted, done: { at: 1_795_000_000, assets: 43 } },
		}

		const { wrapper } = mountAlbums({ summaries })

		expect(rows(wrapper).map((row) => row.findAll('.immich-albums__pill--complete').map((pill) => pill.text()))).toEqual([[], ['Done · 2026-11-18'], ['Done · 2026-11-18'], []])
		expect(rows(wrapper).map((row) => row.text().includes('3 new'))).toEqual([false, true, false, false])
	})

	// spec: IMMICH-005.19
	it('counts the albums done above the list, keeping the line while unknown and dropping it without albums', async () => {
		const { wrapper } = mountAlbums()
		const tally = () => wrapper.find('.immich-albums__tally')
		expect(tally().exists()).toBe(true)
		expect(tally().text()).toBe('')

		await wrapper.setProps({ tally: { done: 2, albums: 1200 } })
		expect(tally().text()).toBe('Immich albums done: 2 of 1,200')

		await wrapper.setProps({ list: listed([]) })
		expect(tally().exists()).toBe(false)
	})

	// spec: IMMICH-005.4
	it('lists Library first, then the albums, Library pressed without an album', () => {
		const { wrapper } = mountAlbums()

		expect(wrapper.text()).toContain('Albums')
		expect(rows(wrapper).map((row) => row.find('.immich-albums__name').text())).toEqual(['Library', 'Iceland', 'Best of 2024', 'Kids'])
		expect(rows(wrapper).map((row) => row.attributes('aria-pressed'))).toEqual(['true', 'false', 'false', 'false'])
		expect(rows(wrapper)[0]!.text()).toContain('All phone uploads')
	})

	// spec: IMMICH-005.21
	it('opens an album, and the library again', async () => {
		const { wrapper } = mountAlbums({ albumId: ICELAND.albumId })
		expect(rows(wrapper).map((row) => row.attributes('aria-pressed'))).toEqual(['false', 'true', 'false', 'false'])

		await rows(wrapper)[2]!.trigger('click')
		await rows(wrapper)[0]!.trigger('click')

		expect(wrapper.emitted('open')).toEqual([[BEST_OF.albumId], [null]])
	})

	// spec: IMMICH-005.29
	it('marks a shared album Shared', () => {
		const { wrapper } = mountAlbums()

		expect(rows(wrapper).map((row) => row.find('.immich-albums__pill--shared').exists())).toEqual([false, false, true, false])
		expect(rows(wrapper)[2]!.text()).toContain('Shared')
	})

	// spec: IMMICH-005.8, IMMICH-005.10, IMMICH-005.11, IMMICH-005.39
	it('shows each album\'s line from its summary, Complete when nothing is undecided', () => {
		const summaries = {
			[ICELAND.albumId]: { assetCount: 3, picked: 1, rejected: 1, undecided: 1, newestAt: 1_794_996_400 },
			[BEST_OF.albumId]: { assetCount: 2, picked: 1, rejected: 1, undecided: 0, newestAt: 1_794_996_400 },
			[KIDS.albumId]: 'failed' as const,
		}
		const { wrapper } = mountAlbums({ summaries })

		const lines = rows(wrapper).map((row) => row.find('.immich-albums__line').text())
		expect(lines[1]).toMatch(/^3 photos · 1 undecided · /)
		expect(lines[2]).toMatch(/^2 photos · (?!.*undecided)/)
		expect(lines[3]).toBe('Could not count')
		expect(rows(wrapper).map((row) => row.find('.immich-albums__pill--complete').exists())).toEqual([false, false, true, false])
	})

	// spec: IMMICH-005.10
	it('says Empty for an album without photos, and Counting while its summary is asked', () => {
		const { wrapper } = mountAlbums({ summaries: { [ICELAND.albumId]: { assetCount: 0, picked: 0, rejected: 0, undecided: 0, newestAt: null } } })

		expect(rows(wrapper)[1]!.find('.immich-albums__line').text()).toBe('Empty')
		expect(rows(wrapper)[2]!.find('.immich-albums__line').text()).toBe('Counting…')
	})

	// spec: IMMICH-005.35
	it('says No albums. for a connection without one, keeping Library', () => {
		const { wrapper } = mountAlbums({ list: listed([]) })

		expect(rows(wrapper)).toHaveLength(1)
		expect(wrapper.text()).toContain('No albums.')
	})

	it('says nothing about albums while the first page is asked', () => {
		const { wrapper } = mountAlbums({ list: { ...EMPTY_ALBUMS, state: 'loading' } })

		expect(wrapper.text()).not.toContain('No albums.')
	})

	// spec: IMMICH-005.38
	it('keeps the albums shown when a page fails, names the state and asks again', async () => {
		const { wrapper } = mountAlbums({ list: listed([ICELAND], { state: 'failed', failure: 'unreachable' }) })

		expect(rows(wrapper)).toHaveLength(2)
		expect(wrapper.get('[role="alert"]').text()).toContain('Albums can’t be listed: Immich unreachable.')
		await wrapper.get('[role="alert"] button').trigger('click')

		expect(wrapper.emitted('retry')).toEqual([[]])
		expect(wrapper.text()).not.toContain('No albums.')
	})

	// spec: IMMICH-005.5
	it('asks for more when the last row comes near, and stops observing once all arrived', async () => {
		const stop = vi.fn()
		const observeNear = vi.fn((_target: Element, _root: Element | null, onNear: () => void) => {
			onNear()
			return stop
		})
		const { wrapper } = mountAlbums({ list: listed([ICELAND], { nextCursor: 'c1' }), observeNear })

		expect(observeNear).toHaveBeenCalledOnce()
		expect(wrapper.emitted('more')).toEqual([[]])

		await wrapper.setProps({ list: listed([ICELAND, KIDS]) })

		expect(stop).toHaveBeenCalledOnce()
		expect(wrapper.find('.immich-albums__end').exists()).toBe(false)
	})
})

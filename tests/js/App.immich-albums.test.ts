// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichAlbumDoneApi } from '../../src/immich/immich-album-done.ts'
import type { ImmichAlbumsApi } from '../../src/immich/immich-album-list.ts'
import type { ImmichCullApi } from '../../src/immich/immich-picture-source.ts'
import type { ImmichApi } from '../../src/immich/immich-source.ts'
import type { AssetsRequest } from '../../src/logic/immich-paging.ts'
import type { ViewStatePatch } from '../../src/logic/view-state.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import ImmichScreen from '../../src/components/ImmichScreen.vue'
import { mountApp, NO_IMMICH_ALBUMS, SILENT_IMMICH_CULL } from './app-cull.ts'

enableAutoUnmount(afterEach)

const PHONE = { id: 'andy-phone', label: 'Andy · Phone', url: 'https://immich.example', picksAsFavorites: false }
const UNLISTED = 'a1b2c3d4-0000-4000-8000-000000000009'
const KIDS = { id: 'kids', label: 'Kids', url: 'https://immich.example', picksAsFavorites: false }
const OK = { state: 'ok', account: 'andy', version: '2.3.1', total: 3660 } as const
const ICELAND = { albumId: 'a1b2c3d4-0000-4000-8000-000000000001', name: 'Iceland', shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null }
const immich: ImmichApi = { listConnections: async () => ({ kind: 'connections', connections: [PHONE, KIDS] }), status: async () => OK }

/** The app on Immich, recording the album pages and the asset requests it asks. */
async function onImmich(viewState: Record<string, unknown> = {}) {
	const asked: string[] = []
	const requests: [string, AssetsRequest][] = []
	const writes: ViewStatePatch[] = []
	const marked: [string, string, number][] = []
	const counted: string[] = []
	const immichAlbums: ImmichAlbumsApi & ImmichAlbumDoneApi = {
		...NO_IMMICH_ALBUMS,
		albums: async (id) => (asked.push(id), { albums: [ICELAND], nextCursor: null }),
		summary: async (_connection, albumId) => (counted.push(albumId), { assetCount: 3, picked: 0, rejected: 0, undecided: 3, newestAt: 1_794_996_400 }),
		done: async (connectionId, albumId, assets) => (marked.push([connectionId, albumId, assets]), { at: 1_795_000_000, assets }),
		tally: async () => ({ done: marked.length, albums: 1 }),
	}
	const immichCull: ImmichCullApi = { ...SILENT_IMMICH_CULL, assets: (id, request) => (requests.push([id, request]), new Promise(() => undefined)) }
	const { wrapper } = mountApp({
		immich,
		immichAlbums,
		immichCull,
		viewState: { loadViewState: async () => ({ gesture_guide_seen: true, ...viewState }), saveViewState: async (patch: ViewStatePatch) => void writes.push(patch) },
	})
	await flushPromises()
	wrapper.findComponent(AppNavigation).vm.$emit('chooseSource', 'immich')
	await flushPromises()
	return { wrapper, asked, requests, writes, marked, counted, navigation: () => wrapper.findComponent(AppNavigation) }
}

describe('App: Immich albums', () => {
	// spec: IMMICH-005.6
	it('hands the Nextcloud source\'s Folders page nothing of Immich', async () => {
		const { wrapper } = mountApp({ immich, immichAlbums: { albums: async () => ({ albums: [ICELAND], nextCursor: null }), summary: () => new Promise(() => undefined), done: NO_IMMICH_ALBUMS.done, reopen: NO_IMMICH_ALBUMS.reopen, tally: NO_IMMICH_ALBUMS.tally } })
		await flushPromises()
		const home = wrapper.findComponent(FoldersHome)

		expect(home.exists()).toBe(true)
		expect(Object.keys({ ...home.props(), ...home.vm.$attrs }).filter((key) => /immich|album/i.test(key))).toEqual([])
	})

	// spec: IMMICH-005.4
	it('lists the opened connection\'s albums in the navigation, again for another connection', async () => {
		const { asked, navigation } = await onImmich()

		expect(asked).toEqual(['andy-phone'])
		expect(navigation().props('albums')?.list.value.albums).toEqual([ICELAND])
		expect(navigation().props('albumId')).toBeNull()

		navigation().vm.$emit('openConnection', 'kids')
		await flushPromises()
		expect(asked).toEqual(['andy-phone', 'kids'])
	})

	// spec: IMMICH-005.21, IMMICH-005.24
	it('opens an album as a cull on its stored filters, keeps its filters apart, and goes back to the library', async () => {
		const { requests, writes, navigation, wrapper } = await onImmich({
			immich_filters: { 'andy-phone': { time: 'all', kinds: ['video'] } },
			immich_album_filters: { [`andy-phone/${ICELAND.albumId}`]: { kinds: ['photo'] } },
		})

		navigation().vm.$emit('openAlbum', ICELAND.albumId)
		await flushPromises()

		expect(navigation().props('albumId')).toBe(ICELAND.albumId)
		expect(requests.at(-1)).toEqual(['andy-phone', expect.objectContaining({ albumId: ICELAND.albumId, filters: expect.objectContaining({ takenAfter: null, kinds: ['photo'] }) })])
		const cull = wrapper.findComponent(ImmichScreen).props('cull')
		cull.setFilters({ ...cull.filters.value, kinds: new Set(['video']) })
		expect(writes.at(-1)).toEqual({ immich_album_filters: { [`andy-phone/${ICELAND.albumId}`]: expect.objectContaining({ time: 'all', kinds: ['video'] }) } })

		navigation().vm.$emit('openAlbum', null)
		await flushPromises()
		expect(navigation().props('albumId')).toBeNull()
		expect(requests.at(-1)).toEqual(['andy-phone', expect.objectContaining({ filters: expect.objectContaining({ kinds: ['video'] }) })])
		expect(requests.at(-1)![1].albumId).toBeUndefined()
	})

	// spec: IMMICH-005.21
	it('leaves the album when another connection opens', async () => {
		const { requests, navigation } = await onImmich()
		navigation().vm.$emit('openAlbum', ICELAND.albumId)
		await flushPromises()

		navigation().vm.$emit('openConnection', 'kids')
		await flushPromises()

		expect(navigation().props('albumId')).toBeNull()
		expect(requests.at(-1)![0]).toBe('kids')
		expect(requests.at(-1)![1].albumId).toBeUndefined()
	})

	// spec: IMMICH-005.12, IMMICH-005.19, IMMICH-005.50
	it('marks the open album done from the screen and counts it in the navigation', async () => {
		const { marked, navigation, wrapper } = await onImmich()
		navigation().vm.$emit('openAlbum', ICELAND.albumId)
		await flushPromises()

		wrapper.findComponent(ImmichScreen).vm.$emit('toggleDone')
		await flushPromises()

		expect(marked).toEqual([['andy-phone', ICELAND.albumId, 3]])
		expect(wrapper.findComponent(ImmichScreen).props('mark')).toMatchObject({ done: true })
		expect(navigation().props('albums')?.tally?.value).toEqual({ done: 1, albums: 1 })
	})

	// spec: IMMICH-005.50
	it('counts an album again when it opens, and again when the Immich source comes back', async () => {
		const { counted, navigation } = await onImmich()
		const times = () => counted.filter((id) => id === UNLISTED).length

		navigation().vm.$emit('openAlbum', UNLISTED)
		await flushPromises()
		expect(times()).toBe(1)

		navigation().vm.$emit('chooseSource', 'nextcloud')
		await flushPromises()
		navigation().vm.$emit('chooseSource', 'immich')
		await flushPromises()
		expect(times()).toBe(2)
	})

	// spec: IMMICH-005.42
	it('goes back to the library when the screen leaves a gone album', async () => {
		const { navigation, wrapper } = await onImmich()
		navigation().vm.$emit('openAlbum', ICELAND.albumId)
		await flushPromises()

		wrapper.findComponent(ImmichScreen).vm.$emit('leaveAlbum')
		await flushPromises()

		expect(navigation().props('albumId')).toBeNull()
	})
})

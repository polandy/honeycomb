// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichAlbumsApi } from '../../src/immich/immich-album-list.ts'
import type { AlbumPage, AlbumSummary, ImmichAlbum } from '../../src/logic/immich-albums.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useImmichAlbums } from '../../src/immich/immich-album-list.ts'

const album = (n: number): ImmichAlbum => ({ albumId: `a1b2c3d4-0000-4000-8000-${String(n).padStart(12, '0')}`, name: `Album ${n}`, shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null })
const SUMMARY: AlbumSummary = { assetCount: 3, picked: 1, rejected: 1, undecided: 1, newestAt: 1_794_996_400 }

function deferred<T>() {
	let resolve!: (value: T) => void
	let reject!: (error: unknown) => void
	const promise = new Promise<T>((yes, no) => {
		resolve = yes
		reject = no
	})
	return { promise, resolve, reject }
}

const failure = (status: number, error: string, extra: Record<string, unknown> = {}) => Object.assign(new Error(`status ${status}`), { response: { status, data: { error, ...extra } } })

/** An album API whose answers the test gives one by one. */
function fakeApi() {
	const pages: { connectionId: string, cursor: string | null, answer: ReturnType<typeof deferred<AlbumPage>> }[] = []
	const summaries: { connectionId: string, albumId: string, answer: ReturnType<typeof deferred<AlbumSummary>> }[] = []
	const api: ImmichAlbumsApi = {
		albums: (connectionId, cursor) => {
			const answer = deferred<AlbumPage>()
			pages.push({ connectionId, cursor, answer })
			return answer.promise
		},
		summary: (connectionId, albumId) => {
			const answer = deferred<AlbumSummary>()
			summaries.push({ connectionId, albumId, answer })
			return answer.promise
		},
	}
	return { api, pages, summaries }
}

describe('useImmichAlbums', () => {
	// spec: IMMICH-005.4, IMMICH-005.5
	it('asks the first page on show and the next only when more are wanted', async () => {
		const { api, pages } = fakeApi()
		const albums = useImmichAlbums(api)

		albums.show('andy-phone')
		albums.more()
		expect(pages.map((page) => page.cursor)).toEqual([null])

		pages[0]!.answer.resolve({ albums: [album(1)], nextCursor: 'c1' })
		await flushPromises()
		albums.more()
		albums.more()

		expect(pages.map((page) => [page.connectionId, page.cursor])).toEqual([['andy-phone', null], ['andy-phone', 'c1']])
		pages[1]!.answer.resolve({ albums: [album(2)], nextCursor: null })
		await flushPromises()
		albums.more()
		expect(albums.list.value.albums).toEqual([album(1), album(2)])
		expect(pages).toHaveLength(2)
	})

	// spec: IMMICH-005.8, IMMICH-005.39
	it('asks the summaries one after another as the albums arrive, and marks a failed one', async () => {
		const { api, pages, summaries } = fakeApi()
		const albums = useImmichAlbums(api)
		albums.show('andy-phone')
		pages[0]!.answer.resolve({ albums: [album(1), album(2)], nextCursor: null })
		await flushPromises()

		expect(summaries.map((each) => each.albumId)).toEqual([album(1).albumId])
		expect(albums.summaries.value).toEqual({})
		summaries[0]!.answer.resolve(SUMMARY)
		await flushPromises()
		summaries[1]!.answer.reject(failure(502, 'unreachable'))
		await flushPromises()

		expect(summaries.map((each) => [each.connectionId, each.albumId])).toEqual([['andy-phone', album(1).albumId], ['andy-phone', album(2).albumId]])
		expect(albums.summaries.value).toEqual({ [album(1).albumId]: SUMMARY, [album(2).albumId]: 'failed' })
	})

	// spec: IMMICH-005.38
	it('keeps the albums shown when a page fails, names the state, and asks the page again on retry', async () => {
		const { api, pages } = fakeApi()
		const albums = useImmichAlbums(api)
		albums.show('andy-phone')
		pages[0]!.answer.resolve({ albums: [album(1)], nextCursor: 'c1' })
		await flushPromises()
		albums.more()
		pages[1]!.answer.reject(failure(502, 'unreachable'))
		await flushPromises()

		expect(albums.list.value).toMatchObject({ albums: [album(1)], state: 'failed', failure: 'unreachable' })
		albums.more()
		expect(pages).toHaveLength(2)

		albums.retry()

		expect(pages.map((page) => page.cursor)).toEqual([null, 'c1', 'c1'])
		expect(albums.list.value).toMatchObject({ state: 'loading', failure: null })
	})

	// spec: IMMICH-005.32
	it('names a key without the album scope', async () => {
		const { api, pages } = fakeApi()
		const albums = useImmichAlbums(api)
		albums.show('andy-phone')
		pages[0]!.answer.reject(failure(403, 'scope', { scope: 'album.read' }))
		await flushPromises()

		expect(albums.list.value).toMatchObject({ state: 'failed', failure: 'scope' })
	})

	// spec: IMMICH-005.38
	it('fails without a state for an answer it cannot name', async () => {
		const { api, pages } = fakeApi()
		const albums = useImmichAlbums(api)
		albums.show('andy-phone')
		pages[0]!.answer.reject(new Error('offline'))
		await flushPromises()

		expect(albums.list.value).toMatchObject({ state: 'failed', failure: null })
	})

	it('drops the answers of a connection left meanwhile and starts the new one over', async () => {
		const { api, pages, summaries } = fakeApi()
		const albums = useImmichAlbums(api)
		albums.show('andy-phone')
		albums.show('kids')
		pages[0]!.answer.resolve({ albums: [album(1)], nextCursor: null })
		await flushPromises()

		expect(albums.list.value.albums).toEqual([])
		expect(summaries).toEqual([])
		pages[1]!.answer.resolve({ albums: [album(2)], nextCursor: null })
		await flushPromises()
		expect(albums.list.value.albums).toEqual([album(2)])
		expect(summaries.map((each) => each.connectionId)).toEqual(['kids'])
	})

	it('shows the same connection once, and nothing after close', async () => {
		const { api, pages } = fakeApi()
		const albums = useImmichAlbums(api)
		albums.show('andy-phone')
		albums.show('andy-phone')
		expect(pages).toHaveLength(1)

		albums.close()
		pages[0]!.answer.resolve({ albums: [album(1)], nextCursor: null })
		await flushPromises()

		expect(albums.list.value.albums).toEqual([])
		albums.more()
		albums.retry()
		expect(pages).toHaveLength(1)
	})

	// spec: IMMICH-005.37
	it('counts only the albums asked for when it does not count eagerly, each once', async () => {
		const { api, pages, summaries } = fakeApi()
		const albums = useImmichAlbums(api, { eager: false })
		albums.show('andy-phone')
		pages[0]!.answer.resolve({ albums: [album(1), album(2), album(3)], nextCursor: null })
		await flushPromises()

		expect(summaries).toEqual([])
		albums.request(album(2).albumId)
		albums.request(album(2).albumId)
		albums.request(album(3).albumId)
		await flushPromises()

		expect(summaries.map((each) => each.albumId)).toEqual([album(2).albumId])
		summaries[0]!.answer.resolve(SUMMARY)
		await flushPromises()
		albums.request(album(2).albumId)

		expect(summaries.map((each) => each.albumId)).toEqual([album(2).albumId, album(3).albumId])
		expect(albums.summaries.value).toEqual({ [album(2).albumId]: SUMMARY })
	})

	// spec: IMMICH-005.39
	it('counts a failed album again on request and keeps its old numbers while it recounts', async () => {
		const { api, pages, summaries } = fakeApi()
		const albums = useImmichAlbums(api, { eager: false })
		albums.show('andy-phone')
		pages[0]!.answer.resolve({ albums: [album(1)], nextCursor: null })
		await flushPromises()
		albums.request(album(1).albumId)
		summaries[0]!.answer.reject(failure(502, 'unreachable'))
		await flushPromises()
		expect(albums.summaries.value).toEqual({ [album(1).albumId]: 'failed' })

		albums.recount(album(1).albumId)
		expect(summaries).toHaveLength(2)
		summaries[1]!.answer.resolve(SUMMARY)
		await flushPromises()
		albums.recount(album(1).albumId)

		expect(albums.summaries.value).toEqual({ [album(1).albumId]: SUMMARY })
		expect(summaries).toHaveLength(3)
	})

	// spec: IMMICH-005.12, IMMICH-005.14
	it('changes the shown summary of an album without asking Immich', async () => {
		const { api, pages, summaries } = fakeApi()
		const albums = useImmichAlbums(api, { eager: false })
		albums.show('andy-phone')
		pages[0]!.answer.resolve({ albums: [album(1)], nextCursor: null })
		await flushPromises()
		albums.request(album(1).albumId)
		summaries[0]!.answer.resolve(SUMMARY)
		await flushPromises()

		albums.patch(album(1).albumId, { done: { at: 1_795_000_000, assets: 3 } })
		albums.patch(album(2).albumId, { done: null })

		expect(albums.summaries.value).toEqual({ [album(1).albumId]: { ...SUMMARY, done: { at: 1_795_000_000, assets: 3 } } })
		expect(summaries).toHaveLength(1)
	})

	// spec: IMMICH-005.50
	it('counts an album asked again before the ones still waiting', async () => {
		const { api, pages, summaries } = fakeApi()
		const albums = useImmichAlbums(api)
		albums.show('andy-phone')
		pages[0]!.answer.resolve({ albums: [album(1), album(2), album(3)], nextCursor: null })
		await flushPromises()

		albums.recount(album(3).albumId)
		summaries[0]!.answer.resolve(SUMMARY)
		await flushPromises()

		expect(summaries.map((each) => each.albumId)).toEqual([album(1).albumId, album(3).albumId])
	})

	// spec: IMMICH-005.50
	it('asks an album counted before its page arrives only once', async () => {
		const { api, pages, summaries } = fakeApi()
		const albums = useImmichAlbums(api)
		albums.show('andy-phone')
		albums.recount(album(1).albumId)

		pages[0]!.answer.resolve({ albums: [album(1)], nextCursor: null })
		await flushPromises()
		summaries[0]!.answer.resolve(SUMMARY)
		await flushPromises()

		expect(summaries).toHaveLength(1)
		expect(albums.recounting.value.size).toBe(0)
	})

	// spec: IMMICH-005.12, IMMICH-005.14
	it('keeps a change made while the album recounts over the older answer', async () => {
		const { api, pages, summaries } = fakeApi()
		const albums = useImmichAlbums(api, { eager: false })
		albums.show('andy-phone')
		pages[0]!.answer.resolve({ albums: [album(1)], nextCursor: null })
		await flushPromises()
		albums.request(album(1).albumId)
		summaries[0]!.answer.resolve(SUMMARY)
		await flushPromises()

		albums.recount(album(1).albumId)
		albums.patch(album(1).albumId, { done: { at: 1_795_000_000, assets: 3 } })
		summaries[1]!.answer.resolve({ ...SUMMARY, assetCount: 4, done: null })
		await flushPromises()

		expect(albums.summaries.value).toEqual({ [album(1).albumId]: { ...SUMMARY, assetCount: 4, done: { at: 1_795_000_000, assets: 3 } } })
	})
})

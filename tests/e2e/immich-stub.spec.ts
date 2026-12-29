// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { nameUploads, putInAlbum, resetStub, setStubError, stubState } from './immich-stub.ts'
import { STUB_URL } from './server.ts'

const KEY = 'e2e-key-family'
const FIRST = '00000000-0000-4000-8000-000000000000'
const UPLOADS = { libraryId: { eq: null }, visibility: { eq: 'timeline' }, trashedAt: { eq: null }, type: { in: ['IMAGE', 'VIDEO'] } }

interface Answer { status: number, body: unknown, retryAfter: string | null }

/** Calls the stub Immich as honeycomb does. */
async function immich(method: string, path: string, body?: unknown): Promise<Answer> {
	const response = await fetch(`${STUB_URL}/api${path}`, {
		method,
		headers: { 'x-api-key': KEY, 'content-type': 'application/json' },
		body: body === undefined ? null : JSON.stringify(body),
	})
	const text = await response.text()
	return { status: response.status, body: text === '' ? null : JSON.parse(text), retryAfter: response.headers.get('retry-after') }
}

/** The total the stub counts for the uploads filter. */
async function total(): Promise<number> {
	return ((await immich('POST', '/search/statistics', { filter: UPLOADS })).body as { total: number }).total
}

/** The ids of the first uploads the stub lists, newest first. */
async function listed(size = 3): Promise<string[]> {
	const items = ((await immich('POST', '/search/metadata', { filter: UPLOADS, size })).body as { assets: { items: { id: string }[] } }).assets.items
	return items.map((item) => item.id)
}

/** The asset as the write check reads it back by id. */
async function held(): Promise<{ isTrashed: boolean, isFavorite: boolean, visibility: string }> {
	const body = (await immich('POST', '/search/metadata', { filter: { or: [{ id: { eq: FIRST } }] }, size: 1 })).body as { assets: { items: { isTrashed: boolean, isFavorite: boolean, visibility: string }[] } }
	return body.assets.items[0]!
}

test.describe('The stub Immich', () => {
	test.beforeEach(resetStub)
	test.afterEach(resetStub)

	test('drops a trashed upload from the listing and the count, and takes it back on restore', async () => {
		expect(await total()).toBe(3660)
		expect((await immich('DELETE', '/assets', { ids: [FIRST], force: false })).status).toBe(204)
		expect(await total()).toBe(3659)
		expect(await listed(1)).toEqual(['00000000-0000-4000-8000-000000000001'])
		expect((await held()).isTrashed).toBe(true)
		expect((await immich('POST', '/trash/restore/assets', { ids: [FIRST] })).body).toEqual({ count: 1 })
		expect(await total()).toBe(3660)
		expect(await listed(1)).toEqual([FIRST])
		expect((await held()).isTrashed).toBe(false)
	})

	test('refuses an asset the library lacks', async () => {
		expect((await immich('DELETE', '/assets', { ids: ['00000000-0000-4000-8000-000000009999'] })).status).toBe(400)
		expect(await total()).toBe(3660)
	})

	test('moves an archived upload out of the timeline and keeps a favourite', async () => {
		await immich('PUT', `/assets/${FIRST}`, { visibility: 'archive', isFavorite: true })
		expect(await total()).toBe(3659)
		expect(await held()).toMatchObject({ visibility: 'archive', isFavorite: true, isTrashed: false })
		await immich('PUT', `/assets/${FIRST}`, { visibility: 'timeline', isFavorite: false })
		expect(await total()).toBe(3660)
		expect(await held()).toMatchObject({ visibility: 'timeline', isFavorite: false })
	})

	test('names the album of an upload only once it is put in one', async () => {
		expect((await immich('GET', `/albums?assetId=${FIRST}`)).body).toEqual([])
		await putInAlbum([0])
		expect(((await immich('GET', `/albums?assetId=${FIRST}`)).body as unknown[]).length).toBe(2)
	})

	test('counts by the kinds Immich tells, and names the asked uploads as screenshots and messenger images', async () => {
		await nameUploads([0], [4])
		const count = async (...or: object[]) => ((await immich('POST', '/search/statistics', { filter: { ...UPLOADS, or } })).body as { total: number }).total
		const photo = { type: { eq: 'IMAGE' }, isMotion: { eq: false } }
		expect([await count(photo), await count({ type: { eq: 'IMAGE' }, isMotion: { eq: true } }), await count({ type: { eq: 'VIDEO' } }), await count(photo, { type: { eq: 'VIDEO' } })]).toEqual([3658, 1, 1, 3659])
		const items = ((await immich('POST', '/search/metadata', { filter: UPLOADS, size: 5, withExif: true })).body as { assets: { items: { originalFileName: string, exifInfo: { model: string | null } }[] } }).assets.items
		expect([items[0]!.originalFileName, items[4]!.originalFileName, items[0]!.exifInfo.model]).toEqual(['Screenshot_E2E_0001.png', 'IMG-20261119-WA0005.jpg', null])
	})

	test('answers 429 with Retry-After and 5xx while the mode is on, then normally', async () => {
		await setStubError('429')
		const limited = await immich('POST', '/search/statistics', { filter: UPLOADS })
		expect(limited.status).toBe(429)
		expect(limited.retryAfter).toBe('1')
		await setStubError('5xx')
		expect((await immich('POST', '/search/statistics', { filter: UPLOADS })).status).toBe(500)
		expect((await stubState()).error).toBe('5xx')
		await setStubError(null)
		expect(await total()).toBe(3660)
	})

	test('refuses an error mode it does not know and keeps answering normally', async () => {
		const response = await fetch(`${STUB_URL}/__stub/state`, { method: 'POST', body: JSON.stringify({ error: 'slow' }) })
		expect(response.status).toBe(400)
		expect(await response.json()).toEqual({ message: 'Unknown error mode' })
		expect(await stubState()).toEqual({})
		expect(await total()).toBe(3660)
	})

	test('forgets its writes on reset', async () => {
		await immich('DELETE', '/assets', { ids: [FIRST], force: false })
		await resetStub()
		expect(await stubState()).toEqual({})
		expect(await total()).toBe(3660)
	})
})

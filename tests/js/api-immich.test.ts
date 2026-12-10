// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, immichAlbumDone, immichAlbums, immichAlbumsDoneTally, immichAlbumSummary, immichAssets, immichCounts, immichFailureState, immichImageUrl, immichLibrarySummary, immichReopenAlbum, immichStatus, immichWrite, immichWriteCandidates, immichWriteCheck, isUnknownAlbum, listImmichConnections, saveImmichDecisions, saveImmichPosition } from '../../src/api/index.ts'
import { immichEntry } from './logic/immich-fixtures.ts'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string, params: Record<string, string> = {}) => `/index.php${url.replace(/\{(\w+)\}/g, (_match, key: string) => params[key]!)}` }))

const PHONE = { id: 'andy-phone', label: 'Andy · Phone', url: 'https://immich.example', picksAsFavorites: false }
const failure = (status: number, error: string) => Object.assign(new Error(`status ${status}`), { response: { status, data: { error } } })

describe('listImmichConnections', () => {
	// spec: IMMICH-001.2
	it('answers the user\'s connections', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { connections: [PHONE] } })

		await expect(listImmichConnections()).resolves.toEqual({ kind: 'connections', connections: [PHONE] })
		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/immich/connections')
	})

	// spec: IMMICH-001.1
	it('answers no connections when it is not configured', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { connections: [] } })

		await expect(listImmichConnections()).resolves.toEqual({ kind: 'connections', connections: [] })
	})

	// spec: IMMICH-001.3, IMMICH-001.4
	it('answers a broken file', async () => {
		vi.mocked(axios.get).mockRejectedValue(failure(503, 'connections-file'))

		await expect(listImmichConnections()).resolves.toEqual({ kind: 'broken' })
	})

	it('throws any other failure and an answer of the wrong shape', async () => {
		vi.mocked(axios.get).mockRejectedValue(failure(500, 'boom'))
		await expect(listImmichConnections()).rejects.toThrow('status 500')

		vi.mocked(axios.get).mockRejectedValue(new Error('offline'))
		await expect(listImmichConnections()).rejects.toThrow('offline')

		vi.mocked(axios.get).mockResolvedValue({ data: { connections: {} } })
		await expect(listImmichConnections()).rejects.toThrow(ApiResponseError)
	})
})

describe('immichStatus', () => {
	// spec: IMMICH-001.10
	it('answers the connection\'s status', async () => {
		const status = { state: 'ok', account: null, version: '2.3.1', total: 3660 }
		vi.mocked(axios.get).mockResolvedValue({ data: status })

		await expect(immichStatus('andy-phone')).resolves.toEqual(status)
		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/immich/andy-phone/status')
	})

	it('refuses an answer without a known state', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { state: 'odd' } })
		await expect(immichStatus('andy-phone')).rejects.toThrow(ApiResponseError)

		vi.mocked(axios.get).mockResolvedValue({ data: null })
		await expect(immichStatus('andy-phone')).rejects.toThrow(ApiResponseError)
	})
})

const FILTERS = { takenAfter: null, takenBefore: null, devices: [], kinds: [], flags: [], rating: null, colourLabels: [] }
const BASE = '/index.php/apps/honeycomb/api/v1/immich/andy-phone'

describe('immichAssets', () => {
	// spec: IMMICH-002.6
	it('asks one page at the cursor and answers its entries and cursors', async () => {
		const page = { entries: [immichEntry('a1')], nextCursor: 'c2', previousCursor: null }
		vi.mocked(axios.post).mockResolvedValue({ data: page })

		await expect(immichAssets('andy-phone', { filters: FILTERS, cursor: 'c1', size: 100 })).resolves.toEqual(page)
		expect(axios.post).toHaveBeenCalledWith(`${BASE}/assets`, { filters: FILTERS, cursor: 'c1', size: 100 })
	})

	it('refuses a page without an entries array', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { entries: null } })
		await expect(immichAssets('andy-phone', { filters: FILTERS, cursor: null, size: 100 })).rejects.toThrow(ApiResponseError)
	})
})

describe('immichCounts', () => {
	// spec: IMMICH-002.13
	it('asks the counts of the filters and the periods', async () => {
		const counts = { total: 3, undecided: 3, decided: 0, matching: 3, flags: { picked: 0, rejected: 0, unflagged: 3 }, ratings: {}, colourLabels: {}, devices: [], kinds: { photo: 3, live: 0, video: 0 }, periods: [3] }
		const periods = [{ takenAfter: 1, takenBefore: 2 }]
		vi.mocked(axios.post).mockResolvedValue({ data: counts })

		await expect(immichCounts('andy-phone', { filters: FILTERS, periods })).resolves.toEqual(counts)
		expect(axios.post).toHaveBeenCalledWith(`${BASE}/counts`, { filters: FILTERS, periods })
	})

	it('refuses counts without a total', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: {} })
		await expect(immichCounts('andy-phone', { filters: FILTERS, periods: [] })).rejects.toThrow(ApiResponseError)
	})
})

describe('immichLibrarySummary', () => {
	// spec: IMMICH-005.6
	it('counts the whole library from the counts without filters', async () => {
		const counts = { total: 30, undecided: 20, decided: 10, matching: 30, flags: { picked: 6, rejected: 4, unflagged: 20 }, ratings: {}, colourLabels: {}, devices: [], kinds: { photo: 30, live: 0, video: 0 }, periods: [] }
		vi.mocked(axios.post).mockResolvedValue({ data: counts })

		await expect(immichLibrarySummary('andy-phone')).resolves.toEqual({ assetCount: 30, picked: 6, rejected: 4, undecided: 20 })
		expect(axios.post).toHaveBeenCalledWith(`${BASE}/counts`, { filters: { takenAfter: null, takenBefore: null, devices: [], kinds: [], flags: [], rating: null, colourLabels: [] }, periods: [] })
	})
})

describe('saveImmichDecisions', () => {
	// spec: IMMICH-003.4
	it('saves the rows and answers the saved asset ids', async () => {
		const row = { assetId: 'a1', rating: 2, colourLabel: null, flag: 'picked', keepRaw: false, takenAt: 1, cameraModel: null, kind: 'photo', assetUpdatedAt: 'u' } as const
		vi.mocked(axios.put).mockResolvedValue({ data: { saved: ['a1'] } })

		await expect(saveImmichDecisions('andy-phone', [row])).resolves.toEqual(['a1'])
		expect(axios.put).toHaveBeenCalledWith(`${BASE}/decisions`, { decisions: [row] })
	})

	it('refuses an answer without the saved ids', async () => {
		vi.mocked(axios.put).mockResolvedValue({ data: {} })
		await expect(saveImmichDecisions('andy-phone', [])).rejects.toThrow(ApiResponseError)
	})
})

describe('immichWriteCandidates', () => {
	const candidate = (assetId: string) => ({ assetId, decision: { rating: 2, colourLabel: null, flag: 'rejected', keepRaw: false }, written: { flag: 'rejected', rating: 1, immichRating: null }, decidedUpdatedAt: 'u' })

	// spec: IMMICH-004.22
	it('loads every page of the candidates, handing each page\'s cursor back', async () => {
		vi.mocked(axios.get).mockReset()
			.mockResolvedValueOnce({ data: { candidates: [candidate('a1'), candidate('a2')], nextCursor: 'a2' } })
			.mockResolvedValueOnce({ data: { candidates: [candidate('a3')], nextCursor: null } })

		await expect(immichWriteCandidates('andy-phone')).resolves.toEqual([candidate('a1'), candidate('a2'), candidate('a3')])
		expect(vi.mocked(axios.get).mock.calls).toEqual([
			[`${BASE}/write/candidates`, { params: { cursor: '' } }],
			[`${BASE}/write/candidates`, { params: { cursor: 'a2' } }],
		])
	})

	it('answers no candidates for a connection without decisions', async () => {
		vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data: { candidates: [], nextCursor: null } })

		await expect(immichWriteCandidates('andy-phone')).resolves.toEqual([])
	})

	it('refuses a page without candidates or a cursor', async () => {
		for (const data of [{ nextCursor: null }, { candidates: [], nextCursor: 3 }, { candidates: {}, nextCursor: null }]) {
			vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data })
			await expect(immichWriteCandidates('andy-phone')).rejects.toThrow(ApiResponseError)
		}
	})
})

describe('immichWriteCheck', () => {
	const asset = { assetId: 'a1', updatedAt: 'u', rating: null, favorite: false, trashed: false, archived: false, sharedAlbum: null, stackSize: null }

	// spec: IMMICH-004.23, IMMICH-004.30
	it('posts the block\'s asset ids and answers Immich\'s state of each and whether the key may trash', async () => {
		vi.mocked(axios.post).mockReset().mockResolvedValueOnce({ data: { assets: [asset], canDelete: false } })

		await expect(immichWriteCheck('andy-phone', ['a1', 'a2'])).resolves.toEqual({ assets: [asset], canDelete: false })
		expect(axios.post).toHaveBeenCalledWith(`${BASE}/write/check`, { assetIds: ['a1', 'a2'] })
	})

	it('refuses an answer without an assets array', async () => {
		vi.mocked(axios.post).mockReset().mockResolvedValueOnce({ data: { assets: {}, canDelete: true } })

		await expect(immichWriteCheck('andy-phone', ['a1'])).rejects.toThrow(ApiResponseError)
	})

	it('refuses an answer without canDelete', async () => {
		vi.mocked(axios.post).mockReset().mockResolvedValueOnce({ data: { assets: [asset] } })

		await expect(immichWriteCheck('andy-phone', ['a1'])).rejects.toThrow(ApiResponseError)
	})
})

describe('immichWrite', () => {
	// spec: IMMICH-004.24
	it('posts the block\'s changes and answers each asset\'s result', async () => {
		const results = [{ assetId: 'a1', state: 'written' }, { assetId: 'a2', state: 'failed', error: 'refused' }]
		vi.mocked(axios.post).mockReset().mockResolvedValueOnce({ data: { results } })

		await expect(immichWrite('andy-phone', [{ assetId: 'a1', trash: true, immichRating: null }, { assetId: 'a2', rating: 3, immichRating: 3 }])).resolves.toEqual(results)
		expect(axios.post).toHaveBeenCalledWith(`${BASE}/write`, { assets: [{ assetId: 'a1', trash: true, immichRating: null }, { assetId: 'a2', rating: 3, immichRating: 3 }] })
	})

	it('refuses an answer without a results array', async () => {
		vi.mocked(axios.post).mockReset().mockResolvedValueOnce({ data: {} })

		await expect(immichWrite('andy-phone', [{ assetId: 'a1', immichRating: null }])).rejects.toThrow(ApiResponseError)
	})
})

describe('immichImageUrl', () => {
	// spec: IMMICH-002.42
	it('names the asset\'s image at the size and its version in the characters the server accepts', () => {
		expect(immichImageUrl('andy-phone', 'a1', 'thumbnail', '2026-11-20T12:00:00.000Z')).toBe(`${BASE}/assets/a1/image?size=thumbnail&v=2026-11-20T12-00-00-000Z`)
	})

	// spec: IMMICH-002.42
	it('keeps a version that is already safe and tells two timestamps apart', () => {
		expect(immichImageUrl('andy-phone', 'a1', 'preview', 'aB3_-9')).toBe(`${BASE}/assets/a1/image?size=preview&v=aB3_-9`)
		expect(immichImageUrl('andy-phone', 'a1', 'preview', '2026-11-20T12:00:00.001Z')).not.toBe(immichImageUrl('andy-phone', 'a1', 'preview', '2026-11-20T12:00:00.002Z'))
	})

	// spec: IMMICH-002.42
	it('leaves out v for an asset without a version', () => {
		expect(immichImageUrl('andy-phone', 'a1', 'thumbnail', '')).toBe(`${BASE}/assets/a1/image?size=thumbnail`)
	})

	// spec: IMMICH-002.42
	it('cuts a version the server would refuse as too long', () => {
		const url = immichImageUrl('andy-phone', 'a1', 'thumbnail', 'v'.repeat(300))

		expect(url).toBe(`${BASE}/assets/a1/image?size=thumbnail&v=${'v'.repeat(128)}`)
	})
})

describe('saveImmichPosition', () => {
	// spec: IMMICH-003.14
	it('puts the connection\'s position under its id', async () => {
		vi.mocked(axios.put).mockResolvedValue({ data: {} })

		await saveImmichPosition({ connectionId: 'andy-phone', assetId: 'a6', takenAt: 60, decided: 2, total: 9 })

		expect(axios.put).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/positions', { immich: 'andy-phone', assetId: 'a6', takenAt: 60, decided: 2, total: 9 })
	})
})

describe('immichFailureState', () => {
	// spec: IMMICH-002.19
	it('answers the connection state a failed request names, null for any other failure', () => {
		expect(immichFailureState(failure(502, 'unreachable'))).toBe('unreachable')
		expect(immichFailureState(failure(502, 'refused'))).toBe('refused')
		expect(immichFailureState(failure(502, 'key'))).toBe('key')
		expect(immichFailureState(failure(502, 'version'))).toBe('version')
		expect(immichFailureState(failure(400, 'request'))).toBeNull()
		expect(immichFailureState(failure(502, 'ok'))).toBeNull()
		expect(immichFailureState(new Error('offline'))).toBeNull()
	})
})

describe('immichAlbums', () => {
	const ICELAND = { albumId: 'a1b2c3d4-0000-4000-8000-000000000001', name: 'Iceland', shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null }

	// spec: IMMICH-005.1
	it('answers one page of the albums at the cursor', async () => {
		vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data: { albums: [ICELAND], nextCursor: 'n1' } })

		await expect(immichAlbums('andy-phone', 'c1')).resolves.toEqual({ albums: [ICELAND], nextCursor: 'n1' })
		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/immich/andy-phone/albums', { params: { cursor: 'c1' } })
	})

	it('refuses a page without albums or a cursor, or an album with a cover that is no id', async () => {
		for (const data of [{ nextCursor: null }, { albums: [], nextCursor: 3 }, { albums: {}, nextCursor: null }, { albums: [{ ...ICELAND, coverAssetId: 7 }], nextCursor: null }]) {
			vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data })
			await expect(immichAlbums('andy-phone', null)).rejects.toThrow(ApiResponseError)
		}
	})
})

describe('immichAlbumSummary', () => {
	const ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001'

	// spec: IMMICH-005.8
	it('answers the album\'s summary', async () => {
		const summary = { assetCount: 3, picked: 1, rejected: 1, undecided: 1, newestAt: 1_794_996_400 }
		vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data: summary })

		await expect(immichAlbumSummary('andy-phone', ICELAND)).resolves.toEqual({ ...summary, done: null })
		expect(axios.get).toHaveBeenCalledWith(`/index.php/apps/honeycomb/api/v1/immich/andy-phone/albums/${ICELAND}/summary`)
	})

	// spec: IMMICH-005.15
	it('carries the done status when the album is marked', async () => {
		const summary = { assetCount: 43, picked: 1, rejected: 1, undecided: 41, newestAt: 1_794_996_400, done: { at: 1_795_000_000, assets: 40 } }
		vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data: summary })

		await expect(immichAlbumSummary('andy-phone', ICELAND)).resolves.toEqual(summary)
	})

	it('refuses a summary without its counts', async () => {
		for (const data of [{}, { assetCount: '3', undecided: 1 }, { assetCount: 3 }]) {
			vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data })
			await expect(immichAlbumSummary('andy-phone', ICELAND)).rejects.toThrow(ApiResponseError)
		}
	})
})

describe('the album done routes', () => {
	const ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001'
	const ROUTE = `/index.php/apps/honeycomb/api/v1/immich/andy-phone/albums/${ICELAND}/done`

	// spec: IMMICH-005.12, IMMICH-005.41
	it('marks an album done with the photos the user saw', async () => {
		vi.mocked(axios.put).mockReset().mockResolvedValueOnce({ data: { at: 1_795_000_000, assets: 40 } })

		await expect(immichAlbumDone('andy-phone', ICELAND, 40)).resolves.toEqual({ at: 1_795_000_000, assets: 40 })
		expect(axios.put).toHaveBeenCalledWith(ROUTE, { assets: 40 })
	})

	it('refuses a done answer without its time and count', async () => {
		vi.mocked(axios.put).mockReset().mockResolvedValueOnce({ data: { at: '1' } })

		await expect(immichAlbumDone('andy-phone', ICELAND, 40)).rejects.toThrow(ApiResponseError)
	})

	// spec: IMMICH-005.14
	it('reopens an album', async () => {
		vi.mocked(axios.delete).mockReset().mockResolvedValueOnce({ data: '' })

		await expect(immichReopenAlbum('andy-phone', ICELAND)).resolves.toBeUndefined()
		expect(axios.delete).toHaveBeenCalledWith(ROUTE)
	})

	// spec: IMMICH-005.19
	it('answers how many albums the connection holds and how many are done', async () => {
		vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data: { done: 4, albums: 12 } })

		await expect(immichAlbumsDoneTally('andy-phone')).resolves.toEqual({ done: 4, albums: 12 })
		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/immich/andy-phone/albums/done')
	})

	it('refuses a tally without its numbers', async () => {
		vi.mocked(axios.get).mockReset().mockResolvedValueOnce({ data: { done: 4 } })

		await expect(immichAlbumsDoneTally('andy-phone')).rejects.toThrow(ApiResponseError)
	})
})

describe('isUnknownAlbum', () => {
	// spec: IMMICH-005.42
	it('tells an album Immich no longer holds from any other failure', () => {
		expect(isUnknownAlbum(failure(404, 'unknown-album'))).toBe(true)
		expect(isUnknownAlbum(failure(404, 'unknown-connection'))).toBe(false)
		expect(isUnknownAlbum(new Error('offline'))).toBe(false)
	})
})

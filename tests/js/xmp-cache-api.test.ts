// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { XmpCacheRow } from '../../src/logic/xmp-cache.ts'

import axios from '@nextcloud/axios'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError } from '../../src/api/index.ts'
import { clearCache, lookupXmpCache, saveXmpCache } from '../../src/sidecars/xmp-cache-api.ts'

vi.mock('@nextcloud/axios', () => ({ default: { delete: vi.fn(), post: vi.fn(), put: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

beforeEach(() => {
	vi.clearAllMocks()
})

describe('clearCache', () => {
	// spec: SETTINGS-001.25
	it('deletes the user\'s XMP cache and visual hashes', async () => {
		vi.mocked(axios.delete).mockResolvedValue({ status: 204 })

		await expect(clearCache()).resolves.toBeUndefined()

		expect(axios.delete).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/xmp-cache')
	})

	// spec: SETTINGS-001.25
	it('passes a failure on', async () => {
		vi.mocked(axios.delete).mockRejectedValue(new Error('offline'))

		await expect(clearCache()).rejects.toThrow('offline')
	})
})

const ROW: XmpCacheRow = { fileId: 11, kind: 'sidecar', etag: 'e', reader: 1, state: 'read', reason: null, rating: 4, flag: null, colourLabel: null, keepRaw: null, orientation: null, edit: null, tags: ['Trip'] }

describe('lookupXmpCache', () => {
	// spec: XMP-006.1, XMP-006.7
	it('reads the rows of the files', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { entries: [ROW] } })

		expect(await lookupXmpCache([11, 12])).toEqual([ROW])
		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/xmp-cache/lookup', { fileIds: [11, 12] })
	})

	// spec: XMP-006.7
	it('asks nothing for no files and rejects a response without entries', async () => {
		expect(await lookupXmpCache([])).toEqual([])
		expect(axios.post).not.toHaveBeenCalled()

		vi.mocked(axios.post).mockResolvedValue({ data: { rows: [] } })
		await expect(lookupXmpCache([11])).rejects.toBeInstanceOf(ApiResponseError)
	})
})

describe('saveXmpCache', () => {
	// spec: XMP-006.2, XMP-006.7
	it('stores the rows and sends nothing for none', async () => {
		vi.mocked(axios.put).mockResolvedValue({ data: { saved: [11] } })

		await saveXmpCache([ROW])
		await saveXmpCache([])

		expect(axios.put).toHaveBeenCalledOnce()
		expect(axios.put).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/xmp-cache', { entries: [ROW] })
	})
})

const rows = (count: number, from = 0): XmpCacheRow[] => Array.from({ length: count }, (_, index) => ({ ...ROW, fileId: from + index }))

describe('bounded requests', () => {
	// spec: XMP-006.13
	it.each([[0, []], [2000, [2000]], [2001, [2000, 1]], [5000, [2000, 2000, 1000]]])('looks up %i files in requests of %j ids and joins the rows in order', async (count, sizes) => {
		vi.mocked(axios.post).mockImplementation(async (_url, body) => ({ data: { entries: rows((body as { fileIds: number[] }).fileIds.length, (body as { fileIds: number[] }).fileIds[0]) } }))
		const ids = Array.from({ length: count }, (_, index) => index)

		const found = await lookupXmpCache(ids)

		expect(vi.mocked(axios.post).mock.calls.map(([, body]) => (body as { fileIds: number[] }).fileIds.length)).toEqual(sizes)
		expect(found.map(({ fileId }) => fileId)).toEqual(ids)
	})

	// spec: XMP-006.13
	it.each([[0, []], [2000, [2000]], [2001, [2000, 1]], [5000, [2000, 2000, 1000]]])('stores %i rows in requests of %j rows, in order', async (count, sizes) => {
		vi.mocked(axios.put).mockResolvedValue({ data: {} })
		const all = rows(count)

		await saveXmpCache(all)

		const bodies = vi.mocked(axios.put).mock.calls.map(([, body]) => (body as { entries: XmpCacheRow[] }).entries)
		expect(bodies.map((entries) => entries.length)).toEqual(sizes)
		expect(bodies.flat()).toEqual(all)
	})

	// spec: XMP-006.13
	it('looks up three packs side by side, a next one once one answered, and joins them in the order asked', async () => {
		const answers: (() => void)[] = []
		vi.mocked(axios.post).mockImplementation((_url, body) => new Promise((resolve) => {
			const { fileIds } = body as { fileIds: number[] }
			answers.push(() => resolve({ data: { entries: rows(fileIds.length, fileIds[0]) } }))
		}))
		const ids = Array.from({ length: 8000 }, (_, index) => index)

		const found = lookupXmpCache(ids)
		await flushPromises()
		expect(axios.post).toHaveBeenCalledTimes(3)

		answers[2]!()
		await flushPromises()
		expect(axios.post).toHaveBeenCalledTimes(4)

		answers.forEach((answer) => answer())
		expect((await found).map(({ fileId }) => fileId)).toEqual(ids)
	})

	// spec: XMP-006.13
	it('rejects at the first failing request and sends no later one', async () => {
		vi.mocked(axios.put).mockResolvedValueOnce({ data: {} }).mockRejectedValueOnce(new Error('too large'))

		await expect(saveXmpCache(rows(5000))).rejects.toThrow('too large')
		expect(axios.put).toHaveBeenCalledTimes(2)
	})

	// spec: XMP-006.13
	it('rejects a lookup whose second request fails', async () => {
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { entries: [] } }).mockRejectedValueOnce(new Error('offline'))

		await expect(lookupXmpCache(Array.from({ length: 2001 }, (_, index) => index))).rejects.toThrow('offline')
		expect(axios.post).toHaveBeenCalledTimes(2)
	})
})

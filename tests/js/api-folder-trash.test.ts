// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderAnswer, FolderHttp } from '../../src/api/index.ts'

import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError, folderContentsCount, folderIdAt, restoreFolder, trashFolder } from '../../src/api/index.ts'

const COUNTS = { photos: 412, pairs: 206, sidecars: 206, others: 3, subfolders: 4, bytes: 1024, picked: 18, shares: 2 }

/** A fake of the folder routes answering `body` to a read and `answer` to a post. */
function fakeHttp(body: unknown, answer: FolderAnswer = { status: 200, body: null }) {
	return { get: vi.fn(async () => body), post: vi.fn(async () => answer) } satisfies FolderHttp
}

describe('the Delete folder routes', () => {
	// spec: DELETE-007.2
	it('reads the counts and refuses an answer without them', async () => {
		const http = fakeHttp(COUNTS)
		expect(await folderContentsCount(7, http)).toEqual(COUNTS)
		expect(http.get).toHaveBeenCalledWith('/folders/7/contents-count')

		await expect(folderContentsCount(7, fakeHttp({ ...COUNTS, shares: '2' }))).rejects.toThrow(new ApiResponseError('The folder count came without "shares"; check the server\'s version.'))
		await expect(folderContentsCount(7, fakeHttp(null))).rejects.toBeInstanceOf(ApiResponseError)
	})

	// spec: DELETE-007.4, DELETE-007.5
	it('posts the trash and the restore of the folder and answers their status and body', async () => {
		const trash = fakeHttp(null, { status: 409, body: { error: 'libraryRoot' } })
		expect(await trashFolder(7, trash)).toEqual({ status: 409, body: { error: 'libraryRoot' } })
		expect(trash.post).toHaveBeenCalledWith('/folders/7/trash')

		const restore = fakeHttp(null, { status: 200, body: { result: 'restored' } })
		expect(await restoreFolder(7, restore)).toEqual({ status: 200, body: { result: 'restored' } })
		expect(restore.post).toHaveBeenCalledWith('/folders/7/restore')
	})

	// spec: DELETE-007.5
	it('finds the id of a folder among its parent\'s children', async () => {
		const http = fakeHttp({ folders: [{ fileId: 9, name: '2019', path: '/Photos/2019' }, { name: '2020', path: '/Photos/2020' }] })

		expect(await folderIdAt('/Photos/2019', http)).toBe(9)
		expect(http.get).toHaveBeenLastCalledWith('/folders', { path: '/Photos' })
		expect(await folderIdAt('/Photos/2020', http)).toBeNull()
		expect(await folderIdAt('/Photos/2021', http)).toBeNull()
		expect(await folderIdAt('/Top', fakeHttp(null))).toBeNull()
		await folderIdAt('/Top', http)
		expect(http.get).toHaveBeenLastCalledWith('/folders', { path: '/' })
	})
})

describe('the Delete folder routes through axios', () => {
	const realAdapter = axios.defaults.adapter

	/** Answers every request with `status` and `data` through a fake transport, or fails it without an answer; keeps what was sent. */
	function answer(status: number, data: unknown, offline = false): { method: string | undefined, url: string | undefined, params: unknown }[] {
		const sent: { method: string | undefined, url: string | undefined, params: unknown }[] = []
		axios.defaults.adapter = async (config) => {
			sent.push({ method: config.method, url: config.url, params: config.params as unknown })
			if (offline) {
				throw new Error('offline')
			}
			const response = { data, status, statusText: '', headers: {}, config }
			if (status >= 300) {
				throw Object.assign(new Error('refused'), { response })
			}
			return response
		}
		return sent
	}

	afterEach(() => {
		Object.assign(axios.defaults, { adapter: realAdapter })
	})

	// spec: DELETE-007.2
	it('gets the counts and the parent\'s children from their URLs', async () => {
		const sent = answer(200, COUNTS)
		await expect(folderContentsCount(7)).resolves.toEqual(COUNTS)
		answer(200, { folders: [{ fileId: 9, path: '/Photos/2019' }] })
		await expect(folderIdAt('/Photos/2019')).resolves.toBe(9)
		expect(sent).toEqual([{ method: 'get', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/folders\/7\/contents-count$/), params: undefined }])
	})

	// spec: DELETE-007.4, DELETE-007.6
	it('answers a refusal\'s status and body and throws a request without an answer', async () => {
		const sent = answer(200, { result: 'trashed' })
		await expect(trashFolder(7)).resolves.toEqual({ status: 200, body: { result: 'trashed' } })
		expect(sent).toEqual([{ method: 'post', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/folders\/7\/trash$/), params: undefined }])

		answer(409, { error: 'sharedWithYou' })
		await expect(trashFolder(7)).resolves.toEqual({ status: 409, body: { error: 'sharedWithYou' } })
		answer(0, null, true)
		await expect(restoreFolder(7)).rejects.toThrow('offline')
	})
})

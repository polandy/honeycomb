// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, listRejects, restorePictures, TrashBinOffError } from '../../src/api/index.ts'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const FOLDER = { fileId: 11, path: '/Photos/Trip', done: false, shared: false, writable: true, pictures: [{ members: [{ fileId: 1, name: 'A.JPG', size: 9, etag: 'e1' }], sidecars: [] }] }

describe('listRejects', () => {
	// spec: DELETE-005.4
	it('asks the rejects of a folder of a root and answers them', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { folders: [FOLDER], truncated: true } })

		await expect(listRejects('/Photos', '/Photos/Trip', true)).resolves.toEqual({ folders: [FOLDER], truncated: true })
		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/library/rejects', { params: { root: '/Photos', folder: '/Photos/Trip', subfolders: 1 }, signal: expect.any(AbortSignal) as AbortSignal })
	})

	// spec: DELETE-005.4
	it('refuses an answer without folders or truncated', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { folders: [FOLDER] } })

		await expect(listRejects('/Photos', '/Photos', false)).rejects.toBeInstanceOf(ApiResponseError)
	})
})

describe('restorePictures', () => {
	// spec: DELETE-005.16
	it('sends the pictures and answers the result of every file', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { pictures: [[{ fileId: 1, result: 'restored' }]] } })

		await expect(restorePictures([[1]])).resolves.toEqual([[{ fileId: 1, result: 'restored' }]])
		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/trash/restore', { pictures: [[1]] }, { signal: expect.any(AbortSignal) as AbortSignal })
	})

	// spec: DELETE-005.18
	it('turns an off trash bin into its error and refuses an answer without pictures', async () => {
		vi.mocked(axios.post).mockRejectedValueOnce({ response: { status: 409, data: { error: 'trash-bin-disabled' } } })
		await expect(restorePictures([[1]])).rejects.toBeInstanceOf(TrashBinOffError)

		vi.mocked(axios.post).mockResolvedValueOnce({ data: {} })
		await expect(restorePictures([[1]])).rejects.toBeInstanceOf(ApiResponseError)
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { RejectsHttp } from '../../src/api/index.ts'

import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, listRaws, listRejects, restorePictures, TrashBinOffError } from '../../src/api/index.ts'

/** A fake of the requests whose get and post answer, or throw, what the test says. */
function http(answer: { get?: () => Promise<unknown>, post?: () => Promise<unknown> }) {
	return { get: vi.fn<RejectsHttp['get']>(answer.get ?? (async () => null)), post: vi.fn<RejectsHttp['post']>(answer.post ?? (async () => null)) }
}

const FOLDER = { fileId: 11, path: '/Photos/Trip', done: false, shared: false, writable: true, pictures: [{ members: [{ fileId: 1, name: 'A.JPG', size: 9, etag: 'e1' }], sidecars: [], keepRaw: true }] }

describe('listRejects', () => {
	// spec: DELETE-005.4
	it('asks the rejects of a folder of a root and answers them', async () => {
		const fake = http({ get: async () => ({ folders: [FOLDER], truncated: true }) })

		await expect(listRejects('/Photos', '/Photos/Trip', true, fake)).resolves.toEqual({ folders: [FOLDER], truncated: true })
		expect(fake.get).toHaveBeenCalledWith('/library/rejects', { root: '/Photos', folder: '/Photos/Trip', subfolders: 1 }, expect.any(AbortSignal))
	})

	// spec: DELETE-005.4
	it('refuses an answer without truncated, with a malformed picture or without its Keep RAW', async () => {
		await expect(listRejects('/Photos', '/Photos', false, http({ get: async () => ({ folders: [FOLDER] }) }))).rejects.toBeInstanceOf(ApiResponseError)
		const malformed = { ...FOLDER, pictures: [{ members: [{ fileId: 1, name: 'A.JPG' }], sidecars: [], keepRaw: false }] }
		await expect(listRejects('/Photos', '/Photos', false, http({ get: async () => ({ folders: [malformed], truncated: false }) }))).rejects.toBeInstanceOf(ApiResponseError)
		const unmarked = { ...FOLDER, pictures: [{ members: FOLDER.pictures[0]!.members, sidecars: [] }] }
		await expect(listRejects('/Photos', '/Photos', false, http({ get: async () => ({ folders: [unmarked], truncated: false }) }))).rejects.toBeInstanceOf(ApiResponseError)
	})
})

const RAW_FOLDER = { fileId: 11, path: '/Photos/Trip', shared: false, writable: true, pictures: [{ raw: { fileId: 1, name: 'A.CR3', size: 9, etag: 'e1' }, rendered: { fileId: 2, name: 'A.JPG', size: 3, etag: 'e2' }, sidecars: [], keepRaw: false, flag: 'picked' }] }

describe('listRaws', () => {
	// spec: DELETE-006.4
	it('asks the RAWs to decide of a folder of a root and answers them', async () => {
		const fake = http({ get: async () => ({ folders: [RAW_FOLDER], truncated: false }) })

		await expect(listRaws('/Photos', '', true, fake)).resolves.toEqual({ folders: [RAW_FOLDER], truncated: false })
		expect(fake.get).toHaveBeenCalledWith('/library/raws', { root: '/Photos', folder: '', subfolders: 1 }, expect.any(AbortSignal))
	})

	// spec: DELETE-006.4
	it('refuses an answer without truncated, with an unknown flag or without the JPEG', async () => {
		const picture = RAW_FOLDER.pictures[0]!
		for (const data of [{ folders: [RAW_FOLDER] }, { folders: [{ ...RAW_FOLDER, pictures: [{ ...picture, flag: 'maybe' }] }], truncated: false }, { folders: [{ ...RAW_FOLDER, pictures: [{ ...picture, rendered: null }] }], truncated: false }]) {
			await expect(listRaws('/Photos', '', false, http({ get: async () => data }))).rejects.toBeInstanceOf(ApiResponseError)
		}
	})
})

describe('restorePictures', () => {
	// spec: DELETE-005.16
	it('sends the pictures and answers the result of every file', async () => {
		const fake = http({ post: async () => ({ pictures: [[{ fileId: 1, result: 'restored' }]] }) })

		await expect(restorePictures([[1]], fake)).resolves.toEqual([[{ fileId: 1, result: 'restored' }]])
		expect(fake.post).toHaveBeenCalledWith('/trash/restore', { pictures: [[1]] }, expect.any(AbortSignal))
	})

	// spec: DELETE-005.18
	it('turns an off trash bin into its error and refuses an answer without pictures', async () => {
		const off = http({ post: async () => Promise.reject({ response: { status: 409, data: { error: 'trash-bin-disabled' } } }) })
		await expect(restorePictures([[1]], off)).rejects.toBeInstanceOf(TrashBinOffError)

		const failure = new Error('offline')
		await expect(restorePictures([[1]], http({ post: async () => Promise.reject(failure) }))).rejects.toBe(failure)
		await expect(restorePictures([[1]], http({ post: async () => ({}) }))).rejects.toBeInstanceOf(ApiResponseError)
		await expect(restorePictures([[1]], http({ post: async () => ({ pictures: [[{ fileId: 1 }]] }) }))).rejects.toBeInstanceOf(ApiResponseError)
	})
})

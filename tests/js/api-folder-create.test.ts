// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, createFolder, FolderCreateError } from '../../src/api/index.ts'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const refused = (status: number, data: unknown) => ({ response: { status, data } })

describe('createFolder', () => {
	// spec: MOVE-005.17
	it('posts the parent and the name and returns the new folder', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { folder: { name: 'Wedding', path: '/Photos/Wedding' } } })

		expect(await createFolder('/Photos', 'Wedding')).toEqual({ name: 'Wedding', path: '/Photos/Wedding' })
		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/folders', { parent: '/Photos', name: 'Wedding' })
	})

	// spec: MOVE-005.16
	it.each([
		['folder-exists', 409, 'exists'],
		['folder-not-writable', 403, 'not-writable'],
		['folder-not-readable', 403, 'not-writable'],
		['folder-not-found', 404, 'gone'],
		['request', 400, 'invalid'],
	])('names the refusal %s as %s', async (code, status, reason) => {
		vi.mocked(axios.post).mockRejectedValue(refused(status, { error: code }))

		await expect(createFolder('/Photos', 'Wedding')).rejects.toEqual(new FolderCreateError(reason as FolderCreateError['reason']))
	})

	it('passes any other failure on unchanged', async () => {
		const failure = refused(500, {})
		vi.mocked(axios.post).mockRejectedValue(failure)

		await expect(createFolder('/Photos', 'Wedding')).rejects.toBe(failure)
	})

	it('refuses an answer without a folder', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: {} })

		await expect(createFolder('/Photos', 'Wedding')).rejects.toBeInstanceOf(ApiResponseError)
	})

	it('refuses an answer that is not an object', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: 'oops' })

		await expect(createFolder('/Photos', 'Wedding')).rejects.toBeInstanceOf(ApiResponseError)
	})
})

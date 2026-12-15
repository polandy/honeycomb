// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DownloadHttp } from '../../src/api/index.ts'

import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, checkDownload, downloadState, NothingToDownloadError, startDownload } from '../../src/api/index.ts'

/** A fake of the check's request that answers, or throws, what the test says. */
function http(post: () => Promise<unknown>, get: () => Promise<unknown> = async () => Promise.reject(new Error('no get'))) {
	return { post: vi.fn<DownloadHttp['post']>(post), get: vi.fn<DownloadHttp['get']>(get) }
}

describe('checkDownload', () => {
	// spec: DOWNLOAD-001.5
	// spec: DOWNLOAD-001.18
	it('sends the pictures and answers the counts and the ticket', async () => {
		const fake = http(async () => ({ pictures: 2, files: 3, skipped: 1, bytes: 30, ticket: 'Ab12' }))

		await expect(checkDownload([[1, 2], [3, 4]], fake)).resolves.toEqual({ pictures: 2, files: 3, skipped: 1, bytes: 30, ticket: 'Ab12' })
		expect(fake.post).toHaveBeenCalledWith('/download/check', { pictures: [[1, 2], [3, 4]] }, expect.any(AbortSignal))
	})

	// spec: DOWNLOAD-001.6
	it('turns nothing readable into its error and passes any other failure on', async () => {
		await expect(checkDownload([[4]], http(async () => Promise.reject({ response: { status: 404, data: { error: 'image-not-found' } } })))).rejects.toBeInstanceOf(NothingToDownloadError)

		const failure = new Error('offline')
		await expect(checkDownload([[4]], http(async () => Promise.reject(failure)))).rejects.toBe(failure)
	})

	it('refuses an answer without its four counts or its ticket', async () => {
		await expect(checkDownload([[1]], http(async () => ({ pictures: 1, files: 1, skipped: 0, ticket: 'a' })))).rejects.toBeInstanceOf(ApiResponseError)
		await expect(checkDownload([[1]], http(async () => ({ pictures: '1', files: 1, skipped: 0, bytes: 1, ticket: 'a' })))).rejects.toBeInstanceOf(ApiResponseError)
		await expect(checkDownload([[1]], http(async () => ({ pictures: 1, files: 1, skipped: 0, bytes: 1 })))).rejects.toBeInstanceOf(ApiResponseError)
		await expect(checkDownload([[1]], http(async () => ({ pictures: 1, files: 1, skipped: 0, bytes: 1, ticket: '' })))).rejects.toBeInstanceOf(ApiResponseError)
		await expect(checkDownload([[1]], http(async () => null))).rejects.toBeInstanceOf(ApiResponseError)
	})
})

describe('startDownload', () => {
	// spec: DOWNLOAD-001.18
	it('opens the ticket\'s download in the page itself, not in a frame', () => {
		const opened: string[] = []

		startDownload('Ab12', (url) => void opened.push(url))

		expect(opened).toHaveLength(1)
		expect(opened[0]).toMatch(/\/apps\/honeycomb\/api\/v1\/download\/Ab12$/)
		expect(document.querySelectorAll('iframe, form')).toHaveLength(0)
	})
})

describe('downloadState', () => {
	// spec: DOWNLOAD-001.18
	it('reads the ticket\'s state', async () => {
		for (const state of ['waiting', 'started', 'unreadable', 'failed', 'expired'] as const) {
			const fake = http(async () => null, async () => ({ state }))

			await expect(downloadState('Ab12', fake)).resolves.toBe(state)
			expect(fake.get).toHaveBeenCalledWith('/download/Ab12/state', expect.any(AbortSignal))
		}
	})

	it('refuses a state it does not know', async () => {
		await expect(downloadState('Ab12', http(async () => null, async () => ({ state: 'done' })))).rejects.toBeInstanceOf(ApiResponseError)
		await expect(downloadState('Ab12', http(async () => null, async () => null))).rejects.toBeInstanceOf(ApiResponseError)
	})
})

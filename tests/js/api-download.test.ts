// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DownloadHttp } from '../../src/api/index.ts'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError, checkDownload, NothingToDownloadError, startDownload } from '../../src/api/index.ts'

/** A fake of the check's request that answers, or throws, what the test says. */
function http(post: () => Promise<unknown>) {
	return { post: vi.fn<DownloadHttp['post']>(post) }
}

describe('checkDownload', () => {
	// spec: DOWNLOAD-001.5
	it('sends the pictures and answers the counts', async () => {
		const fake = http(async () => ({ pictures: 2, files: 3, skipped: 1, bytes: 30 }))

		await expect(checkDownload([[1, 2], [3, 4]], fake)).resolves.toEqual({ pictures: 2, files: 3, skipped: 1, bytes: 30 })
		expect(fake.post).toHaveBeenCalledWith('/download/check', { pictures: [[1, 2], [3, 4]] }, expect.any(AbortSignal))
	})

	// spec: DOWNLOAD-001.6
	it('turns nothing readable into its error and passes any other failure on', async () => {
		await expect(checkDownload([[4]], http(async () => Promise.reject({ response: { status: 404, data: { error: 'image-not-found' } } })))).rejects.toBeInstanceOf(NothingToDownloadError)

		const failure = new Error('offline')
		await expect(checkDownload([[4]], http(async () => Promise.reject(failure)))).rejects.toBe(failure)
	})

	it('refuses an answer without its four counts', async () => {
		await expect(checkDownload([[1]], http(async () => ({ pictures: 1, files: 1, skipped: 0 })))).rejects.toBeInstanceOf(ApiResponseError)
		await expect(checkDownload([[1]], http(async () => ({ pictures: '1', files: 1, skipped: 0, bytes: 1 })))).rejects.toBeInstanceOf(ApiResponseError)
		await expect(checkDownload([[1]], http(async () => null))).rejects.toBeInstanceOf(ApiResponseError)
	})
})

describe('startDownload', () => {
	afterEach(() => {
		document.body.replaceChildren()
		delete document.head.dataset.requesttoken
	})

	// spec: DOWNLOAD-001.11
	it('posts the pictures with the request token into a hidden frame, and leaves no form behind', () => {
		document.head.dataset.requesttoken = 'token-1'
		const submitted: { action: string, method: string, target: string, fields: Record<string, string>, frame: HTMLIFrameElement | null }[] = []

		startDownload([[1, 2], [3]], (form) => {
			const fields = Object.fromEntries([...form.querySelectorAll('input')].map((input) => [input.name, input.value]))
			submitted.push({ action: form.action, method: form.method, target: form.target, fields, frame: document.querySelector<HTMLIFrameElement>(`iframe[name="${form.target}"]`) })
		})

		expect(submitted).toHaveLength(1)
		expect(submitted[0]!.action).toMatch(/\/apps\/honeycomb\/api\/v1\/download$/)
		expect(submitted[0]!.method).toBe('post')
		expect(submitted[0]!.fields).toEqual({ pictures: '[[1,2],[3]]', requesttoken: 'token-1' })
		expect(submitted[0]!.frame?.hidden).toBe(true)
		expect(document.querySelectorAll('form')).toHaveLength(0)
	})

	it('keeps one frame for every download', () => {
		const submit = vi.fn<(form: HTMLFormElement) => void>()

		startDownload([[1]], submit)
		startDownload([[2]], submit)

		expect(submit).toHaveBeenCalledTimes(2)
		expect(document.querySelectorAll('iframe')).toHaveLength(1)
	})
})

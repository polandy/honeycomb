// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { AxiosError, InternalAxiosRequestConfig } from 'axios'

import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it } from 'vitest'
import { ExportError, storeExport } from '../../../src/api/exports.ts'
import { ApiResponseError } from '../../../src/api/index.ts'

const realAdapter = axios.defaults.adapter
afterEach(() => void Object.assign(axios.defaults, { adapter: realAdapter }))

const COPY = { folder: '/Photos/Copies', name: 'harbour.jpg', bytes: Uint8Array.of(0xFF, 0xD8, 0xFF, 7) }
const STORED = { fileId: 12, etag: 'e1', path: '/Photos/Copies/harbour-2.jpg', name: 'harbour-2.jpg' }

/** Answers each upload by `answer`. */
function server(answer: (config: InternalAxiosRequestConfig) => Promise<unknown>) {
	axios.defaults.adapter = async (config) => ({ data: await answer(config), status: 201, statusText: 'Created', headers: {}, config })
}

/** What axios throws for a refusal, or without an answer when there is no status. */
function refused(status?: number, data?: unknown): Partial<AxiosError> {
	return Object.assign(new Error('refused'), { isAxiosError: true, ...(status === undefined ? {} : { response: { status, data } }) }) as never // cast: the parts of an AxiosError that are read
}

const reasonOf = (sent: Promise<unknown>) => sent.then(() => 'stored', (error: unknown) => (error instanceof ExportError ? error.reason : error))

describe('storeExport', () => {
	// spec: EDIT-008.11
	it('sends the folder, the name and the file, and answers the stored copy', async () => {
		let sent: { url: string | undefined, method: string | undefined, form: FormData } | null = null
		server(async ({ url, method, data }) => {
			sent = { url, method, form: data as FormData }
			return STORED
		})

		await expect(storeExport(COPY)).resolves.toEqual(STORED)
		const { url, method, form } = sent!
		expect([url, method]).toEqual([expect.stringMatching(/\/api\/v1\/exports$/), 'post'])
		expect([form.get('folder'), form.get('name')]).toEqual(['/Photos/Copies', 'harbour.jpg'])
		const file = form.get('file') as File
		expect([file.type, ...new Uint8Array(await file.arrayBuffer())]).toEqual(['image/jpeg', 0xFF, 0xD8, 0xFF, 7])
	})

	// spec: EDIT-008.11
	it('tells the share that is sent, from 0 to 1', async () => {
		const shares: number[] = []
		server(async ({ onUploadProgress }) => {
			for (const [loaded, total] of [[0, 200], [50, 200], [200, 200]] as const) {
				onUploadProgress!({ loaded, total } as never) // cast: the two numbers that are read
			}
			onUploadProgress!({ loaded: 5, total: undefined } as never) // cast: a browser that does not know the size
			return STORED
		})
		await storeExport(COPY, { onProgress: (share) => shares.push(share) })

		expect(shares).toEqual([0, 0.25, 1])
	})

	// spec: EDIT-008.12
	it('rejects with aborted once it is stopped', async () => {
		const stop = new AbortController()
		server(() => new Promise((_, reject) => {
			stop.signal.addEventListener('abort', () => reject(Object.assign(new Error('canceled'), { isAxiosError: true, code: 'ERR_CANCELED' })))
		}))
		const sent = reasonOf(storeExport(COPY, { signal: stop.signal }))
		await Promise.resolve()
		stop.abort()

		expect(await sent).toBe('aborted')
	})

	// spec: EDIT-008.14
	it.each([
		['folder-not-found', 404],
		['folder-not-writable', 403],
		['request', 400],
		['name', 400],
		['not-a-jpeg', 400],
		['pairs-with-raw', 409],
		['too-large', 413],
		['quota', 507],
		['storage', 500],
	])('gives %s its own error', async (code, status) => {
		server(() => Promise.reject(refused(status, { error: code })))

		expect(await reasonOf(storeExport(COPY))).toBe(code)
	})

	// spec: EDIT-008.14
	it.each([
		['a web server that refuses the size without JSON', refused(413, '<html>413</html>'), 'too-large'],
		['a folder that may not be read', refused(403, { error: 'folder-not-readable' }), 'folder-not-writable'],
		['an unknown code', refused(500, { error: 'internal' }), 'storage'],
		['a gateway without JSON', refused(502, 'Bad gateway'), 'storage'],
		['no connection', refused(), 'offline'],
	])('reads %s', async (_what, error, reason) => {
		server(() => Promise.reject(error))

		expect(await reasonOf(storeExport(COPY))).toBe(reason)
	})

	it.each([
		['the connection breaks', refused(), 'unconfirmed'],
		['a gateway loses the server', refused(502, '<html>502</html>'), 'unconfirmed'],
		['a gateway stops waiting', refused(504, '<html>504</html>'), 'unconfirmed'],
		['the server itself refuses', refused(500, { error: 'storage' }), 'storage'],
	])('knows after everything was sent whether the copy may be there: %s', async (_what, error, reason) => {
		server(({ onUploadProgress }) => {
			onUploadProgress!({ loaded: 9, total: 9 } as never) // cast: the two numbers that are read
			return Promise.reject(error)
		})

		expect(await reasonOf(storeExport(COPY))).toBe(reason)
	})

	it.each([['no body', null], ['no file id', { ...STORED, fileId: '12' }], ['no path', { ...STORED, path: undefined }], ['no name', { ...STORED, name: 3 }], ['no etag', { ...STORED, etag: null }]])('refuses an answer with %s', async (_what, data) => {
		server(async () => data)

		await expect(storeExport(COPY)).rejects.toThrow(ApiResponseError)
	})
})

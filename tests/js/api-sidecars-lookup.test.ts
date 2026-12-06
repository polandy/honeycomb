// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError, lookupEmbeddedXmp, lookupSidecars, RequestTimeoutError } from '../../src/api/index.ts'
import { fakeScheduler } from './fake-scheduler.ts'

vi.mock('@nextcloud/axios', () => ({ default: {} }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

/** The server's answer to a lookup body, as the test scripts it. */
const post = vi.fn<(url: string, body: { fileIds: number[] }) => Promise<unknown>>()
const fetchMock = vi.fn(async (url: string, init: RequestInit) => Response.json(await post(url, JSON.parse(init.body as string) as { fileIds: number[] })))

/** The ids of each lookup request, in call order. */
const asked = () => post.mock.calls.map(([, body]) => body.fileIds)

/** The bytes of a text, as a sidecar holds them. */
const bytesOf = (text: string) => new TextEncoder().encode(text)

beforeEach(() => {
	document.head.dataset.requesttoken = 'token-1'
	vi.stubGlobal('fetch', fetchMock)
	post.mockReset()
	fetchMock.mockClear()
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('lookupSidecars', () => {
	// spec: XMP-003.34
	it('decodes the bytes of each read sidecar and keeps the other results', async () => {
		post.mockResolvedValue({ sidecars: [
			{ fileId: 9, result: 'read', content: btoa('<x/>'), etag: 'e', size: 4, mtime: 17 },
			{ fileId: 10, result: 'locked' },
		] })

		const answers = await lookupSidecars([9, 10])

		expect(answers).toEqual([{ result: 'read', bytes: bytesOf('<x/>'), etag: 'e', size: 4, mtime: 17 }, { result: 'locked' }])
		expect(post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/sidecars/lookup', { fileIds: [9, 10] })
		expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: 'POST', keepalive: false, headers: { requesttoken: 'token-1' } })
	})

	it('asks in requests of at most 1,000 ids and asks nothing for none', async () => {
		post.mockImplementation(async (_url, body) => ({ sidecars: body.fileIds.map(() => ({ result: 'notFound' })) }))
		const ids = Array.from({ length: 1001 }, (_, index) => index)

		expect(await lookupSidecars(ids)).toHaveLength(1001)
		expect(asked().map((batch) => batch.length)).toEqual([1000, 1])
		post.mockClear()
		expect(await lookupSidecars([])).toEqual([])
		expect(post).not.toHaveBeenCalled()
	})

	// spec: XMP-002.20
	it('asks again for the deferred ids and loses and doubles none', async () => {
		const fits = 163
		post.mockImplementation(async (_url, body) => ({ sidecars: body.fileIds.map((fileId, index) => (index < fits ? { fileId, result: 'read', content: btoa(String(fileId)), etag: `e${fileId}`, size: 1, mtime: 1 } : { fileId, result: 'deferred' })) }))
		const ids = Array.from({ length: 1000 }, (_, index) => index + 1)

		const answers = await lookupSidecars(ids)

		expect(answers.map((answer) => (answer.result === 'read' ? new TextDecoder().decode(answer.bytes) : answer.result))).toEqual(ids.map(String))
		expect(asked().flat().length).toBe(1000 + 837 + 674 + 511 + 348 + 185 + 22)
		expect(asked()[1]).toEqual(ids.slice(fits))
	})

	// spec: XMP-002.20
	it('answers failed for an id deferred again in a request of its own', async () => {
		post.mockImplementation(async (_url, body) => ({ sidecars: body.fileIds.map((fileId) => (fileId === 2 ? { fileId, result: 'deferred' } : { fileId, result: 'locked' })) }))

		expect(await lookupSidecars([1, 2])).toEqual([{ result: 'locked' }, { result: 'failed' }])
		expect(asked()).toEqual([[1, 2], [2]])
	})

	// spec: XMP-003.32
	it('packs the ids by the listed sizes into requests of at most 8 MiB, an id without a size counting nothing', async () => {
		post.mockImplementation(async (_url, body) => ({ sidecars: body.fileIds.map(() => ({ result: 'notFound' })) }))
		const sizes = new Map([[1, 5 * 1024 * 1024], [2, 4 * 1024 * 1024]])

		expect(await lookupSidecars([1, 2, 3], sizes)).toHaveLength(3)
		expect(asked()).toEqual([[1], [2, 3]])
	})

	it.each([
		['no sidecars array', {}],
		['another number of answers', { sidecars: [] }],
	])('rejects a response with %s', async (_case, data) => {
		post.mockResolvedValue(data)

		await expect(lookupSidecars([1])).rejects.toThrow(ApiResponseError)
	})

	it('rejects a refused request with its status', async () => {
		fetchMock.mockResolvedValueOnce(new Response('no', { status: 500 }))

		await expect(lookupSidecars([1])).rejects.toThrow('500')
	})

	// spec: XMP-003.56
	it('aborts a lookup the server does not answer in time and rejects with a RequestTimeoutError', async () => {
		const { schedule, timers, fire } = fakeScheduler()
		let aborted = false
		fetchMock.mockImplementationOnce(async (_url, init) => new Promise<Response>((_, reject) => {
			init.signal!.addEventListener('abort', () => {
				aborted = true
				reject(new DOMException('aborted', 'AbortError'))
			})
		}))

		const lookup = lookupSidecars([1], new Map(), schedule)
		const settled = expect(lookup).rejects.toThrow(RequestTimeoutError)
		await flushPromises()
		expect(timers.map(({ ms }) => ms)).toEqual([30_000])
		fire()

		await settled
		expect(aborted).toBe(true)
	})
})

describe('lookupEmbeddedXmp', () => {
	// spec: TAGS-002.15
	it('decodes each packet read, keeps the other results and rejects a response of another shape', async () => {
		post.mockResolvedValueOnce({ packets: [{ fileId: 9, result: 'read', content: btoa('<x/>') }, { fileId: 10, result: 'none' }] })
		post.mockResolvedValueOnce({ sidecars: [{ result: 'none' }] })

		expect(await lookupEmbeddedXmp([9, 10])).toEqual([{ result: 'read', bytes: bytesOf('<x/>') }, { result: 'none' }])
		expect(post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/embedded-xmp/lookup', { fileIds: [9, 10] })
		await expect(lookupEmbeddedXmp([1])).rejects.toThrow(ApiResponseError)
	})

	// spec: XMP-003.56
	it('rejects with a RequestTimeoutError when the server does not answer in time', async () => {
		const { schedule, fire } = fakeScheduler()
		fetchMock.mockImplementationOnce(async () => new Promise<Response>(() => {}))

		const lookup = lookupEmbeddedXmp([1], schedule)
		const settled = expect(lookup).rejects.toThrow(RequestTimeoutError)
		await flushPromises()
		fire()

		await settled
	})
})

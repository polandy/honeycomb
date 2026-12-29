// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError, lookupEmbeddedXmp, lookupSidecars, RequestTimeoutError } from '../../src/api/index.ts'
import { logger } from '../../src/shared/logger.ts'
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
	vi.restoreAllMocks()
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

	// spec: XMP-003.32
	it('asks in requests of at most 500 ids and asks nothing for none', async () => {
		post.mockImplementation(async (_url, body) => ({ sidecars: body.fileIds.map(() => ({ result: 'notFound' })) }))
		const ids = Array.from({ length: 501 }, (_, index) => index)

		expect(await lookupSidecars(ids)).toHaveLength(501)
		expect(asked().map((batch) => batch.length)).toEqual([500, 1])
		post.mockClear()
		expect(await lookupSidecars([])).toEqual([])
		expect(post).not.toHaveBeenCalled()
	})

	// spec: XMP-002.20
	it('asks again for the deferred ids and loses and doubles none', async () => {
		const fits = 163
		post.mockImplementation(async (_url, body) => ({ sidecars: body.fileIds.map((fileId, index) => (index < fits ? { fileId, result: 'read', content: btoa(String(fileId)), etag: `e${fileId}`, size: 1, mtime: 1 } : { fileId, result: 'deferred' })) }))
		const ids = Array.from({ length: 500 }, (_, index) => index + 1)

		const answers = await lookupSidecars(ids)

		expect(answers.map((answer) => (answer.result === 'read' ? new TextDecoder().decode(answer.bytes) : answer.result))).toEqual(ids.map(String))
		expect(asked().flat().length).toBe(500 + 337 + 174 + 11)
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

/** Answers every id of a request, but never one that holds an id `slow` names; `fire` ends the requests in wait. */
function slowServer(key: 'sidecars' | 'packets', slow: (fileIds: readonly number[]) => boolean) {
	const { schedule, fire, timers } = fakeScheduler()
	post.mockImplementation((_url, body) => (slow(body.fileIds) ? new Promise(() => undefined) : Promise.resolve({ [key]: body.fileIds.map((fileId) => ({ fileId, result: key === 'packets' ? 'none' : 'notFound' })) })))
	/** Lets every request run into its time-out until the lookup ends, and counts them. */
	const timeOut = async <T>(lookup: Promise<T>) => {
		let ended = false
		const end = lookup.then((answers) => ({ answers }), (error: unknown) => ({ error })).finally(() => (ended = true))
		await flushPromises()
		let timeouts = 0
		while (!ended) {
			expect(timers.some(({ cancelled }) => !cancelled)).toBe(true)
			fire()
			timeouts++
			await flushPromises()
		}
		return { ...await end, timeouts }
	}
	return { schedule, timeOut }
}

const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => from + index)

describe('a lookup the server is too slow for', () => {
	// spec: XMP-003.66
	it('asks a pack that timed out again in quarters and answers every id in its order', async () => {
		const { schedule, timeOut } = slowServer('sidecars', (ids) => ids.length > 125)

		const { answers, timeouts } = await timeOut(lookupSidecars(range(1, 500), new Map(), schedule)) as { answers: unknown[], timeouts: number }

		expect(answers).toEqual(range(1, 500).map(() => ({ result: 'notFound' })))
		expect(timeouts).toBe(1)
		expect(asked().map((batch) => [batch[0], batch.length])).toEqual([[1, 500], [1, 125], [126, 125], [251, 125], [376, 125]])
	})

	// spec: XMP-003.66
	it('gives up only the smallest piece around a file that never answers', async () => {
		const { schedule, timeOut } = slowServer('sidecars', (ids) => ids.includes(1))
		vi.spyOn(logger, 'warn').mockImplementation(() => undefined)

		const { answers, timeouts } = await timeOut(lookupSidecars(range(1, 500), new Map(), schedule)) as { answers: { result: string }[], timeouts: number }

		expect(timeouts).toBe(3)
		expect(answers.map(({ result }) => result)).toEqual([...range(1, 32).map(() => 'unreachable'), ...range(33, 468).map(() => 'notFound')])
	})

	// spec: XMP-003.66
	it('does not cut a pack of 32 files or fewer, so a save waits for one time-out only', async () => {
		const { schedule, timeOut } = slowServer('sidecars', () => true)

		const { error, timeouts } = await timeOut(lookupSidecars(range(1, 32), new Map(), schedule)) as { error: unknown, timeouts: number }

		expect(error).toBeInstanceOf(RequestTimeoutError)
		expect(timeouts).toBe(1)
	})

	// spec: XMP-003.66
	it('cuts a pack a little over 32 files into a piece of 32 and one of the rest', async () => {
		const { schedule, timeOut } = slowServer('sidecars', (ids) => ids.length > 32)

		await timeOut(lookupSidecars(range(1, 40), new Map(), schedule))

		expect(asked().map((batch) => batch.length)).toEqual([40, 32, 8])
	})

	// spec: XMP-003.66
	it('goes on past four time-outs while answers come in between', async () => {
		vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		const hanging = [1, 126, 251, 376]
		const { schedule, timeOut } = slowServer('sidecars', (ids) => ids.some((id) => hanging.includes(id)))

		const { answers, timeouts } = await timeOut(lookupSidecars(range(1, 500), new Map(), schedule)) as { answers: { result: string }[], timeouts: number }

		expect(timeouts).toBe(9)
		expect(answers.filter(({ result }) => result === 'unreachable')).toHaveLength(4 * 32)
	})

	// spec: XMP-003.66
	it('counts only time-outs in a row: another failure between them starts the count again', async () => {
		vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		const { schedule, fire } = fakeScheduler()
		post.mockImplementation((_url, body) => (body.fileIds[0] === 33 ? Promise.reject(new Error('offline')) : body.fileIds[0]! > 125 ? Promise.resolve({ sidecars: body.fileIds.map(() => ({ result: 'notFound' })) }) : new Promise(() => undefined)))
		const lookup = lookupSidecars(range(1, 500), new Map(), schedule)
		for (let timeouts = 0; timeouts < 5; timeouts++) {
			await flushPromises()
			fire()
		}

		expect((await lookup).slice(125).map(({ result }) => result)).toEqual(range(1, 375).map(() => 'notFound'))
	})

	// spec: XMP-003.66
	it('keeps the sidecars read when the round for the deferred ones fails', async () => {
		vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		post.mockResolvedValueOnce({ sidecars: [{ fileId: 1, result: 'notFound' }, { fileId: 2, result: 'deferred' }] })
		post.mockRejectedValueOnce(new Error('offline'))

		expect(await lookupSidecars([1, 2])).toEqual([{ result: 'notFound' }, { result: 'unreachable' }])
	})

	// spec: XMP-003.66
	it('asks no more for the deferred ones once four time-outs came in a row', async () => {
		vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		const { schedule, fire } = fakeScheduler()
		post.mockImplementationOnce((_url, body) => Promise.resolve({ sidecars: body.fileIds.map((id) => ({ result: id === 500 ? 'deferred' : 'notFound' })) }))
		post.mockImplementation(() => new Promise(() => undefined))
		const lookup = lookupSidecars(range(1, 600), new Map(), schedule)
		for (let timeouts = 0; timeouts < 4; timeouts++) {
			await flushPromises()
			fire()
		}
		await flushPromises()

		expect(asked().map((batch) => batch.length)).toEqual([500, 100, 32, 32, 32])
		expect((await lookup).slice(498, 501).map(({ result }) => result)).toEqual(['notFound', 'unreachable', 'unreachable'])
	})

	// spec: XMP-003.66
	it('ends after four time-outs in a row when the server answers nothing, and rejects', async () => {
		const { schedule, timeOut } = slowServer('sidecars', () => true)

		const { error, timeouts } = await timeOut(lookupSidecars(range(1, 1500), new Map(), schedule)) as { error: unknown, timeouts: number }

		expect(error).toBeInstanceOf(RequestTimeoutError)
		expect(timeouts).toBe(4)
		expect(asked()).toHaveLength(4)
	})

	// spec: XMP-003.66
	it('keeps the answers it has when a later pack fails, and says why', async () => {
		const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		post.mockImplementation(async (_url, body) => {
			if (body.fileIds.includes(501)) {
				throw new Error('offline')
			}
			return { sidecars: body.fileIds.map(() => ({ result: 'notFound' })) }
		})

		const answers = await lookupSidecars(range(1, 1001))

		expect(answers.map(({ result }) => result)).toEqual([...range(1, 500).map(() => 'notFound'), ...range(501, 500).map(() => 'unreachable'), 'notFound'])
		expect(warn).toHaveBeenCalledExactlyOnceWith('Could not look up some files; they answer unreachable', { files: 500, error: new Error('offline') })
	})

	// spec: XMP-003.66
	it('asks embedded XMP again in smaller pieces too', async () => {
		const { schedule, timeOut } = slowServer('packets', (ids) => ids.length > 125)

		const { answers } = await timeOut(lookupEmbeddedXmp(range(1, 200), schedule)) as { answers: unknown[] }

		expect(answers).toEqual(range(1, 200).map(() => ({ result: 'none' })))
		expect(asked().map((batch) => batch.length)).toEqual([200, 50, 50, 50, 50])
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

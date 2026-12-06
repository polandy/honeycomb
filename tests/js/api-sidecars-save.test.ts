// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { OnPageHide } from '../../src/shared/page-hide.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError, saveSidecars } from '../../src/api/index.ts'
import { fakeScheduler } from './fake-scheduler.ts'

vi.mock('@nextcloud/axios', () => ({ default: {} }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const bytesOf = (text: string) => new TextEncoder().encode(text)
const fetchMock = vi.fn()

/** The `sidecars` of each fetch call's body, in call order. */
const sent = () => fetchMock.mock.calls.map(([, init]) => (JSON.parse((init as RequestInit).body as string) as { sidecars: Record<string, unknown>[] }).sidecars)

async function answerEach(_url: string, init: RequestInit) {
	const { sidecars } = JSON.parse(init.body as string) as { sidecars: unknown[] }
	return Response.json({ sidecars: sidecars.map(() => ({ result: 'failed' })) })
}

beforeEach(() => {
	document.head.dataset.requesttoken = 'token-1'
	vi.stubGlobal('fetch', fetchMock)
	fetchMock.mockReset()
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('saveSidecars', () => {
	// spec: XMP-003.7
	it('sends existing sidecars with ETag and size and new ones by path, in base64', async () => {
		const large = new Uint8Array(20000).map((_, index) => index % 256)
		fetchMock.mockResolvedValue(Response.json({ sidecars: [{ result: 'saved', fileId: 9, etag: 'n', size: 3, mtime: 5 }, { result: 'changed' }] }))

		const answers = await saveSidecars([{ fileId: 9, etag: 'e', size: 2, bytes: bytesOf('abé') }, { path: '/P/A.JPG.xmp', bytes: large }])

		expect(answers).toEqual([{ result: 'saved', fileId: 9, etag: 'n', size: 3, mtime: 5 }, { result: 'changed' }])
		const [url] = fetchMock.mock.calls[0]!
		const [existing, created] = sent()[0]!
		expect(url).toBe('/index.php/apps/honeycomb/api/v1/sidecars')
		expect(existing).toEqual({ fileId: 9, etag: 'e', size: 2, content: 'YWLDqQ==' })
		expect(created!.path).toBe('/P/A.JPG.xmp')
		expect(Uint8Array.from(atob(created!.content as string), (char) => char.charCodeAt(0))).toEqual(large)
	})

	// spec: XMP-003.53
	it('sends each pack as a keepalive PUT with the request token', async () => {
		fetchMock.mockImplementation(answerEach)
		const items = [20, 10].map((kibibytes, index) => ({ path: `/P/${index}.xmp`, bytes: new Uint8Array(kibibytes * 1024) }))

		await saveSidecars(items)

		expect(fetchMock).toHaveBeenCalledTimes(2)
		for (const [, init] of fetchMock.mock.calls) {
			expect(init).toMatchObject({ method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json', requesttoken: 'token-1' } })
		}
		expect(sent().map((pack) => pack.map(({ path }) => path))).toEqual([['/P/0.xmp'], ['/P/1.xmp']])
	})

	// spec: XMP-003.53
	it('keeps the keepalive bodies of one save within the 64 KiB quota and sends the rest as normal requests', async () => {
		fetchMock.mockImplementation(answerEach)
		const items = [20, 20, 20, 20, 20].map((kibibytes, index) => ({ path: `/P/${index}.xmp`, bytes: new Uint8Array(kibibytes * 1024) }))

		const answers = await saveSidecars(items)

		expect(answers).toHaveLength(5)
		const flags = fetchMock.mock.calls.map(([, init]) => (init as RequestInit).keepalive)
		expect(flags).toEqual([true, true, false, false, false])
		const kept = fetchMock.mock.calls.filter(([, init]) => (init as RequestInit).keepalive).reduce((total, [, init]) => total + new TextEncoder().encode((init as RequestInit).body as string).length, 0)
		expect(kept).toBeLessThanOrEqual(64 * 1024)
	})

	// spec: XMP-003.53
	it('sends one sidecar whose body exceeds the quota as a normal request', async () => {
		fetchMock.mockImplementation(answerEach)

		await saveSidecars([{ path: '/P/big.xmp', bytes: new Uint8Array(60 * 1024) }])

		expect(fetchMock.mock.calls[0]![1]).toMatchObject({ keepalive: false })
	})

	it('wraps a rejected fetch in an ApiResponseError', async () => {
		fetchMock.mockRejectedValue(new TypeError('network'))

		await expect(saveSidecars([{ path: '/P/a.xmp', bytes: new Uint8Array() }])).rejects.toThrow(ApiResponseError)
	})

	it('saves in requests of at most 1,000 sidecars and rejects a short answer', async () => {
		fetchMock.mockImplementation(answerEach)
		const items = Array.from({ length: 1001 }, (_, index) => ({ path: `/P/${index}.xmp`, bytes: new Uint8Array() }))

		expect(await saveSidecars(items)).toHaveLength(1001)
		expect(await saveSidecars([])).toEqual([])
		expect(fetchMock).toHaveBeenCalledTimes(2)
		fetchMock.mockResolvedValue(Response.json({ sidecars: [] }))
		await expect(saveSidecars(items.slice(0, 1))).rejects.toThrow(ApiResponseError)
	})

	it('rejects a refused request with its status', async () => {
		fetchMock.mockResolvedValue(new Response('no', { status: 403 }))

		await expect(saveSidecars([{ path: '/P/a.xmp', bytes: new Uint8Array() }])).rejects.toThrow('403')
	})

	// spec: XMP-002.14
	it('answers failed for each sidecar of a pack the server refused as not XMP', async () => {
		fetchMock.mockResolvedValue(Response.json({ error: 'request', reason: 'not-xmp' }, { status: 400 }))
		const items = [{ path: '/P/a.xmp', bytes: new Uint8Array() }, { fileId: 9, etag: 'e', size: 2, bytes: new Uint8Array() }]

		expect(await saveSidecars(items)).toEqual([{ result: 'failed' }, { result: 'failed' }])
	})

	it('rejects a request refused for another reason', async () => {
		fetchMock.mockResolvedValue(Response.json({ error: 'request', reason: 'bad-value' }, { status: 400 }))

		await expect(saveSidecars([{ path: '/P/a.xmp', bytes: new Uint8Array() }])).rejects.toThrow('400')
	})

	// spec: XMP-003.32
	it('packs the sidecars by their content into requests within the byte limit', async () => {
		fetchMock.mockImplementation(answerEach)
		const items = [5, 4, 3].map((kibibytes, index) => ({ path: `/P/${index}.xmp`, bytes: new Uint8Array(kibibytes * 1024) }))

		expect(await saveSidecars(items, { items: 1000, bytes: 8 * 1024 })).toHaveLength(3)
		expect(sent().map((pack) => pack.map(({ path }) => path))).toEqual([['/P/0.xmp'], ['/P/1.xmp', '/P/2.xmp']])
	})

	it('packs by 24 KiB by default', async () => {
		fetchMock.mockImplementation(answerEach)
		const items = [10, 10, 10].map((kibibytes, index) => ({ path: `/P/${index}.xmp`, bytes: new Uint8Array(kibibytes * 1024) }))

		await saveSidecars(items)

		expect(sent().map((pack) => pack.length)).toEqual([2, 1])
	})
})

/** One sidecar per pack, so each item is a request of its own. */
const ONE_PER_PACK = { items: 1, bytes: 1024 * 1024 }

/** A server scripted per path: each call answers the next of that path's statuses, then `saved`; it counts the requests in flight. */
function scriptedServer(script: Record<string, readonly (number | 'hang')[]> = {}) {
	const calls: { path: string, keepalive: boolean }[] = []
	const gates: (() => void)[] = []
	const state = { inFlight: 0, most: 0, held: false }
	fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
		const { sidecars } = JSON.parse(init.body as string) as { sidecars: { path: string }[] }
		const path = sidecars[0]!.path
		const step = script[path]?.[calls.filter((call) => call.path === path).length]
		calls.push({ path, keepalive: init.keepalive === true })
		state.inFlight += 1
		state.most = Math.max(state.most, state.inFlight)
		try {
			await (state.held ? new Promise<void>((open) => gates.push(open)) : Promise.resolve())
			if (step === 'hang') {
				return await new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
			}
			if (typeof step === 'number') {
				return new Response('limited', { status: step, headers: path.includes('bare') ? {} : { 'Retry-After': path.includes('long') ? '600' : '7' } })
			}
			return Response.json({ sidecars: sidecars.map((_, index) => ({ result: 'saved', fileId: Number(path.replace(/\D/g, '')) + index, etag: 'n', size: 1, mtime: 1 })) })
		} finally {
			state.inFlight -= 1
		}
	})
	return { calls, gates, state }
}

/** Settles the save, firing the scheduler's timers whenever it waits on them. */
async function settle<T>(save: Promise<T>, fire: () => void): Promise<T> {
	let done = false
	void save.then(() => (done = true), () => (done = true))
	for (let round = 0; round < 20 && !done; round++) {
		await flushPromises()
		fire()
	}
	return save
}

/** A page hiding the test runs by hand. */
function fakePageHide() {
	const runs: (() => void)[] = []
	const onHide: OnPageHide = (run) => {
		runs.push(run)
		return () => runs.splice(runs.indexOf(run), 1)
	}
	return { onHide, hide: () => [...runs].forEach((run) => run()), listening: () => runs.length }
}

const itemsAt = (...paths: string[]) => paths.map((path) => ({ path, bytes: new Uint8Array(8) }))

describe('saveSidecars: bounded, timed and limited', () => {
	// spec: XMP-003.56
	it('sends at most two packs at once and starts the next when one answers', async () => {
		const server = scriptedServer()
		server.state.held = true
		const { schedule } = fakeScheduler()

		const save = saveSidecars(itemsAt(...Array.from({ length: 10 }, (_, index) => `/P/${index}.xmp`)), ONE_PER_PACK, { schedule })
		await flushPromises()
		expect(server.calls).toHaveLength(2)
		server.gates.shift()!()
		await flushPromises()
		expect(server.calls).toHaveLength(3)
		server.state.held = false
		server.gates.splice(0).forEach((open) => open())

		expect(await save).toHaveLength(10)
		expect(server.state.most).toBe(2)
		expect(server.state.inFlight).toBe(0)
	})

	// spec: XMP-003.56
	it('pauses a limited pack for its Retry-After seconds and sends it again, the answers in the order of the items', async () => {
		const server = scriptedServer({ '/P/2.xmp': [429, 429] })
		const { schedule, timers, fire } = fakeScheduler()
		const paths = Array.from({ length: 10 }, (_, index) => `/P/${index}.xmp`)

		const answers = await settle(saveSidecars(itemsAt(...paths), ONE_PER_PACK, { schedule }), fire)

		expect(answers.map((answer) => answer.result === 'saved' ? answer.fileId : answer.result)).toEqual(paths.map((_, index) => index))
		expect(server.calls.filter(({ path }) => path === '/P/2.xmp')).toHaveLength(3)
		expect(timers.filter(({ ms }) => ms !== 30_000).map(({ ms }) => ms)).toEqual([7000, 7000])
		expect(server.state.most).toBe(2)
		expect(server.state.inFlight).toBe(0)
	})

	// spec: XMP-003.56
	it('pauses 5 s when the answer names no seconds and at most 60 s', async () => {
		scriptedServer({ '/P/bare1.xmp': [429], '/P/long2.xmp': [429] })
		const { schedule, timers, fire } = fakeScheduler()

		const answers = await settle(saveSidecars(itemsAt('/P/bare1.xmp', '/P/long2.xmp'), ONE_PER_PACK, { schedule }), fire)

		expect(answers.map(({ result }) => result)).toEqual(['saved', 'saved'])
		expect(timers.filter(({ ms }) => ms !== 30_000).map(({ ms }) => ms).sort((a, b) => a - b)).toEqual([5000, 60_000])
	})

	// spec: XMP-003.56
	it('answers failed for each sidecar of a pack still limited after three retries', async () => {
		const server = scriptedServer({ '/P/1.xmp': [429, 429, 429, 429] })
		const { schedule, fire } = fakeScheduler()

		const answers = await settle(saveSidecars(itemsAt('/P/1.xmp', '/P/2.xmp'), ONE_PER_PACK, { schedule }), fire)

		expect(answers).toEqual([{ result: 'failed' }, { result: 'saved', fileId: 2, etag: 'n', size: 1, mtime: 1 }])
		expect(server.calls.filter(({ path }) => path === '/P/1.xmp')).toHaveLength(4)
		expect(server.state.inFlight).toBe(0)
	})

	// spec: XMP-003.56
	it('aborts a pack the server does not answer within 30 s and answers failed for its sidecars', async () => {
		const server = scriptedServer({ '/P/1.xmp': ['hang'] })
		const { schedule, timers, fire } = fakeScheduler()

		const save = saveSidecars(itemsAt('/P/1.xmp', '/P/2.xmp'), ONE_PER_PACK, { schedule })
		await flushPromises()
		expect(timers.filter(({ cancelled }) => !cancelled).map(({ ms }) => ms)).toEqual([30_000])
		const answers = await settle(save, fire)

		expect(answers).toEqual([{ result: 'failed' }, { result: 'saved', fileId: 2, etag: 'n', size: 1, mtime: 1 }])
		expect(server.calls).toHaveLength(2)
		expect(server.state.inFlight).toBe(0)
	})

	// spec: XMP-003.56
	it('skips a pause when the page hides and sends the pack once more as keepalive', async () => {
		const server = scriptedServer({ '/P/3.xmp': [429, 429] })
		const { schedule, timers } = fakeScheduler()
		const page = fakePageHide()
		const items = [1, 2, 3].map((index) => ({ path: `/P/${index}.xmp`, bytes: new Uint8Array(30 * 1024) }))

		const save = saveSidecars(items, ONE_PER_PACK, { schedule, onHide: page.onHide })
		await flushPromises()
		const pause = timers.find(({ ms }) => ms === 7000)!
		expect(pause.cancelled).toBe(false)
		page.hide()
		const answers = await save

		expect(pause.cancelled).toBe(true)
		expect(answers.map(({ result }) => result)).toEqual(['saved', 'saved', 'failed'])
		expect(server.calls.filter(({ path }) => path === '/P/3.xmp').map(({ keepalive }) => keepalive)).toEqual([false, true])
		expect(page.listening()).toBe(0)
		expect(server.state.inFlight).toBe(0)
	})

	// spec: XMP-003.56
	it('pauses not at all when the page hid before the pack was limited', async () => {
		const server = scriptedServer({ '/P/1.xmp': [429] })
		const { schedule, timers } = fakeScheduler()
		const page = fakePageHide()

		const save = saveSidecars(itemsAt('/P/1.xmp'), ONE_PER_PACK, { schedule, onHide: page.onHide })
		page.hide()
		const answers = await save

		expect(answers.map(({ result }) => result)).toEqual(['saved'])
		expect(timers.map(({ ms }) => ms)).toEqual([30_000, 30_000])
		expect(server.calls.map(({ keepalive }) => keepalive)).toEqual([true, true])
	})

	// spec: XMP-003.56
	it('sends no further pack after a refused one and rejects once those in flight answered', async () => {
		const server = scriptedServer({ '/P/1.xmp': [403] })
		server.state.held = true
		const { schedule } = fakeScheduler()

		const save = expect(saveSidecars(itemsAt('/P/1.xmp', '/P/2.xmp', '/P/3.xmp'), ONE_PER_PACK, { schedule })).rejects.toThrow('403')
		await flushPromises()
		server.gates.shift()!()
		await flushPromises()
		server.state.held = false
		server.gates.splice(0).forEach((open) => open())
		await save

		expect(server.calls.map(({ path }) => path)).toEqual(['/P/1.xmp', '/P/2.xmp'])
		expect(server.state.inFlight).toBe(0)
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError, saveSidecars } from '../../src/api/index.ts'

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

	it('starts every request before it awaits one', async () => {
		let started = 0
		fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
			started += 1
			return answerEach(url, init)
		})
		const items = [20, 20, 20].map((kibibytes, index) => ({ path: `/P/${index}.xmp`, bytes: new Uint8Array(kibibytes * 1024) }))

		const pending = saveSidecars(items)

		expect(started).toBe(3)
		await pending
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

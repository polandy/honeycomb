// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError } from '../../src/api/index.ts'
import { lookupFlags, PartialFlagsError, saveFlags, saveSidecarEtags, takeOverFlags } from '../../src/cull/flags-api.ts'
import { FLAG_SAVE_TIMEOUT_MS, RequestTimeoutError } from '../../src/logic/timed-request.ts'

vi.mock('@nextcloud/axios', () => ({ default: { post: vi.fn(), put: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const ITEMS = [{ fileId: 3, flag: 'picked', keepRaw: true }] as const
const ANSWER = { saved: [3], skipped: [{ fileId: 4, reason: 'notPermitted' }] }

let fire = () => {}
function schedule(run: () => void) {
	fire = run
	return () => {}
}

beforeEach(() => {
	vi.clearAllMocks()
})

describe('saveFlags', () => {
	// spec: XMP-003.38
	it('puts the whole states and answers what was saved and skipped', async () => {
		vi.mocked(axios.put).mockResolvedValue({ data: ANSWER })

		await expect(saveFlags(ITEMS)).resolves.toEqual(ANSWER)
		expect(axios.put).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/flags', { flags: ITEMS }, { signal: expect.any(AbortSignal) })
	})

	// spec: XMP-003.38
	it('sends nothing for no flags', async () => {
		await expect(saveFlags([])).resolves.toEqual({ saved: [], skipped: [] })
		expect(axios.put).not.toHaveBeenCalled()
	})

	// spec: XMP-008.17
	it('waits the seconds the server asks and sends the limited request again', async () => {
		const delays: number[] = []
		vi.mocked(axios.put).mockRejectedValueOnce({ response: { status: 429, headers: { 'retry-after': '7' } } }).mockResolvedValue({ data: ANSWER })

		await expect(saveFlags(ITEMS, (run, ms) => {
			if (ms !== FLAG_SAVE_TIMEOUT_MS) {
				delays.push(ms)
				run()
			}
			return () => {}
		})).resolves.toEqual(ANSWER)
		expect(delays).toEqual([7000])
		expect(axios.put).toHaveBeenCalledTimes(2)
	})

	// spec: XMP-008.17
	it.each([['no object', 'oops'], ['no saved array', { skipped: [] }], ['no skipped array', { saved: [] }]])('rejects an answer with %s', async (_case, data) => {
		vi.mocked(axios.put).mockResolvedValue({ data })

		await expect(saveFlags(ITEMS)).rejects.toThrow(ApiResponseError)
	})
})

describe('takeOverFlags', () => {
	// spec: XMP-003.34
	it('posts the states to the take-over', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: ANSWER })

		await expect(takeOverFlags(ITEMS)).resolves.toEqual(ANSWER)
		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/flags/take-over', { flags: ITEMS }, { signal: expect.any(AbortSignal) })
	})

	// spec: XMP-003.34
	it('sends nothing for no flags', async () => {
		await expect(takeOverFlags([])).resolves.toEqual({ saved: [], skipped: [] })
		expect(axios.post).not.toHaveBeenCalled()
	})
})

describe('saveSidecarEtags', () => {
	// spec: XMP-003.45
	it('puts the ETags and answers what was set and skipped', async () => {
		const etags = [{ fileId: 3, sidecarEtag: 'e2' }, { fileId: 4, sidecarEtag: null }]
		vi.mocked(axios.put).mockResolvedValue({ data: ANSWER })

		await expect(saveSidecarEtags(etags)).resolves.toEqual(ANSWER)
		expect(axios.put).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/flags/sidecar-etags', { etags }, { signal: expect.any(AbortSignal) })
	})

	// spec: XMP-003.45
	it('sends nothing for no ETags and rejects an answer of another shape', async () => {
		await expect(saveSidecarEtags([])).resolves.toEqual({ saved: [], skipped: [] })
		expect(axios.put).not.toHaveBeenCalled()

		vi.mocked(axios.put).mockResolvedValue({ data: 'oops' })
		await expect(saveSidecarEtags([{ fileId: 3, sidecarEtag: 'e2' }])).rejects.toThrow(ApiResponseError)
	})
})

describe('lookupFlags', () => {
	const HELD = { fileId: 3, flag: 'rejected', keepRaw: true, updatedAt: 1_800_000_000 }

	// spec: DECISIONS-001.44, DECISIONS-001.45
	it('posts the file ids and answers the flags the server holds', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { flags: [HELD] } })

		await expect(lookupFlags([3, 4], schedule)).resolves.toEqual([HELD])
		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/flags/lookup', { fileIds: [3, 4] }, { signal: expect.any(AbortSignal) })
	})

	// spec: DECISIONS-001.44
	it('asks in requests of at most 2,000 ids and nothing for none', async () => {
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { flags: [HELD] } }).mockResolvedValueOnce({ data: { flags: [{ ...HELD, fileId: 2001 }] } })

		await expect(lookupFlags([], schedule)).resolves.toEqual([])
		expect(axios.post).not.toHaveBeenCalled()
		await expect(lookupFlags(Array.from({ length: 2001 }, (_, index) => index + 1), schedule)).resolves.toEqual([HELD, { ...HELD, fileId: 2001 }])
		expect(vi.mocked(axios.post).mock.calls.map(([, body]) => (body as { fileIds: unknown[] }).fileIds.length)).toEqual([2000, 1])
	})

	// spec: DECISIONS-001.44
	it.each([
		['no object', 'oops'],
		['no flags array', { flags: 'none' }],
		['an item without a file id', { flags: [{ ...HELD, fileId: '3' }] }],
		['an unknown flag', { flags: [{ ...HELD, flag: 'maybe' }] }],
		['Keep RAW as a number', { flags: [{ ...HELD, keepRaw: 1 }] }],
		['no updatedAt', { flags: [{ fileId: 3, flag: 'picked', keepRaw: false }] }],
	])('rejects an answer with %s', async (_case, data) => {
		vi.mocked(axios.post).mockResolvedValue({ data })

		await expect(lookupFlags([3], schedule)).rejects.toThrow(ApiResponseError)
	})
})

describe('a request that does not answer', () => {
	// spec: DELETE-002.31, DECISIONS-001.44
	it.each([
		['saveFlags', () => saveFlags(ITEMS, schedule), axios.put],
		['takeOverFlags', () => takeOverFlags(ITEMS, schedule), axios.post],
		['saveSidecarEtags', () => saveSidecarEtags([{ fileId: 3, sidecarEtag: 'a' }], schedule), axios.put],
		['lookupFlags', () => lookupFlags([3], schedule), axios.post],
	])('%s aborts after 30 s with a RequestTimeoutError', async (_name, call, method) => {
		let signal: { aborted?: boolean } | undefined
		vi.mocked(method).mockImplementation((_url, _body, config) => {
			signal = config?.signal ?? undefined
			return new Promise(() => {})
		})

		const result = call()
		fire()

		await expect(result).rejects.toThrow(new RequestTimeoutError(30_000))
		expect(signal?.aborted).toBe(true)
	})
})

const many = (count: number, from = 0) => Array.from({ length: count }, (_, index) => ({ fileId: from + index, flag: 'picked' as const, keepRaw: false }))
async function echo(_url: string, body: unknown) {
	const items = (body as { flags?: { fileId: number }[], etags?: { fileId: number }[] }).flags ?? (body as { etags: { fileId: number }[] }).etags
	return { data: { saved: items.map(({ fileId }) => fileId), skipped: [{ fileId: -items[0]!.fileId, reason: 'missing' }] } }
}
const SIZES: readonly (readonly [number, readonly number[]])[] = [[0, []], [2000, [2000]], [2001, [2000, 1]], [5000, [2000, 2000, 1000]]]
const bounded = [
	['saveFlags', (items: ReturnType<typeof many>) => saveFlags(items, schedule), axios.put, 'flags'],
	['takeOverFlags', (items: ReturnType<typeof many>) => takeOverFlags(items, schedule), axios.post, 'flags'],
	['saveSidecarEtags', (items: ReturnType<typeof many>) => saveSidecarEtags(items.map(({ fileId }) => ({ fileId, sidecarEtag: 'e' })), schedule), axios.put, 'etags'],
] as const

describe('bounded requests', () => {
	// spec: DECISIONS-001.43
	it.each(bounded.flatMap((entry) => SIZES.map(([count, sizes]) => [...entry, count, sizes] as const)))('%s sends %i items in requests of %j and joins the answers in order', async (_name, call, method, key, count, sizes) => {
		vi.mocked(method).mockImplementation(echo as never)
		const items = many(count)

		const answer = await call(items)

		const bodies = vi.mocked(method).mock.calls.map(([, body]) => (body as Record<string, unknown[]>)[key]!)
		expect(bodies.map((body) => body.length)).toEqual(sizes)
		expect(answer.saved).toEqual(items.map(({ fileId }) => fileId))
		expect(answer.skipped).toEqual(sizes.map((_size, index) => ({ fileId: -(index * 2000), reason: 'missing' })))
	})

	// spec: DECISIONS-001.43
	it.each(bounded)('%s rejects with the answer of the saved chunk and the items of the failed and unsent ones when chunk 2 of 3 fails', async (_name, call, method) => {
		vi.mocked(method).mockImplementationOnce(echo as never).mockRejectedValueOnce(new Error('too large'))
		const items = many(5000)

		const error = await call(items).catch((caught: unknown) => caught)

		expect(error).toBeInstanceOf(PartialFlagsError)
		const partial = error as PartialFlagsError<{ fileId: number }>
		expect(partial.cause).toEqual(new Error('too large'))
		expect(partial.answer.saved).toEqual(items.slice(0, 2000).map(({ fileId }) => fileId))
		expect(partial.unsent.map(({ fileId }) => fileId)).toEqual(items.slice(2000).map(({ fileId }) => fileId))
		expect(method).toHaveBeenCalledTimes(2)
	})

	// spec: DECISIONS-001.43
	it('rejects with the first chunk\'s own error when nothing was saved', async () => {
		vi.mocked(axios.put).mockRejectedValue(new Error('offline'))

		await expect(saveFlags(many(2001), schedule)).rejects.toThrow(new Error('offline'))
		expect(axios.put).toHaveBeenCalledOnce()
	})

	// spec: DECISIONS-001.43, XMP-008.17
	it('waits and sends only the limited second chunk again', async () => {
		const delays: number[] = []
		vi.mocked(axios.put).mockImplementationOnce(echo as never)
			.mockRejectedValueOnce({ response: { status: 429, headers: { 'retry-after': '3' } } })
			.mockImplementation(echo as never)
		const items = many(2001)

		const answer = await saveFlags(items, (run, ms) => {
			if (ms !== FLAG_SAVE_TIMEOUT_MS) {
				delays.push(ms)
				run()
			}
			return () => {}
		})

		expect(delays).toEqual([3000])
		expect(vi.mocked(axios.put).mock.calls.map(([, body]) => (body as { flags: unknown[] }).flags.length)).toEqual([2000, 1, 1])
		expect(answer.saved).toEqual(items.map(({ fileId }) => fileId))
	})
})

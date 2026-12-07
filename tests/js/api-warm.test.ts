// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { warmPreviews } from '../../src/api/index.ts'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({
	generateUrl: (url: string) => `/index.php${url}`,
}))

describe('warmPreviews', () => {
	beforeEach(() => {
		vi.mocked(axios.post).mockReset()
	})
	afterEach(() => {
		vi.useRealTimers()
	})
	const limited = (retryAfter?: string) => Object.assign(new Error('Too Many Requests'), {
		response: { status: 429, headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter } },
	})
	const URL = '/index.php/apps/honeycomb/api/v1/previews'
	const flush = async (): Promise<void> => {
		for (let i = 0; i < 10; i++) {
			await Promise.resolve()
		}
	}
	const ids = (count: number): number[] => Array.from({ length: count }, (_, i) => i + 1)

	// spec: GRID-001.31
	it('sends each request only when its slot lets it', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: null })
		const turns: (() => void)[] = []
		const slot = <T>(request: () => Promise<T>) => new Promise<void>((resolve) => turns.push(resolve)).then(request)

		const warming = warmPreviews(ids(8), { slot })
		await flush()
		expect(axios.post).not.toHaveBeenCalled()
		expect(turns).toHaveLength(2)

		turns.shift()!()
		await flush()
		expect(axios.post).toHaveBeenCalledOnce()
		expect(axios.post).toHaveBeenCalledWith(URL, { fileIds: [1, 2, 3, 4] }, {})

		turns.shift()!()
		await warming
		expect(axios.post).toHaveBeenCalledTimes(2)
	})

	// spec: IMAGES-001.10
	it('asks the server to render the previews of the files in display order', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: null })

		await warmPreviews([3, 1, 2])

		expect(axios.post).toHaveBeenCalledOnce()
		expect(axios.post).toHaveBeenCalledWith(URL, { fileIds: [3, 1, 2] }, {})
	})

	// spec: IMAGES-001.10
	it('sends chunks of four files with at most four requests in flight, in order', async () => {
		const open: Array<() => void> = []
		let inFlight = 0
		let peak = 0
		vi.mocked(axios.post).mockImplementation(() => {
			inFlight++
			peak = Math.max(peak, inFlight)
			return new Promise((resolve) => open.push(() => {
				inFlight--
				resolve({ data: null })
			}))
		})

		const done = warmPreviews(ids(10 * 4 + 1))
		await flush()
		expect(open).toHaveLength(4)
		expect(vi.mocked(axios.post).mock.calls.map(([, body]) => body)).toEqual([
			{ fileIds: [1, 2, 3, 4] },
			{ fileIds: [5, 6, 7, 8] },
			{ fileIds: [9, 10, 11, 12] },
			{ fileIds: [13, 14, 15, 16] },
		])
		while (open.length > 0) {
			open.shift()?.()
			await flush()
		}
		await done

		expect(peak).toBe(4)
		expect(vi.mocked(axios.post).mock.calls.at(-1)?.[1]).toEqual({ fileIds: [41] })
	})

	// spec: IMAGES-001.11
	it('stops sending and fails when a request fails', async () => {
		vi.mocked(axios.post).mockRejectedValue(new Error('down'))

		await expect(warmPreviews(ids(100))).rejects.toThrow('down')

		expect(vi.mocked(axios.post).mock.calls.length).toBeLessThanOrEqual(4)
	})

	// spec: IMAGES-001.15
	it('reports each chunk the server rendered, and not a failed one', async () => {
		vi.mocked(axios.post).mockResolvedValueOnce({ data: null }).mockRejectedValueOnce(new Error('down'))
		const warmed: number[][] = []

		await expect(warmPreviews(ids(8), { onWarmed: (chunk) => warmed.push([...chunk]) })).rejects.toThrow('down')

		expect(warmed).toEqual([[1, 2, 3, 4]])
	})

	// spec: IMAGES-001.14
	it('aborts the requests in flight, sends no more and resolves once the signal aborts', async () => {
		const pending: Array<(error: Error) => void> = []
		vi.mocked(axios.post).mockImplementation((_url, _body, config) => new Promise((_resolve, reject) => {
			pending.push(reject)
			config?.signal?.addEventListener?.('abort', () => reject(new Error('canceled')))
		}))
		const controller = new AbortController()
		const warmed: number[][] = []

		const done = warmPreviews(ids(100), { signal: controller.signal, onWarmed: (chunk) => warmed.push([...chunk]) })
		await flush()
		controller.abort()
		await done

		expect(pending).toHaveLength(4)
		expect(vi.mocked(axios.post).mock.calls.every(([, , config]) => config?.signal === controller.signal)).toBe(true)
		expect(warmed).toEqual([])
	})

	// spec: IMAGES-001.14
	it('sends nothing once the signal aborted', async () => {
		const controller = new AbortController()
		controller.abort()

		await warmPreviews(ids(8), { signal: controller.signal })

		expect(axios.post).not.toHaveBeenCalled()
	})

	it('sends nothing for no files', async () => {
		await warmPreviews([])

		expect(axios.post).not.toHaveBeenCalled()
	})

	// spec: IMAGES-001.22
	it('retries a chunk answered 429 only after the Retry-After seconds, then reports it warmed', async () => {
		vi.useFakeTimers()
		vi.mocked(axios.post).mockRejectedValueOnce(limited('7')).mockResolvedValue({ data: null })
		const warmed: number[][] = []

		const done = warmPreviews([1, 2], { onWarmed: (chunk) => warmed.push([...chunk]) })
		await vi.advanceTimersByTimeAsync(6999)
		expect(axios.post).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1)
		await done

		expect(vi.mocked(axios.post).mock.calls.map(([, body]) => body)).toEqual([{ fileIds: [1, 2] }, { fileIds: [1, 2] }])
		expect(warmed).toEqual([[1, 2]])
	})

	// spec: IMAGES-001.22
	it('waits a default pause for a 429 without Retry-After and caps a long one', async () => {
		vi.useFakeTimers()
		vi.mocked(axios.post).mockRejectedValueOnce(limited()).mockRejectedValueOnce(limited('3600')).mockResolvedValue({ data: null })

		const done = warmPreviews([1])
		await vi.advanceTimersByTimeAsync(1999)
		expect(axios.post).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1)
		expect(axios.post).toHaveBeenCalledTimes(2)
		await vi.advanceTimersByTimeAsync(59_999)
		expect(axios.post).toHaveBeenCalledTimes(2)
		await vi.advanceTimersByTimeAsync(1)
		await done

		expect(axios.post).toHaveBeenCalledTimes(3)
	})

	// spec: IMAGES-001.22
	it('keeps at most four requests in flight while 429 answers wait', async () => {
		vi.useFakeTimers()
		let inFlight = 0
		let peak = 0
		let calls = 0
		vi.mocked(axios.post).mockImplementation(async () => {
			inFlight++
			peak = Math.max(peak, inFlight)
			await Promise.resolve()
			inFlight--
			if (++calls % 3 === 0) {
				throw limited('1')
			}
			return { data: null }
		})

		const done = warmPreviews(ids(80))
		await vi.advanceTimersByTimeAsync(60_000)
		await done

		expect(peak).toBeLessThanOrEqual(4)
		expect(calls).toBeGreaterThan(20)
	})

	// spec: IMAGES-001.22
	it('fails with the 429 once the retries are spent', async () => {
		vi.useFakeTimers()
		vi.mocked(axios.post).mockRejectedValue(limited('1'))

		const done = warmPreviews([1])
		const failure = expect(done).rejects.toThrow('Too Many Requests')
		await vi.advanceTimersByTimeAsync(10 * 60_000)
		await failure

		expect(axios.post).toHaveBeenCalledTimes(6)
	})

	// spec: IMAGES-001.22
	it('stops waiting for a 429 when the signal aborts', async () => {
		vi.useFakeTimers()
		vi.mocked(axios.post).mockRejectedValue(limited('30'))
		const controller = new AbortController()

		const done = warmPreviews([1], { signal: controller.signal })
		await vi.advanceTimersByTimeAsync(0)
		controller.abort()
		await done

		expect(axios.post).toHaveBeenCalledTimes(1)
		expect(vi.getTimerCount()).toBe(0)
	})

	it('does not retry an error other than 429', async () => {
		vi.mocked(axios.post).mockRejectedValue(Object.assign(new Error('boom'), { response: { status: 500, headers: {} } }))

		await expect(warmPreviews([1])).rejects.toThrow('boom')

		expect(axios.post).toHaveBeenCalledOnce()
	})
})

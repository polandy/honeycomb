// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { decodeSource, usePrefetch } from '../../src/loupe/loupe-prefetch.ts'

/** A decoder whose loads the test settles by hand. */
function fakeDecoder() {
	const loads = new Map<string, { resolve: () => void, reject: (error: Error) => void }[]>()
	const started: string[] = []
	const signals = new Map<string, AbortSignal | undefined>()
	const decode = (src: string, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
		started.push(src)
		signals.set(src, signal)
		loads.set(src, [...loads.get(src) ?? [], { resolve, reject }])
	})
	return { decode, started, aborted: (src: string) => signals.get(src)?.aborted, settle: (src: string, nth = -1) => loads.get(src)!.at(nth)!.resolve(), fail: (src: string, nth = -1) => loads.get(src)!.at(nth)!.reject(new Error('404')) }
}

describe('usePrefetch', () => {
	// spec: LOUPE-001.12
	it('loads the sources in order, each once, and marks them ready', async () => {
		const { decode, started, settle } = fakeDecoder()
		const prefetcher = usePrefetch(decode)

		prefetcher.prefetch(['a', 'b'], [])
		const again = prefetcher.load('a')
		settle('a')
		await again

		expect(started).toEqual(['a', 'b'])
		expect([...prefetcher.ready]).toEqual(['a'])
	})

	// spec: LOUPE-001.12, SERIES-002.1
	it('loads the shown picture and its neighbours, keeping its full image', () => {
		const { decode, started } = fakeDecoder()
		const prefetcher = usePrefetch(decode)
		const imagesAt = (index: number) => ({ loupe: `loupe${index}`, full: `full${index}` })

		prefetcher.prefetchAround(4, 6, imagesAt)
		prefetcher.load('full4').catch(() => undefined)
		prefetcher.prefetchAround(4, 6, imagesAt)

		expect(started).toEqual(['loupe4', 'loupe5', 'loupe3', 'loupe2', 'full4'])
	})

	it('forgets the sources outside the window but keeps the ones asked to', async () => {
		const { decode, started, settle } = fakeDecoder()
		const prefetcher = usePrefetch(decode)
		prefetcher.prefetch(['a', 'b'], ['full'])
		prefetcher.load('full').catch(() => undefined)
		settle('a')
		await flushPromises()

		prefetcher.prefetch(['b', 'c'], ['full'])
		prefetcher.prefetch(['a'], ['full'])

		expect(started).toEqual(['a', 'b', 'full', 'c', 'a'])
		expect(prefetcher.ready.has('a')).toBe(false)
	})

	// spec: LOUPE-001.12
	it('cancels the loads of the sources that left the window and not the ones that stay', () => {
		const { decode, aborted } = fakeDecoder()
		const prefetcher = usePrefetch(decode)
		prefetcher.prefetch(['a', 'b', 'c'], ['full'])
		prefetcher.load('full').catch(() => undefined)

		prefetcher.prefetch(['b'], ['full'])

		expect(['a', 'b', 'c', 'full'].map(aborted)).toEqual([true, false, true, false])
	})

	// spec: LOUPE-001.12
	it('tries a failed load again next time', async () => {
		const { decode, started, fail } = fakeDecoder()
		const prefetcher = usePrefetch(decode)
		prefetcher.prefetch(['a'], [])
		fail('a')
		await flushPromises()

		await expect(Promise.race([prefetcher.load('a'), Promise.resolve('pending')])).resolves.toBe('pending')

		expect(started).toEqual(['a', 'a'])
		expect(prefetcher.ready.size).toBe(0)
	})
})

describe('usePrefetch, a load that was cancelled', () => {
	// spec: LOUPE-001.12
	it('does not mark its source ready when it still settles', async () => {
		const { decode, settle } = fakeDecoder()
		const prefetcher = usePrefetch(decode)
		prefetcher.prefetch(['a'], [])
		prefetcher.prefetch(['b'], [])

		settle('a')
		await flushPromises()

		expect(prefetcher.ready.has('a')).toBe(false)
	})

	// spec: LOUPE-001.12
	it('does not forget the newer load of its source when it still fails', async () => {
		const { decode, started, fail, settle } = fakeDecoder()
		const prefetcher = usePrefetch(decode)
		prefetcher.prefetch(['a'], [])
		prefetcher.prefetch(['b'], [])
		prefetcher.prefetch(['a'], [])

		fail('a', 0)
		await flushPromises()
		prefetcher.prefetch(['a'], [])
		settle('a', 1)
		await flushPromises()

		expect(started.filter((src) => src === 'a')).toHaveLength(2)
		expect(prefetcher.ready.has('a')).toBe(true)
	})
})

describe('decodeSource', () => {
	afterEach(() => vi.unstubAllGlobals())

	/** An image that keeps the sources set on it, in order, and decodes at once. */
	function stubImage() {
		const sources: string[] = []
		class FakeImage {
			set src(value: string) {
				sources.push(value)
			}

			decode = async () => undefined
		}
		vi.stubGlobal('Image', FakeImage)
		return sources
	}

	// spec: LOUPE-001.12
	it('decodes the image at the source', async () => {
		const sources = stubImage()

		await decodeSource('/a.jpg')

		expect(sources).toEqual(['/a.jpg'])
	})

	// spec: LOUPE-001.12
	it('empties the source of the image when the signal aborts, which stops the download', async () => {
		const sources = stubImage()
		const abort = new AbortController()

		await decodeSource('/a.jpg', abort.signal)
		abort.abort()

		expect(sources).toEqual(['/a.jpg', ''])
	})
})

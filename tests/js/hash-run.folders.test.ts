// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MissingPage } from '../../src/hashes/hash-run.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useHashRun } from '../../src/hashes/hash-run.ts'
import { deferred, pictures, seams } from './hash-run-fakes.ts'

vi.mock('../../src/shared/logger.ts', () => ({ logger: { warn: vi.fn() } }))

/** Pages by folder and cursor: /A has two pages, /B one. */
const PAGES: Record<string, Record<string, MissingPage>> = {
	'/A': { '': { pictures: pictures(1, 2), nextCursor: '2.jpg' }, '2.jpg': { pictures: pictures(3, 3), nextCursor: null } },
	'/B': { '': { pictures: pictures(4, 5), nextCursor: null } },
}

describe('useHashRun over several folders', () => {
	// spec: SERIES-004.30
	it('asks for the pages of one folder after the other, each from the start', async () => {
		const fake = seams({}, { listMissing: vi.fn(async (path: string, cursor: string) => PAGES[path]![cursor]!) })
		const run = useHashRun(fake)

		run.start(['/A', '/B'])
		await flushPromises()

		expect(fake.listMissing.mock.calls).toEqual([['/A', ''], ['/A', '2.jpg'], ['/B', '']])
		expect(fake.hash.mock.calls.map(([each]) => each.fileId).sort()).toEqual([1, 2, 3, 4, 5])
		expect(run.status.value).toBe('done')
		expect(run.progress.value).toEqual({ phase: 'done', hashed: 5, failed: 0, total: 5 })
	})

	// spec: SERIES-004.30
	it('counts the found photos as a lower bound until the last folder is listed', async () => {
		const pages = new Map<string, ReturnType<typeof deferred<MissingPage>>>()
		const fake = seams({}, {
			hash: vi.fn(() => new Promise<string>(() => {})),
			listMissing: vi.fn((path: string, cursor: string) => {
				pages.set(`${path}|${cursor}`, deferred<MissingPage>())
				return pages.get(`${path}|${cursor}`)!.promise
			}),
		})
		const run = useHashRun(fake)
		run.start(['/A', '/B'])

		pages.get('/A|')!.resolve({ pictures: pictures(1, 2), nextCursor: null })
		await flushPromises()

		expect(run.listed.value).toBe(false)
		expect(run.progress.value.total).toBe(2)
		pages.get('/B|')!.resolve({ pictures: pictures(3, 3), nextCursor: null })
		await flushPromises()
		expect(run.listed.value).toBe(true)
		expect(run.progress.value.total).toBe(3)
	})

	// spec: SERIES-004.31
	it('counts the photos of each folder and knows which folders were asked for', async () => {
		const hashes = new Map<number, ReturnType<typeof deferred<string>>>()
		const pages = new Map<string, ReturnType<typeof deferred<MissingPage>>>()
		const fake = seams({}, {
			hash: vi.fn((each: { fileId: number }) => {
				hashes.set(each.fileId, deferred<string>())
				return hashes.get(each.fileId)!.promise
			}),
			listMissing: vi.fn((path: string, cursor: string) => {
				pages.set(`${path}|${cursor}`, deferred<MissingPage>())
				return pages.get(`${path}|${cursor}`)!.promise
			}),
		})
		const run = useHashRun(fake)
		run.start(['/A', '/B'])
		await flushPromises()

		expect(run.folders.value).toEqual([
			{ path: '/A', found: 0, hashed: 0, failed: 0, listed: false, started: true },
			{ path: '/B', found: 0, hashed: 0, failed: 0, listed: false, started: false },
		])
		pages.get('/A|')!.resolve({ pictures: pictures(1, 2), nextCursor: null })
		await flushPromises()
		hashes.get(1)!.resolve('0000000000000001')
		hashes.get(2)!.reject(new Error('no preview'))
		await flushPromises()

		expect(run.folders.value).toEqual([
			{ path: '/A', found: 2, hashed: 1, failed: 1, listed: true, started: true },
			{ path: '/B', found: 0, hashed: 0, failed: 0, listed: false, started: true },
		])
	})

	// spec: SERIES-004.30
	it('starts afresh with other folders and drops the counts of the run before', async () => {
		const fake = seams({}, { listMissing: vi.fn(async (path: string, cursor: string) => PAGES[path]![cursor]!) })
		const run = useHashRun(fake)
		run.start(['/A', '/B'])
		await flushPromises()

		run.start(['/B'])
		await flushPromises()

		expect(run.folders.value).toEqual([{ path: '/B', found: 2, hashed: 2, failed: 0, listed: true, started: true }])
		expect(run.progress.value.total).toBe(2)
	})

	// spec: SERIES-004.30
	it('is done at once without a folder', async () => {
		const fake = seams({})
		const run = useHashRun(fake)

		run.start([])
		await flushPromises()

		expect(fake.listMissing).not.toHaveBeenCalled()
		expect(run.status.value).toBe('done')
		expect(run.folders.value).toEqual([])
	})
})

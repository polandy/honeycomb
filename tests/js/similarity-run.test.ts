// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { MissingPage, MissingPicture } from '../../src/hashes/hash-run.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Sharpness } from '../../src/logic/sharpness.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { SIMILARITY_FOLDERS_KEY, SIMILARITY_RUN_KEY, useSimilarityRun } from '../../src/hashes/similarity-run.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../src/logic/pairing.ts'
import { fakeStorage } from './app-cull.ts'
import { deferred, pictures, seams } from './hash-run-fakes.ts'
import { listingEntry } from './logic/listing-entries.ts'

vi.mock('../../src/shared/logger.ts', () => ({ logger: { warn: vi.fn() } }))

/** A series of two photos in /A. */
const TREE = [listingEntry(1, '/A/1.jpg', { captureTime: 0 }), listingEntry(2, '/A/2.jpg', { captureTime: 1 })]

/** A run over `stored` whose hashes wait for the test; /A has photos 1–3 and /B photo 4 missing. */
function setUp(stored: Record<string, string> = {}) {
	const hashes = new Map<number, ReturnType<typeof deferred<string>>>()
	const measures: { resolve: (value: Sharpness) => void }[] = []
	const pages: Record<string, MissingPage> = { '/A': { pictures: pictures(1, 3), nextCursor: null }, '/B': { pictures: pictures(4, 4), nextCursor: null } }
	const hashSeams = seams({}, {
		workers: 4,
		listMissing: vi.fn(async (path: string) => pages[path]!),
		hash: vi.fn((each: MissingPicture) => {
			hashes.set(each.fileId, deferred<string>())
			return hashes.get(each.fileId)!.promise
		}),
	})
	const sharpness = {
		listTree: vi.fn(async (_path: string): Promise<readonly ListingEntry[]> => TREE),
		pairing: async () => DEFAULT_PAIRING_SETTINGS,
		measureImage: () => new Promise<Sharpness>((resolve) => measures.push({ resolve })),
		saveQualityValues: async () => {},
		wait: async () => {},
	}
	const run = useSimilarityRun({ hashes: hashSeams, sharpness, storage: fakeStorage(stored), now: () => 0 })
	/** Settles every hash asked for so far. */
	const hashAll = async () => {
		hashes.forEach((each, fileId) => each.resolve(fileId.toString(16).padStart(16, '0')))
		await flushPromises()
	}
	/** Settles every measure asked for so far, and those they lead to. */
	const measureAll = async () => {
		for (let index = 0; index < measures.length; index++) {
			measures[index]!.resolve({ sharpness: 10, focusTile: 0 })
			await flushPromises()
		}
	}
	return { run, hashSeams, sharpness, stored, hashAll, measureAll }
}

describe('useSimilarityRun', () => {
	// spec: SERIES-004.27
	it('ticks and lets go of folders, clears them all and offers no start without one', () => {
		const { run } = setUp()

		expect(run.startable.value).toBe(false)
		run.toggle('/A')
		run.toggle('/B')
		run.remove('/A')
		expect(run.chosen.value).toEqual(['/B'])
		expect(run.startable.value).toBe(true)

		run.clear()

		expect(run.chosen.value).toEqual([])
		expect(run.startable.value).toBe(false)
	})

	// spec: SERIES-004.29
	it('remembers the chosen folders for the next visit', () => {
		const first = setUp()
		first.run.toggle('/A')
		first.run.toggle('/B')

		expect(first.stored[SIMILARITY_FOLDERS_KEY]).toBe('["/A","/B"]')
		expect(setUp(first.stored).run.chosen.value).toEqual(['/A', '/B'])
	})

	// spec: SERIES-004.28
	it('scans a folder inside another chosen one only with it', async () => {
		const { run, hashSeams, sharpness, hashAll } = setUp()
		run.toggle('/A/x')
		run.toggle('/A')

		run.start()
		await flushPromises()
		await hashAll()

		expect(hashSeams.listMissing.mock.calls.map(([path]) => path)).toEqual(['/A'])
		expect(sharpness.listTree.mock.calls).toEqual([['/A']])
		expect(run.folderRows.value.map(({ path, state, covering }) => ({ path, state, covering }))).toEqual([
			{ path: '/A/x', state: 'covered', covering: '/A' },
			{ path: '/A', state: 'done', covering: null },
		])
	})

	// spec: SERIES-004.32
	it('locks the chosen folders while a run goes and frees them once it stopped', async () => {
		const { run } = setUp()
		run.toggle('/A')
		run.start()
		await flushPromises()

		run.toggle('/B')
		run.remove('/A')
		run.clear()
		expect(run.locked.value).toBe(true)
		expect(run.chosen.value).toEqual(['/A'])
		run.pause()
		await flushPromises()
		run.toggle('/B')
		expect(run.chosen.value).toEqual(['/A'])

		run.stop()
		await flushPromises()

		expect(run.locked.value).toBe(false)
		run.toggle('/B')
		expect(run.chosen.value).toEqual(['/A', '/B'])
	})

	// spec: SERIES-004.31
	it('shows each folder in work, waiting or done, one after the other', async () => {
		const { run, hashAll } = setUp()
		run.toggle('/A')
		run.toggle('/B')
		run.start()
		await flushPromises()

		expect(run.folderRows.value.map((row) => row.state)).toEqual(['working', 'working'])
		await hashAll()
		expect(run.folderRows.value.map((row) => row.state)).toEqual(['done', 'done'])
	})

	// spec: SERIES-004.31
	it('shows the folders not done as stopped once the run is stopped', async () => {
		const { run, hashSeams } = setUp()
		hashSeams.listMissing.mockImplementation(async (path: string) => (path === '/A' ? { pictures: pictures(1, 1), nextCursor: null } : new Promise<MissingPage>(() => {})))
		run.toggle('/A')
		run.toggle('/B')
		run.start()
		await flushPromises()

		run.stop()
		await flushPromises()

		expect(run.status.value).toBe('stopping')
		expect(run.folderRows.value.map((row) => row.state)).toEqual(['stopped', 'stopped'])
	})

	// spec: APP-001.34
	it('shows the run as a job: counts and folder while hashing, then the sharpness, then done', async () => {
		const { run, hashAll, measureAll } = setUp()
		expect(run.job.row()).toBeNull()
		run.toggle('/A')
		run.toggle('/B')
		run.start()
		await flushPromises()

		expect(run.job.row()).toEqual({ title: 'Similarity', status: 'running', done: 0, total: 4, detail: 'folder 2 of 2' })
		await hashAll()
		expect(run.job.row()).toEqual({ title: 'Similarity', status: 'running', done: 0, total: 2, detail: 'Sharpness' })
		await measureAll()

		expect(run.job.row()).toEqual({ title: 'Similarity', status: 'done', done: 2, total: 2, detail: '' })
		run.job.dismiss()
		expect(run.job.row()).toBeNull()
	})

	// spec: APP-001.34
	it('pauses, resumes and stops through its job', async () => {
		const { run } = setUp()
		run.toggle('/A')
		run.start()
		await flushPromises()

		run.job.pause!()
		await flushPromises()
		expect(run.job.row()?.status).toBe('pausing')
		run.job.resume!()
		expect(run.job.row()?.status).toBe('running')
		run.job.stop()

		expect(run.job.row()?.status).toBe('stopping')
	})

	// spec: SERIES-004.35
	it('records a going run, so the next visit offers to resume it with the same folders', async () => {
		const first = setUp()
		first.run.toggle('/A')
		first.run.toggle('/B')
		first.run.start()
		await flushPromises()
		await first.hashAll()
		expect(JSON.parse(first.stored[SIMILARITY_RUN_KEY]!)).toEqual({ paths: ['/A', '/B'], done: 4, total: 4 })

		const next = setUp({ ...first.stored, [SIMILARITY_FOLDERS_KEY]: '["/C"]' })

		expect(next.run.interrupted.value).toEqual({ paths: ['/A', '/B'], done: 4, total: 4 })
		expect(next.run.job.row()).toEqual({ title: 'Similarity', status: 'stopped', done: 4, total: 4, detail: '' })
		next.run.resumeInterrupted()
		await flushPromises()
		expect(next.run.chosen.value).toEqual(['/A', '/B'])
		expect(next.run.interrupted.value).toBeNull()
		expect(next.hashSeams.listMissing.mock.calls.map(([path]) => path)).toEqual(['/A', '/B'])
	})

	// spec: SERIES-004.35
	it('forgets the record once the run is done, stopped or dismissed', async () => {
		const done = setUp()
		done.run.toggle('/A')
		done.run.start()
		await flushPromises()
		await done.hashAll()
		await done.measureAll()
		expect(done.stored[SIMILARITY_RUN_KEY]).toBeUndefined()

		const stopped = setUp()
		stopped.run.toggle('/A')
		stopped.run.start()
		await flushPromises()
		stopped.run.stop()
		await flushPromises()
		expect(stopped.stored[SIMILARITY_RUN_KEY]).toBeUndefined()

		const dismissed = setUp({ [SIMILARITY_RUN_KEY]: '{"paths":["/A"],"done":1,"total":3}' })
		dismissed.run.job.dismiss()
		expect(dismissed.stored[SIMILARITY_RUN_KEY]).toBeUndefined()
		expect(dismissed.run.interrupted.value).toBeNull()
		expect(dismissed.run.job.row()).toBeNull()
	})

	// spec: SERIES-003.33
	it('says it hashes while the hashes run and no more once they are done', async () => {
		const { run, hashAll } = setUp()
		run.toggle('/A')
		expect(run.hashing.value).toBe(false)
		run.start()
		await flushPromises()

		expect(run.hashing.value).toBe(true)
		await hashAll()
		expect(run.hashing.value).toBe(false)
	})
})

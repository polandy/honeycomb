// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListOptions } from '../../src/api/listing.ts'
import type { FolderListing } from '../../src/folders/folder-count.ts'
import type { FolderSetCount, Listing } from '../../src/logic/cull.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { folderListing } from '../../src/folders/folder-count.ts'
import { useRecent } from '../../src/folders/recent-flow.ts'
import { countFolderSet } from '../../src/logic/cull.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../src/logic/pairing.ts'
import { logger } from '../../src/shared/logger.ts'
import { listingEntry } from './logic/listing-entries.ts'

afterEach(() => {
	vi.restoreAllMocks()
})

const TRIP: FolderSet = { paths: ['/Trip', '/Day'], subfolders: false }
const OTHER: FolderSet = { paths: ['/Other'], subfolders: false }

/** The fake server's record: each request with its signal, answered when the test says. */
interface Request {
	readonly path: string
	readonly signal: AbortSignal | undefined
	readonly answer: () => void
}

/** The recent flow over a scripted fake server: listings and counts answer only when the test says, an aborted listing rejects as axios does. */
function scripted(settle?: () => Promise<void>) {
	const requests: Request[] = []
	const counted: (() => void)[] = []
	const opened: FolderSet[] = []
	const toasts: string[] = []
	const listing = folderListing((path: string, _subfolders: boolean, _excluded?: readonly string[], options?: ListOptions) => new Promise<Listing>((resolve, reject) => {
		options?.signal?.addEventListener('abort', () => reject(new DOMException('canceled', 'AbortError')))
		requests.push({ path, signal: options?.signal, answer: () => resolve({ entries: [listingEntry(requests.length, `${path}/A.JPG`)], truncated: false, folders: [] }) })
	}))
	const source: FolderListing = {
		list: listing.list,
		counts: (query) => new Promise<FolderSetCount>((resolve) => counted.push(() => resolve(countFolderSet(query.listings, query.pairing)))),
	}
	const recent = useRecent({ loadPositions: async () => [], savePosition: async () => undefined }, source, {
		folderSet: () => null,
		progress: () => ({ decided: 0, total: 0 }),
		pairing: () => DEFAULT_PAIRING_SETTINGS,
		...(settle === undefined ? {} : { settleSteps: settle }),
	}, (message) => toasts.push(message))
	const open = (set: FolderSet) => recent.list(set, (shown) => opened.push(shown), () => undefined)
	return { recent, requests, counted, opened, toasts, open }
}

/** What an open left behind that the user would see. */
function leftBehind({ recent, opened, toasts }: ReturnType<typeof scripted>) {
	return { opened, toasts, listing: recent.listing.value, failed: recent.failed.value, progress: recent.openProgress.value }
}

describe('useRecent: the open cull settles its waiting steps first', () => {
	// spec: XMP-008.24
	it.each([['opens the listed folder set only then', false, [OTHER]], ['opens nothing when stopped meanwhile', true, []]])('%s', async (_name, stopped, opened) => {
		let settled: () => void = () => undefined
		const run = scripted(() => new Promise((resolve) => (settled = resolve)))
		void run.open(OTHER)
		run.requests[0]!.answer()
		await flushPromises()
		run.counted[0]!()
		await flushPromises()
		expect(run.opened).toEqual([])
		expect(run.recent.listing.value).toBe(true)

		if (stopped) {
			run.recent.cancel()
		}
		settled()
		await flushPromises()

		expect(leftBehind(run)).toEqual({ opened, toasts: [], listing: false, failed: null, progress: null })
	})
})

describe('useRecent: an open can be stopped', () => {
	// spec: LISTING-003.29, LISTING-003.30
	it('lists every folder with one signal, counts the folders listed and opens the cull (control run)', async () => {
		const run = scripted()

		void run.open(TRIP)
		expect(run.recent.openProgress.value).toEqual({ done: 0, total: 2 })
		run.requests[0]!.answer()
		await flushPromises()
		expect(run.recent.openProgress.value).toEqual({ done: 1, total: 2 })
		run.requests[1]!.answer()
		await flushPromises()
		expect(run.recent.openProgress.value).toEqual({ done: 2, total: 2 })
		run.counted[0]!()
		await flushPromises()

		expect(run.requests.map(({ path }) => path)).toEqual(['/Trip', '/Day'])
		expect(run.requests.every(({ signal }) => signal !== undefined && !signal.aborted)).toBe(true)
		expect(leftBehind(run)).toEqual({ opened: [TRIP], toasts: [], listing: false, failed: null, progress: null })
	})

	// spec: LISTING-003.29
	it('aborts the listings still on their way when stopped between two of them, and opens nothing', async () => {
		const run = scripted()
		void run.open(TRIP)
		run.requests[0]!.answer()
		await flushPromises()

		run.recent.cancel()
		await flushPromises()
		run.requests[1]!.answer()
		await flushPromises()

		expect(run.requests.map(({ signal }) => signal?.aborted)).toEqual([true, true])
		expect(run.counted).toEqual([])
		expect(leftBehind(run)).toEqual({ opened: [], toasts: [], listing: false, failed: null, progress: null })
	})

	// spec: LISTING-003.29
	it('commits nothing when stopped after the last listing, before the cull opens', async () => {
		const run = scripted()
		void run.open(TRIP)
		run.requests.forEach(({ answer }) => answer())
		await flushPromises()

		run.recent.cancel()
		run.counted[0]!()
		await flushPromises()

		expect(leftBehind(run)).toEqual({ opened: [], toasts: [], listing: false, failed: null, progress: null })
	})

	// spec: LISTING-003.29
	it('aborts an open another open replaces, without an error, and opens only the later one', async () => {
		const run = scripted()
		void run.open(TRIP)

		void run.open(OTHER)
		await flushPromises()
		expect(run.recent.openProgress.value).toEqual({ done: 0, total: 1 })
		run.requests[2]!.answer()
		await flushPromises()
		run.counted[0]!()
		await flushPromises()

		expect(run.requests.map(({ path, signal }) => [path, signal?.aborted])).toEqual([['/Trip', true], ['/Day', true], ['/Other', false]])
		expect(leftBehind(run)).toEqual({ opened: [OTHER], toasts: [], listing: false, failed: null, progress: null })
	})

	// spec: LISTING-003.29
	it('still reports an open that fails without a stop', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
		const run = scripted()
		const failing = useRecent({ loadPositions: async () => [], savePosition: async () => undefined }, folderListing(async () => {
			throw new Error('server down')
		}), { folderSet: () => null, progress: () => ({ decided: 0, total: 0 }), pairing: () => DEFAULT_PAIRING_SETTINGS }, (message) => run.toasts.push(message))

		await failing.list(TRIP, () => undefined, () => undefined)

		expect(run.toasts).toEqual(['Could not open 2 folders.'])
		expect(failing.failed.value?.text).toBe('Could not open 2 folders.')
		expect(failing.openProgress.value).toBeNull()
		expect(error).toHaveBeenCalledOnce()
	})

	it('stops nothing when no open runs', () => {
		const run = scripted()

		run.recent.cancel()

		expect(leftBehind(run)).toEqual({ opened: [], toasts: [], listing: false, failed: null, progress: null })
	})
})

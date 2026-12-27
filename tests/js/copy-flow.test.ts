// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CopyJob, CopyProbe } from '../../src/api/index.ts'
import type { CopyFlowContext } from '../../src/copy/copy-flow.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { CopyRefusedError } from '../../src/api/index.ts'
import { useCopyFlow } from '../../src/copy/copy-flow.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'

const [FULL, SECOND] = picturesOf([
	listingEntry(1, '/In/A.RAF', { mime: 'image/x-fuji-raf', size: 100 }),
	listingEntry(2, '/In/A.JPG', { size: 10 }),
	listingEntry(4, '/In/B.JPG', { size: 20 }),
]) as [Picture<ListingEntry>, Picture<ListingEntry>]

const PROBE: CopyProbe = { target: '/Sorted', writable: true, freeBytes: null, neededBytes: 130, fits: true, inLibrary: true, existing: [], notPermitted: 0 }
const JOB: CopyJob = { id: 5, state: 'running', reason: null, target: '/Sorted', what: 'whole', conflict: 'suffix', writeDecisions: false, total: 2, counts: { pending: 2, copied: 0, skipped: 0, failed: 0, undone: 0 }, halfCopy: false, photos: [], createdAt: 1, updatedAt: 1 }

/** A call that fails with the error. */
const rejecting = (error: Error) => vi.fn(() => Promise.reject(error))

function flowOf(extra: Partial<CopyFlowContext> = {}, settings = {}) {
	let current = { ...DEFAULT_SETTINGS, libraryRoots: ['/Photos'], ...settings }
	const follow = vi.fn(async () => JOB)
	const context = {
		view: () => [FULL, SECOND],
		settings: () => current,
		updateSettings: vi.fn((patch) => {
			current = { ...current, ...patch }
		}),
		probe: vi.fn(async () => PROBE),
		start: vi.fn(async () => JOB),
		job: { active: computed(() => false), follow },
		toast: vi.fn(),
		error: vi.fn(),
		flush: async () => {},
		current: (picture) => picture,
		...extra,
	} satisfies CopyFlowContext
	return { flow: useCopyFlow(context), context, follow }
}

describe('useCopyFlow', () => {
	// spec: MOVE-006.26
	it('opens on the photos in view order and does nothing for none', () => {
		const { flow } = flowOf()

		flow.open([])
		expect(flow.pictures.value).toBeNull()
		flow.open([SECOND, FULL])
		expect(flow.pictures.value).toEqual([FULL, SECOND])
		expect(flow.step.value).toBe(1)
	})
	// spec: MOVE-006.26
	it('opens on the focused tile when nothing is selected, and says a running copy', () => {
		const { flow } = flowOf()
		flow.openShown([], () => 1)
		expect(flow.pictures.value).toEqual([SECOND])

		const running = flowOf({ job: { active: computed(() => true), follow: vi.fn() } })
		running.flow.open([FULL])
		expect(running.flow.pictures.value).toBeNull()
		expect(running.context.toast).toHaveBeenCalledWith('A copy is running. Wait until it ends, or stop it first.')
	})
	// spec: MOVE-006.29
	it('preselects the last target, in the scope that shows it', () => {
		const inside = flowOf({}, { moveRecent: ['/Photos/2026'] })
		inside.flow.open([FULL])
		expect(inside.flow.target.value).toBe('/Photos/2026')
		expect(inside.flow.scope.value).toBe('library')
		expect(inside.flow.inLibrary.value).toBe(true)

		const outside = flowOf({}, { moveRecent: ['/Sorted'] })
		outside.flow.open([FULL])
		expect(outside.flow.scope.value).toBe('all')
		expect(outside.flow.inLibrary.value).toBe(false)

		const none = flowOf({}, { libraryRoots: [] })
		none.flow.open([FULL])
		expect(none.flow.scope.value).toBe('all')
		expect(none.flow.target.value).toBeNull()
	})
	// spec: MOVE-006.1
	it('probes the target for the choice and is ready when it is writable and fits', async () => {
		const { flow, context } = flowOf()
		flow.open([FULL, SECOND])

		flow.choose('/Sorted')
		expect(flow.ready.value).toBe(false)
		await flushPromises()

		expect(context.probe).toHaveBeenCalledWith('/Sorted', 'whole', [
			{ files: [{ fileId: 1, etag: 'etag-1', kind: 'raw' }, { fileId: 2, etag: 'etag-2', kind: 'rendered' }] },
			{ files: [{ fileId: 4, etag: 'etag-4', kind: 'rendered' }] },
		])
		expect(flow.ready.value).toBe(true)
		flow.what.value = 'raw'
		await flushPromises()
		expect(context.probe).toHaveBeenLastCalledWith('/Sorted', 'raw', [{ files: [{ fileId: 1, etag: 'etag-1', kind: 'raw' }] }])
	})
	// spec: MOVE-006.30
	it('is not ready for a read-only target or one with no room', async () => {
		const { flow } = flowOf({ probe: vi.fn(async () => ({ ...PROBE, writable: false })) })
		flow.open([FULL])
		flow.choose('/Shared')
		await flushPromises()
		expect(flow.readOnly.value).toBe(true)
		expect(flow.ready.value).toBe(false)

		const full = flowOf({ probe: vi.fn(async () => ({ ...PROBE, fits: false })) })
		full.flow.open([FULL])
		full.flow.choose('/Full')
		await flushPromises()
		expect(full.flow.noRoom.value).toBe(true)
		expect(full.flow.ready.value).toBe(false)
	})
	// spec: MOVE-006.37
	it('is ready while one photo may be copied, not when the share refuses every one', async () => {
		const some = flowOf({ probe: vi.fn(async () => ({ ...PROBE, notPermitted: 1 })) })
		some.flow.open([FULL, SECOND])
		some.flow.choose('/Sorted')
		await flushPromises()
		expect(some.flow.notPermitted.value).toBe(1)
		expect(some.flow.ready.value).toBe(true)

		const none = flowOf({ probe: vi.fn(async () => ({ ...PROBE, notPermitted: 2 })) })
		none.flow.open([FULL, SECOND])
		none.flow.choose('/Sorted')
		await flushPromises()
		expect(none.flow.ready.value).toBe(false)
	})
	// spec: MOVE-006.27
	it('is not ready, and asks nothing, for a choice that has nothing to copy', async () => {
		const { flow, context } = flowOf()
		flow.open([SECOND])
		flow.what.value = 'raw'
		flow.choose('/Sorted')
		await flushPromises()

		expect(context.probe).not.toHaveBeenCalled()
		expect(flow.plan.value.nothing).toEqual([SECOND])
		expect(flow.ready.value).toBe(false)
	})
	// spec: MOVE-006.28
	it('shows the taken names of the probe as conflicts', async () => {
		const { flow } = flowOf({ probe: vi.fn(async () => ({ ...PROBE, existing: ['B.JPG'] })) })
		flow.open([FULL, SECOND])
		flow.choose('/Sorted')
		await flushPromises()

		expect(flow.conflicts.value.photos).toHaveLength(1)
		expect(flow.conflicts.value.example).toEqual([{ from: 'B.JPG', to: 'B (2).JPG' }])
	})
	// spec: MOVE-006.2
	it('says why a probe failed and forgets the target', async () => {
		const { flow, context } = flowOf({ probe: rejecting(new CopyRefusedError('folder-not-found')) })
		flow.open([FULL])
		flow.choose('/Gone')
		await flushPromises()

		expect(context.error).toHaveBeenCalledWith('This folder is gone or not yours to open')
		expect(flow.target.value).toBeNull()
		expect(flow.probing.value).toBe(false)
	})
	// spec: MOVE-006.31
	it('keeps a small copy busy until the job ends, then closes and remembers the folder', async () => {
		const { flow, context, follow } = flowOf()
		flow.open([FULL])
		flow.choose('/Sorted')
		await flushPromises()
		let end = () => {}
		follow.mockReturnValue(new Promise((resolve) => {
			end = () => resolve(JOB)
		}))

		const confirming = flow.confirm()
		await flushPromises()
		expect(flow.busy.value).toBe(true)
		expect(flow.pictures.value).not.toBeNull()
		end()
		await confirming

		expect(context.start).toHaveBeenCalledWith({ target: '/Sorted', what: 'whole', conflict: 'suffix', permanent: false, pictures: [{ files: [{ fileId: 1, etag: 'etag-1', kind: 'raw' }, { fileId: 2, etag: 'etag-2', kind: 'rendered' }] }] })
		expect(follow).toHaveBeenCalledWith(JOB, { quiet: true })
		expect(flow.pictures.value).toBeNull()
		expect(flow.busy.value).toBe(false)
		expect(context.updateSettings).toHaveBeenCalledWith({ moveRecent: ['/Sorted'] })
	})
	// spec: MOVE-006.32
	it('closes at once for 20 files and lets the strip follow', async () => {
		const many = picturesOf(Array.from({ length: 20 }, (_, index) => listingEntry(100 + index, `/In/P${index}.JPG`))) as Picture<ListingEntry>[]
		const { flow, follow } = flowOf({ view: () => many })
		flow.open(many)
		flow.choose('/Sorted')
		await flushPromises()

		await flow.confirm()

		expect(flow.pictures.value).toBeNull()
		expect(follow).toHaveBeenCalledWith(JOB, { quiet: false })
	})
	// spec: MOVE-006.3
	it('refuses to start while not ready, and says a refused start and keeps the dialog', async () => {
		const { flow, context } = flowOf({ start: rejecting(new CopyRefusedError('quota')) })
		flow.open([FULL])
		await flow.confirm()
		expect(context.start).not.toHaveBeenCalled()

		flow.choose('/Sorted')
		await flushPromises()
		await flow.confirm()

		expect(context.error).toHaveBeenCalledWith('The target folder has no room for these files')
		expect(flow.pictures.value).not.toBeNull()
		expect(flow.busy.value).toBe(false)
	})
	// spec: MOVE-006.34
	it('copies the failed photos again with the job\'s target and rule', async () => {
		const ended: CopyJob = { ...JOB, state: 'done', conflict: 'skip', photos: [{ pictureId: 4, result: 'failed', files: [{ fileId: 4, name: 'B.JPG', result: 'failed', reason: 'locked' }] }] }
		const { flow, context, follow } = flowOf()
		expect(flow.retryable(ended)).toBe(true)
		expect(flow.retryable(JOB)).toBe(false)

		await flow.retry(ended)

		expect(context.start).toHaveBeenCalledWith({ target: '/Sorted', what: 'whole', conflict: 'skip', permanent: false, pictures: [{ files: [{ fileId: 4, etag: 'etag-4', kind: 'rendered' }] }] })
		expect(follow).toHaveBeenCalledWith(JOB, { quiet: false })
	})
	// spec: MOVE-006.34
	it('retries nothing where the failed photos left the listing, and says a refused retry', async () => {
		const gone: CopyJob = { ...JOB, photos: [{ pictureId: 99, result: 'failed', files: [{ fileId: 99, name: 'Z.JPG', result: 'failed' }] }] }
		const { flow, context } = flowOf()
		await flow.retry(gone)
		expect(context.start).not.toHaveBeenCalled()

		const refused = flowOf({ start: rejecting(new Error('down')) })
		await refused.flow.retry({ ...gone, photos: [{ pictureId: 4, result: 'failed', files: [{ fileId: 4, name: 'B.JPG', result: 'failed' }] }] })
		expect(refused.context.error).toHaveBeenCalledWith('The copy was refused')
	})
	// spec: MOVE-006.29
	it('chooses a chip by its key, steps, and toggles the favourite', () => {
		const { flow, context } = flowOf({}, { moveFavourites: ['/Fav'], moveRecent: ['/Photos/A'] })
		flow.open([FULL])

		expect(flow.chips.value.map((chip) => chip.path)).toEqual(['/Fav', '/Photos/A'])
		flow.chooseKey(1)
		expect(flow.target.value).toBe('/Fav')
		flow.chooseKey(9)
		expect(flow.target.value).toBe('/Fav')
		flow.next()
		expect(flow.step.value).toBe(2)
		flow.back()
		expect(flow.step.value).toBe(1)
		expect(flow.favourite.value).toBe(true)
		flow.toggleFavourite()
		expect(context.updateSettings).toHaveBeenCalledWith({ moveFavourites: [] })
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { SidecarFailure } from '../../../src/logic/sidecar-sync.ts'
import type { TagLogEntry, TagRun } from '../../../src/selection-folders/selection-folders-api.ts'
import type { TagTarget } from '../../../src/selection-folders/tag-plan.ts'
import type { TagRunDeps } from '../../../src/selection-folders/tag-run.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../../src/logic/pairing.ts'
import { useTagRun } from '../../../src/selection-folders/tag-run.ts'

const TAG = 'Selektion/trip-a-2010'
import { listingEntry } from '../logic/listing-entries.ts'

/** The listed picture of a file. */
const pic = (fileId: number): Picture<ListingEntry> => pairPictures([listingEntry(fileId, `/p/${fileId}.jpg`)], DEFAULT_PAIRING_SETTINGS)[0]!
const idOf = (picture: Picture<ListingEntry>): number => (picture.rendered ?? picture.raw).fileId
const target = (fileId: number, tags: string[] = [TAG]): TagTarget => ({ folderId: 100, fileId, path: `/p/${fileId}.jpg`, tags })

/** A fake server and sidecars that keep every call in order; each part can be replaced. */
function fake(overrides: Partial<TagRunDeps> = {}, held: Record<number, string[]> = {}, failing: Record<number, SidecarFailure['reason']> = {}) {
	const calls: string[] = []
	const entries: TagLogEntry[] = []
	const tags = new Map<number, string[]>(Object.entries(held).map(([id, list]) => [Number(id), list]))
	const deps: TagRunDeps = {
		chunk: 2,
		api: {
			start: async () => ({ runId: 'run1', folders: [100], startedAt: 1, entries: [] }),
			log: async (_run, items) => {
				calls.push(`log ${items.map((item) => item.fileId).join(',')}`)
				entries.push(...items.map((item) => ({ ...item, action: 'tagged', recordedAt: 1, removedAt: null })))
				return { runId: 'run1', folders: [100], startedAt: 1, entries }
			},
			removed: async (_run, ids) => {
				calls.push(`removed ${ids.join(',')}`)
				return { runId: 'run1', folders: [100], startedAt: 1, entries }
			},
		},
		pictures: async (targets) => new Map(targets.map((one) => [one.fileId, pic(one.fileId)])),
		writable: () => true,
		read: async (pictures) => ({ tagged: pictures.flatMap((picture) => {
			const id = idOf(picture)
			return tags.has(id) ? [{ picture, tags: tags.get(id)! }] : []
		}) }),
		writeTags: async (pictures, change) => {
			const ids = pictures.map(idOf)
			calls.push(`write ${ids.join(',')} +${change.added.join('+')} -${change.removed.join('-')}`)
			const failed = pictures.filter((picture) => idOf(picture) in failing).map((picture) => ({ path: '/p', picture, reason: failing[idOf(picture)]! }))
			for (const id of ids.filter((one) => !(one in failing))) {
				tags.set(id, [...(tags.get(id) ?? []).filter((tag) => !change.removed.includes(tag)), ...change.added])
			}
			return { written: ids.length - failed.length, failed }
		},
		...overrides,
	}
	return { deps, calls, entries, tags }
}

const errors: unknown[] = []
const make = (setup: ReturnType<typeof fake>) => useTagRun(setup.deps, (error) => errors.push(error))

describe('useTagRun', () => {
	// spec: SELFOLDERS-004.5
	it('shows "0 of N" from the first frame and ends done after the last chunk', async () => {
		const setup = fake()
		const run = make(setup)

		const finished = run.start([target(1), target(2), target(3)], [100])
		expect(run.place.value).toEqual({ done: 0, total: 3 })
		expect(run.status.value).toBe('running')
		await finished

		expect(run.status.value).toBe('done')
		expect(run.place.value).toEqual({ done: 3, total: 3 })
		expect(run.report.value).toEqual({ done: 3, failed: [] })
	})

	// spec: SELFOLDERS-004.6
	it('logs a chunk before its write and logs only the tags a picture did not have', async () => {
		const setup = fake({}, { 2: [TAG], 3: ['Italy'] })
		await make(setup).start([target(1), target(2), target(3, [TAG, 'Derivative'])], [100])

		expect(setup.calls).toEqual(['log 1', 'write 1 +Selektion/trip-a-2010 -', 'log 3', 'write 3 +Selektion/trip-a-2010+Derivative -'])
		expect(setup.entries.map((entry) => [entry.fileId, entry.tags])).toEqual([[1, [TAG]], [3, [TAG, 'Derivative']]])
	})

	// spec: SELFOLDERS-004.6
	it('logs only the missing one of two tags', async () => {
		const setup = fake({}, { 1: [TAG] })
		await make(setup).start([target(1, [TAG, 'Derivative'])], [100])

		expect(setup.entries.map((entry) => entry.tags)).toEqual([['Derivative']])
	})

	// spec: SELFOLDERS-004.5, SELFOLDERS-004.9
	it('ends partial with each failed file and its reason, and retries only those', async () => {
		const setup = fake({}, {}, { 2: 'changed', 3: 'notPermitted', 4: 'failed' })
		const run = make(setup)
		await run.start([target(1), target(2), target(3), target(4)], [100])

		expect(run.status.value).toBe('partial')
		expect(run.report.value).toEqual({ done: 1, failed: [{ fileId: 2, path: '/p/2.jpg', reason: 'changed' }, { fileId: 3, path: '/p/3.jpg', reason: 'read-only' }, { fileId: 4, path: '/p/4.jpg', reason: 'unsaved' }] })
		expect(run.failedIds.value).toEqual([2, 3, 4])

		await run.retryFailed()

		expect(run.report.value?.done).toBe(1)
		expect(run.report.value?.failed.map((failure) => failure.fileId)).toEqual([2, 3, 4])
	})

	// spec: SELFOLDERS-004.9
	it('fails a picture that is not writable as read only and a picture not found as missing', async () => {
		const setup = fake({ writable: (picture) => idOf(picture) !== 1, pictures: async (targets) => new Map(targets.filter((one) => one.fileId !== 2).map((one) => [one.fileId, pic(one.fileId)])) })
		const run = make(setup)
		await run.start([target(1), target(2), target(3)], [100])

		expect(run.report.value?.failed).toEqual([{ fileId: 1, path: '/p/1.jpg', reason: 'read-only' }, { fileId: 2, path: '/p/2.jpg', reason: 'missing' }])
		expect(setup.calls).toEqual(['log 3', 'write 3 +Selektion/trip-a-2010 -'])
	})

	// spec: SELFOLDERS-004.5
	it('stops after the chunk in flight', async () => {
		const setup = fake()
		const run = make(setup)
		const finished = run.start([target(1), target(2), target(3), target(4)], [100])
		run.stop()
		await finished

		expect(run.status.value).toBe('stopped')
		expect(run.report.value?.done).toBe(2)
		expect(run.place.value).toEqual({ done: 2, total: 4 })
	})

	// spec: SELFOLDERS-004.5
	it('ends failed when the run could not start, and tags nothing', async () => {
		const setup = fake({ api: { ...fake().deps.api, start: async () => Promise.reject(new Error('down')) } })
		const run = make(setup)
		await run.start([target(1)], [100])

		expect(run.status.value).toBe('failed')
		expect(setup.calls).toEqual([])
		expect(errors).toHaveLength(1)
	})

	// spec: SELFOLDERS-004.5
	it('ends partial when a chunk throws after others were tagged, counting the rest failed', async () => {
		let writes = 0
		const setup = fake({})
		const inner = setup.deps.writeTags
		const run = make({ ...setup, deps: { ...setup.deps, writeTags: async (pictures, change) => {
			writes += 1
			return writes === 2 ? Promise.reject(new Error('boom')) : inner(pictures, change)
		} } })
		await run.start([target(1), target(2), target(3)], [100])

		expect(run.status.value).toBe('partial')
		expect(run.report.value?.done).toBe(2)
		expect(run.report.value?.failed.map((failure) => [failure.fileId, failure.reason])).toEqual([[3, 'unsaved']])
	})

	// spec: SELFOLDERS-004.7
	it('removes exactly the logged tags, keeps the others, marks the entries removed and ends done', async () => {
		const setup = fake({}, { 1: [TAG, 'Italy'], 2: [TAG, 'Derivative'] })
		const run = make(setup)

		await run.remove('run1', [target(1), target(2, [TAG, 'Derivative'])])

		expect(setup.calls).toEqual(['write 1 + -Selektion/trip-a-2010', 'write 2 + -Selektion/trip-a-2010-Derivative', 'removed 1,2'])
		expect(setup.tags.get(1)).toEqual(['Italy'])
		expect(run.status.value).toBe('done')
		expect(run.mode.value).toBe('remove')
	})

	// spec: SELFOLDERS-004.7
	it('marks only the files whose removal was written', async () => {
		const setup = fake({}, { 1: [TAG], 2: [TAG] }, { 2: 'changed' })
		const run = make(setup)

		await run.remove('run1', [target(1), target(2)])

		expect(setup.calls.at(-1)).toBe('removed 1')
		expect(run.status.value).toBe('partial')
	})

	// spec: SELFOLDERS-004.5
	it('offers a job row that is null before a run and shows the title and counts after', async () => {
		const run = make(fake())
		expect(run.job.row()).toBeNull()

		await run.start([target(1)], [100])

		expect(run.job.row()).toMatchObject({ status: 'done', done: 1, total: 1 })
	})
})

describe('the loaded run', () => {
	const run: TagRun = { runId: 'run1', folders: [100], startedAt: 1, entries: [{ folderId: 100, fileId: 1, tags: [TAG], action: 'tagged', recordedAt: 1, removedAt: null }] }

	// spec: SELFOLDERS-004.8
	it('holds the tags written while an entry is not removed and releases them after', async () => {
		const setup = fake()
		const tagging = make(setup)
		expect(tagging.written(100)).toBe(false)

		tagging.load(run)
		expect(tagging.written(100)).toBe(true)
		expect(tagging.written(200)).toBe(false)

		tagging.load({ ...run, entries: run.entries.map((entry) => ({ ...entry, removedAt: 9 })) })
		expect(tagging.written(100)).toBe(false)
	})
})

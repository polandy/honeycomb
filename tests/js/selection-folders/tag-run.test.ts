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
import { listingEntry } from '../logic/listing-entries.ts'

const TAG = 'Selektion/trip-a-2010'

/** The listed picture of a file. */
const pic = (fileId: number): Picture<ListingEntry> => pairPictures([listingEntry(fileId, `/p/${fileId}.jpg`)], DEFAULT_PAIRING_SETTINGS)[0]!
const idOf = (picture: Picture<ListingEntry>): number => (picture.rendered ?? picture.raw).fileId
const target = (fileId: number, tags: string[] = [TAG]): TagTarget => ({ folderId: 100, fileId, path: `/p/${fileId}.jpg`, tags })
/** The targets 1 to `count`. */
const targets = (count: number) => Array.from({ length: count }, (_, at) => target(at + 1))

/** A fake server and sidecars that keep every call in order; each part can be replaced. */
function fake(overrides: Partial<TagRunDeps> = {}, held: Record<number, string[]> = {}, failing: Record<number, SidecarFailure['reason']> = {}) {
	const calls: string[] = []
	const entries: TagLogEntry[] = []
	const tags = new Map<number, string[]>(Object.entries(held).map(([id, list]) => [Number(id), list]))
	const deps: TagRunDeps = {
		api: {
			start: async () => ({ runId: 'run1', folders: [100], startedAt: 1, entries: [] }),
			log: async (_run, items) => {
				const rows = items.map((item) => ({ action: 'tagged', ...item, recordedAt: 1, removedAt: null }))
				calls.push(`log ${rows.map((row) => `${row.fileId}${row.action === 'skipped' ? ' skipped' : ''}`).join(',')}`)
				entries.push(...rows)
				return { runId: 'run1', folders: [100], startedAt: 1, entries: rows }
			},
			removed: async (_run, ids, folders) => {
				calls.push(`removed ${ids.join(',')} of ${folders.join(',')}`)
				return { runId: 'run1', folders: [100], startedAt: 1, entries: ids.map((fileId) => ({ folderId: 100, fileId, tags: [TAG], action: 'tagged', recordedAt: 1, removedAt: 9 })) }
			},
		},
		pictures: () => async (targets) => new Map(targets.map((one) => [one.fileId, pic(one.fileId)])),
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
	it('logs a group before its write, with only the tags a picture did not have, and a picture that held its tag as skipped', async () => {
		const setup = fake({}, { 2: [TAG], 3: ['Italy'] })
		await make(setup).start([target(1), target(2), target(3, [TAG, 'Derivative'])], [100])

		expect(setup.calls).toEqual(['log 1,3,2 skipped', 'write 1 +Selektion/trip-a-2010 -', 'write 3 +Selektion/trip-a-2010+Derivative -'])
		expect(setup.entries.map((entry) => [entry.fileId, entry.tags])).toEqual([[1, [TAG]], [3, [TAG, 'Derivative']], [2, [TAG]]])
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
		const setup = fake({ writable: (picture) => idOf(picture) !== 1, pictures: () => async (targets) => new Map(targets.filter((one) => one.fileId !== 2).map((one) => [one.fileId, pic(one.fileId)])) })
		const run = make(setup)
		await run.start([target(1), target(2), target(3)], [100])

		expect(run.report.value?.failed).toEqual([{ fileId: 1, path: '/p/1.jpg', reason: 'read-only' }, { fileId: 2, path: '/p/2.jpg', reason: 'missing' }])
		expect(setup.calls).toEqual(['log 3,1 skipped,2 skipped', 'write 3 +Selektion/trip-a-2010 -'])
	})

	// spec: SELFOLDERS-004.5
	it('stops after the ten photos in flight', async () => {
		const setup = fake()
		const inner = setup.deps.read
		const run = make({ ...setup, deps: { ...setup.deps, read: async (pictures) => {
			run.stop()
			return inner(pictures)
		} } })
		await run.start(targets(25), [100])

		expect(run.status.value).toBe('stopped')
		expect(run.report.value?.done).toBe(10)
		expect(run.place.value).toEqual({ done: 10, total: 25 })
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
	it('ends partial when a group throws after others were tagged, counting the rest failed', async () => {
		let writes = 0
		const setup = fake({})
		const inner = setup.deps.writeTags
		const run = make({ ...setup, deps: { ...setup.deps, writeTags: async (pictures, change) => {
			writes += 1
			return writes === 2 ? Promise.reject(new Error('boom')) : inner(pictures, change)
		} } })
		await run.start(targets(12), [100])

		expect(run.status.value).toBe('partial')
		expect(run.report.value?.done).toBe(10)
		expect(run.report.value?.failed.map((failure) => [failure.fileId, failure.reason])).toEqual([[11, 'unsaved'], [12, 'unsaved']])
	})

	// spec: SELFOLDERS-005.15
	it.each(['log', 'write'] as const)('keeps the photos of a group whose %s threw as not reached, until a retry handles them', async (broken) => {
		let down = true
		const setup = fake()
		const deps: TagRunDeps = {
			...setup.deps,
			api: { ...setup.deps.api, log: async (id, items) => (down && broken === 'log' ? Promise.reject(new Error('down')) : setup.deps.api.log(id, items)) },
			writeTags: async (pictures, change) => (down && broken === 'write' ? Promise.reject(new Error('down')) : setup.deps.writeTags(pictures, change)),
		}
		const run = make({ ...setup, deps })
		await run.start(targets(2), [100])

		expect(run.status.value).toBe('failed')
		expect(run.unreached.value).toEqual(new Set(['100:1', '100:2']))
		expect(run.failedIds.value).toEqual([])

		down = false
		await run.retryFailed()
		expect(run.status.value).toBe('done')
		expect(run.unreached.value).toEqual(new Set())
	})

	// spec: SELFOLDERS-005.15
	it('leaves the photos of an earlier press handled when a second press throws', async () => {
		let reads = 0
		const setup = fake()
		const run = make({ ...setup, deps: { ...setup.deps, read: async (pictures) => {
			reads += 1
			return reads === 2 ? Promise.reject(new Error('down')) : setup.deps.read(pictures)
		} } })
		await run.start(targets(2), [100])
		await run.start(targets(2), [100])

		expect(run.status.value).toBe('failed')
		expect(run.unreached.value).toEqual(new Set())
		expect(run.failedIds.value).toEqual([])
	})

	// spec: SELFOLDERS-004.7
	it('removes exactly the logged tags, keeps the others, marks the entries removed and ends done', async () => {
		const setup = fake({}, { 1: [TAG, 'Italy'], 2: [TAG, 'Derivative'] })
		const run = make(setup)

		await run.remove('run1', [target(1), target(2, [TAG, 'Derivative'])], [100])

		expect(setup.calls).toEqual(['write 1 + -Selektion/trip-a-2010', 'write 2 + -Selektion/trip-a-2010-Derivative', 'removed 1,2 of 100'])
		expect(setup.tags.get(1)).toEqual(['Italy'])
		expect(run.status.value).toBe('done')
		expect(run.mode.value).toBe('remove')
	})

	// spec: SELFOLDERS-004.7
	it('marks only the files whose removal was written', async () => {
		const setup = fake({}, { 1: [TAG], 2: [TAG] }, { 2: 'changed' })
		const run = make(setup)

		await run.remove('run1', [target(1), target(2)], [100])

		expect(setup.calls.at(-1)).toBe('removed 1 of 100')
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

describe('the count and the log over several presses', () => {
	// spec: SELFOLDERS-004.14
	it('raises the count every ten photos, also while photos are only checked', async () => {
		const held = Object.fromEntries(targets(25).map((one) => [one.fileId, [TAG]]))
		const setup = fake({}, held)
		const counts: number[] = []
		const inner = setup.deps.read
		const run = make({ ...setup, deps: { ...setup.deps, read: async (pictures) => {
			counts.push(run.place.value!.done)
			return inner(pictures)
		} } })
		await run.start(targets(25), [100])

		expect(counts).toEqual([0, 10, 20])
		expect(run.report.value).toEqual({ done: 25, failed: [] })
		expect(setup.calls.filter((call) => call.startsWith('write'))).toEqual([])
	})

	// spec: SELFOLDERS-004.14
	it('counts the photos that failed as handled', async () => {
		const failing = make(fake({}, {}, { 2: 'changed' }))
		await failing.start(targets(3), [100])
		expect(failing.place.value).toEqual({ done: 3, total: 3 })
	})

	// spec: SELFOLDERS-005.13
	it('keeps the entries of an earlier press when step 1 runs again and tags nothing', async () => {
		const setup = fake()
		const run = make(setup)
		await run.start(targets(2), [100])
		await run.start(targets(2), [100])

		expect(setup.calls).toEqual(['log 1,2', 'write 1,2 +Selektion/trip-a-2010 -'])
		expect(run.run.value?.entries.map((entry) => [entry.fileId, entry.action])).toEqual([[1, 'tagged'], [2, 'tagged']])
	})

	// spec: SELFOLDERS-004.9
	it('does not try a photo that is gone again, and keeps it in the report', async () => {
		let asked: number[] = []
		const setup = fake({ pictures: () => async (list) => {
			asked = list.map((one) => one.fileId)
			return new Map(list.filter((one) => one.fileId !== 1).map((one) => [one.fileId, one.fileId === 2 ? null : pic(one.fileId)]))
		} })
		const run = make(setup)
		await run.start(targets(3), [100])
		expect(run.report.value?.failed.map((failure) => failure.reason)).toEqual(['missing', 'unlisted'])
		expect(run.retryable.value).toBe(true)

		await run.retryFailed()

		expect(asked).toEqual([2])
		expect(run.report.value).toEqual({ done: 1, failed: [{ fileId: 1, path: '/p/1.jpg', reason: 'missing' }, { fileId: 2, path: '/p/2.jpg', reason: 'unlisted' }] })
	})

	// spec: SELFOLDERS-004.9
	it('offers no retry when every failed photo is gone', async () => {
		const run = make(fake({ pictures: () => async () => new Map() }))
		await run.start(targets(2), [100])
		await run.retryFailed()

		expect(run.retryable.value).toBe(false)
		expect(run.report.value?.failed.map((failure) => failure.reason)).toEqual(['missing', 'missing'])
	})

	// spec: SELFOLDERS-004.5
	it('stays stopped after a retry, as the photos behind the stop were never reached', async () => {
		const setup = fake({}, {}, { 1: 'changed' })
		const inner = setup.deps.read
		const run = make({ ...setup, deps: { ...setup.deps, read: async (pictures) => {
			run.stop()
			return inner(pictures)
		} } })
		await run.start(targets(25), [100])
		expect(run.report.value).toMatchObject({ done: 9, failed: [{ fileId: 1 }] })
		await run.retryFailed()

		expect(run.status.value).toBe('stopped')
	})

	// spec: SELFOLDERS-004.7
	it('marks the entries of a gone photo removed and reports it only when the scan names it', async () => {
		const setup = fake({ pictures: () => async () => new Map() })
		const run = make(setup)
		await run.remove('run1', [target(1), { ...target(2), path: '' }], [100, 200])

		expect(setup.calls).toEqual(['removed 1,2 of 100,200'])
		expect(run.report.value).toEqual({ done: 1, failed: [{ fileId: 1, path: '/p/1.jpg', reason: 'missing' }] })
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

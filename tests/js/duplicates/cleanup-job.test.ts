// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CleanupApi } from '../../../src/duplicates/cleanup-job.ts'
import type { DuplicateTrashGroup } from '../../../src/logic/duplicates-cleanup.ts'
import type { DuplicateGroup } from '../../../src/logic/duplicates.ts'

import { describe, expect, it } from 'vitest'
import { useDuplicatesCleanup } from '../../../src/duplicates/cleanup-job.ts'
import { removalOf } from '../../../src/logic/duplicates-cleanup.ts'
import { copy, group } from '../duplicates-fixtures.ts'

const f = (fileId: number) => ({ fileId, name: `IMG_${fileId}.jpg`, size: 100, etag: `e${fileId}`, role: 'rendered' as const })

/** A group of keeper `id*10+1` and copy `id*10+2`; the copy rated 3 when `merge`. */
function twoCopies(id: number, merge = false): DuplicateGroup {
	return group(`g${id}`, { copies: [copy(id * 10 + 1, f(id * 10 + 1)), { ...copy(id * 10 + 2, f(id * 10 + 2)), rating: merge ? 3 : 0 }] })
}

const removal = (g: DuplicateGroup) => removalOf(g, [0])!

const KEY = 'abcdefgh12345678'

/** A fake server: every group trashed unless its keeper is in `changed`; `fail` throws for the trash; the first trashed group gets the run key. */
function fakeApi({ changed = [] as number[], fail = null as unknown, mergeFails = false, empty = [] as { folderId: number, path: string }[] } = {}) {
	const calls: string[] = []
	const api: CleanupApi = {
		merge: {
			lookupSidecars: async () => [],
			lookupEmbeddedXmp: async (ids) => ids.map(() => ({ result: 'none' as const })),
			saveSidecars: async (items) => {
				calls.push('merge')
				return items.map(() => (mergeFails ? { result: 'locked' as const } : { result: 'saved' as const, fileId: 9, etag: 'x', size: 1, mtime: 1 }))
			},
			saveFlags: async () => ({ saved: [], skipped: [] }),
			now: () => ({ epochMs: 0, offsetMinutes: 0 }),
		},
		trash: async (groups: readonly DuplicateTrashGroup[], run: string | null) => {
			calls.push(`trash ${groups[0]!.keeper[0]!.fileId}${run === null ? '' : ` ${run}`}`)
			if (fail !== null) {
				throw fail
			}
			const answer = groups.map((each) => each.copies.map((files) => files.map(({ fileId }) => ({ fileId, result: changed.includes(each.keeper[0]!.fileId) ? 'keeperChanged' : 'trashed' }))))
			return { groups: answer, run: run ?? (answer.flat(2).some((file) => file.result === 'trashed') ? KEY : null) }
		},
		restore: async (run) => {
			calls.push(`restore ${run}`)
			return { restored: 2, gone: 0, failed: 0 }
		},
		emptyFolders: async (run) => {
			calls.push(`empty ${run}`)
			return empty
		},
		trashFolder: async (run, folderId) => {
			calls.push(`trash folder ${folderId}`)
		},
	}
	return { api, calls }
}

describe('useDuplicatesCleanup', () => {
	// spec: DUPLICATES-006.5
	it('merges into the keeper before its copies go, group by group, and reports the run', async () => {
		const { api, calls } = fakeApi()
		let ends = 0
		const cleanup = useDuplicatesCleanup(api, () => true, () => ends++)

		await cleanup.run([removal(twoCopies(1, true)), removal(twoCopies(2))])

		expect(calls).toEqual(['merge', 'trash 11', `trash 21 ${KEY}`, `empty ${KEY}`])
		expect(cleanup.phase.value).toBe('done')
		expect(cleanup.report.value).toMatchObject({ groups: 2, copies: 2, bytes: 200, skipped: [] })
		expect(ends).toBe(1)
	})

	// spec: DUPLICATES-006.3
	it('skips a group whose merge fails whole and goes on with the next', async () => {
		const { api, calls } = fakeApi({ mergeFails: true })
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})

		await cleanup.run([removal(twoCopies(1, true)), removal(twoCopies(2))])

		expect(calls).toEqual(['merge', 'trash 21', `empty ${KEY}`])
		expect(cleanup.phase.value).toBe('partial')
		expect(cleanup.report.value.skipped.map((result) => [result.removal.group.id, result.outcome])).toEqual([['g1', 'mergeFailed']])
	})

	// spec: DUPLICATES-006.7
	it('reports a group whose keeper changed as skipped and keeps it out of Try again', async () => {
		const { api, calls } = fakeApi({ changed: [11] })
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})
		await cleanup.run([removal(twoCopies(1)), removal(twoCopies(2))])

		await cleanup.retry()

		expect(cleanup.report.value.skipped.map((result) => [result.removal.group.id, result.outcome])).toEqual([['g1', 'changed']])
		expect(cleanup.report.value.groups).toBe(1)
		expect(calls).toEqual(['trash 11', 'trash 21', `empty ${KEY}`])
	})

	// spec: DUPLICATES-006.10
	it('runs Try again on the failed groups only', async () => {
		const { api, calls } = fakeApi({ mergeFails: true })
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})
		await cleanup.run([removal(twoCopies(1, true)), removal(twoCopies(2))])

		await cleanup.retry()

		expect(calls).toEqual(['merge', 'trash 21', `empty ${KEY}`, 'merge', `empty ${KEY}`])
		expect(cleanup.runKey.value).toBe(KEY)
	})

	// spec: DUPLICATES-006.5
	it('stops between groups, never inside one', async () => {
		const { api, calls } = fakeApi()
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})
		const running = cleanup.run([removal(twoCopies(1)), removal(twoCopies(2))])

		cleanup.stop()
		await running

		expect(calls).toEqual(['trash 11', `empty ${KEY}`])
		expect(cleanup.phase.value).toBe('stopped')
		expect(cleanup.report.value.groups).toBe(1)
	})

	// spec: DUPLICATES-006.9
	it('ends at once on protected originals, sending no further group', async () => {
		const { api, calls } = fakeApi({ fail: Object.assign(new Error('403'), { response: { data: { error: 'protected' } } }) })
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})

		await cleanup.run([removal(twoCopies(1)), removal(twoCopies(2))])

		expect(calls).toEqual(['trash 11'])
		expect([cleanup.phase.value, cleanup.problem.value]).toEqual(['failed', 'protected'])
		expect(cleanup.runKey.value).toBeNull()
	})

	// spec: LOUPE-005.22
	it('ends as locked when the server refuses a copy in a selection folder, sending no further group', async () => {
		const { api, calls } = fakeApi({ fail: Object.assign(new Error('400'), { response: { data: { error: 'request', reason: 'locked' } } }) })
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})

		await cleanup.run([removal(twoCopies(1)), removal(twoCopies(2))])

		expect(calls).toEqual(['trash 11'])
		expect([cleanup.phase.value, cleanup.problem.value]).toEqual(['failed', 'locked'])
	})

	// spec: DUPLICATES-006.10
	it('ends as unreachable when the trash request fails otherwise', async () => {
		const cleanup = useDuplicatesCleanup(fakeApi({ fail: new Error('offline') }).api, () => true, () => {})

		await cleanup.run([removal(twoCopies(1))])

		expect(cleanup.problem.value).toBe('unreachable')
	})

	// spec: DUPLICATES-006.11, DUPLICATES-006.18
	it('restores every copy the run moved through its run key', async () => {
		const { api, calls } = fakeApi()
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})
		await cleanup.run([removal(twoCopies(1)), removal(twoCopies(2))])

		await cleanup.restore()

		expect(calls.at(-1)).toBe(`restore ${KEY}`)
		expect([cleanup.phase.value, cleanup.restored.value]).toEqual(['restored', { restored: 2, gone: 0, failed: 0 }])
	})

	// spec: DUPLICATES-006.19
	it('keeps the counts of a restore that partly failed', async () => {
		const { api } = fakeApi()
		const cleanup = useDuplicatesCleanup({ ...api, restore: async () => ({ restored: 1, gone: 1, failed: 1 }) }, () => true, () => {})
		await cleanup.run([removal(twoCopies(1))])

		await cleanup.restore()

		expect(cleanup.restored.value).toEqual({ restored: 1, gone: 1, failed: 1 })
	})

	// spec: DUPLICATES-006.17
	it('restores nothing for a run the trash bin got nothing of', async () => {
		const { api, calls } = fakeApi({ changed: [11] })
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})
		await cleanup.run([removal(twoCopies(1))])

		await cleanup.restore()

		expect(calls).toEqual(['trash 11'])
		expect([cleanup.runKey.value, cleanup.phase.value]).toEqual([null, 'partial'])
	})

	// spec: DUPLICATES-006.20, DUPLICATES-006.21
	it('offers the empty folders of the run and removes one only on a call', async () => {
		const folder = { folderId: 7, path: 'Photos/Backup' }
		const { api, calls } = fakeApi({ empty: [folder] })
		const cleanup = useDuplicatesCleanup(api, () => true, () => {})
		await cleanup.run([removal(twoCopies(1))])

		expect(cleanup.emptyFolders.folders.value).toEqual([folder])
		expect(calls).not.toContain('trash folder 7')
		await cleanup.emptyFolders.remove(folder)

		expect(calls.at(-1)).toBe('trash folder 7')
		expect(cleanup.emptyFolders.folders.value).toEqual([])
		expect(cleanup.emptyFolders.outcome.value).toEqual({ folder, result: 'removed' })
	})

	// spec: DUPLICATES-006.11
	it('says so when the restore fails', async () => {
		const { api } = fakeApi()
		const cleanup = useDuplicatesCleanup({ ...api, restore: async () => Promise.reject(new Error('offline')) }, () => true, () => {})
		await cleanup.run([removal(twoCopies(1))])

		await cleanup.restore()

		expect([cleanup.phase.value, cleanup.problem.value]).toEqual(['failed', 'restore'])
	})

	// spec: DUPLICATES-006.5
	it('shows the run as a job until it is dismissed', async () => {
		const cleanup = useDuplicatesCleanup(fakeApi().api, () => true, () => {})
		expect(cleanup.job.row()).toBeNull()

		await cleanup.run([removal(twoCopies(1))])

		expect(cleanup.job.row()).toMatchObject({ title: 'Cleaning up duplicates', status: 'done', done: 1, total: 1 })
		cleanup.job.dismiss()
		expect(cleanup.job.row()).toBeNull()
	})

	it('starts nothing for no group', async () => {
		const cleanup = useDuplicatesCleanup(fakeApi().api, () => true, () => {})

		await cleanup.run([])

		expect(cleanup.phase.value).toBeNull()
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TagRun } from '../../../src/selection-folders/selection-folders-api.ts'

import { describe, expect, it } from 'vitest'
import { previewOf, withFolder, withPairFlags } from '../../../src/selection-folders/preview-model.ts'
import { NO_FACTS, step2Unlocked, trashPlan } from '../../../src/selection-folders/trash-plan.ts'
import { copyFacts, latestWithEtags, member } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'

/** A run over the folders that logged the originals' tags. */
function run(fileIds: readonly number[], folders: readonly number[] = [100, 200], removed: readonly number[] = []): TagRun {
	return {
		runId: 'run1',
		folders,
		startedAt: 1,
		entries: [
			...fileIds.map((fileId) => ({ folderId: 100, fileId, tags: [TAG], action: 'tagged', recordedAt: 2, removedAt: removed.includes(fileId) ? 3 : null })),
			{ folderId: 100, fileId: 99, tags: [], action: 'trashed', recordedAt: 4, removedAt: null },
		],
	}
}

const scan = latestWithEtags

describe('trashPlan', () => {
	// spec: SELFOLDERS-005.2
	it('sends the identical and re-encoded copies whose original is logged, each with its sidecars lead first, and counts what stays', () => {
		const withSidecar = { ...scan(), copies: scan().copies.map((copy) => (copy.fileId === 1 ? { ...copy, sidecars: [{ fileId: 21, etag: 'e21' }] } : copy)) }

		const plan = trashPlan(previewOf(withSidecar).folders, run([10, 11]))

		expect(plan.pairs).toEqual([
			{ folderId: 100, copyId: 1, path: '/Photos/selektion-trip-a-2010/016-IMG_3107.jpg', copyClass: 'identical', copy: [{ fileId: 1, etag: 'e1' }, { fileId: 21, etag: 'e21' }], original: { fileId: 10, etag: 'e10' } },
			{ folderId: 100, copyId: 2, path: '/Photos/selektion-trip-a-2010/017-IMG_3111.jpg', copyClass: 're-encoded', copy: [{ fileId: 2, etag: 'e2' }], original: { fileId: 11, etag: 'e11' } },
		])
		expect(plan.lines).toEqual({ identical: 1, reEncoded: 1, edited: 1, dngOnly: 1, noOriginal: 1, heldBack: 0 })
	})

	// spec: SELFOLDERS-005.2
	it('leaves out an excluded copy and the copies of an unticked folder', () => {
		const excluded = withFolder(withPairFlags(scan(), 2, { excluded: true }), 200, { included: false })

		const plan = trashPlan(previewOf(excluded).folders, run([10, 11]))

		expect(plan.pairs.map((pair) => pair.copyId)).toEqual([1])
		expect(plan.lines).toEqual({ identical: 1, reEncoded: 0, edited: 1, dngOnly: 1, noOriginal: 0, heldBack: 0 })
	})

	// spec: SELFOLDERS-005.1
	it('counts only copies whose original is logged, not removed, and did not fail in step 1', () => {
		const folders = previewOf(scan()).folders

		expect(trashPlan(folders, run([10])).pairs.map((pair) => pair.copyId)).toEqual([1])
		expect(trashPlan(folders, run([10, 11], [100, 200], [10])).pairs.map((pair) => pair.copyId)).toEqual([2])
		expect(trashPlan(folders, run([10, 11]), { ...NO_FACTS, failed: new Set([11]) }).pairs.map((pair) => pair.copyId)).toEqual([1])
		expect(trashPlan(folders, null).pairs).toEqual([])
	})

	// spec: SELFOLDERS-005.13
	it('counts an original tagged in an earlier run after a second press of step 1, and not one whose entry was removed', () => {
		const later: TagRun = { ...run([10]), runId: 'run2', entries: [...run([10]).entries, { folderId: 100, fileId: 11, tags: [TAG], action: 'skipped', recordedAt: 9, removedAt: null }] }
		const folders = previewOf(scan()).folders

		expect(trashPlan(folders, later).pairs.map((pair) => pair.copyId)).toEqual([1])
		expect(trashPlan(folders, run([10, 11], [100], [10, 11])).pairs).toEqual([])
	})

	// spec: SELFOLDERS-005.13, SELFOLDERS-005.14
	it('holds back only the copy of a failed original and of one the server cannot check', () => {
		const folders = previewOf(scan()).folders

		const failed = trashPlan(folders, run([10, 11]), { ...NO_FACTS, failed: new Set([10]) })
		const unchecked = trashPlan(folders, run([10, 11]), { ...NO_FACTS, checkable: (path) => !path.includes('IMG_3111') })

		expect(failed.pairs.map((pair) => pair.copyId)).toEqual([2])
		expect(failed.lines).toMatchObject({ identical: 0, reEncoded: 1, heldBack: 1 })
		expect(unchecked.pairs.map((pair) => pair.copyId)).toEqual([1])
		expect(unchecked.lines).toMatchObject({ identical: 1, reEncoded: 0, heldBack: 1 })
	})

	// spec: SELFOLDERS-005.2
	it('leaves out a copy without etags, which the server could not check', () => {
		const withoutEtag = { ...scan(), copies: [copyFacts({ members: [member(1, '/Photos/selektion-trip-a-2010/016-IMG_3107.jpg', 'same')] })] }

		expect(trashPlan(previewOf(withoutEtag).folders, run([10])).pairs).toEqual([])
	})
})

describe('step2Unlocked', () => {
	const ALL = [10, 11, 12, 3, 13]
	const row = (folderId: number, fileId: number, action = 'tagged') => ({ folderId, fileId, tags: [TAG], action, recordedAt: 2, removedAt: null })
	const ended = (): TagRun => ({ ...run(ALL), entries: [...ALL.map((fileId) => row(100, fileId)), row(200, 5)] })

	// spec: SELFOLDERS-005.1
	it('unlocks once step 1 handled every photo of every ticked folder and nothing runs', () => {
		const folders = previewOf(scan()).folders

		expect(step2Unlocked(folders, null, false)).toBe(false)
		expect(step2Unlocked(folders, run(ALL), false)).toBe(false)
		expect(step2Unlocked(folders, ended(), true)).toBe(false)
		expect(step2Unlocked(folders, ended(), false)).toBe(true)
		expect(step2Unlocked(previewOf(withFolder(scan(), 200, { included: false })).folders, run(ALL), false)).toBe(true)
		expect(step2Unlocked(previewOf(withFolder(withFolder(scan(), 100, { included: false }), 200, { included: false })).folders, ended(), false)).toBe(false)
	})

	// spec: SELFOLDERS-005.1
	it('counts a photo that held its tag and one that failed as handled, but not one a stop kept back', () => {
		const folders = previewOf(withFolder(scan(), 200, { included: false })).folders
		const held: TagRun = { ...run([]), entries: [...ALL.slice(1).map((fileId) => row(100, fileId)), row(100, 10, 'skipped')] }

		expect(step2Unlocked(folders, held, false)).toBe(true)
		expect(step2Unlocked(folders, run(ALL.slice(1)), false)).toBe(false)
		expect(step2Unlocked(folders, run(ALL.slice(1)), false, { ...NO_FACTS, failed: new Set([10]) })).toBe(true)
	})

	// spec: SELFOLDERS-005.1
	it('is not held up by a ticked folder without a photo to tag', () => {
		const empty = { ...scan(), copies: scan().copies.filter((copy) => copy.folderId !== 200) }

		expect(step2Unlocked(previewOf(empty).folders, run(ALL), false)).toBe(true)
	})
})

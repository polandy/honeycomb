// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TagLogEntry, TagRun } from '../../../src/selection-folders/selection-folders-api.ts'

import { describe, expect, it } from 'vitest'
import { folderState, resolvedIds, resultCard } from '../../../src/selection-folders/folder-state.ts'
import { previewOf } from '../../../src/selection-folders/preview-model.ts'
import { NO_FACTS } from '../../../src/selection-folders/trash-plan.ts'
import { copyFacts, latest, latestWithEtags, member } from './selection-folders-fixtures.ts'

/** A run that tagged the files 10, 11, 12, 3 and 13 of folder 100, not the photo of folder 200, and trashed the copies in `trashed` of folder 100. */
function run(trashed: readonly number[]): TagRun {
	return {
		runId: 'run1',
		folders: [100, 200],
		startedAt: 1,
		entries: [
			...[10, 11, 12, 3, 13].map((fileId) => ({ folderId: 100, fileId, tags: ['Selektion/x'], action: 'tagged', recordedAt: 2, removedAt: null })),
			...trashed.map((fileId, index) => ({ folderId: 100, fileId, tags: [], action: 'trashed', recordedAt: 100 + index, removedAt: null })),
		],
	}
}

const previews = () => previewOf(latestWithEtags()).folders

describe('folderState', () => {
	// spec: SELFOLDERS-006.6
	it('is not scanned before a scan covered the folder', () => {
		const folders = previewOf({ ...latest(), folders: latest().folders.map((folder) => ({ ...folder, scanned: false })) }).folders

		expect(folderState(folders[0]!, run([]), new Set())).toEqual({ kind: 'notScanned' })
	})

	// spec: SELFOLDERS-006.6
	it('has no state while copies wait for a step', () => {
		expect(folderState(previews()[0]!, run([]), new Set())).toEqual({ kind: 'waiting' })
		expect(folderState(previews()[0]!, null, new Set())).toEqual({ kind: 'waiting' })
	})

	// spec: SELFOLDERS-006.6
	it('is resolved once step 2 trashed a copy of it, with the latest date and the photos left in the folder', () => {
		expect(folderState(previews()[0]!, run([1, 2]), new Set())).toEqual({ kind: 'resolved', at: 101, left: 4, empty: false })
	})

	// spec: SELFOLDERS-006.7
	it('is empty only when resolved with nothing left in the scan and the server says it holds nothing', () => {
		const left0 = previewOf({ ...latest(), copies: latest().copies.filter((copy) => copy.folderId !== 100) }).folders[0]!

		expect(folderState(left0, run([1]), new Set([100]))).toEqual({ kind: 'resolved', at: 100, left: 0, empty: true })
		expect(folderState(left0, run([1]), new Set())).toEqual({ kind: 'resolved', at: 100, left: 0, empty: false })
		expect(folderState(previews()[0]!, run([1]), new Set([100]))).toMatchObject({ left: 4, empty: false })
	})
})

describe('a folder with nothing to trash', () => {
	const row = (fileId: number, action = 'tagged', folderId = 100): TagLogEntry => ({ folderId, fileId, tags: action === 'trashed' ? [] : ['Selektion/x'], action, recordedAt: 2, removedAt: null })
	const log = (...entries: TagLogEntry[]): TagRun => ({ runId: 'run1', folders: [100], startedAt: 1, entries })
	/** Folder 100 with only the edited copy (12, 3), the DNG-only copy (13) and one without an original (6). */
	const quiet = () => previewOf({ ...latest(), copies: [...latest().copies.filter((copy) => copy.fileId === 3 || copy.fileId === 4), copyFacts({ fileId: 6, members: [member(6, '/Photos/selektion-trip-a-2010/IMG_6.jpg')], rule: null, originals: [] })] }).folders[0]!

	// spec: SELFOLDERS-006.10
	it('is done with step 2 once step 1 ended for edited, DNG-only and no-original photos only', () => {
		const ended = log(row(12), row(3), row(13), row(6))

		expect(folderState(quiet(), ended, new Set())).toEqual({ kind: 'nothingToTrash', left: 3, empty: false })
		expect(resultCard([quiet()], ended)).toMatchObject({ folders: 1, nothingToTrash: 1, trashed: 0, stayed: 3, stays: { edited: 1, dngOnly: 1, noOriginal: 1, heldBack: 0 }, selectionOnly: 1 })
	})

	// spec: SELFOLDERS-006.10
	it('waits while step 1 has a photo left, a copy waits for the trash bin or the folder is unticked with copies', () => {
		const unticked = { ...previews()[0]!, folder: { ...previews()[0]!.folder, included: false } }

		expect(folderState(quiet(), log(row(12), row(3), row(13)), new Set())).toEqual({ kind: 'waiting' })
		expect(folderState(previews()[0]!, run([]), new Set())).toEqual({ kind: 'waiting' })
		expect(folderState(unticked, run([]), new Set())).toEqual({ kind: 'waiting' })
	})

	// spec: SELFOLDERS-006.10
	it('is done when the only copies left are held back, as their originals failed or cannot be checked', () => {
		const facts = { ...NO_FACTS, failed: new Set([10]), checkable: (path: string) => !path.includes('IMG_3111') }

		expect(folderState(previews()[0]!, run([]), new Set(), facts)).toMatchObject({ kind: 'nothingToTrash' })
		expect(resultCard([previews()[0]!], run([]), facts)?.stays).toMatchObject({ heldBack: 2 })
	})

	// spec: SELFOLDERS-005.15
	it('waits while a photo was logged but an error kept step 1 from writing it', () => {
		const ended = log(row(12), row(3), row(13), row(6))

		expect(folderState(quiet(), ended, new Set(), { ...NO_FACTS, unreached: new Set(['100:13']) })).toEqual({ kind: 'waiting' })
		expect(folderState(quiet(), ended, new Set(), { ...NO_FACTS, unreached: new Set(['200:13']) })).toMatchObject({ kind: 'nothingToTrash' })
	})

	// spec: SELFOLDERS-006.10
	it('waits again once step 1 tagged new copies after step 2', () => {
		const again = run([90])

		expect(folderState(previews()[0]!, { ...again, entries: [...again.entries, row(10)] }, new Set())).toEqual({ kind: 'waiting' })
	})
})

describe('resolvedIds', () => {
	// spec: SELFOLDERS-006.2
	it('lists the scanned folders step 2 trashed from, not one with copies still waiting, and none without a run', () => {
		expect(resolvedIds(previews(), run([1]))).toEqual(new Set([100]))
		expect(resolvedIds(previews(), run([]))).toEqual(new Set())
		expect(resolvedIds(previews(), null)).toEqual(new Set())
	})
})

describe('resultCard', () => {
	// spec: SELFOLDERS-006.1
	it('counts the resolved folders, the photos tagged, the copies trashed and the ones that stayed', () => {
		expect(resultCard(previews(), run([1, 2]))).toEqual({ folders: 1, nothingToTrash: 0, tagged: 5, trashed: 2, stayed: 4, stays: { identical: 1, reEncoded: 1, edited: 1, dngOnly: 1, noOriginal: 0, heldBack: 0 }, selectionOnly: 0, copies: 2 })
	})

	// spec: SELFOLDERS-006.1
	it('counts the selection-only photos of the resolved folders that are tagged', () => {
		const lonely = run([1])
		const card = resultCard(previews(), { ...lonely, entries: [...lonely.entries, { folderId: 200, fileId: 5, tags: ['Selektion/x'], action: 'tagged', recordedAt: 5, removedAt: null }] })

		expect(card).toMatchObject({ folders: 2, nothingToTrash: 1, selectionOnly: 1 })
	})

	// spec: SELFOLDERS-006.1
	it('is none before step 2 ended for a folder', () => {
		expect(resultCard(previews(), run([]))).toBeNull()
		expect(resultCard(previews(), null)).toBeNull()
	})
})

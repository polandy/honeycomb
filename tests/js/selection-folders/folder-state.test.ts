// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TagRun } from '../../../src/selection-folders/selection-folders-api.ts'

import { describe, expect, it } from 'vitest'
import { folderState, resolvedIds, resultCard } from '../../../src/selection-folders/folder-state.ts'
import { previewOf } from '../../../src/selection-folders/preview-model.ts'
import { latest } from './selection-folders-fixtures.ts'

/** A run that tagged files 10, 11 and 5 and trashed the copies in `trashed` of folder 100. */
function run(trashed: readonly number[]): TagRun {
	return {
		runId: 'run1',
		folders: [100, 200],
		startedAt: 1,
		entries: [
			...[10, 11, 5].map((fileId) => ({ folderId: fileId === 5 ? 200 : 100, fileId, tags: ['Selektion/x'], action: 'tagged', recordedAt: 2, removedAt: null })),
			...trashed.map((fileId, index) => ({ folderId: 100, fileId, tags: [], action: 'trashed', recordedAt: 100 + index, removedAt: null })),
		],
	}
}

const previews = () => previewOf(latest()).folders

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

describe('resolvedIds', () => {
	// spec: SELFOLDERS-006.2
	it('lists the scanned folders step 2 trashed from, and none without a run', () => {
		expect(resolvedIds(previews(), run([1]))).toEqual(new Set([100]))
		expect(resolvedIds(previews(), null)).toEqual(new Set())
	})
})

describe('resultCard', () => {
	// spec: SELFOLDERS-006.1
	it('counts the resolved folders, the photos tagged, the copies trashed and the ones that stayed', () => {
		expect(resultCard(previews(), run([1, 2]))).toEqual({ folders: 1, tagged: 3, trashed: 2, stayed: 4, selectionOnly: 0 })
	})

	// spec: SELFOLDERS-006.1
	it('counts the selection-only photos of the resolved folders that are tagged', () => {
		const lonely = run([1])
		const card = resultCard(previews(), { ...lonely, entries: [...lonely.entries, { folderId: 200, fileId: 99, tags: [], action: 'trashed', recordedAt: 5, removedAt: null }] })

		expect(card).toMatchObject({ folders: 2, selectionOnly: 1 })
	})

	// spec: SELFOLDERS-006.1
	it('is none before step 2 ended for a folder', () => {
		expect(resultCard(previews(), run([]))).toBeNull()
		expect(resultCard(previews(), null)).toBeNull()
	})
})

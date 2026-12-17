// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderRow } from '../../../src/logic/folder-row.ts'

import { describe, expect, it } from 'vitest'
import { canRemoveRaws, chooseRawFolders, confirmsRemove, keepsRaw, listingPictures, needsTypedRemove, queuedRaw, rawFoldersInScope, rawsInRows, rawsToDecide, rawSummary } from '../../../src/logic/library-raws.ts'
import { row } from './folder-fixtures.ts'
import { MB, rawFolder, rawPair } from './raw-folders.ts'

const DONE = { by: 'alice', at: 1, photos: 3 }

function doneRow(overrides: Partial<FolderRow> = {}): FolderRow {
	return row({ done: DONE, rawRemovable: 2, rawRemovableBytes: 40 * MB, permissions: 31, ...overrides })
}

describe('rawsToDecide', () => {
	// spec: FOLDERS-007.34
	it('keeps a done, rateable folder with a RAW to remove whose RAWs are not kept', () => {
		expect(rawsToDecide(doneRow())).toBe(true)
		expect(rawsToDecide(doneRow({ done: null }))).toBe(false)
		expect(rawsToDecide(doneRow({ done: { ...DONE, rawsKeptAt: 5 } }))).toBe(false)
		expect(rawsToDecide(doneRow({ rawRemovable: 0 }))).toBe(false)
		const { rawRemovable: _dropped, ...older } = doneRow()
		expect(rawsToDecide(older)).toBe(false)
		expect(rawsToDecide(doneRow({ permissions: 1 }))).toBe(false)
	})

	// spec: FOLDERS-007.35
	it('offers RAWs… only where the files may be deleted', () => {
		expect(canRemoveRaws(doneRow())).toBe(true)
		expect(canRemoveRaws(doneRow({ permissions: 1 | 2 }))).toBe(false)
		expect(canRemoveRaws(doneRow({ done: null }))).toBe(false)
	})

	// spec: DELETE-006.1
	it('sums the RAWs to decide of the rows, none for an empty list', () => {
		expect(rawsInRows([doneRow(), doneRow({ rawRemovable: 3, rawRemovableBytes: 60 * MB }), doneRow({ done: null })])).toEqual({ photos: 5, bytes: 100 * MB, folders: 2 })
		const { rawRemovableBytes: _bytes, ...noBytes } = doneRow()
		expect(rawsInRows([noBytes])).toEqual({ photos: 2, bytes: 0, folders: 1 })
		expect(rawsInRows([])).toEqual({ photos: 0, bytes: 0, folders: 0 })
	})
})

describe('the RAWs of the listing', () => {
	// spec: DELETE-006.8
	it('takes the toggle over the listing’s Keep RAW', () => {
		const kept = rawPair(10, { keepRaw: true })

		expect(keepsRaw(kept, new Map())).toBe(true)
		expect(keepsRaw(kept, new Map([[10, false]]))).toBe(false)
		expect(keepsRaw(rawPair(20), new Map([[20, true]]))).toBe(true)
	})

	// spec: DELETE-006.7
	it('leaves out read-only folders, shared ones unless included, and the unchecked ones', () => {
		const folders = [rawFolder(1, '/P/A', []), rawFolder(2, '/P/B', [], { shared: true }), rawFolder(3, '/P/C', [], { writable: false }), rawFolder(4, '/P/D', [])]

		expect(chooseRawFolders(folders, false, new Set([4]))).toEqual({ chosen: [folders[0]], left: [{ path: '/P/B', why: 'shared' }, { path: '/P/C', why: 'readOnly' }, { path: '/P/D', why: 'unchecked' }] })
		expect(chooseRawFolders(folders, true, new Set()).chosen.map((folder) => folder.fileId)).toEqual([1, 2, 4])
		expect(chooseRawFolders([], false, new Set())).toEqual({ chosen: [], left: [] })
	})

	// spec: DELETE-006.7
	it('scopes to the folder, the level with its subfolders, or the library', () => {
		const folders = [rawFolder(1, '/P', []), rawFolder(2, '/P/A', []), rawFolder(3, '/PA', []), rawFolder(4, '/Q', [])]

		expect(rawFoldersInScope(folders, 'folder', '/P').map((folder) => folder.fileId)).toEqual([1])
		expect(rawFoldersInScope(folders, 'level', '/P').map((folder) => folder.fileId)).toEqual([1, 2])
		expect(rawFoldersInScope(folders, 'library', null).map((folder) => folder.fileId)).toEqual([1, 2, 3, 4])
		expect(rawFoldersInScope(folders, 'level', null)).toEqual([])
	})

	// spec: DELETE-006.11
	it('pairs the listing as the cull does and queues the RAW with its own sidecar, keeping the JPEG', () => {
		const folder = rawFolder(1, '/P/A', [rawPair(10, {}, true)])
		const [picture] = listingPictures(folder, folder.pictures)

		expect(picture?.raw?.path).toBe('/P/A/IMG_10.CR3')
		expect(queuedRaw(picture!, '/P/A')).toEqual({ id: 10, folder: '/P/A', files: [{ fileId: 10, etag: 'r10' }, { fileId: 12, etag: 'x10' }], bytes: 20 * MB + 1000, keep: [11] })
	})

	// spec: DELETE-006.11
	it('names a file of the root folder below the root once', () => {
		const [picture] = listingPictures(rawFolder(1, '/', [rawPair(10)]), [rawPair(10)])

		expect(picture?.rendered?.path).toBe('/IMG_10.JPG')
	})

	// spec: DELETE-006.11
	it('queues nothing for a single', () => {
		const [single] = listingPictures(rawFolder(1, '/P', []), [])

		expect(single).toBeUndefined()
		expect(queuedRaw({ raw: null, rendered: listingPictures(rawFolder(1, '/P', [rawPair(10)]), [rawPair(10)])[0]!.rendered!, folder: '/P', baseName: 'IMG_10', sidecars: [], ambiguous: false }, '/P')).toBeNull()
	})

	// spec: DELETE-006.8
	it('sums what goes per folder without the pictures that keep their RAW and drops a folder left with none', () => {
		const folders = [rawFolder(1, '/P/A', [rawPair(10, {}, true), rawPair(20, { keepRaw: true })]), rawFolder(2, '/P/B', [rawPair(30)])]

		expect(rawSummary(folders, new Map([[30, true]]))).toEqual({
			photos: 1,
			files: 2,
			bytes: 20 * MB + 1000,
			kept: 1,
			folders: [{ fileId: 1, path: '/P/A', photos: 1, files: 2, bytes: 20 * MB + 1000, kept: 1 }],
		})
		expect(rawSummary([], new Map())).toEqual({ photos: 0, files: 0, bytes: 0, kept: 0, folders: [] })
	})

	// spec: DELETE-006.9
	it('asks for the typed word above 1,000 RAWs or for the whole library, in any case', () => {
		expect(needsTypedRemove('level', 1000)).toBe(false)
		expect(needsTypedRemove('level', 1001)).toBe(true)
		expect(needsTypedRemove('library', 1)).toBe(true)
		expect(confirmsRemove(' Remove ')).toBe(true)
		expect(confirmsRemove('delete')).toBe(false)
		expect(confirmsRemove('')).toBe(false)
	})
})

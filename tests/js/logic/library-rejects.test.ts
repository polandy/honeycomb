// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RejectFile, RejectFolder, RejectPicture } from '../../../src/logic/library-rejects.ts'

import { describe, expect, it } from 'vitest'
import { PERMISSION_UPDATE } from '../../../src/logic/folder-row.ts'
import { canDeleteRejects, chooseFolders, confirmsTyped, foldersInScope, needsTypedConfirm, PERMISSION_DELETE, pictureKey, queuedPictures, rejectsInRows, rejectSummary, restoredCount, shownBytes } from '../../../src/logic/library-rejects.ts'
import { row } from './folder-fixtures.ts'

const MB = 1024 * 1024

function file(fileId: number, name: string, size = MB): RejectFile {
	return { fileId, name, size, etag: `etag-${fileId}` }
}

function pair(id: number, sidecar = false): RejectPicture {
	return { members: [file(id, `IMG_${id}.CR2`, 4 * MB), file(id + 1, `IMG_${id}.JPG`)], sidecars: sidecar ? [file(id + 2, `IMG_${id}.CR2.xmp`, 0)] : [], keepRaw: false }
}

function single(id: number): RejectPicture {
	return { members: [file(id, `IMG_${id}.JPG`)], sidecars: [], keepRaw: false }
}

function folder(fileId: number, path: string, pictures: RejectPicture[], overrides: Partial<RejectFolder> = {}): RejectFolder {
	return { fileId, path, done: true, shared: false, writable: true, pictures, ...overrides }
}

describe('rejectsInRows', () => {
	// spec: DELETE-005.1
	it('counts the rejects of the rows and estimates their size per folder', () => {
		const rows = [
			row({ fileId: 1, photos: 100, bytes: 100 * 5 * MB, rejected: 20 }),
			row({ fileId: 2, photos: 10, bytes: 10 * 2 * MB, rejected: 10 }),
			row({ fileId: 3, rejected: 0 }),
		]

		expect(rejectsInRows(rows)).toEqual({ photos: 30, bytes: 20 * 5 * MB + 10 * 2 * MB, folders: 2 })
	})

	// spec: DELETE-005.1
	it('counts nothing for no rows and a row without photos', () => {
		expect(rejectsInRows([])).toEqual({ photos: 0, bytes: 0, folders: 0 })
		expect(rejectsInRows([row({ photos: 0, bytes: 0, rejected: 0 })])).toEqual({ photos: 0, bytes: 0, folders: 0 })
	})
})

describe('canDeleteRejects', () => {
	// spec: DELETE-005.2
	it('offers the delete for a folder with rejects the user may delete in', () => {
		expect(canDeleteRejects(row({ rejected: 96, permissions: PERMISSION_UPDATE | PERMISSION_DELETE }))).toBe(true)
		expect(canDeleteRejects(row({ rejected: 0, permissions: PERMISSION_UPDATE | PERMISSION_DELETE }))).toBe(false)
		expect(canDeleteRejects(row({ rejected: 96, permissions: PERMISSION_UPDATE }))).toBe(false)
	})
})

describe('chooseFolders', () => {
	const folders = [
		folder(1, '/Photos/A', [single(10)]),
		folder(2, '/Photos/B', [single(20), single(21)], { shared: true }),
		folder(3, '/Photos/C', [single(30)], { writable: false, shared: true }),
		folder(4, '/Photos/D', [single(40)], { done: false }),
	]

	// spec: DELETE-005.7
	it('leaves out read-only folders always and shared ones by default', () => {
		expect(chooseFolders(folders, { includeShared: false, onlyDone: false })).toEqual({
			chosen: [folders[0], folders[3]],
			left: [{ path: '/Photos/B', why: 'shared', photos: 2 }, { path: '/Photos/C', why: 'readOnly', photos: 1 }],
		})
	})

	// spec: DELETE-005.7
	it('takes shared folders when asked and leaves out the folders not done with only done on', () => {
		expect(chooseFolders(folders, { includeShared: true, onlyDone: true })).toEqual({
			chosen: [folders[0], folders[1]],
			left: [{ path: '/Photos/C', why: 'readOnly', photos: 1 }, { path: '/Photos/D', why: 'notDone', photos: 1 }],
		})
	})

	// spec: DELETE-005.7
	it('chooses nothing from no folders', () => {
		expect(chooseFolders([], { includeShared: false, onlyDone: false })).toEqual({ chosen: [], left: [] })
	})
})

describe('rejectSummary', () => {
	// spec: DELETE-005.9
	it('counts photos, files, bytes, pairs, singles and sidecars of what is not rescued', () => {
		const folders = [
			folder(1, '/Photos/A', [pair(100, true), pair(110, true), pair(120, true), single(130)]),
			folder(2, '/Photos/B', [pair(200, true), pair(210, true), pair(220), single(230), single(240)]),
			folder(3, '/Photos/C', [single(300), single(310)]),
		]

		const summary = rejectSummary(folders, new Set([pictureKey(single(310))]))

		expect(summary).toEqual({
			photos: 10,
			files: 21,
			bytes: 6 * 5 * MB + 4 * MB,
			pairs: 6,
			singles: 4,
			sidecars: 5,
			folders: [{ path: '/Photos/A', photos: 4 }, { path: '/Photos/B', photos: 5 }, { path: '/Photos/C', photos: 1 }],
		})
	})

	// spec: DELETE-005.8
	it('drops a folder whose every picture is rescued, and counts nothing for nothing', () => {
		expect(rejectSummary([folder(1, '/Photos/A', [single(10)])], new Set([10])).folders).toEqual([])
		expect(rejectSummary([], new Set())).toEqual({ photos: 0, files: 0, bytes: 0, pairs: 0, singles: 0, sidecars: 0, folders: [] })
	})
})

describe('typed confirmation', () => {
	// spec: DELETE-005.10
	it('asks for the typed word for the whole library or more than 1,000 photos', () => {
		expect(needsTypedConfirm('library', 1)).toBe(true)
		expect(needsTypedConfirm('level', 1001)).toBe(true)
		expect(needsTypedConfirm('level', 1000)).toBe(false)
		expect(needsTypedConfirm('folder', 12)).toBe(false)
	})

	// spec: DELETE-005.10
	it('accepts only the word delete, in any case', () => {
		expect(confirmsTyped('delete')).toBe(true)
		expect(confirmsTyped('  delete ')).toBe(true)
		expect(confirmsTyped('Delete')).toBe(true)
		expect(confirmsTyped('DELETE')).toBe(true)
		expect(confirmsTyped('Delet')).toBe(false)
		expect(confirmsTyped('')).toBe(false)
		expect(confirmsTyped('deleted')).toBe(false)
	})
})

describe('queuedPictures', () => {
	// spec: DELETE-005.11
	it('queues every picture whole with its sidecars, folder and size, without the rescued ones', () => {
		const folders = [folder(1, '/Photos/A', [pair(100, true), single(130)]), folder(2, '/Photos/B', [single(200)])]

		expect(queuedPictures(folders, new Set([130]))).toEqual([
			{ id: 100, folder: '/Photos/A', files: [{ fileId: 100, etag: 'etag-100' }, { fileId: 101, etag: 'etag-101' }, { fileId: 102, etag: 'etag-102' }], bytes: 5 * MB },
			{ id: 200, folder: '/Photos/B', files: [{ fileId: 200, etag: 'etag-200' }], bytes: MB },
		])
		expect(queuedPictures([], new Set())).toEqual([])
	})
})

describe('foldersInScope', () => {
	const all = [folder(1, '/Photos/Trip', [single(1)]), folder(2, '/Photos/Trip/Day2', [single(2)]), folder(3, '/Photos/Trips', [single(3)]), folder(4, '/Archive/Old', [single(4)])]

	// spec: DELETE-005.7
	it('takes the folder alone, the level with the folders below it, or every folder', () => {
		expect(foldersInScope(all, 'folder', '/Photos/Trip').map((each) => each.fileId)).toEqual([1])
		expect(foldersInScope(all, 'level', '/Photos/Trip').map((each) => each.fileId)).toEqual([1, 2])
		expect(foldersInScope(all, 'level', '/Photos').map((each) => each.fileId)).toEqual([1, 2, 3])
		expect(foldersInScope(all, 'library', null).map((each) => each.fileId)).toEqual([1, 2, 3, 4])
	})

	// spec: DELETE-005.7
	it('takes nothing for a scope without a path or with no folder in it', () => {
		expect(foldersInScope(all, 'folder', null)).toEqual([])
		expect(foldersInScope(all, 'level', '/Elsewhere')).toEqual([])
		expect(foldersInScope([], 'library', null)).toEqual([])
	})
})

describe('restoredCount', () => {
	// spec: DELETE-005.19
	it('counts the pictures whose every file came back', () => {
		expect(restoredCount([
			[{ fileId: 1, result: 'restored' }, { fileId: 2, result: 'restored' }],
			[{ fileId: 3, result: 'restored' }, { fileId: 4, result: 'failed' }],
			[{ fileId: 5, result: 'conflict' }],
		])).toBe(1)
		expect(restoredCount([])).toBe(0)
	})
})

describe('shownBytes', () => {
	// spec: DELETE-005.9
	it.each([
		['the same photos as the line', { photos: 609, bytes: 6_300 }, { photos: 609, bytes: 6_200 }, 6_200],
		['fewer photos after a rescue', { photos: 608, bytes: 6_290 }, { photos: 609, bytes: 6_200 }, 6_290],
		['no line figure', { photos: 609, bytes: 6_300 }, undefined, 6_300],
	])('shows the size of %s', (_name, summary, estimate, bytes) => {
		expect(shownBytes(summary, estimate)).toBe(bytes)
	})
})

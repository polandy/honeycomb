// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { filesOf } from '../../../src/logic/delete-summary.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { decisionChanges, followReplaced, isUnkeptFailure, mergeReports, permanentBatch, retryBatch, serverFailure, trashReport, trashRequest, unkeptFiles, wholePictures, withoutFiles } from '../../../src/logic/trash-report.ts'
import { listingEntry, pictureOf, picturesOf } from './listing-entries.ts'

const ENTRIES = [
	listingEntry(1, '/Trip/IMG_1.CR3', { mime: 'image/x-dcraw', size: 20 }),
	listingEntry(2, '/Trip/IMG_1.JPG', { size: 5 }),
	listingEntry(3, '/Trip/IMG_1.xmp', { size: 1 }),
	listingEntry(4, '/Trip/IMG_2.JPG', { size: 7 }),
	listingEntry(5, '/Trip/IMG_3.JPG', { size: 9 }),
]
const [PAIR, SINGLE, OTHER] = picturesOf(ENTRIES) as [ReturnType<typeof pictureOf>, ReturnType<typeof pictureOf>, ReturnType<typeof pictureOf>]
const results = (...pictures: [number, string][][]) => pictures.map((files) => files.map(([fileId, result]) => ({ fileId, result })))

describe('trashRequest', () => {
	// spec: DELETE-002.8
	it('sends every file of each picture with its listing ETag, a picture per list', () => {
		expect(trashRequest(wholePictures([PAIR, SINGLE]))).toEqual([
			[{ fileId: 2, etag: 'etag-2' }, { fileId: 1, etag: 'etag-1' }, { fileId: 3, etag: 'etag-3' }],
			[{ fileId: 4, etag: 'etag-4' }],
		])
	})

	// spec: DELETE-002.21
	it('marks only the files given as permanent', () => {
		expect(trashRequest(wholePictures([PAIR, SINGLE]), new Set([1, 4]))).toEqual([
			[{ fileId: 2, etag: 'etag-2' }, { fileId: 1, etag: 'etag-1', permanent: true }, { fileId: 3, etag: 'etag-3' }],
			[{ fileId: 4, etag: 'etag-4', permanent: true }],
		])
	})
})

describe('trashReport', () => {
	// spec: DELETE-002.8
	it('counts the trashed files, the pictures fully removed and the bytes freed', () => {
		const report = trashReport(wholePictures([PAIR, SINGLE]), results([[2, 'trashed'], [1, 'trashed'], [3, 'trashed']], [[4, 'trashed']]))

		expect(report.trashed.map((file) => file.entry.fileId)).toEqual([2, 1, 3, 4])
		expect(report).toMatchObject({ failed: [], removed: 2, bytes: 33 })
	})

	// spec: DELETE-002.9
	it('reports each failed file with its result and leaves a picture that kept a member out of the removed', () => {
		const report = trashReport(wholePictures([PAIR, SINGLE, OTHER]), results(
			[[2, 'trashed'], [1, 'locked'], [3, 'skipped']],
			[[4, 'notPermitted']],
			[[5, 'changed']],
		))

		expect(report.trashed.map((file) => file.entry.fileId)).toEqual([2])
		expect(report.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[1, 'locked'], [3, 'skipped'], [4, 'notPermitted'], [5, 'changed']])
		expect(report).toMatchObject({ removed: 0, bytes: 5 })
	})

	// spec: DELETE-002.9, DELETE-003.6
	it('counts a picture as removed when every member it sent went, so a RAW unit counts once its RAW is gone', () => {
		const raws = [filesOf(PAIR).filter((file) => file.role === 'raw')]

		expect(trashReport(raws, results([[1, 'trashed']]))).toMatchObject({ removed: 1, bytes: 20 })
		expect(trashReport(raws, results([[1, 'locked']]))).toMatchObject({ removed: 0, bytes: 0 })
	})

	// spec: DELETE-002.9
	it.each(['notFound', 'noTrashBin', 'tooLarge', 'failed'])('keeps the %s result', (result) => {
		const report = trashReport(wholePictures([SINGLE]), results([[4, result]]))

		expect(report.failed.map((failed) => failed.result)).toEqual([result])
	})

	// spec: DELETE-002.9
	it('counts a file the response leaves out, or reports with an unknown result, as failed', () => {
		const report = trashReport(wholePictures([PAIR]), results([[2, 'trashed'], [1, 'vanished']]))

		expect(report.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[1, 'failed'], [3, 'failed']])
	})

	// spec: DELETE-002.33
	it('reports a file of a request that did not answer or was never sent with the reason it is given, not as failed', () => {
		const missing = new Map<number, 'noAnswer' | 'notSent'>([[1, 'noAnswer'], [3, 'noAnswer'], [4, 'notSent']])
		const report = trashReport(wholePictures([PAIR, SINGLE]), results([[2, 'trashed']]), missing)

		expect(report.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[1, 'noAnswer'], [3, 'noAnswer'], [4, 'notSent']])
	})

	// spec: DELETE-002.33
	it('ignores a not-sent or no-answer result the server sends, since only the client knows it', () => {
		const report = trashReport(wholePictures([SINGLE]), results([[4, 'notSent']]))

		expect(report.failed.map(({ result }) => result)).toEqual(['failed'])
	})

	// spec: DELETE-002.21
	it('counts the files deleted permanently apart, and their pictures and bytes as gone', () => {
		const report = trashReport(wholePictures([PAIR, SINGLE]), results([[2, 'trashed'], [1, 'deleted'], [3, 'trashed']], [[4, 'deleted']]))

		expect(report.trashed.map((file) => file.entry.fileId)).toEqual([2, 3])
		expect(report.deleted.map((file) => file.entry.fileId)).toEqual([1, 4])
		expect(report).toMatchObject({ failed: [], removed: 2, bytes: 33 })
	})
})

describe('decisionChanges', () => {
	// spec: DELETE-002.26, DELETE-003.11
	it('takes the pictures the server found changed in their decision out of the failed files, each once', () => {
		const report = trashReport(wholePictures([PAIR, SINGLE, OTHER]), results(
			[[2, 'decisionChanged'], [1, 'decisionChanged'], [3, 'decisionChanged']],
			[[4, 'locked']],
			[[5, 'trashed']],
		))

		const { report: left, changed } = decisionChanges(report)

		expect(changed).toEqual([PAIR])
		expect(left.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[4, 'locked']])
		expect(left.trashed).toBe(report.trashed)
		expect(decisionChanges(left)).toEqual({ report: left, changed: [] })
	})
})

describe('permanentBatch', () => {
	// spec: DELETE-002.20, DELETE-002.21
	it('names the files the trash bin would not keep and resends only their pictures, grouped', () => {
		const report = trashReport(wholePictures([PAIR, SINGLE, OTHER]), results(
			[[2, 'skipped'], [1, 'tooLarge'], [3, 'skipped']],
			[[4, 'noTrashBin']],
			[[5, 'locked']],
		))

		expect(unkeptFiles(report).map(({ file, result }) => [file.entry.fileId, result])).toEqual([[1, 'tooLarge'], [4, 'noTrashBin']])
		expect(permanentBatch(report).map((files) => files.map((file) => file.entry.fileId))).toEqual([[2, 1, 3], [4]])
	})
})

describe('mergeReports', () => {
	// spec: DELETE-002.21
	it('counts both requests, the resent files only by their second result', () => {
		const first = trashReport(wholePictures([PAIR, SINGLE]), results([[2, 'skipped'], [1, 'tooLarge'], [3, 'skipped']], [[4, 'trashed']]))
		const second = trashReport(permanentBatch(first), results([[2, 'trashed'], [1, 'deleted'], [3, 'locked']]))

		const merged = mergeReports(first, second)

		expect(merged.trashed.map((file) => file.entry.fileId)).toEqual([4, 2])
		expect(merged.deleted.map((file) => file.entry.fileId)).toEqual([1])
		expect(merged.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[3, 'locked']])
		expect(merged).toMatchObject({ removed: 2, bytes: 32 })
	})
})

describe('retryBatch', () => {
	// spec: DELETE-002.10
	it('resends only the failed and skipped files, grouped by their picture', () => {
		const report = trashReport(wholePictures([PAIR, SINGLE, OTHER]), results(
			[[2, 'trashed'], [1, 'locked'], [3, 'skipped']],
			[[4, 'trashed']],
			[[5, 'changed']],
		))

		expect(trashRequest(retryBatch(report))).toEqual([
			[{ fileId: 1, etag: 'etag-1' }, { fileId: 3, etag: 'etag-3' }],
			[{ fileId: 5, etag: 'etag-5' }],
		])
	})
})

describe('withoutFiles', () => {
	// spec: DELETE-002.9
	it('keeps an untouched picture as it is and drops a picture whose files all went', () => {
		const { pictures, replaced } = withoutFiles([PAIR, SINGLE, OTHER], new Set([4]), DEFAULT_PAIRING_SETTINGS)

		expect(pictures).toEqual([PAIR, OTHER])
		expect(pictures[0]).toBe(PAIR)
		expect(replaced).toEqual(new Map([[SINGLE, null]]))
	})

	// spec: DELETE-002.9
	it('pairs again what is left of a picture, so a pair that lost a member shows as a single with its sidecar', () => {
		const { pictures, replaced } = withoutFiles([PAIR, SINGLE], new Set([2]), DEFAULT_PAIRING_SETTINGS)

		expect(pictures[0]).toMatchObject({ raw: ENTRIES[0], rendered: null, sidecars: [ENTRIES[2]] })
		expect(pictures[1]).toBe(SINGLE)
		expect(replaced.get(PAIR)).toBe(pictures[0])
	})

	// spec: DELETE-002.9
	it('drops a picture that only kept its sidecars', () => {
		const { pictures } = withoutFiles([PAIR], new Set(filesOf(PAIR).filter((file) => file.role !== 'sidecar').map((file) => file.entry.fileId)), DEFAULT_PAIRING_SETTINGS)

		expect(pictures).toEqual([])
	})
})

describe('followReplaced', () => {
	const PAIRED_AGAIN = pictureOf(ENTRIES[0]!)

	// spec: DELETE-002.8
	it('keeps the shown picture, or shows what replaced it', () => {
		expect(followReplaced([PAIR, SINGLE, OTHER], 2, new Map([[SINGLE, null]]))).toEqual({ pictures: [PAIR, OTHER], index: 1 })
		expect(followReplaced([PAIR, SINGLE], 0, new Map([[PAIR, PAIRED_AGAIN]]))).toEqual({ pictures: [PAIRED_AGAIN, SINGLE], index: 0 })
	})

	// spec: DELETE-002.8
	it('shows the next picture when the shown one went, the previous at the end, and an empty snapshot when none is left', () => {
		expect(followReplaced([PAIR, SINGLE, OTHER], 1, new Map([[SINGLE, null]]))).toEqual({ pictures: [PAIR, OTHER], index: 1 })
		expect(followReplaced([PAIR, SINGLE], 1, new Map([[SINGLE, null]]))).toEqual({ pictures: [PAIR], index: 0 })
		expect(followReplaced([SINGLE], 0, new Map([[SINGLE, null]]))).toEqual({ pictures: [], index: 0 })
	})
})

describe('serverFailure and isUnkeptFailure', () => {
	// spec: DELETE-005.13, DELETE-005.14
	it('keeps a known reason, turns an unknown one into failed and tells the unkept ones', () => {
		expect(serverFailure('locked')).toBe('locked')
		expect(serverFailure('trashed')).toBe('failed')
		expect(isUnkeptFailure('tooLarge')).toBe(true)
		expect(isUnkeptFailure('noTrashBin')).toBe(true)
		expect(isUnkeptFailure('locked')).toBe(false)
	})
})

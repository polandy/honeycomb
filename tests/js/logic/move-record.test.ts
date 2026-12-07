// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { MoveResponseFile } from '../../../src/logic/move-report.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { filesOf } from '../../../src/logic/delete-summary.ts'
import { answeredRecord, interruptedRecord, interruptedRows, MOVE_RECORD_MAX_AGE_S, moveRecordKey, recordCounts, recordText, startedRecord } from '../../../src/logic/move-record.ts'
import { listingEntry, picturesOf } from './listing-entries.ts'

const AT = 1_800_000_000
const moved = (fileId: number): MoveResponseFile => ({ fileId, result: 'moved', replaced: false, path: `/Out/secret-${fileId}.JPG`, newFileId: fileId + 100, etag: `etag-${fileId}` })
const failed = (fileId: number, result: string): MoveResponseFile => ({ fileId, result, replaced: false })

/** A record of files 1–5 whose first request moved 1 and 2, failed 3 as changed and 4 with an unknown result. */
function answered() {
	return answeredRecord(startedRecord([1, 2, 3, 4, 5], AT), [[moved(1), moved(2)], [failed(3, 'changed'), failed(4, 'bogus')]])
}

describe('move record', () => {
	// spec: MOVE-003.9
	it('stores the version, the start time and each file id by state, and no name or path', () => {
		const text = recordText(answered())

		expect(text).toBe('{"v":1,"at":1800000000,"p":[5],"m":[1,2],"f":{"changed":[3],"failed":[4]}}')
		expect(text).not.toMatch(/secret|Out|JPG|\//)
	})

	// spec: MOVE-003.9
	it('counts a moved answer without its new place as failed, and ignores an answer for a file it does not hold', () => {
		const record = answeredRecord(startedRecord([1, 2], AT), [[{ fileId: 1, result: 'moved', replaced: false }, moved(9)]])

		expect(recordText(record)).toBe('{"v":1,"at":1800000000,"p":[2],"m":[],"f":{"failed":[1]}}')
	})

	// spec: MOVE-003.10
	it('keeps the text of 20,000 failed files with ten-digit ids under 1 MB in UTF-16', () => {
		const ids = Array.from({ length: 20_000 }, (_, index) => 9_000_000_000 + index)
		const record = answeredRecord(startedRecord(ids, AT), [ids.map((fileId) => failed(fileId, 'notPermitted'))])

		const bytes = recordText(record).length * 2

		expect(bytes).toBeGreaterThan(400_000)
		expect(bytes).toBeLessThan(1_000_000)
	})

	// spec: MOVE-003.11
	it('reads back a stored record with its counts', () => {
		const record = interruptedRecord(recordText(answered()), AT + 60)

		expect(record).not.toBeNull()
		expect(recordCounts(record!)).toEqual({ moved: 2, failed: 2, notStarted: 1 })
	})

	// spec: MOVE-003.13
	it.each([
		['older than 24 hours', recordText(answered()), AT + MOVE_RECORD_MAX_AGE_S + 1],
		['of another version', '{"v":2,"at":1800000000,"p":[5],"m":[1],"f":{}}', AT],
		['broken text', '{"v":1,"at":', AT],
		['not an object', '[1]', AT],
		['with a non-numeric id', '{"v":1,"at":1800000000,"p":["5"],"m":[],"f":{}}', AT],
		['with an unknown result', '{"v":1,"at":1800000000,"p":[5],"m":[],"f":{"gone":[3]}}', AT],
		['without a file not started', '{"v":1,"at":1800000000,"p":[],"m":[1],"f":{"changed":[3]}}', AT],
	])('reads no interrupted move from a record %s', (_, text, now) => {
		expect(interruptedRecord(text, now)).toBeNull()
	})

	// spec: MOVE-003.13
	it('keeps a record exactly 24 hours old', () => {
		expect(interruptedRecord(recordText(answered()), AT + MOVE_RECORD_MAX_AGE_S)).not.toBeNull()
	})

	// spec: MOVE-003.12
	it('names the failed and not started files from the listing by file id, the others as unlisted; not started has no result', () => {
		const [, single] = picturesOf([listingEntry(2, '/In/A.JPG'), listingEntry(3, '/In/B.JPG')]) as [Picture<ListingEntry>, Picture<ListingEntry>]
		const rows = interruptedRows(answered(), filesOf(single))

		expect(rows.map(({ fileId, file, result }) => [fileId, file?.entry.path ?? null, result])).toEqual([[3, '/In/B.JPG', 'changed'], [4, null, 'failed'], [5, null, null]])
	})

	// spec: MOVE-003.9
	it('keys the record by user', () => {
		expect(moveRecordKey('anna')).toBe('honeycomb.move-record.anna')
	})
})

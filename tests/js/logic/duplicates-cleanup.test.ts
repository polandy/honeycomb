// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateGroup } from '../../../src/logic/duplicates.ts'

import { describe, expect, it } from 'vitest'
import { cleanupReport, groupResultOf, removalOf, trashRequestOf } from '../../../src/logic/duplicates-cleanup.ts'
import { copy, group, lockedCopy } from '../duplicates-fixtures.ts'

const f = (fileId: number, name: string, role: 'raw' | 'rendered' | 'sidecar', size = 10) => ({ fileId, name, size, etag: `e${fileId}`, role })

/** Three copies: 0 a pair with a sidecar (sidecar listed first), 1 a JPEG, 2 a JPEG of 30 bytes. */
const three: DuplicateGroup = group('g', {
	keeper: 0,
	copies: [copy(1, f(3, 'a.jpg.xmp', 'sidecar'), f(2, 'a.cr3', 'raw'), f(1, 'a.jpg', 'rendered')), copy(4, f(4, 'b.jpg', 'rendered')), copy(5, f(5, 'c.jpg', 'rendered', 30), f(6, 'c.jpg.xmp', 'sidecar'))],
})

describe('removalOf', () => {
	// spec: DUPLICATES-006.13
	it('never sends a locked copy, and nothing when only locked copies are left out', () => {
		const withLock = group('l', { keeper: 0, copies: [copy(1, f(1, 'a.jpg', 'rendered')), lockedCopy(2, 'Diashow Rom', f(2, 'b.jpg', 'rendered')), copy(3, f(3, 'c.jpg', 'rendered'))] })
		expect(removalOf(withLock, [0])).toEqual({ group: withLock, keeper: 0, removed: [2] })
		expect(removalOf(withLock, [0, 2])).toBeNull()
	})

	// spec: DUPLICATES-006.4
	it('keeps the suggested keeper and removes the copies not kept', () => {
		expect(removalOf(three, [0])).toEqual({ group: three, keeper: 0, removed: [1, 2] })
	})

	// spec: DUPLICATES-006.4
	it('merges into the suggested keeper while it is kept, else into the first kept copy', () => {
		expect(removalOf(three, [2, 0])?.keeper).toBe(0)
		expect(removalOf(three, [2, 1])).toEqual({ group: three, keeper: 1, removed: [0] })
	})

	// spec: DUPLICATES-006.4
	it('removes nothing when no copy or every copy is kept', () => {
		expect(removalOf(three, [])).toBeNull()
		expect(removalOf(three, [0, 1, 2])).toBeNull()
	})
})

describe('trashRequestOf', () => {
	// spec: DUPLICATES-006.6
	it('sends the keeper photo files lead first and each removed copy whole, lead first', () => {
		expect(trashRequestOf(removalOf(three, [0])!)).toEqual({
			tier: 'exact',
			keeper: [{ fileId: 1, etag: 'e1' }, { fileId: 2, etag: 'e2' }],
			copies: [[{ fileId: 4, etag: 'e4' }], [{ fileId: 5, etag: 'e5' }, { fileId: 6, etag: 'e6' }]],
		})
	})
})

describe('the tier of the trash request', () => {
	// spec: DUPLICATES-006.24
	it('is not exact when the user keeps a copy without the RAW that a removed copy holds', () => {
		expect(trashRequestOf({ group: three, keeper: 1, removed: [0] }).tier).toBe('same')
		expect(trashRequestOf({ group: three, keeper: 1, removed: [2] }).tier).toBe('exact')
		expect(trashRequestOf({ group: three, keeper: 0, removed: [1, 2] }).tier).toBe('exact')
		expect(trashRequestOf({ group: { ...three, tier: 'same' }, keeper: 0, removed: [1] }).tier).toBe('same')
	})
})

describe('groupResultOf', () => {
	const removal = removalOf(three, [0])!

	// spec: DUPLICATES-006.10
	it('counts a group whose copies all went as cleaned, with their bytes and file ids', () => {
		const result = groupResultOf(removal, [[{ fileId: 4, result: 'trashed' }], [{ fileId: 5, result: 'trashed' }, { fileId: 6, result: 'trashed' }]])

		expect(result).toEqual({ removal, outcome: 'cleaned', copies: 2, bytes: 50, trashed: [[4], [5, 6]], failed: [] })
	})

	// spec: DUPLICATES-006.7
	it('reads keeperChanged as changed since the scan', () => {
		expect(groupResultOf(removal, [[{ fileId: 4, result: 'keeperChanged' }], [{ fileId: 5, result: 'keeperChanged' }, { fileId: 6, result: 'keeperChanged' }]]).outcome).toBe('changed')
	})

	// spec: DUPLICATES-006.10
	it('reads any other file failure as failed and keeps what did go for Restore', () => {
		const result = groupResultOf(removal, [[{ fileId: 4, result: 'trashed' }], [{ fileId: 5, result: 'noTrashBin' }, { fileId: 6, result: 'skipped' }]])

		expect(result).toEqual({ removal, outcome: 'failed', copies: 1, bytes: 10, trashed: [[4]], failed: [{ fileId: 5, name: 'c.jpg', result: 'noTrashBin' }, { fileId: 6, name: 'c.jpg.xmp', result: 'skipped' }] })
	})

	// spec: DUPLICATES-006.10, LOUPE-005.21
	it('lists no file of a group whose keeper changed, and reads an unknown result as failed', () => {
		expect(groupResultOf(removal, [[{ fileId: 4, result: 'keeperChanged' }], [{ fileId: 5, result: 'keeperChanged' }, { fileId: 6, result: 'keeperChanged' }]]).failed).toEqual([])
		expect(groupResultOf(removal, [[{ fileId: 4, result: 'trashed' }], [{ fileId: 5, result: 'trashed' }, { fileId: 6, result: 'brandNew' }]]).failed).toEqual([{ fileId: 6, name: 'c.jpg.xmp', result: 'failed' }])
	})
})

describe('cleanupReport', () => {
	const removal = removalOf(three, [0])!

	// spec: DUPLICATES-006.10
	it('sums the cleaned groups and lists the skipped ones', () => {
		const cleaned = { removal, outcome: 'cleaned' as const, copies: 2, bytes: 50, trashed: [[4], [5, 6]], failed: [] }
		const changed = { removal, outcome: 'changed' as const, copies: 0, bytes: 0, trashed: [], failed: [] }
		const partly = { removal, outcome: 'failed' as const, copies: 1, bytes: 10, trashed: [[4]], failed: [] }

		expect(cleanupReport([cleaned, changed, partly])).toEqual({ groups: 1, copies: 3, bytes: 60, skipped: [changed, partly], restorable: [[4], [5, 6], [4]] })
	})

	it('is empty for no group', () => {
		expect(cleanupReport([])).toEqual({ groups: 0, copies: 0, bytes: 0, skipped: [], restorable: [] })
	})
})

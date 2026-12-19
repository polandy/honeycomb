// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateFile, DuplicateGroup } from '../../../src/logic/duplicates.ts'

import { describe, expect, it } from 'vitest'
import { removalOf } from '../../../src/logic/duplicates-cleanup.ts'
import { folderSums, keptFolders, pairReview } from '../../../src/logic/duplicates-review.ts'
import { copy, group } from '../duplicates-fixtures.ts'
import { pair } from '../folder-pairs-fixtures.ts'

const TRIP = 'Photos/2020/2020-08 Gardasee'
const BACKUP = 'Photos/Handy-Backup 2020/DCIM/Camera'
const EXPORT = 'Photos/Export'

const f = (fileId: number, size: number, role: DuplicateFile['role'] = 'rendered'): DuplicateFile => ({ fileId, name: `IMG_${fileId}.jpg`, size, etag: `e${fileId}`, role })
const at = (folder: string, lead: number, ...files: DuplicateFile[]) => ({ ...copy(lead, ...files), folder })

/** A group of a copy per folder, the first the suggested keeper. */
function inFolders(id: string, folders: readonly string[], over: Partial<DuplicateGroup> = {}): DuplicateGroup {
	return group(id, { copies: folders.map((folder, index) => at(folder, index + 1, f(index + 1, 100 * (index + 1)))), ...over })
}

const suggested = (g: DuplicateGroup) => (g.keeper === null ? [] : [g.keeper])

describe('folderSums', () => {
	// spec: DUPLICATES-006.16
	it('sums the copies, files and bytes per source folder, the most copies first', () => {
		const removals = [
			removalOf(group('a', { copies: [at(TRIP, 1, f(1, 10)), at(BACKUP, 2, f(2, 300), f(3, 5, 'sidecar'))] }), [0])!,
			removalOf(group('b', { copies: [at(TRIP, 4, f(4, 10)), at(BACKUP, 5, f(5, 200)), at(EXPORT, 6, f(6, 50))] }), [0])!,
		]

		expect(folderSums(removals)).toEqual([
			{ folder: BACKUP, copies: 2, files: 3, bytes: 505 },
			{ folder: EXPORT, copies: 1, files: 1, bytes: 50 },
		])
		expect(keptFolders(removals)).toEqual([{ folder: TRIP, keepers: 2 }])
	})

	// spec: DUPLICATES-006.16
	it('orders folders of one count by name and sums nothing for no removal', () => {
		const removals = [
			removalOf(group('a', { copies: [at(BACKUP, 1, f(1, 1)), at(TRIP, 2, f(2, 2))] }), [0])!,
			removalOf(group('b', { copies: [at(TRIP, 3, f(3, 3)), at(EXPORT, 4, f(4, 4))] }), [0])!,
		]

		expect(folderSums(removals).map(({ folder }) => folder)).toEqual([TRIP, EXPORT])
		expect(keptFolders(removals).map(({ folder }) => folder)).toEqual([TRIP, BACKUP])
		expect([folderSums([]), keptFolders([])]).toEqual([[], []])
	})
})

describe('pairReview', () => {
	const ruled = pair('p', { state: 'rule', keep: 'a' })
	const follows = inFolders('follows', [TRIP, BACKUP])
	const decide = inFolders('decide', [TRIP, BACKUP], { status: 'decide', keeper: null })
	const third = inFolders('third', [EXPORT, TRIP, BACKUP])
	const elsewhere = inFolders('elsewhere', [TRIP, EXPORT])

	// spec: DUPLICATES-007.14
	it('takes the clear groups of the pair whose keeper lies in the kept folder, and counts the others as staying', () => {
		const review = pairReview([follows, decide, third, elsewhere], ruled, suggested)

		expect(review.removals.map((removal) => [removal.group.id, removal.keeper, removal.removed])).toEqual([['follows', 0, [1]]])
		expect(review.stay).toBe(2)
	})

	// spec: DUPLICATES-007.14
	it('takes the copies as the marks stand and leaves a group whose copies are all kept', () => {
		const keepAll = (g: DuplicateGroup) => g.copies.map((_, index) => index)

		expect(pairReview([follows], ruled, keepAll)).toEqual({ removals: [], stay: 1 })
	})

	// spec: DUPLICATES-007.14
	it('takes no group without a rule, and keeps the other side for a rule on b', () => {
		expect(pairReview([follows], pair('p'), suggested)).toEqual({ removals: [], stay: 1 })
		expect(pairReview([follows], pair('p', { state: 'rule', keep: 'b' }), suggested).removals).toEqual([])
		const backupKept = inFolders('backup-kept', [BACKUP, TRIP])
		expect(pairReview([backupKept], pair('p', { state: 'rule', keep: 'b' }), suggested).removals.map((removal) => removal.group.id)).toEqual(['backup-kept'])
	})
})

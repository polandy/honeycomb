// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateCopy, DuplicateGroup, DuplicateTier } from './duplicates.ts'

import { goes } from './duplicates-choice.ts'
import { leadFile } from './duplicates.ts'

/** A group to clean up: the copy that takes the merge and the copies that go to the trash bin (DUPLICATES-006.4). */
export interface DuplicateRemoval {
	readonly group: DuplicateGroup
	readonly keeper: number
	readonly removed: readonly number[]
}

/** One file of the trash request, with the etag the group showed. */
export interface DuplicateTrashFile {
	readonly fileId: number
	readonly etag: string
}

/** One group of `POST /duplicates/trash`: the keeper's photo files and each removed copy, lead first (DUPLICATES-006.6). */
export interface DuplicateTrashGroup {
	readonly tier: DuplicateTier
	readonly keeper: readonly DuplicateTrashFile[]
	readonly copies: readonly (readonly DuplicateTrashFile[])[]
}

/** What the server answered for one file. */
export interface DuplicateTrashAnswer {
	readonly fileId: number
	readonly result: string
}

/** How a group ended: all its copies gone, its keeper changed, its merge not written, or a file not moved. */
export type GroupOutcome = 'cleaned' | 'changed' | 'mergeFailed' | 'failed'

/** The end of one group: its outcome, the copies and bytes that went whole, and the file ids moved per copy, for *Restore*. */
export interface GroupResult {
	readonly removal: DuplicateRemoval
	readonly outcome: GroupOutcome
	readonly copies: number
	readonly bytes: number
	readonly trashed: readonly (readonly number[])[]
}

/** What a cleanup run did, for its report (DUPLICATES-006.10). */
export interface CleanupReport {
	readonly groups: number
	readonly copies: number
	readonly bytes: number
	readonly skipped: readonly GroupResult[]
	readonly restorable: readonly (readonly number[])[]
}

const TRASHED = 'trashed'
const KEEPER_CHANGED = 'keeperChanged'

/** The removal of the group for the kept copies: the suggested keeper takes the merge while kept, else the first kept copy; null when nothing would go or nothing stays. */
export function removalOf(group: DuplicateGroup, kept: readonly number[]): DuplicateRemoval | null {
	const removed = group.copies.map((_, index) => index).filter((index) => goes(group, kept, index))
	if (kept.length === 0 || removed.length === 0) {
		return null
	}
	const keeper = group.keeper !== null && kept.includes(group.keeper) ? group.keeper : Math.min(...kept)
	return { group, keeper, removed }
}

/** The copy's files, lead first, as the server takes them. */
function leadFirst(copy: DuplicateCopy, photosOnly: boolean): DuplicateTrashFile[] {
	const lead = leadFile(copy)
	const rest = copy.files.filter((file) => file !== lead && !(photosOnly && file.role === 'sidecar'))
	return [...(lead === null ? [] : [lead]), ...rest].map(({ fileId, etag }) => ({ fileId, etag }))
}

/** The trash request of a removal: the keeper's photo files to check, each removed copy with its sidecars. */
export function trashRequestOf(removal: DuplicateRemoval): DuplicateTrashGroup {
	const { group } = removal
	return {
		tier: group.tier,
		keeper: leadFirst(group.copies[removal.keeper]!, true),
		copies: removal.removed.map((index) => leadFirst(group.copies[index]!, false)),
	}
}

/** The group's end from the server's answer, copy by copy in the order sent. */
export function groupResultOf(removal: DuplicateRemoval, answer: readonly (readonly DuplicateTrashAnswer[])[]): GroupResult {
	const sizes = new Map(removal.group.copies.flatMap((copy) => copy.files.map((file) => [file.fileId, file.size] as const)))
	const trashed = answer.map((copy) => copy.filter((file) => file.result === TRASHED).map((file) => file.fileId)).filter((ids) => ids.length > 0)
	const whole = answer.filter((copy) => copy.every((file) => file.result === TRASHED))
	const all = answer.flat()
	const outcome: GroupOutcome = whole.length === answer.length ? 'cleaned' : all.some((file) => file.result === KEEPER_CHANGED) ? 'changed' : 'failed'
	const bytes = trashed.flat().reduce((sum, fileId) => sum + (sizes.get(fileId) ?? 0), 0)
	return { removal, outcome, copies: whole.length, bytes, trashed }
}

/** The report of the run: the groups cleaned, the copies and bytes moved, the groups skipped and what *Restore* puts back. */
export function cleanupReport(results: readonly GroupResult[]): CleanupReport {
	return {
		groups: results.filter((result) => result.outcome === 'cleaned').length,
		copies: results.reduce((sum, result) => sum + result.copies, 0),
		bytes: results.reduce((sum, result) => sum + result.bytes, 0),
		skipped: results.filter((result) => result.outcome !== 'cleaned'),
		restorable: results.flatMap((result) => result.trashed),
	}
}

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateCopy, DuplicateGroup, DuplicateTier } from './duplicates.ts'
import type { ServerTrashFailure } from './trash-report.ts'

import { goes, keptCopies } from './duplicates-choice.ts'
import { FILE_ROLE, leadFile, SAME_IMAGE } from './duplicates.ts'
import { isServerTrashFailure } from './trash-report.ts'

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

/** A file the server left where it was, by name, with why (DUPLICATES-006.10). */
export interface UnmovedFile {
	readonly fileId: number
	readonly name: string
	readonly result: ServerTrashFailure
}

/** The end of one group: its outcome, the copies and bytes that went whole, the file ids moved per copy, for *Restore*, and the files that did not move. */
export interface GroupResult {
	readonly removal: DuplicateRemoval
	readonly outcome: GroupOutcome
	readonly copies: number
	readonly bytes: number
	readonly trashed: readonly (readonly number[])[]
	/** Empty for a group whose keeper changed: its files stay as a whole. */
	readonly failed: readonly UnmovedFile[]
}

/** What a cleanup run did, for its report (DUPLICATES-006.10). */
export interface CleanupReport {
	readonly groups: number
	readonly copies: number
	readonly bytes: number
	readonly skipped: readonly GroupResult[]
	readonly restorable: readonly (readonly number[])[]
}

/** The reason of the `400` the server answers for a removed copy in a selection folder (DUPLICATES-006.12), and the run's problem then. */
export const CLEANUP_LOCKED = 'locked'

/** The phase of a run whose copies a restore put back. */
export const CLEANUP_RESTORED = 'restored'

const TRASHED = 'trashed'
const KEEPER_CHANGED = 'keeperChanged'
const FAILED = 'failed'

/** The removal of the group for the kept copies: the suggested keeper takes the merge while kept, else the first kept copy; null when nothing would go or nothing stays. */
export function removalOf(group: DuplicateGroup, kept: readonly number[]): DuplicateRemoval | null {
	const removed = group.copies.map((_, index) => index).filter((index) => goes(group, kept, index))
	if (kept.length === 0 || removed.length === 0) {
		return null
	}
	const keeper = group.keeper !== null && kept.includes(group.keeper) ? group.keeper : Math.min(...kept)
	return { group, keeper, removed }
}

/** The removal of the group's suggested choice, as the group view moves it (LOUPE-005.19). */
export function suggestedRemoval(group: DuplicateGroup): DuplicateRemoval | null {
	return removalOf(group, keptCopies(group, undefined))
}

/** The copy's files, lead first, as the server takes them. */
function leadFirst(copy: DuplicateCopy, photosOnly: boolean): DuplicateTrashFile[] {
	const lead = leadFile(copy)
	const rest = copy.files.filter((file) => file !== lead && !(photosOnly && file.role === 'sidecar'))
	return [...(lead === null ? [] : [lead]), ...rest].map(({ fileId, etag }) => ({ fileId, etag }))
}

/** The tier the server checks: not `exact` when the user keeps a copy without the RAW that a removed one holds (DUPLICATES-006.24). */
function tierOf({ group, keeper, removed }: DuplicateRemoval): DuplicateTier {
	const hasRaw = (index: number) => group.copies[index]!.files.some((file) => file.role === FILE_ROLE.RAW)
	return !hasRaw(keeper) && removed.some(hasRaw) ? SAME_IMAGE : group.tier
}

/** The trash request of a removal: the keeper's photo files to check, each removed copy with its sidecars. */
export function trashRequestOf(removal: DuplicateRemoval): DuplicateTrashGroup {
	const { group } = removal
	return {
		tier: tierOf(removal),
		keeper: leadFirst(group.copies[removal.keeper]!, true),
		copies: removal.removed.map((index) => leadFirst(group.copies[index]!, false)),
	}
}

/** The group's end from the server's answer, copy by copy in the order sent. */
export function groupResultOf(removal: DuplicateRemoval, answer: readonly (readonly DuplicateTrashAnswer[])[]): GroupResult {
	const files = new Map(removal.group.copies.flatMap((copy) => copy.files.map((file) => [file.fileId, file] as const)))
	const trashed = answer.map((copy) => copy.filter((file) => file.result === TRASHED).map((file) => file.fileId)).filter((ids) => ids.length > 0)
	const whole = answer.filter((copy) => copy.every((file) => file.result === TRASHED))
	const all = answer.flat()
	const keeperChanged = all.some((file) => file.result === KEEPER_CHANGED)
	const outcome: GroupOutcome = whole.length === answer.length ? 'cleaned' : keeperChanged ? 'changed' : 'failed'
	const bytes = trashed.flat().reduce((sum, fileId) => sum + (files.get(fileId)?.size ?? 0), 0)
	const failed = keeperChanged
		? []
		: all.filter((file) => file.result !== TRASHED).map(({ fileId, result }) => ({ fileId, name: files.get(fileId)?.name ?? String(fileId), result: isServerTrashFailure(result) ? result : FAILED }))
	return { removal, outcome, copies: whole.length, bytes, trashed, failed }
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

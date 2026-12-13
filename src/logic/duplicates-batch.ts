// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateRemoval } from './duplicates-cleanup.ts'
import type { DuplicateGroup } from './duplicates.ts'

import { removalOf } from './duplicates-cleanup.ts'

/** The copies marked *Keep* of a group. */
export type KeptOf = (group: DuplicateGroup) => readonly number[]

/** What a batch moves to the trash bin. */
export interface BatchTotals {
	readonly groups: number
	readonly copies: number
	readonly files: number
	readonly bytes: number
}

/** Whether a batch may take a group: it is clear and the kept copies leave one to remove (DUPLICATES-007.1). */
export function isBatchable(group: DuplicateGroup, kept: readonly number[]): boolean {
	return group.status === 'clear' && removalOf(group, kept) !== null
}

/** The ids of the batchable groups, in list order (*Select all suggested*). */
export function suggestedIds(groups: readonly DuplicateGroup[], kept: KeptOf): string[] {
	return groups.filter((group) => isBatchable(group, kept(group))).map((group) => group.id)
}

/** The removals of the ticked batchable groups, in list order. */
export function batchRemovals(groups: readonly DuplicateGroup[], ticked: ReadonlySet<string>, kept: KeptOf): DuplicateRemoval[] {
	return groups.filter((group) => ticked.has(group.id) && group.status === 'clear').flatMap((group) => removalOf(group, kept(group)) ?? [])
}

/** The groups, copies, files (sidecars included) and bytes the removals move. */
export function batchTotals(removals: readonly DuplicateRemoval[]): BatchTotals {
	const files = removals.flatMap((removal) => removal.removed.flatMap((index) => removal.group.copies[index]!.files))
	return {
		groups: removals.length,
		copies: removals.reduce((sum, removal) => sum + removal.removed.length, 0),
		files: files.length,
		bytes: files.reduce((sum, file) => sum + file.size, 0),
	}
}

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateRemoval } from './duplicates-cleanup.ts'
import type { DuplicateGroup } from './duplicates.ts'
import type { FolderPair } from './folder-pairs.ts'

import { isBatchable } from './duplicates-batch.ts'
import { removalOf } from './duplicates-cleanup.ts'
import { pairGroups } from './folder-pairs.ts'

/** What a removal takes from one source folder (DUPLICATES-006.16). */
export interface FolderSum {
	readonly folder: string
	readonly copies: number
	readonly files: number
	readonly bytes: number
}

/** A folder whose copies are kept and take the merge, with how many. */
export interface KeptFolder {
	readonly folder: string
	readonly keepers: number
}

/** What *Review and move…* on a pair takes: the removals of the groups that follow its rule, and how many of its groups stay (DUPLICATES-007.14). */
export interface PairReview {
	readonly removals: readonly DuplicateRemoval[]
	readonly stay: number
}

/** The removals summed per source folder, the folder with the most copies first, then by name. */
export function folderSums(removals: readonly DuplicateRemoval[]): FolderSum[] {
	const sums = new Map<string, { copies: number, files: number, bytes: number }>()
	for (const removal of removals) {
		for (const index of removal.removed) {
			const copy = removal.group.copies[index]!
			const sum = sums.get(copy.folder) ?? { copies: 0, files: 0, bytes: 0 }
			sums.set(copy.folder, { copies: sum.copies + 1, files: sum.files + copy.files.length, bytes: sum.bytes + copy.files.reduce((total, file) => total + file.size, 0) })
		}
	}
	return [...sums].map(([folder, sum]) => ({ folder, ...sum })).toSorted((a, b) => b.copies - a.copies || a.folder.localeCompare(b.folder))
}

/** The folders of the copies that take the merge, the most first, then by name. */
export function keptFolders(removals: readonly DuplicateRemoval[]): KeptFolder[] {
	const kept = new Map<string, number>()
	for (const removal of removals) {
		const folder = removal.group.copies[removal.keeper]!.folder
		kept.set(folder, (kept.get(folder) ?? 0) + 1)
	}
	return [...kept].map(([folder, keepers]) => ({ folder, keepers })).toSorted((a, b) => b.keepers - a.keepers || a.folder.localeCompare(b.folder))
}

/** The pair's groups that follow its stored rule: clear, the suggested keeper in the kept folder and a copy to remove as the marks stand; none without a rule. */
export function pairReview(groups: readonly DuplicateGroup[], pair: FolderPair, kept: (group: DuplicateGroup) => readonly number[]): PairReview {
	const inPair = pairGroups(groups, pair)
	const keptPath = pair.keep === null ? null : pair[pair.keep].path
	const removals = keptPath === null
		? []
		: inPair.flatMap((group) => {
				const keeper = group.keeper === null ? null : group.copies[group.keeper]
				const marks = kept(group)
				const removal = keeper?.folder === keptPath && isBatchable(group, marks) ? removalOf(group, marks) : null
				return removal === null ? [] : [removal]
			})
	return { removals, stay: inPair.length - removals.length }
}

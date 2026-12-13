// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateCopy, DuplicateGroup } from './duplicates.ts'

/** What the group detail says about a copy: kept, to be removed, or not yet chosen. */
export type Verdict = 'keep' | 'remove' | 'undecided'

/** The copies of a group to keep: the user's override, else the suggested keeper, else none. */
export function keptCopies(group: DuplicateGroup, override: readonly number[] | undefined): readonly number[] {
	return override ?? (group.keeper === null ? [] : [group.keeper])
}

/** The verdict on copy `index` when `kept` stays; nothing is removed while nothing is kept. */
export function verdictOf(kept: readonly number[], index: number): Verdict {
	if (kept.includes(index)) {
		return 'keep'
	}
	return kept.length === 0 ? 'undecided' : 'remove'
}

/** Keeping exactly one copy, the swap of *Keep this one instead*. */
export function keepInstead(index: number): number[] {
	return [index]
}

/** Keeping every copy: *Keep all* for this run. */
export function keepAll(group: DuplicateGroup): number[] {
	return group.copies.map((_copy, index) => index)
}

/** Keeps a removed copy too, or removes a kept one; the last kept copy stays (the last copy is never removed). */
export function toggleCopy(kept: readonly number[], index: number): number[] {
	if (!kept.includes(index)) {
		return [...kept, index].sort((a, b) => a - b)
	}
	return kept.length === 1 ? [...kept] : kept.filter((each) => each !== index)
}

/** The bytes of all files of a copy, sidecars included. */
export function copyBytes(copy: DuplicateCopy): number {
	return copy.files.reduce((sum, file) => sum + file.size, 0)
}

/** The bytes the copies that are not kept would free, null while nothing is kept. */
export function removedBytes(group: DuplicateGroup, kept: readonly number[]): number | null {
	if (kept.length === 0) {
		return null
	}
	return group.copies.reduce((sum, copy, index) => sum + (kept.includes(index) ? 0 : copyBytes(copy)), 0)
}

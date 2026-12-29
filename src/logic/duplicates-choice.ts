// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateCopy, DuplicateGroup, KeptReason } from './duplicates.ts'

import { needsDecision } from './duplicates.ts'

/** What the group detail says about a copy: kept, to be removed, not yet chosen, or locked in a selection folder. */
export const VERDICT = { KEEP: 'keep', REMOVE: 'remove', UNDECIDED: 'undecided', LOCKED: 'locked' } as const

/** One of the verdicts, or why the copy stays whatever is kept. */
export type Verdict = typeof VERDICT[keyof typeof VERDICT] | KeptReason

/** The reasons of a copy that is a digiKam version, or whose edit history could not be read. */
const VERSION_REASONS: readonly (KeptReason | null)[] = ['version', 'unreadable']

/** The copies of a group to keep: the user's override, else the suggested keeper, else none. */
export function keptCopies(group: DuplicateGroup, override: readonly number[] | undefined): readonly number[] {
	return override ?? (group.keeper === null ? [] : [group.keeper])
}

/** The verdict on copy `index` when `kept` stays; nothing is removed while nothing is kept, a locked copy or one that `stays` never (DUPLICATES-006); a digiKam version says so even when kept. */
export function verdictOf(kept: readonly number[], index: number, locked = false, stays: KeptReason | null = null): Verdict {
	if (kept.includes(index) && !VERSION_REASONS.includes(stays)) {
		return VERDICT.KEEP
	}
	if (locked) {
		return VERDICT.LOCKED
	}
	if (stays !== null) {
		return stays
	}
	return kept.length === 0 ? VERDICT.UNDECIDED : VERDICT.REMOVE
}

/** Whether copy `index` goes when `kept` stays: not kept, not locked and free to go. */
export function goes(group: DuplicateGroup, kept: readonly number[], index: number): boolean {
	const copy = group.copies[index]!
	return !kept.includes(index) && !copy.locked && copy.kept === null
}

/** Keeping exactly one copy, the swap of *Keep this one instead*. */
export function keepInstead(index: number): number[] {
	return [index]
}

/** Whether a copy is, or may be, a digiKam version: it stays without a choice and lets no other copy go (DUPLICATES-002.23). */
export function isVersion(copy: DuplicateCopy): boolean {
	return VERSION_REASONS.includes(copy.kept)
}

/** Keeping every copy: *Keep all* for this run; the versions stay by themselves, unless there is nothing else. */
export function keepAll(group: DuplicateGroup): number[] {
	const every = group.copies.map((_copy, index) => index)
	const chosen = every.filter((index) => !isVersion(group.copies[index]!))
	return chosen.length === 0 ? every : chosen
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
	return group.copies.reduce((sum, copy, index) => sum + (goes(group, kept, index) ? copyBytes(copy) : 0), 0)
}

/** Whether copy `index` is the suggested keeper of a clear group. */
export function isSuggested(group: DuplicateGroup, index: number): boolean {
	return group.keeper === index && !needsDecision(group)
}

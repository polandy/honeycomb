// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from '../logic/decision.ts'
import type { FolderKind } from '../logic/folder-pairs.ts'
import type { GroupFlagStep } from '../logic/lookalike-flags.ts'
import type { ScopeCount, ScopePart, SimilarPhoto } from '../logic/lookalike-group.ts'

import { closenessOf } from '../logic/lookalike-group.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400

/** The closeness words (LOUPE-005.9). */
const CLOSENESS_WORDS = {
	almost: () => t('honeycomb', 'Almost the same'),
	very: () => t('honeycomb', 'Very close'),
	close: () => t('honeycomb', 'Close'),
} as const

/** The lock words of a kind other than a selection folder. */
const LOCK_WORDS: Readonly<Partial<Record<FolderKind, () => string>>> = {
	slideshow: () => t('honeycomb', 'Locked: slideshow folder'),
}

/** The words of each scope chip, without and with its counts (LOUPE-005.10). */
const SCOPE_WORDS: Readonly<Record<ScopePart, { name: () => string, counted: (count: ScopeCount) => string }>> = {
	own: { name: () => t('honeycomb', 'This folder'), counted: (count) => t('honeycomb', 'This folder ({photos})', { photos: formatNumber(count.photos) }, undefined, PLAIN_TEXT) },
	siblings: { name: () => t('honeycomb', 'Sibling folders'), counted: (count) => t('honeycomb', 'Sibling folders ({folders} · {photos})', { folders: formatNumber(count.folders), photos: formatNumber(count.photos) }, undefined, PLAIN_TEXT) },
	parent: { name: () => t('honeycomb', 'Parent folder'), counted: (count) => t('honeycomb', 'Parent folder ({photos})', { photos: formatNumber(count.photos) }, undefined, PLAIN_TEXT) },
}

/** How close a similar photo is, in words. */
export function closenessText(bits: number): string {
	return CLOSENESS_WORDS[closenessOf(bits)]()
}

/** The time from the shown photo, "+3 s", "−4 min", "+2 h" or "other day"; empty without a capture time. */
export function offsetText(seconds: number | null): string {
	if (seconds === null) {
		return ''
	}
	const size = Math.abs(seconds)
	if (size >= DAY) {
		return t('honeycomb', 'other day')
	}
	const sign = seconds < 0 ? '−' : '+'
	if (size < MINUTE) {
		return t('honeycomb', '{sign}{count} s', { sign, count: formatNumber(size) }, undefined, PLAIN_TEXT)
	}
	if (size < HOUR) {
		return t('honeycomb', '{sign}{count} min', { sign, count: formatNumber(Math.floor(size / MINUTE)) }, undefined, PLAIN_TEXT)
	}
	return t('honeycomb', '{sign}{count} h', { sign, count: formatNumber(Math.floor(size / HOUR)) }, undefined, PLAIN_TEXT)
}

/** A scope chip's words with the answer's counts of its part, its name alone without them. */
export function scopeChipText(part: ScopePart, count: ScopeCount | undefined): string {
	const words = SCOPE_WORDS[part]
	return count === undefined ? words.name() : words.counted(count)
}

/** How close and when a similar photo is, "Almost the same · +3 s" (LOUPE-005.9). */
export function similarLine(photo: SimilarPhoto): string {
	const offset = offsetText(photo.offset)
	const closeness = closenessText(photo.bits)
	return offset === '' ? closeness : t('honeycomb', '{closeness} · {offset}', { closeness, offset }, undefined, PLAIN_TEXT)
}

/** The marks of a similar photo in words: *Series*, its folder's lock, a done folder. */
export function similarMarks(photo: SimilarPhoto): string[] {
	return [
		...(photo.series ? [t('honeycomb', 'Series')] : []),
		...(photo.locked ? [LOCK_WORDS[photo.kind]?.() ?? t('honeycomb', 'Locked: selection folder')] : []),
		...(photo.done ? [t('honeycomb', 'In a done folder')] : []),
	]
}

/** What one picture's flag step says, "Rejected IMG_1.JPG". */
const FLAGGED_WORDS: Readonly<Record<Flag, (name: string) => string>> = {
	picked: (name) => t('honeycomb', 'Picked {name}', { name }, undefined, PLAIN_TEXT),
	rejected: (name) => t('honeycomb', 'Rejected {name}', { name }, undefined, PLAIN_TEXT),
	unflagged: (name) => t('honeycomb', 'Unflagged {name}', { name }, undefined, PLAIN_TEXT),
}

/** A group flag step in words, for its toast (LOUPE-005.15). */
export function stepText(step: GroupFlagStep): string {
	const [first] = step.changes
	if (step.picked !== null && step.changes.length > 1) {
		const count = step.changes.length - 1
		return t('honeycomb', 'Picked {name}, rejected {count}', { name: step.picked.name, count: formatNumber(count) }, undefined, PLAIN_TEXT)
	}
	if (step.changes.length === 1 && first !== undefined) {
		return FLAGGED_WORDS[first.after.flag](first.target.name)
	}
	return n('honeycomb', 'Rejected {count} photo', 'Rejected {count} photos', step.changes.length, { count: formatNumber(step.changes.length) }, PLAIN_TEXT)
}

/** The toast of an undone group step. */
export const undoneText = (step: GroupFlagStep) => t('honeycomb', 'Undone: {step}', { step: stepText(step) }, undefined, PLAIN_TEXT)

/** The error toast of a group save that failed and was put back (LOUPE-005.17). */
export const flagsFailedText = () => t('honeycomb', 'Could not save the flags. They were put back.')

/** The error toast of pictures the server skipped and the group put back (LOUPE-005.17). */
export const flagsSkippedText = (count: number) => n('honeycomb', '{count} photo could not be flagged and was put back.', '{count} photos could not be flagged and were put back.', count, { count: formatNumber(count) }, PLAIN_TEXT)

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Verdict } from '../logic/duplicates-choice.ts'
import type { DuplicateGroup, DuplicateTier, KeeperRule, RunPhase } from '../logic/duplicates.ts'

import { keeperName, needsDecision } from '../logic/duplicates.ts'
import { countOfText } from '../shared/feedback-text.ts'
import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'

/** The tier chip's word. */
export function tierText(tier: DuplicateTier): string {
	return tier === 'exact' ? t('honeycomb', 'Exact copy') : t('honeycomb', 'Same image')
}

/** "3 copies". */
export function copiesText(count: number): string {
	return n('honeycomb', '{count} copy', '{count} copies', count, { count: formatNumber(count) })
}

/** "saves 18.4 MB"; nothing for a group without a keeper. */
export function savesText(bytes: number | null): string {
	return bytes === null ? '' : t('honeycomb', 'saves {size}', { size: formatFileSize(bytes) })
}

/** Why the rule chose the keeper, as the end of "Keeps IMG_1.jpg: …". */
function ruleText(rule: KeeperRule | null): string {
	switch (rule) {
		case 'folder':
			return t('honeycomb', 'is in the folder your rule keeps')
		case 'pair':
			return t('honeycomb', 'has a RAW')
		case 'original':
			return t('honeycomb', 'is the original')
		case 'pixels':
			return t('honeycomb', 'has the most pixels')
		case 'metadata':
			return t('honeycomb', 'has the most metadata')
		case 'oldest':
		case null:
			return t('honeycomb', 'is the oldest')
	}
}

/** Why a copy is the suggested keeper, or an empty text for any other copy. */
export function copyWhyText(group: DuplicateGroup, suggested: boolean): string {
	return suggested ? t('honeycomb', 'Suggested: {reason}', { reason: ruleText(group.rule) }) : ''
}

/** The screen-reader name of a copy row: "Copy 2 of 3: Photos/b.jpg, Remove". */
export function copyRowName(position: number, total: number, path: string, verdict: string): string {
	return t('honeycomb', '{position}: {path}, {verdict}', { position: copyPositionText(position, total), path, verdict })
}

/** The one line of a group: the keeper with its reason, or why there is none. */
export function groupLine(group: DuplicateGroup): string {
	if (group.status === 'decide') {
		return t('honeycomb', 'Needs a decision')
	}
	if (group.status === 'check') {
		return t('honeycomb', 'Check this one')
	}
	return t('honeycomb', 'Keeps {name}: {reason}', { name: keeperName(group) ?? '', reason: ruleText(group.rule) })
}

/** "Hashing 12,480 of 48,200 photos". */
export function runLine(done: number, total: number): string {
	return t('honeycomb', 'Hashing {count}', { count: countOfText(done, total, 'photos') })
}

/** "Sizes: 12,480 of 20,000" for one phase of the run. */
export function phaseText(phase: RunPhase, done: number, total: number): string {
	const counts = { done: formatNumber(done), total: formatNumber(total) }
	switch (phase) {
		case 'content':
			return t('honeycomb', 'Same-size files: {done} of {total}', counts)
		case 'rendered':
			return t('honeycomb', 'Photos: {done} of {total}', counts)
		case 'raw':
			return t('honeycomb', 'RAW-only photos: {done} of {total}', counts)
	}
}

/** The word of each verdict. */
const VERDICT_WORDS: Readonly<Record<Verdict, () => string>> = {
	keep: () => t('honeycomb', 'Keep'),
	remove: () => t('honeycomb', 'Remove'),
	undecided: () => t('honeycomb', 'Not chosen yet'),
	locked: () => t('honeycomb', 'Locked: selection folder'),
	version: () => t('honeycomb', 'Version, kept'),
	unreadable: () => t('honeycomb', 'Kept: its edit history could not be read'),
	notPermitted: () => t('honeycomb', 'Kept: you may not delete it'),
	noTrashBin: () => t('honeycomb', 'Kept: the trash bin would not keep it'),
	tooLarge: () => t('honeycomb', 'Kept: too large for the trash bin'),
}

/** The verdict line of a copy in the group detail. */
export function verdictText(verdict: Verdict): string {
	return VERDICT_WORDS[verdict]()
}

/** "6000 × 4000", or a dash for a copy without a known size. */
export function pixelsText(width: number | null, height: number | null): string {
	return width === null || height === null ? '–' : t('honeycomb', '{width} × {height}', { width: String(width), height: String(height) })
}

/** "Copy 2 of 3". */
function copyPositionText(position: number, total: number): string {
	return t('honeycomb', 'Copy {position} of {total}', { position: formatNumber(position), total: formatNumber(total) })
}

/** Why a group cannot be ticked for the batch; null when it can. */
export function untickableText(group: DuplicateGroup, batchable: boolean): string | null {
	if (batchable) {
		return null
	}
	return needsDecision(group) ? t('honeycomb', 'This group needs your decision first') : t('honeycomb', 'No copy is marked Remove')
}

/** Why *Select all suggested* is off for the listed groups; null while a batch may take one. */
export function selectAllBlockedText(groups: readonly DuplicateGroup[], batchable: number): string | null {
	if (batchable > 0) {
		return null
	}
	return groups.every(needsDecision) ? t('honeycomb', 'Every group needs your decision first') : t('honeycomb', 'No copy is marked Remove')
}

/** What the open group frees when the others go, or that nothing goes. */
export function detailSavesText(bytes: number | null): string {
	if (bytes === null) {
		return t('honeycomb', 'Choose the copy to keep.')
	}
	return bytes === 0 ? t('honeycomb', 'Every copy is kept.') : savesText(bytes)
}

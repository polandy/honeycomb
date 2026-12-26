// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BatchTotals } from '../logic/duplicates-batch.ts'
import type { CleanupReport, GroupOutcome } from '../logic/duplicates-cleanup.ts'
import type { KeeperMerge } from '../logic/duplicates-merge.ts'
import type { CleanupProblem } from './cleanup-job.ts'

import { CLEANUP_LOCKED } from '../logic/duplicates-cleanup.ts'
import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'

/** The button of the group detail: "Move 2 copies to trash…" (the mockup's words). */
export function removeLabel(copies: number): string {
	return n('honeycomb', 'Move {count} copy to trash…', 'Move {count} copies to trash…', copies, { count: formatNumber(copies) })
}

/** The confirmation's title: "Move 2 copies to the trash bin?" */
export function confirmTitle(copies: number): string {
	return n('honeycomb', 'Move {count} copy to the trash bin?', 'Move {count} copies to the trash bin?', copies, { count: formatNumber(copies) })
}

/** The confirmation's button: "Move 2 copies to trash". */
export function confirmLabel(copies: number): string {
	return n('honeycomb', 'Move {count} copy to trash', 'Move {count} copies to trash', copies, { count: formatNumber(copies) })
}

/** The counts the confirmation lists, as label and value; a batch names its groups first (DUPLICATES-006.4, DUPLICATES-007.4). */
export function confirmFacts(copies: number, files: number, bytes: number, groups = 1): { label: string, value: string }[] {
	return [
		...(groups > 1 ? [{ label: t('honeycomb', 'Groups'), value: formatNumber(groups) }] : []),
		{ label: t('honeycomb', 'Copies removed'), value: formatNumber(copies) },
		{ label: t('honeycomb', 'Files moved to the trash bin (photos, RAWs, sidecars)'), value: formatNumber(files) },
		{ label: t('honeycomb', 'Space freed'), value: formatFileSize(bytes) },
	]
}

/** The head of the batch bar: "Keep suggested in 24 groups". */
export function batchHeadText(groups: number): string {
	return n('honeycomb', 'Keep suggested in {count} group', 'Keep suggested in {count} groups', groups, { count: formatNumber(groups) })
}

/** The rest of the batch bar: "31 copies (45 files) to the Nextcloud trash bin · saves 612 MB". */
export function batchTotalsText(totals: BatchTotals): string {
	const copies = n('honeycomb', '{count} copy', '{count} copies', totals.copies, { count: formatNumber(totals.copies) })
	const files = n('honeycomb', '{count} file', '{count} files', totals.files, { count: formatNumber(totals.files) })
	return t('honeycomb', '{copies} ({files}) to the Nextcloud trash bin · saves {size}', { copies, files, size: formatFileSize(totals.bytes) })
}

/** What the merge writes across a batch: in how many of its groups. */
export function batchMergeText(withMerge: number, groups: number): string {
	if (withMerge === 0) {
		return t('honeycomb', 'Nothing to merge: the kept copies already have every rating, flag and tag.')
	}
	const count = n('honeycomb', '{done} of {count} group', '{done} of {count} groups', groups, { done: formatNumber(withMerge), count: formatNumber(groups) })
	return groups === 1
		? t('honeycomb', 'Written to the kept copy before anything is trashed: ratings, flags, colour labels and tags, in {groups}.', { groups: count })
		: t('honeycomb', 'Written to the kept copies before anything is trashed: ratings, flags, colour labels and tags, in {groups}.', { groups: count })
}

/** What the merge writes into the keeper, or that there is nothing to merge. */
export function mergeText(merge: KeeperMerge): string {
	const parts = [
		...(merge.decision.flag === undefined ? [] : [merge.decision.flag === 'picked' ? t('honeycomb', 'picked') : t('honeycomb', 'rejected')]),
		...(merge.decision.keepRaw === true ? [t('honeycomb', 'Keep RAW')] : []),
		...(merge.decision.rating === undefined ? [] : [t('honeycomb', 'rating {rating} ★ (highest)', { rating: merge.decision.rating })]),
		...((merge.decision.colourLabel ?? null) === null ? [] : [t('honeycomb', 'colour label {label}', { label: merge.decision.colourLabel ?? '' })]),
		...(merge.tags.length === 0 ? [] : [t('honeycomb', 'tags {tags}', { tags: merge.tags.join(', ') })]),
	]
	return parts.length === 0
		? t('honeycomb', 'Nothing to merge: the keeper already has every rating, flag and tag.')
		: t('honeycomb', 'Written to the keeper before anything is trashed: {parts}.', { parts: parts.join('; ') })
}

/** The line of the confirmation while the copies' metadata is read. */
export function readingMergeText(): string {
	return t('honeycomb', 'Reading the ratings, labels and tags of the copies…')
}

/** The note of the confirmation for groups whose metadata could not be read (DUPLICATES-006.23). */
export function unreadText(groups: number): string {
	return n('honeycomb', 'The ratings, labels and tags of {count} group could not be read. A group that still cannot be read when the cleanup reaches it keeps its copies.', 'The ratings, labels and tags of {count} groups could not be read. A group that still cannot be read when the cleanup reaches it keeps its copies.', groups, { count: formatNumber(groups) })
}

/** The note of the confirmation while picks and rejects are not written to XMP. */
export function notInSidecarsText(): string {
	return t('honeycomb', 'Picks and rejects are merged in honeycomb only, not written to sidecars.')
}

/** The note in place of the buttons while the admin protects the originals (ADR 0079). */
export function removingOffText(): string {
	return t('honeycomb', 'Removing is switched off by your admin')
}

/** The progress line: "Moving to trash: 3 of 24 groups". */
export function progressText(done: number, total: number): string {
	return n('honeycomb', 'Moving to trash: {done} of {count} group', 'Moving to trash: {done} of {count} groups', total, { done: formatNumber(done), count: formatNumber(total) })
}

/** Why a group was skipped. */
export function outcomeText(outcome: GroupOutcome): string {
	switch (outcome) {
		case 'changed':
			return t('honeycomb', 'changed since the scan')
		case 'mergeFailed':
			return t('honeycomb', 'its metadata could not be merged')
		case 'failed':
			return t('honeycomb', 'a file could not be moved')
		case 'cleaned':
			return ''
	}
}

/** "Cleaned 38 groups, 41 copies, 612 MB; 2 groups skipped: changed since the scan" (DUPLICATES-006.10). */
export function reportText(report: CleanupReport): string {
	const cleaned = n('honeycomb', 'Cleaned {count} group', 'Cleaned {count} groups', report.groups, { count: formatNumber(report.groups) })
	const copies = n('honeycomb', '{count} copy', '{count} copies', report.copies, { count: formatNumber(report.copies) })
	const line = `${cleaned}, ${copies}, ${formatFileSize(report.bytes)}`
	if (report.skipped.length === 0) {
		return line
	}
	const reasons = [...new Set(report.skipped.map((result) => outcomeText(result.outcome)))].join(', ')
	const skipped = n('honeycomb', '{count} group skipped', '{count} groups skipped', report.skipped.length, { count: formatNumber(report.skipped.length) })
	return `${line}; ${skipped}: ${reasons}`
}

/** The end line above *Restore*: "Moved 41 copies to the trash bin." */
export function movedText(copies: number): string {
	return n('honeycomb', 'Moved {count} copy to the trash bin.', 'Moved {count} copies to the trash bin.', copies, { count: formatNumber(copies) })
}

/** Why the run ended early or the restore failed. */
export function problemText(problem: CleanupProblem): string {
	switch (problem) {
		case 'protected':
			return removingOffText()
		case CLEANUP_LOCKED:
			return t('honeycomb', 'A copy lies in a selection folder now, so nothing was moved.')
		case 'trashBinOff':
			return t('honeycomb', 'The trash bin is off, so nothing more was removed.')
		case 'unreachable':
			return t('honeycomb', 'The server could not be reached; the remaining groups were not touched. Try again.')
		case 'restore':
			return t('honeycomb', 'Could not restore the copies. Try again.')
	}
}

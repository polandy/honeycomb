// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CleanupRun, FolderRemoval, RunRestore } from '../logic/cleanup-runs.ts'
import type { BatchTotals } from '../logic/duplicates-batch.ts'
import type { FolderSum } from '../logic/duplicates-review.ts'

import { FOLDER_REMOVAL, folderName } from '../logic/cleanup-runs.ts'
import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'

const SEPARATOR = ' · '

const copiesText = (count: number) => n('honeycomb', '{count} copy', '{count} copies', count, { count: formatNumber(count) })

/** A source folder row of the confirmation: "From Handy-Backup 2020/DCIM/Camera" (DUPLICATES-006.16). */
export function fromFolderText(folder: string): string {
	return t('honeycomb', 'From {folder}', { folder })
}

/** The counts under a source folder: "398 copies, 412 files". */
export function folderSumText(sum: FolderSum): string {
	return `${copiesText(sum.copies)}, ${n('honeycomb', '{count} file', '{count} files', sum.files, { count: formatNumber(sum.files) })}`
}

/** A kept folder row: "Kept in 2020/2020-08 Gardasee". */
export function keptInText(folder: string): string {
	return t('honeycomb', 'Kept in {folder}', { folder })
}

/** The number of keepers in a kept folder: "398 photos". */
export function keepersText(keepers: number): string {
	return n('honeycomb', '{count} photo', '{count} photos', keepers, { count: formatNumber(keepers) })
}

/** The line of a pair's review for the groups that do not follow its rule. */
export function stayText(groups: number): string {
	return n('honeycomb', '{count} group stays for you to decide.', '{count} groups stay for you to decide.', groups, { count: formatNumber(groups) })
}

/** The head of a pair's bar: "398 groups follow the rule" (DUPLICATES-007.14). */
export function pairFollowText(groups: number): string {
	return n('honeycomb', '{count} group follows the rule', '{count} groups follow the rule', groups, { count: formatNumber(groups) })
}

/** The rest of a pair's bar: "412 copies (430 files) to the Nextcloud trash bin · saves 1.9 GB · 14 stay". */
export function pairTotalsText(totals: BatchTotals, stay: number): string {
	const files = n('honeycomb', '{count} file', '{count} files', totals.files, { count: formatNumber(totals.files) })
	return t('honeycomb', '{copies} ({files}) to the Nextcloud trash bin · saves {size} · {stay} stay', { copies: copiesText(totals.copies), files, size: formatFileSize(totals.bytes), stay: formatNumber(stay) })
}

/** What a restore of a run did: all of it, or the counts of what did not come back (DUPLICATES-006.19). */
export function restoreResultText(counts: RunRestore): string {
	const tried = counts.restored + counts.gone + counts.failed
	if (counts.gone === 0 && counts.failed === 0) {
		return n('honeycomb', 'Restored {count} copy from the trash bin.', 'Restored {count} copies from the trash bin.', counts.restored, { count: formatNumber(counts.restored) })
	}
	const parts = [
		n('honeycomb', 'Restored {done} of {count} copy.', 'Restored {done} of {count} copies.', tried, { done: formatNumber(counts.restored), count: formatNumber(tried) }),
		...(counts.gone === 0 ? [] : [n('honeycomb', '{count} is no longer in the trash bin.', '{count} are no longer in the trash bin.', counts.gone, { count: formatNumber(counts.gone) })]),
		...(counts.failed === 0 ? [] : [n('honeycomb', '{count} could not be restored, its place is taken or not writable. Try again.', '{count} could not be restored, their place is taken or not writable. Try again.', counts.failed, { count: formatNumber(counts.failed) })]),
	]
	return parts.join(' ')
}

/** A row of *Recent cleanups*: "41 copies from Handy-Backup 2020/DCIM/Camera and 2 more folders · 612 MB · 19 Dec 2026". */
export function recentRunText(run: CleanupRun, date: (seconds: number) => string): string {
	const [first, ...more] = run.folders
	const from = first === undefined
		? copiesText(run.copies)
		: more.length === 0
			? t('honeycomb', '{copies} from {folder}', { copies: copiesText(run.copies), folder: first.path })
			: n('honeycomb', '{copies} from {folder} and {count} more folder', '{copies} from {folder} and {count} more folders', more.length, { copies: copiesText(run.copies), folder: first.path, count: formatNumber(more.length) })
	return [from, formatFileSize(run.bytes), date(run.at)].join(SEPARATOR)
}

/** The end word of a row with nothing left in the trash bin: all came back, or not. */
export function recentEndText(run: CleanupRun): string {
	return run.restored > 0 ? t('honeycomb', 'Restored') : t('honeycomb', 'No longer in the trash bin')
}

/** The button of an empty source folder: "Remove empty folder Camera…". */
export function removeFolderLabel(path: string): string {
	return t('honeycomb', 'Remove empty folder {name}…', { name: folderName(path) })
}

/** The confirm's title: "Move the empty folder … to the trash bin?" */
export function removeFolderTitle(path: string): string {
	return t('honeycomb', 'Move the empty folder {path} to the trash bin?', { path })
}

/** How a folder removal ended. */
export function folderRemovalText(path: string, result: FolderRemoval): string {
	switch (result) {
		case FOLDER_REMOVAL.REMOVED:
			return t('honeycomb', 'Moved the folder {name} to the trash bin.', { name: folderName(path) })
		case FOLDER_REMOVAL.NOT_EMPTY:
			return t('honeycomb', 'Could not move the folder: it is not empty any more.')
		case FOLDER_REMOVAL.FAILED:
			return t('honeycomb', 'Could not move the folder. Try again.')
	}
}

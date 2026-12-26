// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RunEnd } from '../shared/feedback.ts'
import type { TrashLines } from './trash-plan.ts'

import { JOB_STATUS } from '../shared/feedback.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { copiesText, photosText } from './selection-folders-text.ts'

export const noTagsToRemoveText = () => t('honeycomb', 'No tags to remove')
export const stillRunningText = () => t('honeycomb', 'Still running')
export const noPhotosToTagText = () => t('honeycomb', 'No photo to tag in the ticked folders')
export const allStepsDoneText = () => t('honeycomb', 'No copies left to trash')

/** "Stay in place: 216 edited exports, 240 copies of DNG-only originals, 585 selection-only photos.": what stays and why. */
export function staysText(lines: TrashLines): string {
	const values = {
		edited: n('honeycomb', '{count} edited export', '{count} edited exports', lines.edited, { count: formatNumber(lines.edited) }),
		dngOnly: n('honeycomb', '{count} copy of DNG-only originals', '{count} copies of DNG-only originals', lines.dngOnly, { count: formatNumber(lines.dngOnly) }),
		selectionOnly: n('honeycomb', '{count} selection-only photo', '{count} selection-only photos', lines.noOriginal, { count: formatNumber(lines.noOriginal) }),
		heldBack: n('honeycomb', '{count} copy without a checked tag on its original', '{count} copies without a checked tag on their original', lines.heldBack, { count: formatNumber(lines.heldBack) }),
	}
	return lines.heldBack === 0
		? t('honeycomb', 'Stay in place: {edited}, {dngOnly}, {selectionOnly}.', values)
		: t('honeycomb', 'Stay in place: {edited}, {dngOnly}, {selectionOnly}, {heldBack}.', values)
}

/** The counts per class of the confirm and what stays (SELFOLDERS-005 *Confirm*). */
export function trashLineTexts(lines: TrashLines): { moves: string[], stays: string } {
	return {
		moves: [t('honeycomb', 'identical copies {count}', { count: formatNumber(lines.identical) }), t('honeycomb', 're-encoded copies {count}', { count: formatNumber(lines.reEncoded) })],
		stays: staysText(lines),
	}
}

/** "No copies to trash in this folder", for one folder or several (SELFOLDERS-006.10). */
export function nothingToTrashText(folders: number): string {
	return folders === 1 ? t('honeycomb', 'No copies to trash in this folder') : n('honeycomb', 'No copies to trash in {count} folder', 'No copies to trash in {count} folders', folders, { count: formatNumber(folders) })
}

/** "No copies to trash in this folder · 3 left in folder", the state of a folder row. */
export function nothingToTrashStateText(left: number): string {
	return t('honeycomb', '{nothing} · {left} left in folder', { nothing: nothingToTrashText(1), left: formatNumber(left) })
}

/** The line a scan ends with in the footer. */
export function scanEndText(end: RunEnd, copies: number): string {
	switch (end) {
		case JOB_STATUS.STOPPED:
			return t('honeycomb', 'Scan stopped')
		case JOB_STATUS.FAILED:
			return t('honeycomb', 'Could not finish the scan. Scan again.')
		default:
			return t('honeycomb', 'Scanned {photos}', { photos: photosText(copies) })
	}
}

/** "Next: step 2 moves 969 copies to trash". */
export function nextTrashText(count: number): string {
	return t('honeycomb', 'Next: step 2 moves {copies} to trash', { copies: copiesText(count) })
}

/** "Next: move 585 photos into their trip folders, at the end of the page". */
export function nextMoveText(count: number): string {
	return t('honeycomb', 'Next: move {photos} into trip folders, at the end of the page', { photos: photosText(count) })
}

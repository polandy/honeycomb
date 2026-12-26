// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RunEnd } from '../shared/feedback.ts'
import type { TagFailureReason } from './tag-actions.ts'

import { JOB_STATUS } from '../shared/feedback.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { copiesText, photosText } from './selection-folders-text.ts'
import { TAG_FAILURE } from './tag-actions.ts'

export const noTagsToRemoveText = () => t('honeycomb', 'No tags to remove')
export const stillRunningText = () => t('honeycomb', 'Still running')
export const noPhotosToTagText = () => t('honeycomb', 'No photo to tag in the ticked folders')
export const allStepsDoneText = () => t('honeycomb', 'No copies left to trash')

/** Why a file failed in step 1. */
export function tagFailureText(reason: TagFailureReason): string {
	switch (reason) {
		case TAG_FAILURE.CHANGED:
			return t('honeycomb', 'changed since it was read')
		case TAG_FAILURE.READ_ONLY:
			return t('honeycomb', 'read only')
		case TAG_FAILURE.MISSING:
			return t('honeycomb', 'no longer in your files; scan again')
		case TAG_FAILURE.UNLISTED:
			return t('honeycomb', 'its folder cannot be read')
		default:
			return t('honeycomb', 'could not be saved')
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

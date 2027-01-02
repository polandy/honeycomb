// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SkipReason } from '../logic/fresh-check.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { TrashFailure, TrashReport, UnkeptFailure } from '../logic/trash-report.ts'

import { isOriginalsProtected, TrashBinOffError } from '../api/index.ts'
import { FlagsStillSavingError, RequestTimeoutError } from '../logic/timed-request.ts'
import { noAnswerText, stoppedText } from '../shared/feedback-text.ts'
import { formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { originalsProtectedText } from '../shared/originals-protected.ts'

/** The user's words for each result a file can stay with; a record, so a result without words does not compile. */
const FAILURE_REASONS: Record<TrashFailure, () => string> = {
	notFound: () => t('honeycomb', 'File is gone or no longer a photo; reload the folder'),
	changed: () => t('honeycomb', 'File changed since the folder was listed; reload the folder, then delete again'),
	notPermitted: () => t('honeycomb', 'You may not delete this file'),
	noTrashBin: () => unkeptReason('noTrashBin'),
	tooLarge: () => unkeptReason('tooLarge'),
	locked: () => t('honeycomb', 'File is locked (another process is writing to it)'),
	skipped: () => t('honeycomb', 'Not tried, because another file of this photo failed'),
	noAnswer: noAnswerText,
	notSent: () => t('honeycomb', 'Not sent: an earlier request failed'),
	notAccepted: () => t('honeycomb', 'The server did not take the delete, so nothing moved'),
	unreachable: () => t('honeycomb', 'Could not reach the server, so the delete did not start'),
	notStarted: () => t('honeycomb', 'honeycomb could not send the delete, so nothing moved'),
	stoppedFirst: () => t('honeycomb', 'Stopped before it was sent'),
	decisionChanged: () => t('honeycomb', 'No longer rejected; it stays in its folder'),
	keeperChanged: () => t('honeycomb', 'The photo to keep changed; it stays in its folder'),
	notOrphaned: () => t('honeycomb', 'Its photo is back, so the sidecar stays'),
	version: () => t('honeycomb', 'It is a digiKam version, or its edit history could not be read; it stays in its folder'),
	failed: () => t('honeycomb', 'Could not move the file to the trash bin'),
}

/** Why a file stayed, in the user's words. */
export function failureReason(result: TrashFailure): string {
	return FAILURE_REASONS[result]()
}

/** Why the trash bin would not keep a file, as the warning before deleting for good lists it. */
export function unkeptReason(result: UnkeptFailure): string {
	return result === 'tooLarge'
		? t('honeycomb', 'Larger than the trash bin allows')
		: t('honeycomb', 'No trash bin on this storage')
}

/** "%n file deleted permanently", the toast's part on the files deleted for good (ADR 0036). */
export function deletedPermanentlyText(count: number): string {
	return n('honeycomb', '{count} file deleted permanently', '{count} files deleted permanently', count, { count: formatNumber(count) }, PLAIN_TEXT)
}

/** The summaries' note on where deleted files go and how long the trash bin keeps them. */
export function trashBinNote(): string {
	return t('honeycomb', 'Files move to the Nextcloud trash bin and can be restored from there until it empties itself: after its retention time, or sooner when space runs short. Keep a backup of photos you cannot afford to lose.')
}

/** The held confirm button of a running delete: checking the photos until the first request goes, then moving them. */
export function runningText(progress: SendProgress | null | undefined): string {
	return progress ? t('honeycomb', 'Moving to trash…') : t('honeycomb', 'Checking the photos…')
}

/** "%n file" with the count formatted. */
const filesText = (count: number) => n('honeycomb', '{count} file', '{count} files', count, { count: formatNumber(count) }, PLAIN_TEXT)

/** "%n photo" with the count formatted. */
const photosText = (count: number) => n('honeycomb', '{count} photo', '{count} photos', count, { count: formatNumber(count) }, PLAIN_TEXT)

/** The files of a report that failed, and those never sent. */
export function failedAndUnsent(failed: readonly { readonly result: TrashFailure }[]) {
	const unsent = failed.filter(({ result }) => result === 'notSent').length
	return { failed: failed.length - unsent, unsent }
}

/** "Moved 3 files to trash · 1 failed · 2 not sent", when files of a delete failed or were not sent. */
function partlyText(report: TrashReport): string {
	const moved = report.trashed.length
	const { failed, unsent } = failedAndUnsent(report.failed)
	const parts = [n('honeycomb', 'Moved {count} file to trash', 'Moved {count} files to trash', moved, { count: formatNumber(moved) }, PLAIN_TEXT)]
	if (failed > 0) {
		parts.push(n('honeycomb', '{count} failed', '{count} failed', failed, { count: formatNumber(failed) }, PLAIN_TEXT))
	}
	if (unsent > 0) {
		parts.push(n('honeycomb', '{count} not sent', '{count} not sent', unsent, { count: formatNumber(unsent) }, PLAIN_TEXT))
	}
	return parts.join(' · ')
}

/** The photos, files and bytes a delete moved, as the toasts name them. */
function movedParts(report: TrashReport) {
	return { photos: photosText(report.removed), files: filesText(report.trashed.length), size: formatFileSize(report.bytes) }
}

/** The toast after a delete: what moved and was freed, or how many files failed. */
export function deletedText(report: TrashReport, retry: boolean): string {
	const moved = report.trashed.length
	if (report.failed.length > 0) {
		return partlyText(report)
	}
	if (retry) {
		return n('honeycomb', 'Moved {count} remaining file to the Nextcloud trash bin', 'Moved {count} remaining files to the Nextcloud trash bin', moved, { count: formatNumber(moved) }, PLAIN_TEXT)
	}
	return t('honeycomb', 'Moved {photos} · {files} · {size} freed to the Nextcloud trash bin', movedParts(report), undefined, PLAIN_TEXT)
}

/** The toast after *Remove RAWs*: whose RAWs went and what was freed, or how many files failed. */
export function removedRawsText(report: TrashReport): string {
	return report.failed.length > 0
		? partlyText(report)
		: t('honeycomb', 'Removed the RAWs of {photos} · {files} · {size} freed to the Nextcloud trash bin', movedParts(report), undefined, PLAIN_TEXT)
}

/** "%n photo skipped", the toast's part on the photos a delete by decision skipped. */
export function skippedText(count: number): string {
	return n('honeycomb', '{count} photo skipped', '{count} photos skipped', count, { count: formatNumber(count) }, PLAIN_TEXT)
}

/** Why a delete by decision skipped a photo, in the user's words (DELETE-002.16). */
export function skipReason(reason: SkipReason): string {
	switch (reason) {
		case 'changed':
			return t('honeycomb', 'Its files changed since the folder was listed; reload the folder')
		case 'unlisted':
			return t('honeycomb', 'Its folder could not be listed again')
		case 'notRejected':
			return t('honeycomb', 'No longer rejected')
		case 'notRemovable':
			return t('honeycomb', 'Now rejected, kept with Keep RAW or without its JPEG')
		default:
			return t('honeycomb', 'The JPEG sidecar could not be written, so the RAW stays')
	}
}

/** Why a delete changed nothing, or may have changed something unseen; the trash bin being off needs no reload. */
export function deleteFailedText(error: unknown): string {
	if (error instanceof TrashBinOffError) {
		return t('honeycomb', 'The Nextcloud trash bin is off, so nothing was deleted. honeycomb deletes only into the trash bin.')
	}
	if (error instanceof FlagsStillSavingError) {
		return t('honeycomb', 'Your flags are still saving, so nothing was deleted. Try again in a moment.')
	}
	if (isOriginalsProtected(error)) {
		return originalsProtectedText()
	}
	return error instanceof RequestTimeoutError
		? t('honeycomb', 'The server did not answer within {seconds} s; reload the folder to see what was deleted.', { seconds: error.seconds }, undefined, PLAIN_TEXT)
		: t('honeycomb', 'Could not delete the photos; reload the folder to see what changed.')
}

/** "Stopped: moved 2 of 5 photos to trash", the end of a stopped run (DELETE-002.44). */
export function trashStoppedText(moved: number, total: number): string {
	return stoppedText(t('honeycomb', 'moved {moved} of {total} to trash', { moved: formatNumber(moved), total: photosText(total) }, undefined, PLAIN_TEXT))
}

/** "Moving 12 of 340 photos to trash…", the run view's line; "…" follows with no space (feedback concept). */
export function movingLineText(done: number, total: number): string {
	return t('honeycomb', 'Moving {done} of {total} to trash…', { done: formatNumber(done), total: photosText(total) }, undefined, PLAIN_TEXT)
}

/** "Moving 340 photos to trash", the run dialog's title. */
export function movingTitleText(total: number): string {
	return t('honeycomb', 'Moving {photos} to trash', { photos: photosText(total) }, undefined, PLAIN_TEXT)
}

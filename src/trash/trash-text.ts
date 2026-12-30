// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { QueuedPicture, StayReason } from '../logic/delete-queue.ts'
import type { SkipReason } from '../logic/fresh-check.ts'
import type { TrashFailure, UnkeptFailure } from '../logic/trash-report.ts'

import { SKIP_REASON } from '../logic/fresh-check.ts'
import { DECISION_CHANGED } from '../logic/trash-report.ts'
import { noAnswerText } from '../shared/feedback-text.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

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
	trashBinOff: () => t('honeycomb', 'The Nextcloud trash bin is off, and honeycomb deletes only into the trash bin'),
	flagsSaving: () => t('honeycomb', 'Your flags are still saving, so nothing was deleted. Try again in a moment'),
	stoppedFirst: () => t('honeycomb', 'Stopped before it was sent'),
	protected: () => t('honeycomb', 'Deleting and moving is turned off by the administrator'),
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

/** Why a photo of the delete run stayed: a flag set since the delete in the words of its kind, else the file's or the fresh check's reason (DELETE-002.16). */
export function stayReason(reason: StayReason, picture: Pick<QueuedPicture, 'flag' | 'keep'>): string {
	if (reason === DECISION_CHANGED) {
		return picture.flag !== undefined
			? skipReason(SKIP_REASON.decided)
			: skipReason(picture.keep === undefined ? SKIP_REASON.notRejected : SKIP_REASON.notRemovable)
	}
	return reason in FAILURE_REASONS ? failureReason(reason as TrashFailure) : skipReason(reason as SkipReason) // cast: the record holds every TrashFailure
}

/** Why the trash bin would not keep a file, as the warning before deleting for good lists it. */
export function unkeptReason(result: UnkeptFailure): string {
	return result === 'tooLarge'
		? t('honeycomb', 'Larger than the trash bin allows')
		: t('honeycomb', 'No trash bin on this storage')
}

/** The summaries' note on where deleted files go and how long the trash bin keeps them. */
export function trashBinNote(): string {
	return t('honeycomb', 'Files move to the Nextcloud trash bin and can be restored from there until it empties itself: after its retention time, or sooner when space runs short. Keep a backup of photos you cannot afford to lose.')
}

/** "%n photo skipped", the toast's part on the photos a delete by decision skipped. */
export function skippedText(count: number): string {
	return n('honeycomb', '{count} photo skipped', '{count} photos skipped', count, { count: formatNumber(count) }, PLAIN_TEXT)
}

/** Why a delete by decision skipped a photo, in the user's words (DELETE-002.16). */
export function skipReason(reason: SkipReason): string {
	switch (reason) {
		case SKIP_REASON.changed:
			return t('honeycomb', 'Its files changed since the folder was listed; reload the folder')
		case SKIP_REASON.unlisted:
			return t('honeycomb', 'Its folder could not be listed again')
		case SKIP_REASON.notRejected:
			return t('honeycomb', 'No longer rejected')
		case SKIP_REASON.decided:
			return t('honeycomb', 'Its flag changed after you chose Delete')
		case SKIP_REASON.notRemovable:
			return t('honeycomb', 'Now rejected, kept with Keep RAW or without its JPEG')
		default:
			return t('honeycomb', 'The JPEG sidecar could not be written, so the RAW stays')
	}
}

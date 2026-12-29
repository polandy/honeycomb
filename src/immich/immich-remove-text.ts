// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RemovalItem, RemovalReason, RemovalRun } from '../logic/immich-remove-queue.ts'
import type { JobStatus } from '../shared/feedback.ts'

import { removalProgress, RESTORED } from '../logic/immich-remove-queue.ts'
import { isRestore } from '../logic/immich-restore-queue.ts'
import { n, t } from '../shared/l10n.ts'
import { restoreDetail, restoreHeadline } from './immich-restore-text.ts'

/** The strip's and panel's headline for the removal in its status (IMMICH-009.7, .15). */
export function removalHeadline(run: RemovalRun, status: JobStatus): string {
	if (isRestore(run)) {
		return restoreHeadline(run, status)
	}
	const progress = removalProgress(run)
	switch (status) {
		case 'running':
		case 'stopping':
		case 'pausing':
			return n('honeycomb', 'Removing {done} of {total} photo from Immich…', 'Removing {done} of {total} photos from Immich…', progress.total, { done: progress.settled, total: progress.total })
		case 'paused':
			return n('honeycomb', 'Paused: removed {done} of {total} photo from Immich', 'Paused: removed {done} of {total} photos from Immich', progress.total, { done: progress.removed, total: progress.total })
		case 'done':
			return n('honeycomb', 'Moved {count} photo to Nextcloud · removed from Immich', 'Moved {count} photos to Nextcloud · removed from Immich', progress.removed, { count: progress.removed })
		case 'partial':
			return n('honeycomb', 'Removed {removed} of {total} photo from Immich · {kept} stay in Immich', 'Removed {removed} of {total} photos from Immich · {kept} stay in Immich', progress.total, { removed: progress.removed, total: progress.total, kept: progress.kept })
		case 'stopped':
			return n('honeycomb', 'Stopped: removed {removed} of {total} photo from Immich', 'Stopped: removed {removed} of {total} photos from Immich', progress.total, { removed: progress.removed, total: progress.total })
		case 'failed':
			return t('honeycomb', 'Could not remove the photos from Immich. Nothing left Immich.')
	}
}

/** The line under the headline: the recheck while it runs, Immich's trash once photos left. */
export function removalDetail(run: RemovalRun, status: JobStatus): string {
	if (isRestore(run)) {
		return restoreDetail(status)
	}
	if (status === 'running' || status === 'stopping' || status === 'pausing' || status === 'paused') {
		return t('honeycomb', 'Each photo is rechecked in Nextcloud right before it leaves')
	}
	return removalProgress(run).removed > 0 ? t('honeycomb', 'In Immich’s trash, restorable there for 30 days') : ''
}

/** A picture's removal state in the panel; a removed one has a reason only after a restore (IMMICH-009.15, .23). */
export function removalItemText(item: RemovalItem): string {
	switch (item.state) {
		case 'waiting':
			return t('honeycomb', 'Waiting')
		case 'removing':
			return t('honeycomb', 'Rechecking and moving to Immich’s trash')
		case 'removed':
			return item.reason === null ? t('honeycomb', '✓ In Immich’s trash') : t('honeycomb', 'Not restored')
		case 'kept':
			return t('honeycomb', 'Stays in Immich')
		case 'notRemoved':
			return t('honeycomb', 'Not removed')
		case RESTORED:
			return t('honeycomb', 'Back in Immich')
	}
}

/** Why a picture stayed in Immich (IMMICH-009.8, .12). */
export function removalReasonText(reason: RemovalReason): string {
	const texts: Readonly<Record<RemovalReason, string>> = {
		notCopied: t('honeycomb', 'Not every part of it has a verified copy; kept in Immich.'),
		changed: t('honeycomb', 'The copy in Nextcloud changed; kept in Immich.'),
		missing: t('honeycomb', 'The copy is no longer in Nextcloud; kept in Immich.'),
		gone: t('honeycomb', 'Immich no longer holds this photo.'),
		noAnswer: t('honeycomb', 'No answer in time: the photo may have left Immich; the next try checks it.'),
		scope: t('honeycomb', 'Your API key lacks asset.delete; the photos stay in Immich.'),
		failed: t('honeycomb', 'Could not remove it; kept in Immich.'),
	}
	return texts[reason]
}

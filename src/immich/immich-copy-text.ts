// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyRowState } from '../logic/immich-copy-plan.ts'
import type { CopyItem, CopyQueue, CopyReason } from '../logic/immich-copy-queue.ts'
import type { JobStatus } from '../shared/feedback.ts'

import { COPIED_BEFORE } from '../logic/immich-copy-plan.ts'
import { copyProgress, withoutSidecar } from '../logic/immich-copy-queue.ts'
import { formatFileSize, n, t } from '../shared/l10n.ts'
import { allBack } from './immich-restore-text.ts'

/** The strip's and panel's headline for the run in its status (IMMICH-008.21, IMMICH-008.22). */
export function copyHeadline(queue: CopyQueue, status: JobStatus): string {
	const progress = copyProgress(queue)
	switch (status) {
		case 'running':
		case 'stopping':
		case 'pausing':
			return n('honeycomb', 'Copying {done} of {total} photo to Nextcloud…', 'Copying {done} of {total} photos to Nextcloud…', progress.total, { done: progress.settled, total: progress.total })
		case 'paused':
			return n('honeycomb', 'Paused: copied {done} of {total} photo to Nextcloud', 'Paused: copied {done} of {total} photos to Nextcloud', progress.total, { done: progress.settled, total: progress.total })
		case 'done':
			if (queue.restored === true) {
				return n('honeycomb', 'Copied {count} photo to Nextcloud · restored in Immich', 'Copied {count} photos to Nextcloud · restored in Immich', progress.verified, { count: progress.verified })
			}
			if (queue.kept) {
				return n('honeycomb', 'Copied {count} photo to Nextcloud · kept in Immich', 'Copied {count} photos to Nextcloud · kept in Immich', progress.verified, { count: progress.verified })
			}
			return n('honeycomb', 'Copied {count} photo to Nextcloud · ready to remove from Immich', 'Copied {count} photos to Nextcloud · ready to remove from Immich', progress.verified, { count: progress.verified })
		case 'partial':
			return n('honeycomb', 'Copied {count} photo to Nextcloud · {failed} failed', 'Copied {count} photos to Nextcloud · {failed} failed', progress.verified, { count: progress.verified, failed: progress.failed })
		case 'stopped':
			return n('honeycomb', 'Stopped: copied {done} of {total} photo to Nextcloud', 'Stopped: copied {done} of {total} photos to Nextcloud', progress.total, { done: progress.verified, total: progress.total })
		case 'failed':
			if (withoutSidecar(queue) === progress.failed && progress.notCopied === 0) {
				return n('honeycomb', 'Copied, but could not write {count} sidecar. Nothing left Immich. Try again.', 'Copied, but could not write {count} sidecars. Nothing left Immich. Try again.', withoutSidecar(queue), { count: withoutSidecar(queue) })
			}
			if (withoutSidecar(queue) > 0) {
				return n('honeycomb', 'Could not finish copying {count} photo. Nothing left Immich. Try again.', 'Could not finish copying {count} photos. Nothing left Immich. Try again.', progress.failed + progress.notCopied, { count: progress.failed + progress.notCopied })
			}
			return t('honeycomb', 'Could not copy the photos. Nothing left Immich. Try again.')
	}
}

/** The line under the headline: the bytes, and what stays in Immich. */
export function copyDetail(queue: CopyQueue, status: JobStatus): string {
	const progress = copyProgress(queue)
	if (status === 'running' || status === 'stopping' || status === 'pausing' || status === 'paused') {
		return t('honeycomb', '{done} of {total} · nothing leaves Immich yet', { done: formatFileSize(progress.bytesDone), total: formatFileSize(progress.bytesTotal) })
	}
	if (status === 'failed') {
		return ''
	}
	if (queue.restored === true) {
		return allBack()
	}
	return n('honeycomb', '{count} verified · nothing has left Immich', '{count} verified · nothing has left Immich', progress.verified, { count: progress.verified })
}

/** A picture's state in the panel (IMMICH-008.21). */
export function copyItemText(item: CopyItem): string {
	switch (item.state) {
		case 'waiting':
			return t('honeycomb', 'Waiting')
		case 'copying':
			return t('honeycomb', 'Copying and checking size and checksum')
		case 'verified':
			return t('honeycomb', '✓ Verified')
		case 'identical':
			return t('honeycomb', '✓ Already in Nextcloud')
		case 'skipped':
			return t('honeycomb', 'Skipped: a different file has this name')
		case 'failed':
			return t('honeycomb', 'Failed')
		case 'notCopied':
			return t('honeycomb', 'Not copied')
	}
}

/** Why a picture failed, and that it stays in Immich (IMMICH-008.19). */
export function copyReasonText(reason: CopyReason): string {
	const texts: Readonly<Record<CopyReason, string>> = {
		gone: t('honeycomb', 'Immich no longer holds this photo.'),
		noAnswer: t('honeycomb', 'No answer in time: the photo may have been copied; the next try checks it.'),
		checksum: t('honeycomb', 'Checksum differs from Immich’s. Nothing was kept.'),
		size: t('honeycomb', 'Size differs from Immich’s. Nothing was kept.'),
		noSpace: t('honeycomb', 'No space left in Nextcloud.'),
		noPermission: t('honeycomb', 'No permission to create files in the target folder.'),
		name: t('honeycomb', 'No free name was left for it.'),
		sidecar: t('honeycomb', 'Copied, but its sidecar could not be written; the next try writes it.'),
		failed: t('honeycomb', 'Could not copy it.'),
	}
	return `${texts[reason]} ${t('honeycomb', 'Stays in Immich.')}`
}

/** A row's state in the move summary (IMMICH-008.10). */
export function copyRowText(state: CopyRowState): string {
	switch (state) {
		case 'new':
			return t('honeycomb', 'New')
		case 'same':
			return t('honeycomb', 'Same name in this copy: a number added')
		case 'conflict':
			return t('honeycomb', 'Conflict: a different file has this name')
		case 'skipped':
			return t('honeycomb', 'Skipped: a different file has this name')
		case 'identical':
			return t('honeycomb', 'Already in Nextcloud · identical')
		case COPIED_BEFORE:
			return t('honeycomb', 'Copied before')
	}
}

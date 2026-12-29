// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RemovalReason, RemovalRun } from '../logic/immich-remove-queue.ts'
import type { JobStatus } from '../shared/feedback.ts'

import { RESTORE_DONE, restoreProgress } from '../logic/immich-restore-queue.ts'
import { n, t } from '../shared/l10n.ts'

/** The headline of *Restore in Immich* (IMMICH-009.22, .23). */
export function restoreHeadline(run: RemovalRun, status: JobStatus): string {
	const { total, settled, restored } = restoreProgress(run)
	const ended: Partial<Record<JobStatus, string>> = {
		done: n('honeycomb', 'Restored {count} photo in Immich', 'Restored {count} photos in Immich', restored, { count: restored }),
		partial: n('honeycomb', 'Restored {restored} of {total} photo in Immich', 'Restored {restored} of {total} photos in Immich', total, { restored, total }),
		stopped: n('honeycomb', 'Stopped: restored {restored} of {total} photo in Immich', 'Stopped: restored {restored} of {total} photos in Immich', total, { restored, total }),
		failed: t('honeycomb', 'Could not restore the photos in Immich. They are still in its trash.'),
	}
	return ended[status] ?? n('honeycomb', 'Restoring {done} of {total} photo in Immich…', 'Restoring {done} of {total} photos in Immich…', total, { done: settled, total })
}

/** The line under the headline once every photo is back. */
export function restoreDetail(status: JobStatus): string {
	return status === RESTORE_DONE ? allBack() : ''
}

/** That every removed photo is back (IMMICH-009.22). */
export function allBack(): string {
	return t('honeycomb', 'The photos are back in Immich')
}

/** Why a picture stayed in Immich's trash on a restore (IMMICH-009.23). */
export function restoreReasonText(reason: RemovalReason): string {
	const texts: Partial<Record<RemovalReason, string>> = {
		gone: t('honeycomb', 'Immich no longer holds this photo in its trash.'),
		scope: t('honeycomb', 'Your API key lacks asset.delete; the photo stays in Immich’s trash.'),
		noAnswer: t('honeycomb', 'No answer in time: the photo may be back in Immich; the next try checks it.'),
	}
	return texts[reason] ?? t('honeycomb', 'Could not restore it; still in Immich’s trash.')
}

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BreakReason, RunAsk } from './scan-break.ts'
import type { TagMode } from './tag-actions.ts'

import { formatNumber, t } from '../shared/l10n.ts'
import { BREAK, RUN_ASK } from './scan-break.ts'
import { TAG_MODE } from './tag-actions.ts'

/** That step 1 does not need the page. */
export const tagCloseWindowText = () => t('honeycomb', 'The tags are written on the server. You can close this window.')

/** That *Pause*, *Resume* or *Stop* of the tag run did not reach the server. */
export function tagAskFailedText(kind: RunAsk): string {
	return {
		[RUN_ASK.PAUSE]: t('honeycomb', 'Could not pause the tag run. Try again.'),
		[RUN_ASK.RESUME]: t('honeycomb', 'Could not resume the tag run. Try again.'),
		[RUN_ASK.STOP]: t('honeycomb', 'Could not stop the tag run. Try again.'),
	}[kind]
}

export const retryNotStartedText = () => t('honeycomb', 'Could not try the failed files again. Try again.')

/** Why no scan starts or goes on during a tag run (SELFOLDERS-004.18). */
export const scanDuringTagRunText = () => t('honeycomb', 'The tag run has not ended yet. Scan once it has.')
/** Why the tag of a folder stays during a tag run (SELFOLDERS-004.18). */
export const tagDuringTagRunText = () => t('honeycomb', 'The tag run has not ended yet. Change the tag once it has.')
/** Why no tag run starts or goes on during a scan (SELFOLDERS-004.18). */
export const tagDuringScanText = () => t('honeycomb', 'The scan has not ended yet. Tag the photos or remove the tags once it has.')

/** Why an unfinished tag run does not go on: "Tagging failed at 120 of 432 photos.". */
export function tagBrokenText(reason: BreakReason, mode: TagMode, done: number, total: number): string {
	if (reason === BREAK.LOST) {
		return t('honeycomb', 'The server does not answer. The tag run may still go on there.')
	}
	const values = { done: formatNumber(done), total: formatNumber(total) }
	return mode === TAG_MODE.TAG
		? t('honeycomb', 'Tagging failed at {done} of {total} photos.', values)
		: t('honeycomb', 'Removing the tags failed at {done} of {total} photos.', values)
}

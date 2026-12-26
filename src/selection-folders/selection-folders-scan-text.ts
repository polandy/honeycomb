// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BreakReason } from './scan-break.ts'

import { formatNumber, t } from '../shared/l10n.ts'
import { BREAK } from './scan-break.ts'

/** That the scan does not need the page. */
export const closeWindowText = () => t('honeycomb', 'The scan runs on the server. You can close this window.')

/** Why an unfinished scan does not go on: "The scan stopped at 1,240 of 2,010 photos.". */
export function brokenText(reason: BreakReason, done: number, total: number): string {
	if (reason === BREAK.LOST) {
		return t('honeycomb', 'The server does not answer. The scan may still run there.')
	}
	if (reason === BREAK.FAILED) {
		return t('honeycomb', 'The scan failed at {done} of {total} photos.', { done: formatNumber(done), total: formatNumber(total) })
	}
	return t('honeycomb', 'The scan stopped at {done} of {total} photos.', { done: formatNumber(done), total: formatNumber(total) })
}

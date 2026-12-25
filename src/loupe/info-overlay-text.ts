// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from '../logic/decision.ts'
import type { infoLines } from '../logic/info-overlay/lines.ts'

import { formatDateTime, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** The detail lines of a photo, as the logic gives them. */
export type InfoLines = ReturnType<typeof infoLines>

/** The index of a photo whose place in the listing is not known (IMMICH-002.27); a known one starts at 1. */
export const UNKNOWN_PLACE = 0

/** A flag's state in the glossary's words. */
export function flagWord(flag: Flag): string {
	switch (flag) {
		case 'picked':
			return t('honeycomb', 'Picked')
		case 'unflagged':
			return t('honeycomb', 'Unflagged')
		case 'rejected':
			return t('honeycomb', 'Rejected')
	}
}

/** The photo's place, or how many there are where the place is not known. */
function placeText({ index, total }: InfoLines['position']): string {
	return index === UNKNOWN_PLACE
		? n('honeycomb', '{count} photo', '{count} photos', total, { count: formatNumber(total) }, PLAIN_TEXT)
		: t('honeycomb', '{position} of {count}', { position: formatNumber(index), count: formatNumber(total) }, undefined, PLAIN_TEXT)
}

/** The first line, e.g. *10 of 12 | Edited*. */
export function positionText(lines: Pick<InfoLines, 'position' | 'edited'>): string {
	return `${placeText(lines.position)} | ${lines.edited ? t('honeycomb', 'Edited') : t('honeycomb', 'Original')}`
}

/** The date and time taken in the user's locale, null without one. */
export function capturedText(captureTime: number | null): string | null {
	return captureTime === null ? null : formatDateTime(captureTime)
}

/** The stars in words, for a screen reader. */
export function starsText(rating: number): string {
	return n('honeycomb', '{count} star', '{count} stars', rating, { count: formatNumber(rating) })
}

/** The name of the button and the menu entry that step the overlay. */
export function infoOverlayText(): string {
	return t('honeycomb', 'Photo info overlay')
}

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RawsLeftOut } from '../logic/library-raws.ts'

import { RAWS_LEFT_OUT } from '../logic/library-raws.ts'
import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'

/** "RAW 334 · 8.2 GB", the badge of a row under *RAWs to decide* (FOLDERS-007.35). */
export function rawBadgeText(photos: number, bytes: number): string {
	return t('honeycomb', 'RAW {count} · {size}', { count: formatNumber(photos), size: formatFileSize(bytes) })
}

/** "412 RAWs · 9.6 GB in 3 folders", the card's line under *RAWs to decide* (DELETE-006.1). */
export function rawsLineText(photos: number, bytes: number, folders: number): string {
	return t('honeycomb', '{raws} · {size} in {folders}', {
		raws: n('honeycomb', '{count} RAW', '{count} RAWs', photos, { count: formatNumber(photos) }),
		size: formatFileSize(bytes),
		folders: n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) }),
	})
}

/** "Remove RAWs of 3 photos", the confirm of the review and the summary (DELETE-006.8). */
export function removeRawsOfText(photos: number): string {
	return n('honeycomb', 'Remove RAWs of {count} photo', 'Remove RAWs of {count} photos', photos, { count: formatNumber(photos) })
}

/** "Continue: 3 RAWs", the confirm of the folder table (DELETE-006.7). */
export function continueRawsText(photos: number): string {
	return n('honeycomb', 'Continue: {count} RAW', 'Continue: {count} RAWs', photos, { count: formatNumber(photos) })
}

/** Why a folder is left out, for *Not touched* (DELETE-006.7). */
export function rawsLeftOutText(why: RawsLeftOut): string {
	switch (why) {
		case RAWS_LEFT_OUT.shared:
			return t('honeycomb', 'shared')
		case RAWS_LEFT_OUT.readOnly:
			return t('honeycomb', 'read-only')
		default:
			return t('honeycomb', 'not chosen')
	}
}

/** The toast when a Keep RAW toggle did not save (DELETE-006.8). */
export function keepRawNotSavedText(keep: boolean): string {
	return keep ? t('honeycomb', 'Could not save Keep RAW; the RAW is still to decide.') : t('honeycomb', 'Could not save; the photo keeps its RAW.')
}

/** The toast when *Keep all RAWs* did not save (DELETE-006.10). */
export function keepRawsFailedText(): string {
	return t('honeycomb', 'Could not keep the RAWs; the folder stays under RAWs to decide.')
}

/** The toast when photos kept their RAW because their JPEG sidecar could not be seeded or they changed (DELETE-006.11). */
export function rawsSkippedText(photos: number): string {
	return n('honeycomb', '{count} photo kept its RAW: it changed or its JPEG sidecar could not be written.', '{count} photos kept their RAW: they changed or their JPEG sidecar could not be written.', photos, { count: formatNumber(photos) })
}

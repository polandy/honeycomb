// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RawChoice } from '../logic/cull-raws.ts'
import type { RawsLeftOut } from '../logic/library-raws.ts'

import { RAW_CHOICE } from '../logic/cull-raws.ts'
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

/** "2 RAWs · 3 MB", what the card's RAW section removes (FOLDERS-008.26). */
export function cardRawsText(photos: number, bytes: number): string {
	return t('honeycomb', '{raws} · {size}', {
		raws: n('honeycomb', '{count} RAW', '{count} RAWs', photos, { count: formatNumber(photos) }),
		size: formatFileSize(bytes),
	})
}

/** "1 Keep RAW and 1 RAW only stay", what the removal leaves; null when nothing stays (FOLDERS-008.26). */
export function cardRawsStayText(kept: number, rawOnly: number): string | null {
	const parts = [
		...(kept > 0 ? [t('honeycomb', '{count} Keep RAW', { count: formatNumber(kept) })] : []),
		...(rawOnly > 0 ? [t('honeycomb', '{count} RAW only', { count: formatNumber(rawOnly) })] : []),
	]
	if (parts.length === 0) {
		return null
	}
	const list = parts.length === 2 ? t('honeycomb', '{first} and {second}', { first: parts[0]!, second: parts[1]! }) : parts[0]!
	return n('honeycomb', '{list} stays', '{list} stay', kept + rawOnly, { list })
}

/** "2 rejected photos still present", the rejects the RAW removal leaves (FOLDERS-008.26). */
export function cardRawsRejectedText(photos: number): string {
	return n('honeycomb', '{count} rejected photo still present', '{count} rejected photos still present', photos, { count: formatNumber(photos) })
}

/** The label of the card's primary button after the RAW choice (FOLDERS-008.27). */
export function cardMarkDoneText(choice: RawChoice | null): string {
	switch (choice) {
		case RAW_CHOICE.remove:
			return t('honeycomb', 'Mark done and remove RAWs')
		case RAW_CHOICE.keep:
			return t('honeycomb', 'Mark done and keep RAWs')
		default:
			return t('honeycomb', 'Mark folder done')
	}
}

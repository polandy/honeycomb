// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'

/** "812 rejected photos · about 31.4 GB in 4 folders", the card line of the shown level (DELETE-005.1). */
export function rejectsLineText(photos: number, bytes: number, folders: number): string {
	return t('honeycomb', '{photos} · about {size} in {folders}', {
		photos: n('honeycomb', '{count} rejected photo', '{count} rejected photos', photos, { count: formatNumber(photos) }),
		size: formatFileSize(bytes),
		folders: n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) }),
	})
}

/** "Moved 10 photos · 120 MB to the Nextcloud trash bin", the toast of a finished delete (DELETE-005.15). */
export function movedToastText(photos: number, bytes: number): string {
	return n('honeycomb', 'Moved {count} photo · {size} to the Nextcloud trash bin', 'Moved {count} photos · {size} to the Nextcloud trash bin', photos, { count: formatNumber(photos), size: formatFileSize(bytes) })
}

/** "Restored 10 photos from the trash bin; they are rejected again" (DELETE-005.19). */
export function restoredText(photos: number): string {
	return n('honeycomb', 'Restored {count} photo from the trash bin; it is rejected again', 'Restored {count} photos from the trash bin; they are rejected again', photos, { count: formatNumber(photos) })
}

/** Why a file did not come back from the trash bin (ADR 0091). */
export function restoreReason(result: string): string {
	switch (result) {
		case 'notInTrash':
			return t('honeycomb', 'No longer in the trash bin')
		case 'conflict':
			return t('honeycomb', 'A file of that name is in its place')
		case 'folderGone':
			return t('honeycomb', 'Its folder is gone')
		case 'notPermitted':
			return t('honeycomb', 'You may not write to its folder')
		case 'skipped':
			return t('honeycomb', 'Not tried, because another file of this photo could not come back')
		default:
			return t('honeycomb', 'Could not restore the file')
	}
}

/** "1 rejected photo was not moved.", after Stop or a failed request (DELETE-005.12). */
export function notMovedText(photos: number): string {
	return n('honeycomb', '{count} rejected photo was not moved.', '{count} rejected photos were not moved.', photos, { count: formatNumber(photos) })
}

/** "2 photos stayed: …", the photos decided elsewhere or changed after the listing (DELETE-005.13). */
export function stayedText(photos: number): string {
	return n('honeycomb', '{count} photo stayed: no longer rejected or changed since the listing.', '{count} photos stayed: no longer rejected or changed since the listing.', photos, { count: formatNumber(photos) })
}

/** "Move 21 files to trash", the summary's confirm (DELETE-005.10). */
export function moveFilesText(files: number): string {
	return n('honeycomb', 'Move {count} file to trash', 'Move {count} files to trash', files, { count: formatNumber(files) })
}

/** "Continue: delete 8", the review's confirm (DELETE-005.8). */
export function continueDeleteText(photos: number): string {
	return t('honeycomb', 'Continue: delete {count}', { count: formatNumber(photos) })
}

/** "Lena, Kids are shared by you: …", the warning of *Include folders shared by you* (DELETE-005.7). */
export function sharedWarningText(names: readonly string[]): string {
	return n('honeycomb', '{names} is shared by you: the people you share it with lose the photos too.', '{names} are shared by you: the people you share them with lose the photos too.', names.length, { names: names.join(', ') })
}

/** "Locked is skipped: …", the read-only folders of the scope (DELETE-005.7). */
export function readOnlyText(names: readonly string[]): string {
	return n('honeycomb', '{names} is skipped: you may not delete there.', '{names} are skipped: you may not delete there.', names.length, { names: names.join(', ') })
}

/** "3 stay", the photos *Only folders marked done* leaves out (DELETE-005.7). */
export function stayText(photos: number): string {
	return n('honeycomb', '{count} stays', '{count} stay', photos, { count: formatNumber(photos) })
}

/** The lock line of the *Library* screen when the admin protects the originals (DELETE-005.3). */
export function originalsLockText(): string {
	return t('honeycomb', 'Your admin protects the originals: honeycomb does not delete or move photos here. Flags still save.')
}

/** "6 pairs (JPEG + RAW) · 4 singles · 5 XMP sidecars. …", what the summary moves (DELETE-005.9). */
export function pictureCountsText(pairs: number, singles: number, sidecars: number): string {
	return t('honeycomb', '{pairs} · {singles} · {sidecars}. Every photo goes with all of its files.', {
		pairs: n('honeycomb', '{count} pair (JPEG + RAW)', '{count} pairs (JPEG + RAW)', pairs, { count: formatNumber(pairs) }),
		singles: n('honeycomb', '{count} single', '{count} singles', singles, { count: formatNumber(singles) }),
		sidecars: n('honeycomb', '{count} XMP sidecar', '{count} XMP sidecars', sidecars, { count: formatNumber(sidecars) }),
	})
}

/** "Not touched: Lena (shared), Locked (read-only).", the folders the switches and permissions leave out (DELETE-005.9). */
export function notTouchedText(left: readonly { readonly name: string, readonly why: 'shared' | 'readOnly' | 'notDone' }[]): string {
	const why = { shared: t('honeycomb', 'shared'), readOnly: t('honeycomb', 'read-only'), notDone: t('honeycomb', 'not done') }
	return t('honeycomb', 'Not touched: {folders}.', { folders: left.map((folder) => `${folder.name} (${why[folder.why]})`).join(', ') })
}

/** "1 file will be deleted permanently", the heading of the warning (ADR 0036). */
export function permanentTitleText(files: number): string {
	return n('honeycomb', '{count} file will be deleted permanently', '{count} files will be deleted permanently', files, { count: formatNumber(files) })
}

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { formatNumber, n, t } from '../shared/l10n.ts'

/** The entry of a folder's ⋯ menu (DELETE-007.1). */
export const deleteFolderText = () => t('honeycomb', 'Delete folder…')

/** Why a library root has no *Delete folder…* (DELETE-007.1). */
export const libraryRootReasonText = () => t('honeycomb', 'A library root stays; remove it in the library setup first')

/** Why a folder without the delete permission has no *Delete folder…* (DELETE-007.1). */
export const notPermittedReasonText = () => t('honeycomb', 'You may not delete this folder')

/** "Move Trip to trash?", the confirm's title (DELETE-007.2). */
export const confirmTitleText = (name: string) => t('honeycomb', 'Move {name} to trash?', { name })

/** The confirm's button, naming the photos (DELETE-007.2). */
export function confirmLabelText(photos: number): string {
	return photos === 0
		? t('honeycomb', 'Move folder to trash')
		: n('honeycomb', 'Move folder and {count} photo to trash', 'Move folder and {count} photos to trash', photos, { count: formatNumber(photos) })
}

/** While the count runs (DELETE-007.2). */
export const countingText = () => t('honeycomb', 'Counting what is in the folder…')

/** A failed count (DELETE-007.2). */
export const countFailedText = () => t('honeycomb', 'Could not count what is in the folder.')

/** The parts of the counts line, each only when not zero (DELETE-007.2). */
export const photosPartText = (photos: number) => n('honeycomb', '{count} photo', '{count} photos', photos, { count: formatNumber(photos) })
export const inPairsText = (photos: string, pairs: number) => n('honeycomb', '{photos} in {count} pair', '{photos} in {count} pairs', pairs, { photos, count: formatNumber(pairs) })
export const sidecarsPartText = (count: number) => n('honeycomb', '{count} XMP sidecar', '{count} XMP sidecars', count, { count: formatNumber(count) })
export const othersPartText = (count: number) => n('honeycomb', '{count} other file', '{count} other files', count, { count: formatNumber(count) })
export const subfoldersPartText = (count: number) => n('honeycomb', '{count} subfolder', '{count} subfolders', count, { count: formatNumber(count) })
export const nothingInItText = () => t('honeycomb', 'Nothing in it')

/** "18 of them are picked." (DELETE-007.2). */
export const pickedText = (picked: number) => n('honeycomb', '{count} of them is picked.', '{count} of them are picked.', picked, { count: formatNumber(picked) })

/** The way back (DELETE-007.2). */
export const restorableText = () => t('honeycomb', 'You can restore it from the Nextcloud trash bin.')

/** The shares that end (DELETE-007.3). */
export function sharesText(shares: number): string {
	return shares === 1 ? t('honeycomb', 'Shared once; the share ends.') : t('honeycomb', 'Shared {count} times; the shares end.', { count: formatNumber(shares) })
}

/** The tick a shared folder needs (DELETE-007.3). */
export const endSharesText = () => t('honeycomb', 'End the shares and move the folder to trash')

/** Why the button waits for the tick (DELETE-007.3). */
export const tickSharesText = () => t('honeycomb', 'Tick the box to end the shares')

/** The toast's buttons (DELETE-007.4). */
export const restoreLabelText = () => t('honeycomb', 'Restore')
export const openTrashBinText = () => t('honeycomb', 'Open trash bin')
export const tryAgainText = () => t('honeycomb', 'Try again')

/** The toast of each outcome, by its wire code (DELETE-007.4, .6, .7). */
export const OUTCOME_TEXTS = {
	trashed: (name: string) => t('honeycomb', 'Moved {name} to trash', { name }),
	partial: (name: string, stayed: number) => n('honeycomb', 'Moved part of {name} to trash; {count} file stayed', 'Moved part of {name} to trash; {count} files stayed', stayed, { name, count: formatNumber(stayed) }),
	protected: () => t('honeycomb', 'Moving to trash is switched off by your admin'),
	notPermitted: (name: string) => t('honeycomb', 'You may not delete {name}', { name }),
	libraryRoot: (name: string) => t('honeycomb', '{name} is a library root or holds one; it stays', { name }),
	sharedWithYou: (name: string) => t('honeycomb', '{name} is shared with you; only its owner can delete it', { name }),
	noTrashBin: (name: string) => t('honeycomb', 'The trash bin would not keep {name}, so it stays', { name }),
	locked: (name: string) => t('honeycomb', '{name} is in use; try again later', { name }),
	notFound: (name: string) => t('honeycomb', '{name} is no longer there', { name }),
	failed: (name: string) => t('honeycomb', 'Could not move {name} to trash', { name }),
} as const

/** The toast after *Restore* (DELETE-007.5). */
export const restoredText = (name: string) => t('honeycomb', 'Restored {name}', { name })
export const restoreConflictText = (name: string) => t('honeycomb', 'A folder {name} is in its place again; restore it in the trash bin', { name })
export const restoreFailedText = (name: string) => t('honeycomb', 'Could not restore {name}; restore it in the trash bin', { name })

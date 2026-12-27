// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyVerdict } from './copy-class.ts'
import type { NamesState } from './taken-names.ts'

import { factsText } from '../shared/feedback-text.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { photosText, reasonText } from './selection-folders-text.ts'
import { NAMES_STATE } from './taken-names.ts'

/** The job title of step 3. */
export const moveJobTitle = () => t('honeycomb', 'Moving photos')
export const undoText = () => t('honeycomb', 'Undo')
export const tryMoveAgainText = () => t('honeycomb', 'Try again')
export const moveFailedText = () => t('honeycomb', 'Could not move the photos. Nothing was moved. Try again.')
export const undoFailedText = () => t('honeycomb', 'Could not put the photos back. Nothing was moved. Try again.')
export const moveIntoTripText = () => t('honeycomb', 'Move into trip folders…')
export const showStayedText = () => t('honeycomb', 'Show what stayed')
export const chooseAnotherFolderText = () => t('honeycomb', 'Choose another folder…')
export const chooseAFolderText = () => t('honeycomb', 'Choose a folder')
export const removeEmptyFolderText = () => t('honeycomb', 'Remove empty folder…')
export const emptyConfirmButton = () => t('honeycomb', 'Move folder to trash')
export const folderTrashedText = () => t('honeycomb', 'Moved the folder to trash')
export const folderNotEmptyText = () => t('honeycomb', 'The folder is not empty any more. Nothing was moved.')
export const folderTrashFailedText = () => t('honeycomb', 'Could not move the folder to trash. Nothing was moved. Try again.')

/** "Moving 12 of 585 photos…". */
export function moveProgressText(done: number, total: number): string {
	return t('honeycomb', 'Moving {done} of {total} photos…', { done: formatNumber(done), total: formatNumber(total) })
}

/** The line a move run ends with (SELFOLDERS-006 *The run*). */
export function moveEndText(end: 'done' | 'partial' | 'stopped', moved: number, total: number): string {
	if (end === 'stopped') {
		return t('honeycomb', 'Stopped: moved {done} of {total} photos', { done: formatNumber(moved), total: formatNumber(total) })
	}
	if (end === 'done') {
		return t('honeycomb', 'Moved {photos} into their trip folders', { photos: photosText(moved) })
	}
	return t('honeycomb', 'Moved {done} of {total} photos into their trip folders · {kept} stayed', { done: formatNumber(moved), total: formatNumber(total), kept: formatNumber(total - moved) })
}

/** Why a photo stayed in its selection folder. */
export function moveReasonText(reason: string): string {
	switch (reason) {
		case 'nameTaken':
			return t('honeycomb', 'name taken')
		case 'unsent':
			return t('honeycomb', 'it was not sent')
		default:
			return t('honeycomb', 'could not be moved')
	}
}

/** What *Undo* did. */
export function undoneText(moved: number, failed: number): string {
	return failed === 0 ? t('honeycomb', 'Moved {photos} back', { photos: photosText(moved) }) : t('honeycomb', 'Moved {done} of {total} photos back · {failed} stayed', { done: formatNumber(moved), total: formatNumber(moved + failed), failed: formatNumber(failed) })
}

/** "Move 585 photos into their trip folders?", the confirm's title. */
export const moveConfirmTitle = (count: number) => t('honeycomb', 'Move {photos} into their trip folders?', { photos: photosText(count) })

/** "Move 585 photos", the confirm's button. */
export const moveConfirmButton = (count: number) => t('honeycomb', 'Move {photos}', { photos: photosText(count) })

/** "96 into Trips/2009 Asia", one line of the confirm. */
export function moveLineText(count: number, target: string): string {
	return t('honeycomb', '{count} into {target}', { count: formatNumber(count), target: target.replace(/^\//, '') })
}

/** "Resolved 23 folders", the title of the result card. */
export function resolvedTitleText(folders: number): string {
	return n('honeycomb', 'Resolved {count} folder', 'Resolved {count} folders', folders, { count: formatNumber(folders) })
}

/** "Tagged 2,010 photos · moved 969 copies to trash · 1,041 stayed". */
export function resultFactsText(tagged: number, trashed: number, stayed: number): string {
	return factsText(
		t('honeycomb', 'Tagged {photos}', { photos: photosText(tagged) }),
		t('honeycomb', 'moved {copies} to trash', { copies: n('honeycomb', '{count} copy', '{count} copies', trashed, { count: formatNumber(trashed) }) }),
		t('honeycomb', '{count} stayed', { count: formatNumber(stayed) }),
	)
}

/** The note on the selection-only photos of the result card. */
export function selectionOnlyNoteText(count: number): string {
	return n('honeycomb', '{count} photo exists only in selection folders. It is tagged and safe where it is. Move it next to the trip\'s other photos?', '{count} photos exist only in selection folders. They are tagged and safe where they are. Move them next to the trip\'s other photos?', count, { count: formatNumber(count) })
}

/** The note on the edited and DNG only copies of the result card. */
export function copiesNoteText(count: number): string {
	return n('honeycomb', '{count} copy is edited or has only a DNG original. You can move it into its trip folder.', '{count} copies are edited or have only a DNG original. You can move them into their trip folders.', count, { count: formatNumber(count) })
}

/** Why an edited or DNG only copy stayed in its selection folder. */
export function stayedReasonText(verdict: CopyVerdict): string {
	return reasonText(verdict) ?? t('honeycomb', 'the original is only a DNG')
}

/** The tooltip and name of a copy's tick. */
export const copyTickText = (name: string) => t('honeycomb', 'Move {name}', { name }, undefined, PLAIN_TEXT)

/** What the confirm knows of the names in the target folders (SELFOLDERS-006.14). */
export function namesText(state: NamesState, taken: number): string {
	const count = { count: formatNumber(taken) }
	if (state === NAMES_STATE.CHECKING) {
		return t('honeycomb', 'Checking the names in the trip folders…')
	}
	if (state === NAMES_STATE.UNKNOWN) {
		return taken === 0
			? t('honeycomb', 'Could not check the names in the trip folders. A photo whose name is taken stays where it is.')
			: n('honeycomb', 'At least {count} name is already taken in the trip folders. That photo stays where it is.', 'At least {count} names are already taken in the trip folders. Those photos stay where they are.', taken, count)
	}
	return taken === 0
		? t('honeycomb', 'No name is taken in the trip folders.')
		: n('honeycomb', '{count} name is already taken in the trip folders. That photo stays where it is.', '{count} names are already taken in the trip folders. Those photos stay where they are.', taken, count)
}

/** "Resolved 2026-12-14 · 3 left in folder", the state of a resolved folder row; `at` is in seconds. */
export function resolvedStateText(at: number, left: number): string {
	return t('honeycomb', 'Resolved {date} · {left} left in folder', { date: new Date(at * 1000).toISOString().slice(0, 10), left: formatNumber(left) })
}

/** "Move the empty folder selektion-trip-a-2010 to trash?", the title of the confirm. */
export const emptyConfirmTitle = (name: string) => t('honeycomb', 'Move the empty folder {name} to trash?', { name })

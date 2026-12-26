// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MoveFailure, MoveReport } from '../logic/move-report.ts'

import { errorReasonOf, isOriginalsProtected, TrashBinOffError } from '../api/index.ts'
import { neverSent, NOT_LISTED } from '../logic/move-report.ts'
import { folderName } from '../logic/move-targets.ts'
import { FlagsStillSavingError, RequestTimeoutError } from '../logic/timed-request.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { originalsProtectedText } from '../shared/originals-protected.ts'

/** Why a file did not move, in the user's words. */
export function moveFailureReason(result: MoveFailure): string {
	switch (result) {
		case 'notFound':
			return t('honeycomb', 'File is gone or no longer a photo; reload the folder')
		case 'changed':
			return t('honeycomb', 'File changed since the folder was listed; reload the folder, then move again')
		case 'notPermitted':
			return t('honeycomb', 'You may not move this file or write to the target folder')
		case 'locked':
			return t('honeycomb', 'File is locked (another process is writing to it)')
		case 'exists':
			return t('honeycomb', 'A file with this name appeared in the target folder; move again')
		case 'skipped':
			return t('honeycomb', 'Not tried, because another file of this photo failed')
		case 'noAnswer':
			return t('honeycomb', 'No answer in time: it may have moved on the server')
		case 'notSent':
			return t('honeycomb', 'Not sent: an earlier request failed')
		case NOT_LISTED:
			return t('honeycomb', 'Not sent: its folder could not be listed again')
		case 'movedBack':
			return t('honeycomb', 'Moved back, because another file of this photo failed')
		case 'otherStorage':
			return t('honeycomb', 'Not moved: the target is outside the shared folder or storage the file is on')
		case 'noTrashBin':
			return t('honeycomb', 'Not moved: the file it would replace has no trash bin on its storage')
		case 'tooLarge':
			return t('honeycomb', 'Not moved: the file it would replace is larger than the trash bin allows')
		default:
			return t('honeycomb', 'Could not move the file')
	}
}

/** "1 failed" with the count formatted. */
const failedText = (count: number) => n('honeycomb', '{count} failed', '{count} failed', count, { count: formatNumber(count) }, PLAIN_TEXT)

/** The toast after a move: the one picture or the photos moved, or the files moved and failed. */
export function movedText(report: MoveReport, target: string): string {
	const folder = folderName(target)
	const moved = report.moved.length
	if (report.failed.length > 0) {
		const unsent = report.failed.filter(({ result }) => neverSent(result)).length
		const parts = [n('honeycomb', 'Moved {count} file to {folder}', 'Moved {count} files to {folder}', moved, { count: formatNumber(moved), folder }, PLAIN_TEXT)]
		if (report.failed.length > unsent) {
			parts.push(failedText(report.failed.length - unsent))
		}
		if (unsent > 0) {
			parts.push(n('honeycomb', '{count} not sent', '{count} not sent', unsent, { count: formatNumber(unsent) }, PLAIN_TEXT))
		}
		return parts.join(' · ')
	}
	if (report.pictures === 1) {
		return t('honeycomb', 'Moved {name} to {folder}', { name: report.moved[0]!.file.picture.baseName, folder }, undefined, PLAIN_TEXT)
	}
	return n('honeycomb', 'Moved {count} photo to {folder}', 'Moved {count} photos to {folder}', report.pictures, { count: formatNumber(report.pictures), folder }, PLAIN_TEXT)
}

/** The toast after *Undo* of a move. */
export function movedBackText(moved: number, failed: number): string {
	const text = n('honeycomb', 'Moved {count} file back', 'Moved {count} files back', moved, { count: formatNumber(moved) }, PLAIN_TEXT)
	return failed > 0 ? `${text} · ${failedText(failed)}` : text
}

/** The toast when the probe or the move request fails. */
export function moveFailedText(error: unknown): string {
	if (error instanceof TrashBinOffError) {
		return t('honeycomb', 'The Nextcloud trash bin is off, so nothing was moved. honeycomb replaces files only into the trash bin.')
	}
	switch (errorReasonOf(error)) {
		case 'bad-path':
			return t('honeycomb', 'Could not move the photos: a target path is not valid. Nothing moved.')
		case 'conflict':
			return t('honeycomb', 'Could not move the photos: a file is both moved and replaced. Nothing moved.')
	}
	if (error instanceof FlagsStillSavingError) {
		return t('honeycomb', 'Your flags are still saving, so nothing was moved. Try again in a moment.')
	}
	if (isOriginalsProtected(error)) {
		return originalsProtectedText()
	}
	return error instanceof RequestTimeoutError
		? t('honeycomb', 'The server did not answer within {seconds} s; reload the folder to see what moved.', { seconds: error.seconds }, undefined, PLAIN_TEXT)
		: t('honeycomb', 'Could not move the photos; reload the folder to see what changed.')
}

/** The move summary's note on what a move keeps and what *Undo* does. */
export function moveNote(replace: boolean): string {
	return replace
		? t('honeycomb', 'Moved on the server: shares, tags, comments and decisions stay with the files. Undo moves them back; replaced files stay in the Nextcloud trash bin.')
		: t('honeycomb', 'Moved on the server: shares, tags, comments and decisions stay with the files. Undo moves them back.')
}

/** Why the move summary keeps a picture out: it would leave its storage (MOVE-004.16). */
export function leavesStorageText(): string {
	return t('honeycomb', 'is not moved: the target is outside its shared folder or storage')
}

/** Why a picture's `{number}` is its place in the move (MOVE-001.10). */
export function numberFallbackText(): string {
	return t('honeycomb', 'numbered by its place in the move: its file name does not end in digits')
}

/** How many photos and files, e.g. `2 photos · 3 files`. */
export function photosAndFilesText(photos: number, files: number): string {
	return `${n('honeycomb', '{count} photo', '{count} photos', photos, { count: formatNumber(photos) }, PLAIN_TEXT)} · ${n('honeycomb', '{count} file', '{count} files', files, { count: formatNumber(files) }, PLAIN_TEXT)}`
}

/** Confirm's note on what a move keeps, what *Undo* does and, with a replace, where the replaced files go (MOVE-004.8). */
export function confirmNote(replace: boolean): string {
	const kept = t('honeycomb', 'Shares, tags, comments and decisions stay with the files on the same storage. Undo in the toast moves them back.')
	return replace ? `${kept} ${t('honeycomb', 'Replaced files stay in the Nextcloud trash bin.')}` : kept
}

/** Confirm's conflicts line: how many get a suffix, are skipped and replace, e.g. `1 replaces the existing file` (MOVE-004.8). */
export function conflictsText(suffix: number, skip: number, replace: number): string {
	return [
		suffix > 0 ? n('honeycomb', '{count} gets a suffix', '{count} get a suffix', suffix, { count: formatNumber(suffix) }, PLAIN_TEXT) : null,
		skip > 0 ? n('honeycomb', '{count} skipped', '{count} skipped', skip, { count: formatNumber(skip) }, PLAIN_TEXT) : null,
		replace > 0 ? n('honeycomb', '{count} replaces the existing file', '{count} replace the existing files', replace, { count: formatNumber(replace) }, PLAIN_TEXT) : null,
	].filter((part) => part !== null).join(', ')
}

/** The footer line of a running move: "Moving 12 of 340 photos to Out…" (APP-005.7). */
export function movingText(done: number, total: number, folder: string): string {
	return n('honeycomb', 'Moving {done} of {total} photo to {folder}…', 'Moving {done} of {total} photos to {folder}…', total, { done: formatNumber(done), total: formatNumber(total), folder: folderName(folder) }, PLAIN_TEXT)
}

/** What a stopped move did: "moved 120 of 340 photos to Out", for the line "Stopped: …". */
export function movedOfText(done: number, total: number, target: string): string {
	return n('honeycomb', 'moved {done} of {total} photo to {folder}', 'moved {done} of {total} photos to {folder}', total, { done: formatNumber(done), total: formatNumber(total), folder: folderName(target) }, PLAIN_TEXT)
}

/** Why a move cannot start or touch photos now: another move is running (MOVE-004.39). */
export function movingRunsText(): string {
	return t('honeycomb', 'Moving is running')
}

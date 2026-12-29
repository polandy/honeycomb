// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { QueueProgress, ReasonCount, StayReason } from '../logic/delete-queue.ts'

import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'
import { originalsProtectedText } from '../shared/originals-protected.ts'
import { skippedText, stayReason } from './trash-text.ts'

/** Where a background delete run is, as the strip and the panel show it (DELETE-005 Background run states). */
export const DELETE_PHASE = { checking: 'checking', running: 'running', asking: 'asking', stopping: 'stopping', done: 'done', partial: 'partial', stopped: 'stopped', failed: 'failed', restoring: 'restoring', restored: 'restored' } as const

/** One of the phases of `DELETE_PHASE`. */
export type DeletePhase = typeof DELETE_PHASE[keyof typeof DELETE_PHASE]

/** What the strip's lines need beyond the counts. */
export interface StripFacts {
	readonly folder: string
	readonly timeLeft: string
	readonly protectedEnd: boolean
	readonly restoreDone: number
	readonly restored: number
	/** Whether the run holds photos that need not be rejected: RAWs or chosen ones. */
	readonly mixed: boolean
	/** Whether 10 s passed without an answer (DELETE-002.47). */
	readonly stalled: boolean
	/** The one reason every photo failed for, if any. */
	readonly cause: StayReason | null
}

const SECOND_MS = 1000
const MINUTE_S = 60

/** "Alps", the last part of a folder path. */
export function folderName(path: string): string {
	return path.split('/').filter((part) => part !== '').at(-1) ?? path
}

/** "about 40 s left", "about 3 min left", or "counting…" while too few photos were answered (DELETE-005.24). */
export function timeLeftText(ms: number | null): string {
	if (ms === null) {
		return t('honeycomb', 'counting…')
	}
	const seconds = Math.max(1, Math.round(ms / SECOND_MS))
	return seconds < MINUTE_S
		? t('honeycomb', 'about {count} s left', { count: formatNumber(seconds) })
		: t('honeycomb', 'about {count} min left', { count: formatNumber(Math.round(seconds / MINUTE_S)) })
}

/** "214 rejected photos in 4 folders", "214 photos in 4 folders" for a mixed run. */
function photosInText(photos: number, folders: number, mixed: boolean): string {
	return t('honeycomb', '{photos} in {folders}', {
		photos: mixed ? n('honeycomb', '{count} photo', '{count} photos', photos, { count: formatNumber(photos) }) : n('honeycomb', '{count} rejected photo', '{count} rejected photos', photos, { count: formatNumber(photos) }),
		folders: n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) }),
	})
}

/** "Moved 10 photos to trash". */
function movedText(photos: number): string {
	return n('honeycomb', 'Moved {count} photo to trash', 'Moved {count} photos to trash', photos, { count: formatNumber(photos) })
}

/** Whether every photo that went was deleted for good, none to the trash bin. */
function onlyDeleted(progress: QueueProgress): boolean {
	return progress.restorable === 0 && progress.deletedFiles > 0
}

/** "Moved 2 photos to trash", or "Deleted 2 photos permanently" when none went to the trash bin (DELETE-002.21). */
function doneText(progress: QueueProgress): string {
	return onlyDeleted(progress)
		? n('honeycomb', 'Deleted {count} photo permanently', 'Deleted {count} photos permanently', progress.moved, { count: formatNumber(progress.moved) })
		: movedText(progress.restorable)
}

/** "120 MB freed · Restore possible", without the promise when nothing can come back. */
function freedText(progress: QueueProgress): string {
	const size = formatFileSize(progress.bytes)
	return onlyDeleted(progress) ? t('honeycomb', '{size} freed', { size }) : t('honeycomb', '{size} freed · Restore possible', { size })
}

/** The line with "1 file deleted permanently" after it, for files the trash bin did not keep (DELETE-002.21). */
export function withDeleted(line: string, { deletedFiles }: QueueProgress): string {
	return deletedFiles === 0 ? line : `${line} · ${n('honeycomb', '{count} file deleted permanently', '{count} files deleted permanently', deletedFiles, { count: formatNumber(deletedFiles) })}`
}

/** "Moved 3 of 6 · 3 failed". */
function partialText(progress: QueueProgress): string {
	return t('honeycomb', 'Moved {moved} of {total} · {failed} failed', { moved: formatNumber(progress.moved), total: formatNumber(progress.total), failed: formatNumber(progress.failed) })
}

/** "Restored 2 photos". */
function restoredPhotosText(photos: number): string {
	return n('honeycomb', 'Restored {count} photo', 'Restored {count} photos', photos, { count: formatNumber(photos) })
}

/** The strip's two lines in each phase (DELETE-005.23, .24). */
export function stripLines(phase: DeletePhase, progress: QueueProgress, facts: StripFacts): [string, string] {
	const done = formatNumber(progress.done)
	const total = formatNumber(progress.total)
	switch (phase) {
		case 'checking':
			return [t('honeycomb', 'Checking the photos…'), photosInText(progress.total, progress.folders.length, facts.mixed)]
		case 'running':
			return [t('honeycomb', 'Moving to trash · {done} of {total}', { done, total }), facts.stalled ? stillWorkingText() : `${folderName(facts.folder)} · ${facts.timeLeft}`]
		case 'asking':
			return [t('honeycomb', 'A decision waits'), t('honeycomb', 'Some files cannot go to the trash bin')]
		case 'stopping':
			return [t('honeycomb', 'Stopping…'), facts.stalled ? stillWorkingText() : t('honeycomb', 'Waiting for the requests on their way')]
		case 'done':
			return [doneText(progress), withSkipped(withDeleted(freedText(progress), progress), progress)]
		case 'partial':
			return [partialText(progress), withSkipped(t('honeycomb', 'Tap for details and Try again'), progress)]
		case 'stopped':
			return [t('honeycomb', 'Stopped: moved {moved} of {total}', { moved: formatNumber(progress.moved), total }), notMovedLine(progress.total - progress.done + progress.heldBack, facts.mixed)]
		case 'failed':
			return [t('honeycomb', 'Not moved'), facts.protectedEnd ? originalsProtectedText() : failedLine(progress, facts.cause)]
		case 'restoring':
			return [t('honeycomb', 'Restoring · {done} of {total}', { done: formatNumber(facts.restoreDone), total: formatNumber(progress.restorable) }), t('honeycomb', 'From the Nextcloud trash bin')]
		case 'restored':
			return [restoredPhotosText(facts.restored), restoredFlagText(facts.restored, facts.mixed)]
	}
}

/** "Still working — nothing is lost" (DELETE-002.47). */
export function stillWorkingText(): string {
	return t('honeycomb', 'Still working — nothing is lost')
}

/** The line with "2 photos skipped" after it, for the photos that stayed (DELETE-002.16). */
function withSkipped(line: string, progress: QueueProgress): string {
	const stayed = progress.skipped + progress.unkept
	return stayed === 0 ? line : `${line} · ${skippedText(stayed)}`
}

/** Why nothing moved: the one cause, "3 photos failed", or "2 photos skipped" when none failed. */
function failedLine(progress: QueueProgress, cause: StayReason | null): string {
	if (progress.failed === 0) {
		return skippedText(progress.skipped + progress.unkept)
	}
	const failed = n('honeycomb', '{count} photo failed', '{count} photos failed', progress.failed, { count: formatNumber(progress.failed) })
	return withSkipped(cause === null ? failed : `${failed}: ${stayReason(cause, {})}`, progress)
}

/** "They are rejected again", or for a mixed run that each has its flag back. */
function restoredFlagText(photos: number, mixed: boolean): string {
	if (mixed) {
		return n('honeycomb', 'It has its flag back', 'They have their flags back', photos)
	}
	return n('honeycomb', 'It is rejected again', 'They are rejected again', photos)
}

/** "4 rejected photos not moved", "4 photos not moved" for a mixed run. */
function notMovedLine(photos: number, mixed: boolean): string {
	if (mixed) {
		return n('honeycomb', '{count} photo not moved', '{count} photos not moved', photos, { count: formatNumber(photos) })
	}
	return n('honeycomb', '{count} rejected photo not moved', '{count} rejected photos not moved', photos, { count: formatNumber(photos) })
}

/** The panel's title in each phase (DELETE-005.24). */
export function panelTitle(phase: DeletePhase, progress: QueueProgress): string {
	switch (phase) {
		case 'stopping':
			return t('honeycomb', 'Stopping…')
		case 'partial':
			return t('honeycomb', 'Moved to trash, with problems')
		case 'failed':
			return t('honeycomb', 'Not moved')
		case 'done':
		case 'stopped':
			return onlyDeleted(progress) ? t('honeycomb', 'Deleted permanently') : t('honeycomb', 'Moved to trash')
		case 'restoring':
			return t('honeycomb', 'Restoring from the trash bin')
		case 'restored':
			return t('honeycomb', 'Restored')
		default:
			return t('honeycomb', 'Moving to trash')
	}
}

/** "25 of 50 photos", the panel's count. */
export function countText(done: number, total: number): string {
	return n('honeycomb', '{done} of {count} photo', '{done} of {count} photos', total, { done: formatNumber(done), count: formatNumber(total) })
}

/** "25 files · 25 MB", what moved so far. */
export function movedSizeText(files: number, bytes: number): string {
	return t('honeycomb', '{files} · {size}', { files: n('honeycomb', '{count} file', '{count} files', files, { count: formatNumber(files) }), size: formatFileSize(bytes) })
}

/** "3 photos: File is locked (…). Nothing of them moved.", why a folder's photos failed (DELETE-005.29). */
export function folderCause(reasons: readonly ReasonCount[]): string {
	return reasons.map(({ reason, count }) => n('honeycomb', '{count} photo: {reason}. It did not move.', '{count} photos: {reason}. Nothing of them moved.', count, { count: formatNumber(count), reason: stayReason(reason, {}) })).join(' ')
}

/** The partial run's callout (DELETE-005.29). */
export function partialNote(failed: number, mixed: boolean): string {
	if (mixed) {
		return n('honeycomb', '{count} photo could not be moved whole; what is left of it stays in its folder. What moved stays in the trash bin.', '{count} photos could not be moved whole; what is left of them stays in their folder. What moved stays in the trash bin.', failed, { count: formatNumber(failed) })
	}
	return n('honeycomb', '{count} photo could not be moved; it stays rejected in its folder. What moved stays in the trash bin.', '{count} photos could not be moved; they stay rejected in their folder. What moved stays in the trash bin.', failed, { count: formatNumber(failed) })
}

/** The note under a running panel: the run goes on on the server (DELETE-005.24, .45). */
export function runningNote(): string {
	return t('honeycomb', 'You can keep culling, leave honeycomb or close the browser: the server goes on until every photo is answered. Stop ends the run after the photos in progress; what moved stays in the trash bin.')
}

/** The note while the server cannot be reached; the run goes on there (DELETE-005.46). */
export function unreachableNote(): string {
	return t('honeycomb', 'Cannot reach the server. The run goes on there; honeycomb asks again.')
}

/** "2 photos stayed in place: …", the photos changed or rescued since the listing, or empty (DELETE-005.13). */
export function stayedNote(photos: number): string {
	return photos === 0 ? '' : n('honeycomb', '{count} photo stayed in place: it changed or was rescued since the listing.', '{count} photos stayed in place: they changed or were rescued since the listing.', photos, { count: formatNumber(photos) })
}

/** "2 photos stayed in place: you stopped …", the photos *Stop* held back, or empty (DELETE-005.27). */
export function heldBackNote(photos: number): string {
	return photos === 0 ? '' : n('honeycomb', '{count} photo stayed in place: you stopped before it was sent.', '{count} photos stayed in place: you stopped before they were sent.', photos, { count: formatNumber(photos) })
}

/** "Moving 214 photos to trash. It runs in the background." (DELETE-005.41). */
export function startAnnouncement(photos: number): string {
	return n('honeycomb', 'Moving {count} photo to trash. It runs in the background.', 'Moving {count} photos to trash. It runs in the background.', photos, { count: formatNumber(photos) })
}

/** "Moving to trash: 54 of 214 photos", at each quarter (DELETE-005.41). */
export function progressAnnouncement(done: number, total: number): string {
	return t('honeycomb', 'Moving to trash: {count}', { count: countText(done, total) })
}

/** The run's end as the status region says it (DELETE-005.41). */
export function endAnnouncement(phase: DeletePhase, progress: QueueProgress, facts: StripFacts): string {
	if (phase === 'partial') {
		return n('honeycomb', 'Moved {moved} of {count} photo to trash; {failed} failed.', 'Moved {moved} of {count} photos to trash; {failed} failed.', progress.total, { moved: formatNumber(progress.moved), count: formatNumber(progress.total), failed: formatNumber(progress.failed) })
	}
	return phase === 'done' ? `${doneText(progress)}.` : `${stripLines(phase, progress, facts).join('. ')}.`
}

/** "Restored 2 photos. They are rejected again." (DELETE-005.41). */
export function restoredAnnouncement(photos: number, mixed: boolean): string {
	return `${restoredPhotosText(photos)}. ${restoredFlagText(photos, mixed)}.`
}

/** "Could not restore the photos; they are still in the Nextcloud trash bin." */
export function restoreFailedText(): string {
	return t('honeycomb', 'Could not restore the photos; they are still in the Nextcloud trash bin.')
}

/** "Restore 10", the button that brings back what the run moved (DELETE-005.15). */
export function restoreLabelText(photos: number): string {
	return t('honeycomb', 'Restore {count}', { count: formatNumber(photos) })
}

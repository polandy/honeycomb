// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { QueueProgress, ReasonCount } from '../logic/delete-queue.ts'

import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'
import { originalsProtectedText } from '../shared/originals-protected.ts'
import { failureReason } from './trash-text.ts'

/** Where a background delete run is, as the strip and the panel show it (DELETE-005 Background run states). */
export type DeletePhase = 'checking' | 'running' | 'waiting' | 'asking' | 'stopping' | 'done' | 'partial' | 'stopped' | 'failed' | 'restoring' | 'restored' | 'paused'

/** What the strip's lines need beyond the counts. */
export interface StripFacts {
	readonly folder: string
	readonly timeLeft: string
	readonly protectedEnd: boolean
	readonly restoreDone: number
	readonly restored: number
	readonly originalsProtected: boolean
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

/** "214 rejected photos in 4 folders". */
function rejectedInText(photos: number, folders: number): string {
	return t('honeycomb', '{photos} in {folders}', {
		photos: n('honeycomb', '{count} rejected photo', '{count} rejected photos', photos, { count: formatNumber(photos) }),
		folders: n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) }),
	})
}

/** "Moved 10 photos to trash". */
function movedText(photos: number): string {
	return n('honeycomb', 'Moved {count} photo to trash', 'Moved {count} photos to trash', photos, { count: formatNumber(photos) })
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
			return [t('honeycomb', 'Checking the photos…'), rejectedInText(progress.total, progress.folders.length)]
		case 'running':
			return [t('honeycomb', 'Moving to trash · {done} of {total}', { done, total }), `${folderName(facts.folder)} · ${facts.timeLeft}`]
		case 'waiting':
			return [t('honeycomb', 'Waiting: the server asks for a pause'), t('honeycomb', '{done} of {total} answered', { done, total })]
		case 'asking':
			return [t('honeycomb', 'A decision waits'), t('honeycomb', 'Some files cannot go to the trash bin')]
		case 'stopping':
			return [t('honeycomb', 'Stopping…'), t('honeycomb', 'Waiting for the requests on their way')]
		case 'done':
			return [movedText(progress.moved), t('honeycomb', '{size} freed · Restore possible', { size: formatFileSize(progress.bytes) })]
		case 'partial':
			return [partialText(progress), t('honeycomb', 'Tap for details and Try again')]
		case 'stopped':
			return [t('honeycomb', 'Stopped: moved {moved} of {total}', { moved: formatNumber(progress.moved), total }), notMovedLine(progress.total - progress.done)]
		case 'failed':
			return [t('honeycomb', 'Not moved'), facts.protectedEnd ? originalsProtectedText() : n('honeycomb', '{count} photo failed', '{count} photos failed', progress.failed, { count: formatNumber(progress.failed) })]
		case 'restoring':
			return [t('honeycomb', 'Restoring · {done} of {total}', { done: formatNumber(facts.restoreDone), total: formatNumber(progress.moved) }), t('honeycomb', 'From the Nextcloud trash bin')]
		case 'restored':
			return [restoredPhotosText(facts.restored), rejectedAgainText(facts.restored)]
		case 'paused':
			return [n('honeycomb', 'Delete paused: {count} photo not moved yet', 'Delete paused: {count} photos not moved yet', progress.total - progress.done, { count: formatNumber(progress.total - progress.done) }), facts.originalsProtected ? originalsProtectedText() : t('honeycomb', 'Tap to resume or cancel')]
	}
}

/** "They are rejected again". */
function rejectedAgainText(photos: number): string {
	return n('honeycomb', 'It is rejected again', 'They are rejected again', photos)
}

/** "4 rejected photos not moved". */
function notMovedLine(photos: number): string {
	return n('honeycomb', '{count} rejected photo not moved', '{count} rejected photos not moved', photos, { count: formatNumber(photos) })
}

/** The panel's title in each phase (DELETE-005.24). */
export function panelTitle(phase: DeletePhase): string {
	switch (phase) {
		case 'stopping':
			return t('honeycomb', 'Stopping…')
		case 'partial':
		case 'failed':
			return t('honeycomb', 'Moved to trash, with problems')
		case 'done':
		case 'stopped':
			return t('honeycomb', 'Moved to trash')
		case 'restoring':
			return t('honeycomb', 'Restoring from the trash bin')
		case 'restored':
			return t('honeycomb', 'Restored')
		case 'paused':
			return t('honeycomb', 'Delete paused')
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
	return reasons.map(({ reason, count }) => n('honeycomb', '{count} photo: {reason}. It did not move.', '{count} photos: {reason}. Nothing of them moved.', count, { count: formatNumber(count), reason: failureReason(reason) })).join(' ')
}

/** The partial run's callout (DELETE-005.29). */
export function partialNote(failed: number): string {
	return n('honeycomb', '{count} photo could not be moved; it stays rejected in its folder. What moved stays in the trash bin.', '{count} photos could not be moved; they stay rejected in their folder. What moved stays in the trash bin.', failed, { count: formatNumber(failed) })
}

/** The note under a running panel, with whether a reload can resume it (DELETE-005.24, .39). */
export function runningNote(resumable: boolean): string {
	const reload = resumable ? t('honeycomb', 'Reloading the page pauses the run; honeycomb offers to resume it.') : t('honeycomb', 'This run cannot resume after a reload.')
	return `${t('honeycomb', 'You can keep culling. Stop ends the run after the requests on their way; what moved stays in the trash bin.')} ${reload}`
}

/** The note of a paused delete: the photos wait, or the admin's switch that forbids resuming (DELETE-005.33, .35). */
export function pausedNote(originalsProtected: boolean): string {
	return originalsProtected ? originalsProtectedText() : t('honeycomb', 'The photos stay rejected in their folders until you resume.')
}

/** "2 photos stayed in place: …", the photos changed or rescued since the listing, or empty (DELETE-005.13). */
export function stayedNote(photos: number): string {
	return photos === 0 ? '' : n('honeycomb', '{count} photo stayed in place: it changed or was rescued since the listing.', '{count} photos stayed in place: they changed or were rescued since the listing.', photos, { count: formatNumber(photos) })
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
	return phase === 'done' ? `${movedText(progress.moved)}.` : `${stripLines(phase, progress, facts).join('. ')}.`
}

/** "Restored 2 photos. They are rejected again." (DELETE-005.41). */
export function restoredAnnouncement(photos: number): string {
	return `${restoredPhotosText(photos)}. ${rejectedAgainText(photos)}.`
}

/** "Could not restore the photos; they are still in the Nextcloud trash bin." */
export function restoreFailedText(): string {
	return t('honeycomb', 'Could not restore the photos; they are still in the Nextcloud trash bin.')
}

/** "Could not list the photos again; try again." */
export function relistFailedText(): string {
	return t('honeycomb', 'Could not list the failed photos again; try again.')
}

/** "Restore 10", the button that brings back what the run moved (DELETE-005.15). */
export function restoreLabelText(photos: number): string {
	return t('honeycomb', 'Restore {count}', { count: formatNumber(photos) })
}

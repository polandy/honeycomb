// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyJob, CopyRefusedError } from '../api/index.ts'

import { COPY_STATE } from '../api/index.ts'
import { folderName } from '../logic/move-targets.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** Why a file of a photo did not copy, or why the job ended, in the user's words (MOVE-006). */
const REASONS: Record<string, () => string> = {
	notFound: () => t('honeycomb', 'File is gone or no longer a photo; reload the folder'),
	changed: () => t('honeycomb', 'File changed since the folder was listed'),
	exists: () => t('honeycomb', 'A file with this name is in the target folder'),
	source: () => t('honeycomb', 'The name is taken by a photo of this copy, which is never replaced'),
	notPermitted: () => t('honeycomb', 'The photo’s share allows no download, or you may not create or replace files in the target folder'),
	locked: () => t('honeycomb', 'File is locked (another process is writing to it)'),
	noTrashBin: () => t('honeycomb', 'The file it would replace has no trash bin on its storage'),
	tooLarge: () => t('honeycomb', 'The file it would replace is larger than the trash bin allows'),
	quota: () => t('honeycomb', 'The target has no room left'),
	skipped: () => t('honeycomb', 'Not copied, because another file of this photo failed'),
	nothing: () => t('honeycomb', 'The photo has no file of this choice'),
	targetGone: () => t('honeycomb', 'The target folder is gone or no longer allows creating files'),
	userGone: () => t('honeycomb', 'Your account is gone'),
}

/** The reason in the user's words; any other is the plain failure. */
export function copyReason(reason: string | null | undefined): string {
	return (REASONS[reason ?? ''] ?? (() => t('honeycomb', 'Could not copy the file')))()
}

/** What the server's error codes of a refused start say. */
const REFUSALS: Record<string, () => string> = {
	quota: () => t('honeycomb', 'The target folder has no room for these files'),
	'folder-not-writable': () => t('honeycomb', 'You may not create files in this folder'),
	'folder-not-readable': () => t('honeycomb', 'This folder is gone or not yours to open'),
	'folder-not-found': () => t('honeycomb', 'This folder is gone or not yours to open'),
	'trash-bin-disabled': () => t('honeycomb', 'Replacing needs the Nextcloud trash bin, which is turned off'),
	protected: () => t('honeycomb', 'The administrator protects the originals, so files cannot be replaced'),
}

/** Why the server refused to start the copy. */
export function copyRefusedText(error: CopyRefusedError): string {
	return (REFUSALS[error.code] ?? (() => t('honeycomb', 'The copy was refused')))()
}

/** Why a copy did not start: the flag saves before it did not answer in time (MOVE-006.43). */
export function copyWaitsText(): string {
	return t('honeycomb', 'Your flags are still saving, so nothing was copied. Try again in a moment.')
}

/** The count of photos: `5 of 40 photos`. */
export function copyCountText(done: number, total: number): string {
	return n('honeycomb', '{done} of {count} photo', '{done} of {count} photos', total, { done: formatNumber(done), count: formatNumber(total) }, PLAIN_TEXT)
}

/** The title of the strip and the panel for each phase of the job; a running job is the default. */
const TITLES: Record<string, (folder: string) => string> = {
	done: (folder) => t('honeycomb', 'Copied to {folder}', { folder }),
	partial: (folder) => t('honeycomb', 'Copied to {folder}', { folder }),
	stopped: (folder) => t('honeycomb', 'Copy to {folder} stopped', { folder }),
	failed: (folder) => t('honeycomb', 'Copy to {folder} failed', { folder }),
	stopping: (folder) => t('honeycomb', 'Stopping the copy to {folder}…', { folder }),
	undoing: (folder) => t('honeycomb', 'Taking the copy back from {folder}…', { folder }),
	undone: (folder) => t('honeycomb', 'Copy to {folder} taken back', { folder }),
}

/** The title of the strip and the panel for the job's phase. */
export function copyTitle(job: CopyJob, phase: string): string {
	const folder = folderName(job.target)
	return (TITLES[phase] ?? ((named) => t('honeycomb', 'Copying to {folder}', { folder: named })))(folder)
}

/** What stands between the counts of a line. */
const SEPARATOR = ' · '

/** The line under the title: the counts of the job. */
export function copyDetail(job: CopyJob): string {
	const { copied, failed, skipped, undone } = job.counts
	const parts = [n('honeycomb', '{count} copied', '{count} copied', copied, { count: formatNumber(copied) }, PLAIN_TEXT)]
	if (skipped > 0) {
		parts.push(t('honeycomb', '{count} skipped', { count: formatNumber(skipped) }))
	}
	if (failed > 0) {
		parts.push(t('honeycomb', '{count} failed', { count: formatNumber(failed) }))
	}
	if (undone > 0) {
		parts.push(t('honeycomb', '{count} taken back', { count: formatNumber(undone) }))
	}
	if (job.halfCopy) {
		parts.push(t('honeycomb', '1 half copied'))
	}
	return parts.join(SEPARATOR)
}

/** The toast of an ended copy. */
function copiedText(job: CopyJob): string {
	const folder = folderName(job.target)
	if (job.counts.failed > 0 || job.state !== COPY_STATE.DONE) {
		return t('honeycomb', '{copied} of {total} photos copied to {folder}', { copied: formatNumber(job.counts.copied), total: formatNumber(job.total), folder })
	}
	return n('honeycomb', '{count} photo copied to {folder}', '{count} photos copied to {folder}', job.counts.copied, { count: formatNumber(job.counts.copied), folder }, PLAIN_TEXT)
}

/** The message of an ended copy: its counts, why it ended early and a half copy left behind (MOVE-006.42). */
export function copyEndText(job: CopyJob): string {
	return [
		copiedText(job),
		...(job.counts.copied === 0 && job.reason !== null ? [copyReason(job.reason)] : []),
		...(job.halfCopy ? [t('honeycomb', 'One photo is half copied; Undo removes its files')] : []),
	].join('. ')
}

/** The toast of an undone copy; one that only had a half copy to remove counts no photo. */
export function copyUndoneText(job: CopyJob): string {
	const count = job.counts.undone
	if (count === 0) {
		return copyTitle(job, COPY_STATE.UNDONE)
	}
	return n('honeycomb', '{count} photo taken back to the trash bin', '{count} photos taken back to the trash bin', count, { count: formatNumber(count) }, PLAIN_TEXT)
}

/** Said while a copy runs and the user starts another. */
export function copyRunsText(): string {
	return t('honeycomb', 'A copy is running. Wait until it ends, or stop it first.')
}

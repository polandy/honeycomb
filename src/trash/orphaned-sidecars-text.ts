// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { OrphanedSidecarReport, OrphanedSidecarSkip } from '../logic/orphaned-sidecars.ts'
import type { RunEnd } from '../shared/feedback.ts'

import { factsText, failedText, foundSoFarText, partialText, stoppedText } from '../shared/feedback-text.ts'
import { formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { unkeptReason } from './trash-text.ts'

/** "3 orphaned sidecars, 4 kB", the total above the list (XMP-009.11). */
export function totalText(count: number, size: number): string {
	return n('honeycomb', '{count} orphaned sidecar, {size}', '{count} orphaned sidecars, {size}', count, { count: formatNumber(count), size: formatFileSize(size) }, PLAIN_TEXT)
}

/** "/Photos – 2 sidecars, 2 kB", one folder of the list. */
export function folderText(path: string, count: number, size: number): string {
	return n('honeycomb', '{path} – {count} sidecar, {size}', '{path} – {count} sidecars, {size}', count, { path, count: formatNumber(count), size: formatFileSize(size) }, PLAIN_TEXT)
}

/** "Move 3 sidecars to trash", the confirmation. */
export function moveText(count: number): string {
	return n('honeycomb', 'Move {count} sidecar to trash', 'Move {count} sidecars to trash', count, { count: formatNumber(count) }, PLAIN_TEXT)
}

/** "2 moved to the trash bin, 1 skipped", the report of a move (XMP-009.12). */
export function reportText(trashed: number, skipped: number): string {
	return t('honeycomb', '{trashed} moved to the trash bin, {skipped} skipped', { trashed: formatNumber(trashed), skipped: formatNumber(skipped) }, undefined, PLAIN_TEXT)
}

/** "3 sidecars got no answer from the server; …", after a move that stopped (XMP-009.12). */
export function notSentText(count: number): string {
	return n('honeycomb', '{count} sidecar got no answer from the server; find orphaned sidecars again to see which stayed.', '{count} sidecars got no answer from the server; find orphaned sidecars again to see which stayed.', count, { count: formatNumber(count) }, PLAIN_TEXT)
}

/** Why a sidecar stayed, in the user's words. */
export function skipReason(reason: OrphanedSidecarSkip): string {
	switch (reason) {
		case 'notOrphaned':
			return t('honeycomb', 'A photo or video it belongs to is in its folder now')
		case 'notFound':
			return t('honeycomb', 'File is gone; find orphaned sidecars again')
		case 'changed':
			return t('honeycomb', 'File changed since the scan; find orphaned sidecars again')
		case 'notPermitted':
			return t('honeycomb', 'You may not delete this file')
		case 'noTrashBin':
		case 'tooLarge':
			return unkeptReason(reason)
		case 'locked':
			return t('honeycomb', 'File is locked (another process is writing to it)')
		default:
			return t('honeycomb', 'Could not move the file to the trash bin')
	}
}

/** "Looking… 120 found so far", the line of the scan. */
export function scanProgressText(found: number): string {
	return foundSoFarText(t('honeycomb', 'Looking'), found)
}

/** "4 kB · 3 folders · /Photos/2024": size, folders looked at and the current folder. */
export function scanFactsText(size: number, folders: number, current: string): string {
	return factsText(formatFileSize(size), n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) }), current)
}

/** "120 of 370 sidecars moved", the line of the move. */
export function moveProgressText(answered: number, total: number): string {
	return n('honeycomb', '{done} of {total} sidecar moved', '{done} of {total} sidecars moved', total, { done: formatNumber(answered), total: formatNumber(total) })
}

/** Says the move goes on without the page (XMP-009.26). */
export function serverJobText(): string {
	return t('honeycomb', 'The move runs on the server: you can close honeycomb, it goes on and its report waits here.')
}

/** The line of an ended scan: the total, what a Stop kept, or the failure. */
export function scanEndText(end: RunEnd, count: number, size: number): string {
	switch (end) {
		case 'done':
			return totalText(count, size)
		case 'stopped':
			return stoppedText(n('honeycomb', '{count} orphaned sidecar found so far, {size}', '{count} orphaned sidecars found so far, {size}', count, { count: formatNumber(count), size: formatFileSize(size) }))
		default:
			return failedText(t('honeycomb', 'Could not look for orphaned sidecars.'), t('honeycomb', 'Nothing was found.'))
	}
}

/** The line of an ended move: facts of what moved, what is left or the failure (APP-005). */
export function moveEndText(end: RunEnd, report: OrphanedSidecarReport, freed: number, total: number): string {
	const moved = n('honeycomb', 'Moved {count} sidecar to trash', 'Moved {count} sidecars to trash', report.trashed, { count: formatNumber(report.trashed) })
	switch (end) {
		case 'done':
			return factsText(moved, t('honeycomb', '{size} freed', { size: formatFileSize(freed) }))
		case 'stopped':
			return stoppedText(t('honeycomb', 'moved {done} of {total} sidecars to trash', { done: formatNumber(report.trashed), total: formatNumber(total) }))
		case 'partial':
			return partialText(factsText(moved, t('honeycomb', '{size} freed', { size: formatFileSize(freed) })), report.skipped.length, report.notSent)
		default:
			return failedText(t('honeycomb', 'Could not move the sidecars to trash.'), t('honeycomb', 'Nothing was moved.'))
	}
}

/** "The last scan stopped when honeycomb was left, with 1 found in /Photos." */
export function interruptedScanText(found: number, path: string): string {
	return t('honeycomb', 'The last scan stopped when honeycomb was left, with {found} found in {path}.', { found: formatNumber(found), path })
}

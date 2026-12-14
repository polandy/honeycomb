// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClassCounts, CopyClass, CopyVerdict } from './copy-class.ts'
import type { ScanPass } from './selection-folders-api.ts'
import type { TripNameProblem } from './trip-tag.ts'

import { factsText } from '../shared/feedback-text.ts'
import { formatDateTime, formatNumber, n, t } from '../shared/l10n.ts'
import { COPY_CLASSES } from './copy-class.ts'

/** The page title and navigation entry. */
export function pageTitle(): string {
	return t('honeycomb', 'Selection folders')
}

/** The job title of the scan. */
export function scanJobTitle(): string {
	return t('honeycomb', 'Selection folder scan')
}

/** The one-sentence intro of the page. */
export function introText(): string {
	return t('honeycomb', 'Finds copies of photos you once collected in selection folders, tags the originals and moves only verified copies to the trash bin. Nothing moves until you confirm.')
}

/** "Found by name in your library · 24 folders". */
export function foundText(count: number): string {
	return factsText(t('honeycomb', 'Found by name in your library'), n('honeycomb', '{count} folder', '{count} folders', count, { count: formatNumber(count) }))
}

/** A folder's photo count. */
export function photosText(count: number): string {
	return n('honeycomb', '{count} photo', '{count} photos', count, { count: formatNumber(count) })
}

/** *Scan 23 folders*. */
export function scanButtonText(count: number): string {
	return n('honeycomb', 'Scan {count} folder', 'Scan {count} folders', count, { count: formatNumber(count) })
}

/** The name of a pass, as the progress line starts. */
export function passText(pass: ScanPass): string {
	switch (pass) {
		case 'library':
			return t('honeycomb', 'Reading the library')
		case 'copies':
			return t('honeycomb', 'Reading the copies')
		default:
			return t('honeycomb', 'Matching')
	}
}

/** "Matching 1,240 of 2,010 photos…". */
export function progressText(pass: ScanPass, done: number, total: number): string {
	return t('honeycomb', '{pass} {done} of {total} photos…', { pass: passText(pass), done: formatNumber(done), total: formatNumber(total) })
}

/** "DocumentID 900 · Content hash 300 · EXIF 40 · Left 0": the running counts per rule. */
export function ruleCountsText(counts: { readonly documentId: number, readonly contentHash: number, readonly exif: number, readonly left: number }): string {
	return factsText(
		t('honeycomb', 'DocumentID {count}', { count: formatNumber(counts.documentId) }),
		t('honeycomb', 'Content hash {count}', { count: formatNumber(counts.contentHash) }),
		t('honeycomb', 'EXIF {count}', { count: formatNumber(counts.exif) }),
		t('honeycomb', 'Left {count}', { count: formatNumber(counts.left) }),
	)
}

/** "The scan stopped at 1,240 of 2,010 photos.". */
export function interruptedText(done: number, total: number): string {
	return t('honeycomb', 'The scan stopped at {done} of {total} photos.', { done: formatNumber(done), total: formatNumber(total) })
}

/** "Scanned 2026-12-14 · 23 folders". */
export function scannedText(at: number, folders: number): string {
	return factsText(t('honeycomb', 'Scanned {date}', { date: formatDateTime(at) }), n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) }))
}

/** "23 folders · 2,010 photos". */
export function totalsText(folders: number, photos: number): string {
	return factsText(n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) }), photosText(photos))
}

/** The name of a class. */
export function className(copyClass: CopyClass): string {
	switch (copyClass) {
		case 'identical':
			return t('honeycomb', 'Identical')
		case 're-encoded':
			return t('honeycomb', 'Re-encoded')
		case 'edited':
			return t('honeycomb', 'Edited')
		case 'dng-only':
			return t('honeycomb', 'DNG only')
		default:
			return t('honeycomb', 'No original')
	}
}

/** "701 identical": one legend entry. */
function legendEntry(copyClass: CopyClass, count: number): string {
	const number = formatNumber(count)
	switch (copyClass) {
		case 'identical':
			return t('honeycomb', '{count} identical', { count: number })
		case 're-encoded':
			return t('honeycomb', '{count} re-encoded', { count: number })
		case 'edited':
			return t('honeycomb', '{count} edited', { count: number })
		case 'dng-only':
			return t('honeycomb', '{count} DNG only', { count: number })
		default:
			return t('honeycomb', '{count} no original', { count: number })
	}
}

/** "701 identical, 268 re-encoded, …": every class with a copy, in the bar order. */
export function legendText(counts: ClassCounts): string {
	return COPY_CLASSES.filter((copyClass) => counts[copyClass] > 0).map((copyClass) => legendEntry(copyClass, counts[copyClass])).join(', ')
}

/** *Edited 31*: a class chip; *All 367* for all. */
export function chipText(copyClass: CopyClass | 'all', count: number): string {
	return `${copyClass === 'all' ? t('honeycomb', 'All') : className(copyClass)} ${formatNumber(count)}`
}

/** "No edited photos in this folder". */
export function noClassText(copyClass: CopyClass): string {
	return t('honeycomb', 'No {class} photos in this folder', { class: className(copyClass).toLowerCase() })
}

/** "Tag: Selektion/trip-asia-2009". */
export function tagText(tag: string): string {
	return t('honeycomb', 'Tag: {tag}', { tag })
}

/** "Trip folder: 01-city-a … 06-city-f". */
export function tripFolderLine(folders: string): string {
	return t('honeycomb', 'Trip folder: {folders}', { folders })
}

/** Why a trip name is refused. */
export function tripProblemText(problem: NonNullable<TripNameProblem>): string {
	switch (problem) {
		case 'empty':
			return t('honeycomb', 'Enter a name.')
		case 'slash':
			return t('honeycomb', 'A tag name cannot contain "/".')
		default:
			return t('honeycomb', 'A tag name cannot contain "|".')
	}
}

/** The note of a pair: the rule or reason, *resaved*, and "2 copies" or "2 originals". */
export function pairNote(verdict: CopyVerdict): string {
	const notes: string[] = []
	if (verdict.copyClass === 're-encoded') {
		notes.push(t('honeycomb', 'resaved'))
	}
	notes.push(reasonText(verdict) ?? ruleText(verdict))
	if (verdict.originalCount > 1) {
		notes.push(n('honeycomb', '{count} original', '{count} originals', verdict.originalCount, { count: formatNumber(verdict.originalCount) }))
	}
	if (verdict.copyCount > 1) {
		notes.push(n('honeycomb', '{count} copy', '{count} copies', verdict.copyCount, { count: formatNumber(verdict.copyCount) }))
	}
	return factsText(...notes.filter((note) => note !== ''))
}

function ruleText(verdict: CopyVerdict): string {
	switch (verdict.rule) {
		case 'document-id':
			return t('honeycomb', 'DocumentID')
		case 'content-hash':
			return t('honeycomb', 'hash')
		case 'exif':
			return t('honeycomb', 'EXIF')
		default:
			return ''
	}
}

function reasonText(verdict: CopyVerdict): string | null {
	switch (verdict.reason) {
		case 'pixels-differ':
			return t('honeycomb', 'pixels differ')
		case 'not-comparable':
			return t('honeycomb', 'could not compare the pixels')
		case 'raw-differs':
			return t('honeycomb', 'the RAW differs')
		case 'no-match':
			return t('honeycomb', 'no match')
		case 'ambiguous':
			return t('honeycomb', 'ambiguous match')
		case 'unreadable':
			return t('honeycomb', 'could not be read')
		case 'not-a-copy':
			return t('honeycomb', 'marked not a copy')
		default:
			return null
	}
}

/** "016-IMG_3107 ↔ 01-city-a/IMG_3107": the copy's name and its original's, by folder. */
export function pairNamesText(copyPath: string, originalPath: string | null): string {
	const copy = baseName(copyPath)
	return originalPath === null ? copy : `${copy} ↔ ${parentAndName(originalPath)}`
}

function baseName(path: string): string {
	const name = path.slice(path.lastIndexOf('/') + 1)
	const dot = name.lastIndexOf('.')
	return dot > 0 ? name.slice(0, dot) : name
}

function parentAndName(path: string): string {
	const parts = path.split('/').filter((part) => part !== '')
	return parts.length < 2 ? baseName(path) : `${parts[parts.length - 2]}/${baseName(path)}`
}

/** Fixed words of the page, one function each. */
export const addFolderText = () => t('honeycomb', 'Add a folder…')
export const addFailedText = () => t('honeycomb', 'Could not add the folder.')
export const candidatesFailedText = () => t('honeycomb', 'Could not load the selection folders.')
export const latestFailedText = () => t('honeycomb', 'Could not load the last scan.')
export const notSavedText = () => t('honeycomb', 'Could not save the change. It was taken back.')
export const doubtfulText = () => t('honeycomb', 'not a selection?')
export const noCandidatesText = () => t('honeycomb', 'No selection folders found by name')
export const tickOneText = () => t('honeycomb', 'Tick at least one folder')
export const tryAgainText = () => t('honeycomb', 'Try again')
export const backText = () => t('honeycomb', 'Back to the cull')
export const keepCullingText = () => t('honeycomb', 'Keep culling')
export const backToListText = () => t('honeycomb', 'Back to Selection folders')
export const pauseText = () => t('honeycomb', 'Pause')
export const pausingText = () => t('honeycomb', 'Pausing…')
export const resumeText = () => t('honeycomb', 'Resume')
export const scanAgainText = () => t('honeycomb', 'Scan again')
export const chooseFoldersText = () => t('honeycomb', 'Choose folders')
export const notScannedText = () => t('honeycomb', 'Not scanned')
export const noPhotosText = () => t('honeycomb', 'No photos in this folder')
export const showAllText = () => t('honeycomb', 'Show all')
export const editTagText = () => t('honeycomb', 'Edit tag')
export const tripLabelText = () => t('honeycomb', 'Trip')
export const saveText = () => t('honeycomb', 'Save')
export const cancelText = () => t('honeycomb', 'Cancel')
export const moreText = () => t('honeycomb', 'More')
export const noneText = () => t('honeycomb', 'none')
export const excludeText = () => t('honeycomb', 'Exclude')
export const includeText = () => t('honeycomb', 'Include')
export const excludedText = () => t('honeycomb', 'Excluded')
export const notACopyText = () => t('honeycomb', 'Not a copy')
export const undoNotACopyText = () => t('honeycomb', 'Undo not a copy')

/** The label of a folder's checkbox. */
export function includeFolderText(name: string): string {
	return t('honeycomb', 'Include {folder}', { folder: name })
}

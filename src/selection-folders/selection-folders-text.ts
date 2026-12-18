// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClassCounts, CopyClass, CopyVerdict } from './copy-class.ts'
import type { ScanPass } from './selection-folders-api.ts'
import type { TripNameProblem } from './trip-tag.ts'

import { factsText } from '../shared/feedback-text.ts'
import { formatDateTime, formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'
import { COPY_CLASSES } from './copy-class.ts'

/** The page title and navigation entry. */
export function pageTitle(): string {
	return t('honeycomb', 'Selection folders')
}

/** The job title of the scan. */
export function scanJobTitle(): string {
	return t('honeycomb', 'Selection folder scan')
}

/** The job title of step 1. */
export function tagJobTitle(): string {
	return t('honeycomb', 'Tagging photos')
}

/** The job title of *Remove these tags*. */
export function untagJobTitle(): string {
	return t('honeycomb', 'Removing tags')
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

/** The name of a pass, as the progress line starts; the library pass names the level it searches (SELFOLDERS-002.25). */
function passText(pass: ScanPass, level: number): string {
	switch (pass) {
		case 'library':
			return level <= 1 ? t('honeycomb', 'Searching beside the selection folders') : n('honeycomb', 'Searching {count} folder level higher', 'Searching {count} folder levels higher', level - 1, { count: formatNumber(level - 1) })
		case 'copies':
			return t('honeycomb', 'Reading the copies')
		default:
			return t('honeycomb', 'Matching')
	}
}

/** "Matching 1,240 of 2,010 photos…". */
export function progressText(pass: ScanPass, done: number, total: number, level: number): string {
	return t('honeycomb', '{pass} {done} of {total} photos…', { pass: passText(pass, level), done: formatNumber(done), total: formatNumber(total) })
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

/**
 *
 */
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

/**
 *
 */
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

/**
 *
 */
function baseName(path: string): string {
	const name = path.slice(path.lastIndexOf('/') + 1)
	const dot = name.lastIndexOf('.')
	return dot > 0 ? name.slice(0, dot) : name
}

/**
 *
 */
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
export const selectAllText = () => t('honeycomb', 'Select all')
export const selectNoneText = () => t('honeycomb', 'Select none')
export const tickOneText = () => t('honeycomb', 'Tick at least one folder')
export const filterFoldersText = () => t('honeycomb', 'Filter by path')
export const noFolderMatchesText = () => t('honeycomb', 'No folder matches the filter')
export const clearFilterText = () => t('honeycomb', 'Clear filter')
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

/** The stepper's three steps. */
export const stepNames = () => [t('honeycomb', '1 Scan'), t('honeycomb', '2 Tag originals'), t('honeycomb', '3 Trash copies')] as const
export const stepsLabelText = () => t('honeycomb', 'Steps')
export const step2LockedText = () => t('honeycomb', 'Step 2 unlocks when the tags are written.')
export const removeTagsText = () => t('honeycomb', 'Remove these tags')
export const detailsText = () => t('honeycomb', 'Details')
export const tryFailedAgainText = () => t('honeycomb', 'Try failed files again')
export const editTagLockedText = () => t('honeycomb', 'Remove these tags first to change the tag')
export const tagFailedText = () => t('honeycomb', 'Could not tag the photos. Nothing was tagged. Try again.')
export const untagFailedText = () => t('honeycomb', 'Could not remove the tags. Nothing was removed. Try again.')
export const noFileMovesText = () => t('honeycomb', 'No file moves in this step. Remove these tags on the result takes them off again.')
export const tagIntoText = () => t('honeycomb', 'Adds Selektion/<trip> to the XMP of')

/** "1 · Tag 2,010 photos", the button of step 1. */
export function tagButtonText(count: number): string {
	return t('honeycomb', '1 · Tag {photos}', { photos: photosText(count) })
}

/** "2 · Trash 969 copies", the button of step 2. */
export function trashButtonText(count: number): string {
	return t('honeycomb', '2 · Trash {copies}', { copies: n('honeycomb', '{count} copy', '{count} copies', count, { count: formatNumber(count) }) })
}

/** "Tag 2,010 photos?", the title of the confirm; the primary button reads the same without the question mark. */
export function tagConfirmTitle(count: number): string {
	return t('honeycomb', 'Tag {photos}?', { photos: photosText(count) })
}

/**
 *
 */
export function tagConfirmButton(count: number): string {
	return t('honeycomb', 'Tag {photos}', { photos: photosText(count) })
}

/** The four lines of the confirm. */
export function tagLineTexts(lines: { readonly originals: number, readonly edited: number, readonly dngOnly: number, readonly noOriginal: number }): string[] {
	const count = (value: number) => formatNumber(value)
	return [
		t('honeycomb', '{count} originals of identical and re-encoded copies', { count: count(lines.originals) }),
		t('honeycomb', '{count} originals and edited copies (the copies also get Derivative)', { count: count(lines.edited) }),
		t('honeycomb', '{count} originals of DNG-only copies, in their RAW\'s sidecar', { count: count(lines.dngOnly) }),
		t('honeycomb', '{count} copies without an original', { count: count(lines.noOriginal) }),
	]
}

/** "Tagging 0 of 2,010 photos…" or "Removing tags from 0 of 2,010 photos…". */
export function tagProgressText(mode: 'tag' | 'remove', done: number, total: number): string {
	return mode === 'tag'
		? t('honeycomb', 'Tagging {done} of {total} photos…', { done: formatNumber(done), total: formatNumber(total) })
		: t('honeycomb', 'Removing tags from {done} of {total} photos…', { done: formatNumber(done), total: formatNumber(total) })
}

/** The line a tag or removal run ends with (SELFOLDERS-004 *Ends*). */
export function tagEndText(mode: 'tag' | 'remove', end: 'done' | 'partial' | 'stopped', done: number, total: number, failed: number): string {
	const values = { photos: photosText(done), done: formatNumber(done), total: formatNumber(total), failed: formatNumber(failed) }
	if (mode === 'tag') {
		return end === 'done'
			? t('honeycomb', 'Tagged {photos}', values)
			: end === 'partial' ? t('honeycomb', 'Tagged {photos} · {failed} failed', values) : t('honeycomb', 'Stopped: tagged {done} of {total} photos', values)
	}
	return end === 'done'
		? t('honeycomb', 'Removed the tags from {photos}', values)
		: end === 'partial' ? t('honeycomb', 'Removed the tags from {photos} · {failed} failed', values) : t('honeycomb', 'Stopped: removed the tags from {done} of {total} photos', values)
}

/** The line above the list after a reload: the run's tags are written. */
export function tagsWrittenText(count: number): string {
	return t('honeycomb', 'Tagged {photos}', { photos: photosText(count) })
}

/** Why a file failed. */
export function tagFailureText(reason: 'changed' | 'read-only' | 'unsaved' | 'missing'): string {
	switch (reason) {
		case 'changed':
			return t('honeycomb', 'changed since it was read')
		case 'read-only':
			return t('honeycomb', 'read only')
		case 'missing':
			return t('honeycomb', 'not found in its folder')
		default:
			return t('honeycomb', 'could not be saved')
	}
}

const copiesText = (count: number) => n('honeycomb', '{count} copy', '{count} copies', count, { count: formatNumber(count) })
export const trashJobTitle = () => t('honeycomb', 'Moving copies to trash')
export const trashRecheckText = () => t('honeycomb', 'Each original is checked again just before its copy moves; a changed or missing original keeps its copy. The trash bin can restore every copy to its folder.')
export const protectedStepText = () => t('honeycomb', 'Moving and removing is switched off by your admin')
export const openTrashBinText = () => t('honeycomb', 'Open trash bin')
export const reloadFolderText = () => t('honeycomb', 'Reload folder')
export const trashFailedText = () => t('honeycomb', 'Could not move the copies to trash. Nothing was moved. Try again.')
export const trashUnansweredText = () => t('honeycomb', 'No answer in time: it may have run on the server')
export const trashConfirmTitle = (count: number) => t('honeycomb', 'Move {copies} to trash?', { copies: copiesText(count) })
export const trashConfirmButton = (count: number) => t('honeycomb', 'Move {copies} to trash', { copies: copiesText(count) })

/** "Moving 0 of 969 photos to trash…". */
export function trashProgressText(done: number, total: number): string {
	return t('honeycomb', 'Moving {done} of {total} photos to trash…', { done: formatNumber(done), total: formatNumber(total) })
}

/** The counts per class of the confirm and what stays (SELFOLDERS-005 *Confirm*). */
export function trashLineTexts(lines: { readonly identical: number, readonly reEncoded: number, readonly edited: number, readonly dngOnly: number, readonly noOriginal: number }): { moves: string[], stays: string } {
	return {
		moves: [t('honeycomb', 'identical copies {count}', { count: formatNumber(lines.identical) }), t('honeycomb', 're-encoded copies {count}', { count: formatNumber(lines.reEncoded) })],
		stays: t('honeycomb', 'Stay in place: {edited}, {dngOnly}, {selectionOnly}.', {
			edited: n('honeycomb', '{count} edited export', '{count} edited exports', lines.edited, { count: formatNumber(lines.edited) }),
			dngOnly: n('honeycomb', '{count} copy of DNG-only originals', '{count} copies of DNG-only originals', lines.dngOnly, { count: formatNumber(lines.dngOnly) }),
			selectionOnly: n('honeycomb', '{count} selection-only photo', '{count} selection-only photos', lines.noOriginal, { count: formatNumber(lines.noOriginal) }),
		}),
	}
}

/** Why a copy stayed, for *Details*. */
export function keptReasonText(reason: string): string {
	switch (reason) {
		case 'originalChanged':
			return t('honeycomb', 'its original changed since the scan')
		case 'originalMissing':
			return t('honeycomb', 'its original is gone or in a selection folder')
		case 'notTagged':
			return t('honeycomb', 'its original does not hold the tag')
		case 'copyChanged':
			return t('honeycomb', 'it changed since the scan')
		case 'notInScan':
			return t('honeycomb', 'it is no longer a copy to trash in the scan')
		case 'unsent':
			return t('honeycomb', 'it was not sent')
		default:
			return t('honeycomb', 'could not be moved')
	}
}

/** The line a trash run ends with (SELFOLDERS-005 *Ends*); `reasons` are those of the kept copies. */
export function trashEndText(end: 'done' | 'partial' | 'stopped', moved: number, total: number, freed: number, reasons: readonly string[]): string {
	const photos = photosText(moved)
	if (end === 'stopped') {
		return t('honeycomb', 'Stopped: moved {done} of {total} photos to trash', { done: formatNumber(moved), total: formatNumber(total) })
	}
	if (end === 'done') {
		return t('honeycomb', 'Moved {photos} to trash · {size} freed', { photos, size: formatFileSize(freed) })
	}
	const why = reasons.every((reason) => reason === 'originalChanged') ? t('honeycomb', 'their original changed since the scan') : t('honeycomb', 'see Details')
	return t('honeycomb', 'Moved {photos} to trash · kept {copies}: {why}', { photos, copies: copiesText(reasons.length), why })
}

/** The folder menu's entry for a folder with photos (SELFOLDERS-001.13). */
export function checkAsSelectionText(): string {
	return t('honeycomb', 'Check as selection folder…')
}

/** The folder menu's entry for a folder holding candidates (SELFOLDERS-001.13). */
export function selectionInsideText(count: number): string {
	return t('honeycomb', 'Selection folders inside ({count})…', { count: formatNumber(count) })
}

/** The badge on a candidate's name in the folder menu (SELFOLDERS-001.13). */
export function looksLikeOneText(): string {
	return t('honeycomb', 'Looks like one')
}

/** Why the entry of a read-only folder is disabled (SELFOLDERS-001.13). */
export function readOnlyFolderText(): string {
	return t('honeycomb', 'Read-only folder')
}

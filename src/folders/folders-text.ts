// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderSums, SubtreeState } from '../logic/folder-hierarchy.ts'
import type { FolderFilter, FolderSort, SortDirection, YearHeading } from '../logic/folder-list.ts'
import type { FolderProgress } from '../logic/folder-progress.ts'
import type { FolderRow } from '../logic/folder-row.ts'
import type { LibraryRootRefusal } from '../logic/library-roots.ts'

import { newCount, percent } from '../logic/folder-row.ts'
import { isInsideRoots } from '../logic/library-roots.ts'
import { formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** Between the parts of a line of the list. */
const SEPARATOR = ' · '
const DATE_LENGTH = 'YYYY-MM-DD'.length

/** The chip labels of the filters (FOLDERS-002). */
export function filterLabel(filter: FolderFilter): string {
	return { suggested: t('honeycomb', 'Suggested'), new: t('honeycomb', 'New photos'), all: t('honeycomb', 'All'), raws: t('honeycomb', 'RAWs to decide') }[filter]
}

/** The labels of the sorts (FOLDERS-002). */
export function sortLabel(sort: FolderSort): string {
	return {
		suggested: t('honeycomb', 'Suggested'),
		name: t('honeycomb', 'Name'),
		size: t('honeycomb', 'Size'),
		progress: t('honeycomb', 'Progress'),
		undecided: t('honeycomb', 'Most undecided'),
		oldest: t('honeycomb', 'Oldest'),
		newest: t('honeycomb', 'Newest'),
	}[sort]
}

/** The direction button's label: *A–Z*, *Largest*, *Least done* and their reverse; null for a sort without a direction. */
export function directionLabel(sort: FolderSort, direction: SortDirection): string | null {
	const ascending = direction === 'ascending'
	switch (sort) {
		case 'name':
			return ascending ? t('honeycomb', 'A–Z') : t('honeycomb', 'Z–A')
		case 'size':
			return ascending ? t('honeycomb', 'Smallest') : t('honeycomb', 'Largest')
		case 'progress':
			return ascending ? t('honeycomb', 'Least done') : t('honeycomb', 'Most done')
		default:
			return null
	}
}

/** The title row's line: the listed folders and their size, "8 folders · 29.4 GB". */
export function listedText(folders: number, bytes: number): string {
	return `${foldersText(folders)}${SEPARATOR}${formatFileSize(bytes)}`
}

/** A year heading's text; folders without a capture time are headed *Unknown year*. */
export function yearHeadingText(heading: YearHeading): string | null {
	return heading === 'unknown' ? t('honeycomb', 'Unknown year') : heading === null ? null : String(heading)
}

/** Why the folder is worth culling: "63 % undecided · 18 in series · 2019" (FOLDERS-001). */
export function reasonText(row: FolderRow): string {
	const parts = [t('honeycomb', '{percent} % undecided', { percent: percent(row.undecided, row.photos) })]
	if (row.bursts > 0) {
		parts.push(t('honeycomb', '{count} in series', { count: formatNumber(row.bursts) }))
	}
	if (row.oldest !== null) {
		parts.push(String(new Date(row.oldest * 1000).getUTCFullYear()))
	}
	return parts.join(SEPARATOR)
}

/** The split bar's accessible name. */
export function splitText(row: Pick<FolderRow, 'picked' | 'undecided' | 'rejected'>): string {
	const counts = { picked: formatNumber(row.picked), undecided: formatNumber(row.undecided), rejected: formatNumber(row.rejected) }
	return t('honeycomb', '{picked} picked · {undecided} undecided · {rejected} rejected', counts)
}

/** "100 photos". */
export function photosText(count: number): string {
	return n('honeycomb', '{count} photo', '{count} photos', count, { count: formatNumber(count) })
}

/** "12 folders". */
export function foldersText(count: number): string {
	return n('honeycomb', '{count} folder', '{count} folders', count, { count: formatNumber(count) })
}

/** "2 folders without photos", the note under the list (FOLDERS-007.23). */
export function withoutPhotosText(count: number): string {
	return n('honeycomb', '{count} folder without photos', '{count} folders without photos', count, { count: formatNumber(count) })
}

/** "Marked 4 folders done · 1 read-only skipped", the toast of *Mark all done* (FOLDERS-009.11). */
export function markedAllText(marked: number, readOnly: number): string {
	const text = n('honeycomb', 'Marked {count} folder done', 'Marked {count} folders done', marked, { count: formatNumber(marked) })
	return readOnly === 0 ? text : `${text}${SEPARATOR}${n('honeycomb', '{count} read-only skipped', '{count} read-only skipped', readOnly, { count: formatNumber(readOnly) })}`
}

/** "Reopened 3 folders", the toast of *Reopen all* (FOLDERS-009.13). */
export function reopenedAllText(count: number): string {
	return n('honeycomb', 'Reopened {count} folder', 'Reopened {count} folders', count, { count: formatNumber(count) })
}

/** "63 undecided". */
export function undecidedText(count: number): string {
	return t('honeycomb', '{count} undecided', { count: formatNumber(count) })
}

/** The accessible description of an open subtree row's *Mark all done* (FOLDERS-009.29). */
export function markAllDoneTip(undecided: number): string {
	return n('honeycomb', '{count} photo is still undecided; the folders can be marked done anyway', '{count} photos are still undecided; the folders can be marked done anyway', undecided, { count: formatNumber(undecided) })
}

/** The done line of a subtree whose `count` rateable folders are all done (BROWSE-003.16). */
export function subtreeDoneText(count: number): string {
	return n('honeycomb', 'All {count} folder done', 'All {count} folders done', count, { count: formatNumber(count) }, PLAIN_TEXT)
}

/** The `YYYY-MM-DD` day of Unix seconds. */
export function dayText(at: number): string {
	return new Date(at * 1000).toISOString().slice(0, DATE_LENGTH)
}

/** The line of a done folder: when and by whom; null for a folder that is not done. */
export function doneText(row: FolderRow): string | null {
	if (row.done === null) {
		return null
	}
	const date = dayText(row.done.at)
	if (row.done.by === null) {
		return t('honeycomb', 'Done {date}', { date }, undefined, PLAIN_TEXT)
	}
	return t('honeycomb', 'Done {date} · by {user}', { date, user: row.done.by }, undefined, PLAIN_TEXT)
}

/** *n new*. */
export function newText(count: number): string {
	return n('honeycomb', '{count} new', '{count} new', count, { count: formatNumber(count) })
}

/** The badge *n new* of a done folder with new photos, else null. */
export function newBadgeText(row: FolderRow): string | null {
	const count = newCount(row)
	return count > 0 ? newText(count) : null
}

/** The line under the filters while *Hide done* hides some rows (FOLDERS-002.16). */
export function hiddenDoneText(count: number): string {
	return n('honeycomb', '{count} done folder hidden', '{count} done folders hidden', count, { count: formatNumber(count) })
}

/** The title row's line for a subtree of more than 20,000 photos. */
export function largeSubtreeText(): string {
	return t('honeycomb', 'A large subtree: loading it takes a while.')
}

/** The card's subtitle: the roots (only for the whole library), folders and photos below them. */
function summaryText(roots: number | null, progress: FolderProgress): string {
	const parts = [
		foldersText(progress.folders),
		photosText(progress.photos),
	]
	if (roots !== null) {
		parts.unshift(n('honeycomb', '{count} root', '{count} roots', roots, { count: formatNumber(roots) }))
	}
	return parts.join(SEPARATOR)
}

/** The title of the progress: the root's path, *Library* for the whole library. */
export function progressTitle(root: string | null): string {
	return root ?? t('honeycomb', 'Library')
}

/** Whether the totals are read, still being counted or not available. */
export type Figures = 'final' | 'counting' | 'unavailable'

/** What stands for a number that is not known. */
export const DASH = '–'

/** Replaces totals that are not final: *Counting…* while a scan runs, a dash when there is nothing to count. */
export function unsettledText(figures: Exclude<Figures, 'final'>): string {
	return figures === 'counting' ? t('honeycomb', 'Counting…') : DASH
}

/** The totals under the progress title: the roots only for the whole library. */
export function progressSummary(root: string | null, roots: number, progress: FolderProgress): string {
	return summaryText(root === null ? roots : null, progress)
}

/** The lines of the progress card; the headline is one sentence, "20 of 24 photos open, 0 of 4 folders done". */
export function progressTexts(progress: FolderProgress): { headline: string, month: string, decided: string } {
	const photos = n('honeycomb', '{open} of {total} photo open', '{open} of {total} photos open', progress.photos, { open: formatNumber(progress.photos - progress.donePhotos), total: formatNumber(progress.photos) })
	return {
		headline: t('honeycomb', '{photos}, {folders}', { photos, folders: foldersDoneText(progress.doneFolders, progress.folders) }),
		month: t('honeycomb', '{count} this month', { count: formatNumber(progress.doneThisMonth) }),
		decided: t('honeycomb', '{percent} % of all photos decided', { percent: progress.decidedPercent }),
	}
}

/** "2 of 5 folders done". */
function foldersDoneText(done: number, total: number): string {
	return n('honeycomb', '{done} of {total} folder done', '{done} of {total} folders done', total, { done: formatNumber(done), total: formatNumber(total) })
}

/** The state line of a row with subfolders: its derived state of FOLDERS-009, `subfolders` naming an empty one's. */
export function subtreeStateText(state: SubtreeState, sums: FolderSums, subfolders: number): string {
	switch (state) {
		case 'empty':
			return n('honeycomb', 'No photos of its own · {count} subfolder', 'No photos of its own · {count} subfolders', subfolders, { count: formatNumber(subfolders) })
		case 'read-only':
			return t('honeycomb', 'Read-only')
		case 'done':
			return n('honeycomb', 'Done · all {count} folder', 'Done · all {count} folders', sums.rateable, { count: formatNumber(sums.rateable) })
		case 'complete': {
			const open = sums.rateable - sums.done
			return n('honeycomb', 'Complete · {count} folder not marked done', 'Complete · {count} folders not marked done', open, { count: formatNumber(open) })
		}
		case 'open':
			return [
				t('honeycomb', '{percent} % undecided', { percent: percent(sums.undecided, sums.photos) }),
				foldersDoneText(sums.done, sums.rateable),
			].join(SEPARATOR)
	}
}

/** The strip while the server summarises folders: the folders not yet fresh. */
export function updatingText(folders: number): string {
	return n('honeycomb', 'Updating {count} folder', 'Updating {count} folders', folders, { count: formatNumber(folders) })
}

/** Why the setup does not add a folder as a root (FOLDERS-004). */
export function refusalText(refused: LibraryRootRefusal): string {
	const path = { path: refused.path }
	switch (refused.reason) {
		case 'empty':
			return t('honeycomb', 'Your home folder cannot be a root; choose a folder in it.')
		case 'invalid':
			return t('honeycomb', '{path} is not a folder path.', path, undefined, PLAIN_TEXT)
		case 'duplicate':
			return t('honeycomb', '{path} is already a root.', path, undefined, PLAIN_TEXT)
		case 'inside':
			return t('honeycomb', '{path} lies inside the root {other}.', { ...path, other: refused.other }, undefined, PLAIN_TEXT)
		case 'contains':
			return t('honeycomb', '{path} holds the root {other}; remove that one first.', { ...path, other: refused.other }, undefined, PLAIN_TEXT)
	}
}

/** The note on a folder of a picker that is no root and lies in none, null inside a root (SETTINGS-001.36). */
export function outsideRootsNote(roots: readonly string[], path: string): string | null {
	return isInsideRoots(roots, path) ? null : t('honeycomb', 'Outside your library roots')
}

/** The note on a folder of the root picker that cannot be chosen as a root, null when it can (FOLDERS-004). */
export function rootNote(refused: LibraryRootRefusal | null): string | null {
	switch (refused?.reason) {
		case undefined:
		case 'empty':
		case 'invalid':
			return null
		case 'duplicate':
			return t('honeycomb', 'Already a root')
		case 'inside':
			return t('honeycomb', 'Inside the root {other}', { other: refused.other }, undefined, PLAIN_TEXT)
		case 'contains':
			return t('honeycomb', 'Holds the root {other}', { other: refused.other }, undefined, PLAIN_TEXT)
	}
}

/** Why an entry of a read-only folder's ⋯ menu is disabled (FOLDERS-007.12). */
export const readOnlyFolderText = () => t('honeycomb', 'Read-only folder')

/** The group headings of a folder's ⋯ menu (FOLDERS-007.12). */
export const menuGroupTexts = () => ({ cull: t('honeycomb', 'Cull'), look: t('honeycomb', 'Look'), organise: t('honeycomb', 'Organise') })

/** Why *Reopen all* is disabled (FOLDERS-008.13). */
export const nothingToReopenText = () => t('honeycomb', 'No folder here is marked done')

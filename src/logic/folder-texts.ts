// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderFilter, FolderSort, YearHeading } from './folder-list.ts'
import type { FolderProgress } from './folder-progress.ts'
import type { FolderRow } from './folder-row.ts'

const THOUSANDS_LOCALE = 'en-GB'
const DATE_LENGTH = 'YYYY-MM-DD'.length

/** The chip labels of the filters. */
export const FILTER_LABELS: Record<FolderFilter, string> = { suggested: 'Suggested', new: 'New photos', all: 'All', raws: 'RAWs to decide' }

/** The labels of the sorts. */
export const SORT_LABELS: Record<FolderSort, string> = { suggested: 'Suggested', name: 'Name', size: 'Size', progress: 'Progress', undecided: 'Most undecided', oldest: 'Oldest', newest: 'Newest' }

/** What a complete folder that is not done says. */
export const COMPLETE_TEXT = 'Complete · not marked done'

/** The badge of a folder the user may not rate. */
export const READ_ONLY_TEXT = 'Read-only'

/** What an empty list says. */
export const EMPTY_LIST_TEXT = 'No folders here.'

const UNKNOWN_YEAR_TEXT = 'Unknown year'

/** The text of a year heading; folders without a capture time are headed *Unknown year*. */
export function yearHeadingText(heading: YearHeading): string | null {
	return heading === 'unknown' ? UNKNOWN_YEAR_TEXT : heading === null ? null : String(heading)
}

/** A count with thousands separators. */
export function formatCount(count: number): string {
	return count.toLocaleString(THOUSANDS_LOCALE)
}

/** The four lines of the progress card. */
export function progressTexts(progress: FolderProgress): { headline: string, folders: string, month: string, decided: string } {
	return {
		headline: `${progress.donePercent} % of the photos are in done folders`,
		folders: `${formatCount(progress.doneFolders)} of ${formatCount(progress.folders)} folders done`,
		month: `${formatCount(progress.doneThisMonth)} this month`,
		decided: `${progress.decidedPercent} % of all photos decided`,
	}
}

/** The line of a done folder: when and by whom; null for a folder that is not done. */
export function doneText(row: FolderRow): string | null {
	if (row.done === null) {
		return null
	}
	const date = new Date(row.done.at * 1000).toISOString().slice(0, DATE_LENGTH)
	return row.done.by === null ? `Done ${date}` : `Done ${date} · by ${row.done.by}`
}

/** The strip while the server rescans folders. */
export function scanningText(folders: number): string {
	return `Updating ${plural(folders, 'folder')}`
}

/** The card's subtitle: the roots, folders and photos below them. */
export function rootsSummary(roots: number, totals: { readonly folders: number, readonly photos: number }): string {
	return [plural(roots, 'root'), plural(totals.folders, 'folder'), plural(totals.photos, 'photo')].join(' · ')
}

/** The count with the noun, pluralised unless 1. */
function plural(count: number, noun: string): string {
	return `${formatCount(count)} ${noun}${count === 1 ? '' : 's'}`
}

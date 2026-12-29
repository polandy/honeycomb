// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SearchRunState } from './search-run.ts'

import { getCanonicalLocale } from '@nextcloud/l10n'
import { SEARCH_PHOTO_CAP } from '../logic/search-query.ts'
import { countOfText, factsText } from '../shared/feedback-text.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'

/** What the strip's lines are read from. */
export interface SearchStatusInput {
	state: SearchRunState
	query: string
	scanned: number
	total: number
	approximate: boolean
	photos: number
	folders: number
	elapsedMs: number
	folder: string
	unreadable: readonly { path: string }[]
}

/** The strip's two lines and how full its bar is, in percent. */
export interface SearchStatus {
	first: string
	second: string
	percent: number
}

const FULL = 100
const MS_PER_SECOND = 1000

/** "12,400 of ~48,000 photos": the "~" while a root is still scanning (SEARCH-002.2). */
function scannedText(scanned: number, total: number, approximate: boolean): string {
	if (!approximate) {
		return countOfText(scanned, total, 'photos')
	}
	const counts = { done: formatNumber(scanned), total: formatNumber(total) }
	return n('honeycomb', '{done} of ~{total} photo', '{done} of ~{total} photos', total, counts)
}

/** "37 photos and 2 folders", or one of them alone, or "" when both are 0. */
function foundText(photos: number, folders: number): string {
	const photoText = n('honeycomb', '{count} photo', '{count} photos', photos, { count: formatNumber(photos) })
	const folderText = n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) })
	if (photos > 0 && folders > 0) {
		return t('honeycomb', '{photos} and {folders}', { photos: photoText, folders: folderText })
	}
	return photos > 0 ? photoText : folders > 0 ? folderText : ''
}

/** "1.8 s": the run's time with one decimal. */
function secondsText(ms: number): string {
	const seconds = new Intl.NumberFormat(getCanonicalLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ms / MS_PER_SECOND)
	return t('honeycomb', '{seconds} s', { seconds })
}

/** How much of the scope was searched, 0 to 100. */
function percentOf(scanned: number, total: number): number {
	return total > 0 ? Math.min(FULL, Math.round(scanned / total * FULL)) : 0
}

/** The strip's lines for each state of a search run (SEARCH-002, APP-005). */
export function searchStatus(input: SearchStatusInput): SearchStatus {
	const percent = percentOf(input.scanned, input.total)
	const found = foundText(input.photos, input.folders)
	const searched = scannedText(input.scanned, input.total, input.approximate)
	switch (input.state) {
		case 'idle':
			return { first: '', second: '', percent: 0 }
		case 'running':
			return {
				first: factsText(t('honeycomb', 'Searching {searched}…', { searched }), found === '' ? t('honeycomb', 'no matches yet') : t('honeycomb', '{found} found', { found })),
				second: input.folder === '' ? '' : t('honeycomb', 'in {folder}', { folder: input.folder }),
				percent,
			}
		case 'done':
			return {
				first: found === ''
					? factsText(t('honeycomb', 'Search finished'), t('honeycomb', 'nothing matches “{query}”', { query: input.query }))
					: factsText(t('honeycomb', 'Search finished'), found, secondsText(input.elapsedMs)),
				second: '',
				percent: FULL,
			}
		case 'stopped': {
			const count = formatNumber(input.photos + input.folders)
			return { first: factsText(t('honeycomb', 'Stopped'), t('honeycomb', 'searched {searched}', { searched }), t('honeycomb', '{count} found', { count })), second: '', percent }
		}
		case 'partial': {
			const unread = input.unreadable.length
			return {
				first: factsText(t('honeycomb', 'Search finished'), found === '' ? t('honeycomb', 'nothing') : found, n('honeycomb', '{count} folder could not be read', '{count} folders could not be read', unread, { count: formatNumber(unread) })),
				second: input.unreadable.map((folder) => folder.path).join(', '),
				percent: FULL,
			}
		}
		case 'failed':
			return { first: t('honeycomb', 'Could not search: the server did not answer'), second: '', percent }
		case 'capped':
			return { first: factsText(t('honeycomb', 'Showing the first {count} photos', { count: formatNumber(input.photos) }), t('honeycomb', 'type more letters to narrow the search')), second: '', percent: FULL }
	}
}

/** The row below the last result: how the list ends (SEARCH-003.13). */
export function tailText(state: SearchRunState): string {
	switch (state) {
		case 'idle':
			return ''
		case 'running':
			return t('honeycomb', 'Still searching. You can scroll, open and decide meanwhile.')
		case 'done':
			return t('honeycomb', 'End of the results')
		case 'partial':
			return factsText(t('honeycomb', 'End of the results'), t('honeycomb', 'some folders could not be read'))
		case 'stopped':
		case 'failed':
			return t('honeycomb', 'The search is not complete')
		case 'capped':
			return t('honeycomb', 'Only the first {count} photos are shown. Type more letters to narrow the search.', { count: formatNumber(SEARCH_PHOTO_CAP) })
	}
}

/** The toolbar's count line over the results: "52 found photos", "3 of 52 found photos shown" while the filters hide some (SEARCH-003.18). */
export function foundCountText(found: number, shown: number | null): string {
	return shown === null
		? n('honeycomb', '{count} found photo', '{count} found photos', found, { count: formatNumber(found) })
		: n('honeycomb', '{shown} of {count} found photo shown', '{shown} of {count} found photos shown', found, { shown: formatNumber(shown), count: formatNumber(found) })
}

/** "50 % searched · 3 photos found": what a screen reader hears at each quarter (SEARCH-002.13). */
export function quarterText(percent: number, photos: number, folders: number): string {
	const found = foundText(photos, folders)
	return factsText(t('honeycomb', '{percent} % searched', { percent: formatNumber(percent) }), found === '' ? t('honeycomb', 'no matches yet') : t('honeycomb', '{found} found', { found }))
}

/** Why a folder could not be read, in words (SEARCH-002.7). */
export function reasonText(reason: string): string {
	switch (reason) {
		case 'unavailable':
			return t('honeycomb', 'Storage not available')
		case 'not-readable':
			return t('honeycomb', 'No permission to read it')
		default:
			return t('honeycomb', 'Could not be read')
	}
}

/** Why the file actions are off while the search results show (SEARCH-005.6). */
export const filesOffText = () => t('honeycomb', 'Open the folder to delete or move. Search results only take decisions.')

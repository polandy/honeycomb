// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderRow } from './folder-row.ts'

import { isComplete, isRateable, newCount } from './folder-row.ts'
import { folderScore } from './folder-score.ts'
import { rawsToDecide } from './library-raws.ts'

/** The filter chips; *RAWs to decide* shows only while it keeps a folder (FOLDERS-007.34). */
export type FolderFilter = 'suggested' | 'new' | 'all' | 'raws'

/** The sorts of the list. */
export type FolderSort = 'suggested' | 'name' | 'size' | 'progress' | 'undecided' | 'oldest' | 'newest'

/** The direction of *Name*, *Size* and *Progress*. */
export type SortDirection = 'ascending' | 'descending'

/** The sorts in the order of the menu. */
export const FOLDER_SORTS: readonly FolderSort[] = ['suggested', 'name', 'size', 'progress', 'undecided', 'oldest', 'newest']

/** The direction each sort starts in; null for a sort without one. */
const DEFAULT_DIRECTIONS: Record<FolderSort, SortDirection | null> = {
	suggested: null,
	name: 'ascending',
	size: 'descending',
	progress: 'ascending',
	undecided: null,
	oldest: null,
	newest: null,
}

/** What the list shows: the roots, the chosen root (null for *All roots*), the filter, the sort and its direction. */
export interface FolderListView {
	readonly roots: readonly string[]
	readonly root: string | null
	readonly filter: FolderFilter
	readonly sort: FolderSort
	readonly direction: SortDirection
}

/** A sort with its direction. */
export interface SortChoice {
	readonly sort: FolderSort
	readonly direction: SortDirection
}

/** A year heading, or the heading of folders without a capture time; null for no heading. */
export type YearHeading = number | 'unknown' | null

/** Rows under one heading, in order. */
export interface FolderGroup {
	readonly heading: YearHeading
	readonly rows: readonly FolderRow[]
}

/** The rows of one root. */
export interface RootSection {
	readonly root: string
	readonly count: number
	readonly groups: readonly FolderGroup[]
}

/** The list as the screen renders it; `rootHeadings` says whether the sections carry the root's name. */
export interface FolderListing {
	readonly sections: readonly RootSection[]
	readonly rootHeadings: boolean
}

const NAMES = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Whether the folder is complete and not done: it leads *Suggested* with *Mark done*. */
function isCompleteNotDone(row: FolderRow): boolean {
	return row.done === null && isComplete(row)
}

const FILTERS: Record<FolderFilter, (row: FolderRow) => boolean> = {
	suggested: (row) => row.done === null && isRateable(row) && (row.undecided > 0 || isComplete(row)),
	new: (row) => newCount(row) > 0,
	all: () => true,
	raws: rawsToDecide,
}

/** The rows the filter keeps, in their order. */
export function filterRows(rows: readonly FolderRow[], filter: FolderFilter): FolderRow[] {
	return rows.filter(FILTERS[filter])
}

/** How many rows each filter keeps; *All* counts every folder, as the other filters search them. */
export function filterCounts(rows: readonly FolderRow[]): Record<FolderFilter, number> {
	return { suggested: filterRows(rows, 'suggested').length, new: filterRows(rows, 'new').length, all: rows.length, raws: rows.filter(FILTERS.raws).length }
}

/** The filter chips in the order of the bar; *RAWs to decide* comes last and only while offered (FOLDERS-007.34). */
export const FOLDER_FILTERS: readonly FolderFilter[] = ['all', 'suggested', 'new', 'raws']

/** The filter once *RAWs to decide* keeps no folder any more: *All* instead of an empty list (FOLDERS-007.34). */
export function filterWhileKept(filter: FolderFilter, counts: Record<FolderFilter, number>): FolderFilter {
	return FILTERS[filter] === FILTERS.raws && counts.raws === 0 ? FOLDER_FILTERS[0]! : filter
}

/** The badge *n new* of a done folder with new photos, else null. */
export function badgeText(row: FolderRow): string | null {
	const count = newCount(row)
	return count > 0 ? `${count} new` : null
}

/** Paths in natural order, the code point order breaking case-only ties. */
function byPath(a: FolderRow, b: FolderRow): number {
	return NAMES.compare(a.path, b.path) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}

/** Ascending by a time, rows without one last. */
function byTime(time: (row: FolderRow) => number | null, direction: 1 | -1): (a: FolderRow, b: FolderRow) => number {
	return (a, b) => {
		const [first, second] = [time(a), time(b)]
		if (first === null || second === null) {
			return Number(first === null) - Number(second === null)
		}
		return direction * (first - second)
	}
}

/** The score a done folder never earns: it ranks last. */
function suggestedScore(row: FolderRow): number {
	return row.done === null ? folderScore(row) : 0
}

/** Ascending by the decided share, compared without division; a folder without photos last in either direction. */
function byProgress(direction: 1 | -1): (a: FolderRow, b: FolderRow) => number {
	return (a, b) => {
		if (a.photos === 0 || b.photos === 0) {
			return Number(a.photos === 0) - Number(b.photos === 0)
		}
		return direction * ((a.photos - a.undecided) * b.photos - (b.photos - b.undecided) * a.photos)
	}
}

/** The orders in ascending direction; a fixed sort has only this one. */
const ORDERS: Record<FolderSort, (a: FolderRow, b: FolderRow) => number> = {
	suggested: (a, b) => Number(isCompleteNotDone(b)) - Number(isCompleteNotDone(a)) || suggestedScore(b) - suggestedScore(a) || b.undecided - a.undecided,
	name: (a, b) => NAMES.compare(a.path, b.path),
	size: (a, b) => a.bytes - b.bytes,
	progress: byProgress(1),
	undecided: (a, b) => b.undecided - a.undecided,
	oldest: byTime((row) => row.oldest, 1),
	newest: byTime((row) => row.newest, -1),
}

const DESCENDING: Partial<Record<FolderSort, (a: FolderRow, b: FolderRow) => number>> = {
	name: (a, b) => NAMES.compare(b.path, a.path),
	size: (a, b) => b.bytes - a.bytes,
	progress: byProgress(-1),
}

/** The direction the sort starts in, null for *Suggested*, *Most undecided*, *Oldest* and *Newest*. */
export function defaultDirection(sort: FolderSort): SortDirection | null {
	return DEFAULT_DIRECTIONS[sort]
}

/** Choosing the active sort again flips its direction; another sort starts in its default. */
export function chooseSort(current: SortChoice, sort: FolderSort): SortChoice {
	const start = defaultDirection(sort)
	if (start !== null && sort === current.sort) {
		return { sort, direction: current.direction === 'ascending' ? 'descending' : 'ascending' }
	}
	return { sort, direction: start ?? 'ascending' }
}

/** The rows in the order of the sort and direction, ties by path ascending; the input stays as it is. */
export function sortRows(rows: readonly FolderRow[], sort: FolderSort, direction: SortDirection | null = defaultDirection(sort)): FolderRow[] {
	const order = (direction === 'descending' ? DESCENDING[sort] : undefined) ?? ORDERS[sort]
	return [...rows].sort((a, b) => order(a, b) || byPath(a, b))
}

/** The bar's width in percent: the bytes against the largest listed folder, 0 when every folder is empty. */
export function sizeShare(bytes: number, largest: number): number {
	return largest === 0 ? 0 : 100 * bytes / largest
}

/** The listed folders' count, their bytes together and the largest folder's bytes. */
export function listTotals(bytes: readonly number[]): { folders: number, bytes: number, largest: number } {
	return { folders: bytes.length, bytes: bytes.reduce((sum, each) => sum + each, 0), largest: bytes.reduce((most, each) => Math.max(most, each), 0) }
}

/** The *Hide done* chip under the filter: the saved state under *All*, locked on or off under the others, off under *RAWs to decide*, which lists done folders (FOLDERS-002.15, FOLDERS-007.34). */
export function hideDoneToggle(filter: FolderFilter, stored: boolean): { on: boolean, locked: boolean } {
	return filter === 'all' ? { on: stored, locked: false } : { on: filter === 'suggested', locked: true }
}

/** The items left while *Hide done* is on, and how many it hid. */
export function hideDone<T>(items: readonly T[], isDone: (item: T) => boolean, on: boolean): { shown: T[], hidden: number } {
	const shown = on ? items.filter((item) => !isDone(item)) : [...items]
	return { shown, hidden: items.length - shown.length }
}

/** The line under the filters: some rows hidden, every row hidden, or none (FOLDERS-002.16). */
export function hiddenLine(hidden: number, shown: number): 'none' | 'some' | 'all' {
	if (hidden === 0) {
		return 'none'
	}
	return shown === 0 ? 'all' : 'some'
}

/** The filtered and sorted rows per root, each root's rows under year headings for *Oldest* and *Newest*. */
export function buildFolderList(rows: readonly FolderRow[], view: FolderListView): FolderListing {
	const shown = sortRows(filterRows(rows, view.filter), view.sort, view.direction)
	const sections = view.roots
		.filter((root) => view.root === null || view.root === root)
		.map((root) => ({ root, rows: shown.filter((row) => row.root === root) }))
		.filter((section) => section.rows.length > 0)
		.map((section) => ({ root: section.root, count: section.rows.length, groups: groupByYear(section.rows, view.sort) }))
	return { sections, rootHeadings: view.root === null && view.roots.length > 1 }
}

/** One group without a heading, or a group per year of the sorted capture time, rows without one last. */
function groupByYear(rows: readonly FolderRow[], sort: FolderSort): FolderGroup[] {
	if (sort !== 'oldest' && sort !== 'newest') {
		return [{ heading: null, rows }]
	}
	const groups: { heading: YearHeading, rows: FolderRow[] }[] = []
	for (const row of rows) {
		const time = sort === 'oldest' ? row.oldest : row.newest
		const heading = time === null ? 'unknown' : new Date(time * 1000).getUTCFullYear()
		const last = groups.at(-1)
		if (last?.heading === heading) {
			last.rows.push(row)
		} else {
			groups.push({ heading, rows: [row] })
		}
	}
	return groups
}

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How many photos one page of New names lists (MOVE-005.10). */
export const NEW_NAMES_PAGE = 200

/** Which photos New names lists (MOVE-004.27). */
export type NewNamesFilter = 'all' | 'conflicts' | 'not-moved'

/** What the grouping reads of a photo: its target folder (null when it is not moved), its conflict, its skip and its file count. */
export interface NewNameRow {
	readonly folder: string | null
	readonly conflict: boolean
	readonly skipped: boolean
	readonly files: number
}

/** The listed rows of one target folder, with the photo and file counts of every row the filter keeps there. */
export interface NewNameGroup<R extends NewNameRow> {
	readonly folder: string | null
	readonly rows: readonly R[]
	readonly photos: number
	readonly files: number
}

const KEEPS: Readonly<Record<NewNamesFilter, (row: NewNameRow) => boolean>> = {
	all: () => true,
	conflicts: (row) => row.conflict,
	'not-moved': (row) => row.skipped || row.folder === null,
}

/** The rows the filter keeps, grouped by folder in path order with the not-moved group last, the first `limit` rows listed. */
export function newNameGroups<R extends NewNameRow>(rows: readonly R[], filter: NewNamesFilter, limit: number): { groups: NewNameGroup<R>[], more: number } {
	const kept = rows.filter(KEEPS[filter])
	const byFolder = new Map<string | null, R[]>()
	for (const row of kept) {
		const group = byFolder.get(row.folder) ?? []
		group.push(row)
		byFolder.set(row.folder, group)
	}
	const folders = [...byFolder.keys()].toSorted(compareFolders)
	let left = limit
	const groups = folders.map((folder) => {
		const all = byFolder.get(folder)!
		const listed = all.slice(0, left)
		left -= listed.length
		return { folder, rows: listed, photos: all.length, files: all.reduce((sum, row) => sum + row.files, 0) }
	})
	return { groups: groups.filter((group) => group.rows.length > 0), more: Math.max(kept.length - limit, 0) }
}

/** The photos each filter keeps. */
export function newNameCounts(rows: readonly NewNameRow[]): Record<NewNamesFilter, number> {
	return {
		all: rows.length,
		conflicts: rows.filter(KEEPS.conflicts).length,
		'not-moved': rows.filter(KEEPS['not-moved']).length,
	}
}

/** Paths in order, null (not moved) last. */
function compareFolders(a: string | null, b: string | null): number {
	if (a === null || b === null) {
		return Number(a === null) - Number(b === null)
	}
	return a < b ? -1 : Number(a > b)
}

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NewNameRow } from '../../../src/logic/new-names.ts'

import { describe, expect, it } from 'vitest'
import { newNameCounts, newNameGroups } from '../../../src/logic/new-names.ts'

/** A row named by its id, in a folder (null: not moved), with its conflict and skip state and files. */
function row(id: string, folder: string | null, state: { conflict?: boolean, skipped?: boolean, files?: number } = {}): NewNameRow & { id: string } {
	return { id, folder, conflict: state.conflict ?? false, skipped: state.skipped ?? false, files: state.files ?? 2 }
}

const ROWS = [
	row('a', '/Out/2026/B'),
	row('b', '/Out/2026/A', { conflict: true }),
	row('c', null, { files: 1 }),
	row('d', '/Out/2026/B', { conflict: true, skipped: true, files: 3 }),
	row('e', '/Out/2026/A'),
]

/** The groups as folder and row ids, with their counts. */
function shape(groups: ReturnType<typeof newNameGroups<ReturnType<typeof row>>>['groups']) {
	return groups.map((group) => ({ folder: group.folder, ids: group.rows.map((each) => each.id).join(''), photos: group.photos, files: group.files }))
}

describe('newNameGroups', () => {
	// spec: MOVE-004.6, MOVE-004.16
	it('groups by folder in path order, rows in their order, the not-moved group last', () => {
		const { groups, more } = newNameGroups(ROWS, 'all', 200)

		expect(shape(groups)).toEqual([
			{ folder: '/Out/2026/A', ids: 'be', photos: 2, files: 4 },
			{ folder: '/Out/2026/B', ids: 'ad', photos: 2, files: 5 },
			{ folder: null, ids: 'c', photos: 1, files: 1 },
		])
		expect(more).toBe(0)
	})

	// spec: MOVE-004.27
	it('shows the conflicts, skipped or not, under Conflicts', () => {
		expect(shape(newNameGroups(ROWS, 'conflicts', 200).groups)).toEqual([
			{ folder: '/Out/2026/A', ids: 'b', photos: 1, files: 2 },
			{ folder: '/Out/2026/B', ids: 'd', photos: 1, files: 3 },
		])
	})

	// spec: MOVE-004.27
	it('shows the skipped and the leaving photos under Not moved', () => {
		expect(shape(newNameGroups(ROWS, 'not-moved', 200).groups)).toEqual([
			{ folder: '/Out/2026/B', ids: 'd', photos: 1, files: 3 },
			{ folder: null, ids: 'c', photos: 1, files: 1 },
		])
	})

	// spec: MOVE-005.10
	it('lists the first rows of the page, counts the rest, and keeps the headers\' counts whole', () => {
		const { groups, more } = newNameGroups(ROWS, 'all', 3)

		expect(shape(groups)).toEqual([
			{ folder: '/Out/2026/A', ids: 'be', photos: 2, files: 4 },
			{ folder: '/Out/2026/B', ids: 'a', photos: 2, files: 5 },
		])
		expect(more).toBe(2)
	})

	// spec: MOVE-004.27
	it('has no groups for no rows or a filter that matches none', () => {
		expect(newNameGroups([], 'all', 200)).toEqual({ groups: [], more: 0 })
		expect(newNameGroups([row('a', '/Out')], 'conflicts', 200)).toEqual({ groups: [], more: 0 })
	})
})

describe('newNameCounts', () => {
	// spec: MOVE-004.27
	it('counts the photos of each filter', () => {
		expect(newNameCounts(ROWS)).toEqual({ 'all': 5, 'conflicts': 2, 'not-moved': 2 })
		expect(newNameCounts([])).toEqual({ 'all': 0, 'conflicts': 0, 'not-moved': 0 })
	})
})

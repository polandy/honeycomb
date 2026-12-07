// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderListing } from '../../../src/logic/folder-list.ts'

import { describe, expect, it } from 'vitest'
import { listingSize, ROW_WINDOW_STEP, windowListing } from '../../../src/logic/row-window.ts'
import { row } from './folder-fixtures.ts'

const rows = (from: number, count: number) => Array.from({ length: count }, (_, index) => row({ fileId: from + index, path: `/Photos/f${from + index}` }))

const LISTING: FolderListing = {
	rootHeadings: true,
	sections: [
		{ root: '/Photos', count: 5, groups: [{ heading: 2024, rows: rows(1, 3) }, { heading: 2023, rows: rows(4, 2) }] },
		{ root: '/Phone', count: 2, groups: [{ heading: 'unknown', rows: rows(6, 2) }] },
	],
}

const ids = (listing: FolderListing) => listing.sections.map((section) => section.groups.map((group) => group.rows.map((each) => each.fileId)))

describe('listingSize', () => {
	it('counts the rows of every section and group', () => {
		expect(listingSize(LISTING)).toBe(7)
	})

	it('is 0 for an empty listing', () => {
		expect(listingSize({ sections: [], rootHeadings: false })).toBe(0)
	})
})

describe('windowListing', () => {
	// spec: FOLDERS-007.30
	it('keeps the first rows across groups and sections, each section keeping the count of all its rows', () => {
		const shown = windowListing(LISTING, 4)

		expect(ids(shown)).toEqual([[[1, 2, 3], [4]]])
		expect(shown.sections[0]!.count).toBe(5)
		expect(shown.rootHeadings).toBe(true)
	})

	it('drops a heading whose rows all fall past the window', () => {
		expect(ids(windowListing(LISTING, 3))).toEqual([[[1, 2, 3]]])
	})

	it('reaches into the next section', () => {
		expect(ids(windowListing(LISTING, 6))).toEqual([[[1, 2, 3], [4, 5]], [[6]]])
	})

	// spec: FOLDERS-007.30
	it('shows a listing no larger than the window whole', () => {
		expect(windowListing(LISTING, 7)).toEqual(LISTING)
		expect(windowListing(LISTING, 100)).toEqual(LISTING)
	})

	it('shows nothing for a window of 0 rows and keeps an empty listing empty', () => {
		expect(windowListing(LISTING, 0).sections).toEqual([])
		expect(windowListing({ sections: [], rootHeadings: false }, ROW_WINDOW_STEP).sections).toEqual([])
	})

	it('steps by 40 rows', () => {
		expect(ROW_WINDOW_STEP).toBe(40)
	})
})

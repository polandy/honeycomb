// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { folderSetTally } from '../../../src/logic/folder-set-tally.ts'
import { doneRow, row } from './folder-fixtures.ts'

const ROWS = [
	row({ fileId: 1, path: '/Photos', photos: 10, undecided: 4 }),
	row({ fileId: 2, path: '/Photos/2025', photos: 20, undecided: 20 }),
	row({ fileId: 3, path: '/Photos/2025/klassenfoto', photos: 8, undecided: 1 }),
	doneRow({ fileId: 4, path: '/Photos/2025/trip', photos: 30, unflagged: 25, undecided: 2 }, 28),
	row({ fileId: 5, path: '/Photos/2025x', photos: 7, undecided: 0 }),
]

describe('folderSetTally', () => {
	// spec: DECISIONS-002.24
	it('sums the photos and the photos less the undecided ones of the ticked folders', () => {
		expect(folderSetTally({ paths: ['/Photos/2025/klassenfoto'], subfolders: false }, ROWS)).toEqual({ decided: 7, total: 8 })
		expect(folderSetTally({ paths: ['/Photos', '/Photos/2025/klassenfoto'], subfolders: false }, ROWS)).toEqual({ decided: 13, total: 18 })
	})

	// spec: DECISIONS-002.24
	it('takes every folder below with subfolders, a done folder\'s unflagged photos as decided but its new ones', () => {
		// 2025: 0 of 20, klassenfoto: 7 of 8, trip: 28 of 30 (2 new); 2025x is a sibling, not below
		expect(folderSetTally({ paths: ['/Photos/2025'], subfolders: true }, ROWS)).toEqual({ decided: 35, total: 58 })
	})

	// spec: DECISIONS-002.24
	it('counts a ticked folder inside another once and leaves the excluded folders out but a tick inside them', () => {
		expect(folderSetTally({ paths: ['/Photos/2025', '/Photos/2025/trip'], subfolders: true }, ROWS)).toEqual({ decided: 35, total: 58 })
		expect(folderSetTally({ paths: ['/Photos'], subfolders: true, excluded: ['/Photos/2025'] }, ROWS)).toEqual({ decided: 13, total: 17 })
		expect(folderSetTally({ paths: ['/Photos', '/Photos/2025/trip'], subfolders: true, excluded: ['/Photos/2025'] }, ROWS)).toEqual({ decided: 41, total: 47 })
	})

	// spec: DECISIONS-002.24
	it('takes the root folder with subfolders as every row when the root is a library root', () => {
		const rooted = ROWS.map((each) => ({ ...each, root: '' }))
		expect(folderSetTally({ paths: [''], subfolders: true }, rooted)).toEqual({ decided: 48, total: 75 })
	})

	// spec: DECISIONS-002.24
	it('has no tally for a folder set no row lies in, or with a ticked folder outside every library root', () => {
		expect(folderSetTally({ paths: ['/Elsewhere'], subfolders: true }, ROWS)).toBeNull()
		expect(folderSetTally({ paths: ['/Photos/2025/klassenfoto', '/Elsewhere'], subfolders: false }, ROWS)).toBeNull()
		expect(folderSetTally({ paths: ['/Photos/2025/klassenfoto'], subfolders: false }, [])).toBeNull()
		expect(folderSetTally({ paths: [''], subfolders: true }, ROWS)).toBeNull()
	})

	// spec: DECISIONS-002.24
	it('has no tally for a folder set of a library root whose folders hold no photo yet', () => {
		expect(folderSetTally({ paths: ['/Photos/empty'], subfolders: false }, ROWS)).toBeNull()
	})
})

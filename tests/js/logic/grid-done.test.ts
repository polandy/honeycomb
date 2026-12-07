// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { gridDoneRow, gridDoneState } from '../../../src/logic/grid-done.ts'
import { doneRow, row } from './folder-fixtures.ts'

const TRIP = row({ fileId: 7, path: '/Photos/Trip' })
const ONE = { paths: ['/Photos/Trip'], subfolders: false }
const ROWS = [row({ fileId: 3, path: '/Photos/Other' }), TRIP]

describe('gridDoneRow', () => {
	// spec: FOLDERS-008.15
	it('is the row of a one-folder set that is rateable, not cut and has photos', () => {
		expect(gridDoneRow({ set: ONE, rows: ROWS, cut: false, total: 412 })).toBe(TRIP)
	})

	// spec: FOLDERS-008.17
	it('is the row of a done folder too, so the grid offers Reopen', () => {
		const done = doneRow({ fileId: 7, path: '/Photos/Trip' })

		expect(gridDoneRow({ set: ONE, rows: [done], cut: false, total: 100 })).toBe(done)
	})

	// spec: FOLDERS-008.19
	it.each([
		['no folder set', { set: null }],
		['two folders', { set: { paths: ['/Photos/Trip', '/Photos/Other'], subfolders: false } }],
		['a folder with subfolders', { set: { paths: ['/Photos/Trip'], subfolders: true } }],
		['a folder outside the library roots', { set: { paths: ['/Elsewhere/Trip'], subfolders: false } }],
		['a read-only folder', { rows: [row({ fileId: 7, path: '/Photos/Trip', permissions: 0 })] }],
		['a folder without photos', { total: 0 }],
		['a set cut by the picture cap', { cut: true }],
		['a list not read yet', { rows: [] }],
	])('is null for %s', (_name, change) => {
		expect(gridDoneRow({ set: ONE, rows: ROWS, cut: false, total: 412, ...change })).toBeNull()
	})
})

describe('gridDoneState', () => {
	// spec: FOLDERS-008.15, FOLDERS-008.16, FOLDERS-008.17
	it('is open while photos are undecided, complete when none is, done once marked', () => {
		expect(gridDoneState(TRIP, 1)).toBe('open')
		expect(gridDoneState(TRIP, 0)).toBe('complete')
		expect(gridDoneState(doneRow(), 0)).toBe('done')
		expect(gridDoneState(doneRow(), 5)).toBe('done')
	})
})

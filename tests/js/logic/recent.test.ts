// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { continuePosition, recentFolderSets, withPosition } from '../../../src/logic/recent.ts'

const trip = { folderSet: { paths: ['/Trip', '/Day'], subfolders: false }, fileId: 2, decided: 1, total: 3 }
const home = { folderSet: { paths: [''], subfolders: true }, fileId: 9, decided: 0, total: 40 }

describe('recentFolderSets', () => {
	// spec: DECISIONS-002.8
	it('lists the positions in their order with their stored progress', () => {
		expect(recentFolderSets([trip, home], null, { decided: 0, total: 0 })).toEqual([
			{ position: trip, current: false, decided: 1, total: 3 },
			{ position: home, current: false, decided: 0, total: 40 },
		])
	})

	// spec: DECISIONS-002.8
	it('marks the open folder set, whatever the order of its paths, with the progress of the open cull', () => {
		expect(recentFolderSets([trip, home], { paths: ['/Day', '/Trip'], subfolders: false }, { decided: 2, total: 3 })).toEqual([
			{ position: trip, current: true, decided: 2, total: 3 },
			{ position: home, current: false, decided: 0, total: 40 },
		])
	})

	// spec: DECISIONS-002.8
	it.each([
		['still reading the sidecars: not below the stored count', true, { decided: 0, total: 3 }, 1],
		['still reading: the live count when it is higher', true, { decided: 2, total: 3 }, 2],
		['done reading: the live count, however low', false, { decided: 0, total: 3 }, 0],
	])('shows the open set while %s', (_name, reading, live, decided) => {
		expect(recentFolderSets([trip], trip.folderSet, live, reading)[0]).toMatchObject({ current: true, decided })
	})

	// spec: DECISIONS-002.24
	it('shows a folder set the folder rows tally with their count, not its stored one, and the stored one without a tally', () => {
		const tally = (set: { paths: readonly string[] }) => (set.paths.includes('/Trip') ? { decided: 3, total: 3 } : null)
		expect(recentFolderSets([trip, home], null, { decided: 0, total: 0 }, false, tally)).toEqual([
			{ position: trip, current: false, decided: 3, total: 3 },
			{ position: home, current: false, decided: 0, total: 40 },
		])
	})

	// spec: DECISIONS-002.24
	it.each([
		['still settling: not below the tally', true, { decided: 1, total: 3 }, 3],
		['settled: the live count of the cull', false, { decided: 2, total: 3 }, 2],
	])('shows the open set while %s', (_name, settling, live, decided) => {
		expect(recentFolderSets([trip], trip.folderSet, live, settling, () => ({ decided: 3, total: 3 }))[0]).toMatchObject({ current: true, decided, total: 3 })
	})

	it('marks nothing for the same paths with another subfolders switch', () => {
		expect(recentFolderSets([trip], { paths: ['/Trip', '/Day'], subfolders: true }, { decided: 3, total: 3 })[0]!.current).toBe(false)
	})
})

describe('withPosition', () => {
	it('puts a saved position first and replaces the one of the same folder set', () => {
		const moved = { ...trip, folderSet: { paths: ['/Day', '/Trip'], subfolders: false }, fileId: 3 }
		expect(withPosition([home, trip], moved)).toEqual([moved, home])
	})

	it('keeps the 20 most recent', () => {
		const many = Array.from({ length: 20 }, (_, index) => ({ ...home, folderSet: { paths: [`/${index}`], subfolders: false } }))
		expect(withPosition(many, trip)).toEqual([trip, ...many.slice(0, 19)])
	})
})

describe('continuePosition', () => {
	const at = (path: string, decided: number, total: number) => ({ folderSet: { paths: [path], subfolders: false }, fileId: 1, decided, total })

	// spec: FOLDERS-007.26
	it('is the most recent position with undecided photos, skipping a finished one', () => {
		expect(continuePosition([at('/A', 5, 5), at('/B', 9, 10), at('/C', 0, 4)])).toEqual(at('/B', 9, 10))
	})

	// spec: FOLDERS-007.26
	it.each([[[]], [[at('/A', 5, 5), at('/B', 0, 0)]]])('is null without one: %j', (positions) => {
		expect(continuePosition(positions)).toBeNull()
	})
})

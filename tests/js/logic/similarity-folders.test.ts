// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { coveringFolder, folderRunState, parseChosenFolders, parseInterruptedRun, scannedFolders, toggleFolder } from '../../../src/logic/similarity-folders.ts'

describe('coveringFolder', () => {
	// spec: SERIES-004.28
	it('names the outermost other chosen folder the path lies in', () => {
		const chosen = ['/Photos/2026/Summer/Beach', '/Photos', '/Photos/2026']

		expect(coveringFolder(chosen, '/Photos/2026/Summer/Beach')).toBe('/Photos')
		expect(coveringFolder(chosen, '/Photos/2026')).toBe('/Photos')
		expect(coveringFolder(chosen, '/Photos')).toBeNull()
	})

	// spec: SERIES-004.28
	it('takes a name that only starts alike as no cover, and the root as the cover of every folder', () => {
		expect(coveringFolder(['/Photos', '/Photos 2'], '/Photos 2')).toBeNull()
		expect(coveringFolder(['/', '/Photos'], '/Photos')).toBe('/')
		expect(coveringFolder(['/'], '/')).toBeNull()
	})
})

describe('scannedFolders', () => {
	// spec: SERIES-004.28
	it('keeps each folder no other chosen one covers, in the order chosen', () => {
		expect(scannedFolders(['/B', '/A/x', '/A', '/C/y'])).toEqual(['/B', '/A', '/C/y'])
		expect(scannedFolders([])).toEqual([])
	})
})

describe('toggleFolder', () => {
	// spec: SERIES-004.27
	it('ticks a folder at the end and lets a ticked one go', () => {
		expect(toggleFolder(['/A'], '/B')).toEqual(['/A', '/B'])
		expect(toggleFolder(['/A', '/B'], '/A')).toEqual(['/B'])
	})
})

describe('parseChosenFolders', () => {
	// spec: SERIES-004.29
	it('reads the stored paths and takes anything else as none chosen', () => {
		expect(parseChosenFolders('["/A","/B"]')).toEqual(['/A', '/B'])
		expect(parseChosenFolders(null)).toEqual([])
		expect(parseChosenFolders('not json')).toEqual([])
		expect(parseChosenFolders('{"paths":["/A"]}')).toEqual([])
		expect(parseChosenFolders('["/A",3]')).toEqual([])
	})
})

describe('parseInterruptedRun', () => {
	// spec: SERIES-004.35
	it('reads the folders and counts of a run that was going, and nothing of a broken record', () => {
		expect(parseInterruptedRun('{"paths":["/A"],"done":12,"total":40}')).toEqual({ paths: ['/A'], done: 12, total: 40 })
		expect(parseInterruptedRun(null)).toBeNull()
		expect(parseInterruptedRun('[]')).toBeNull()
		expect(parseInterruptedRun('{"paths":[],"done":1,"total":2}')).toBeNull()
		expect(parseInterruptedRun('{"paths":["/A"],"done":"1","total":2}')).toBeNull()
		expect(parseInterruptedRun('{"paths":["/A"],"done":1}')).toBeNull()
		expect(parseInterruptedRun('nope')).toBeNull()
	})
})

describe('folderRunState', () => {
	const folder = (found: number, hashed: number, failed: number, listed: boolean) => ({ path: '/A', found, hashed, failed, listed })

	// spec: SERIES-004.31
	it('is waiting before its pages are asked for, in work until each found photo is done, then done', () => {
		expect(folderRunState(folder(0, 0, 0, false), false, false)).toBe('waiting')
		expect(folderRunState(folder(3, 1, 0, false), true, false)).toBe('working')
		expect(folderRunState(folder(3, 2, 0, true), true, false)).toBe('working')
		expect(folderRunState(folder(3, 2, 1, true), true, false)).toBe('done')
		expect(folderRunState(folder(0, 0, 0, true), true, false)).toBe('done')
	})

	// spec: SERIES-004.31
	it('is stopped when the run stopped before it was done, and stays done after', () => {
		expect(folderRunState(folder(3, 1, 0, true), true, true)).toBe('stopped')
		expect(folderRunState(folder(0, 0, 0, false), false, true)).toBe('stopped')
		expect(folderRunState(folder(3, 3, 0, true), true, true)).toBe('done')
	})
})

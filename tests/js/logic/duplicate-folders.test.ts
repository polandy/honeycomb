// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { addPriorityFolder, movePriorityFolder, removePriorityFolder } from '../../../src/logic/duplicate-folders.ts'

describe('addPriorityFolder', () => {
	// spec: SETTINGS-001.42
	it('adds a folder at the end, normalised', () => {
		expect(addPriorityFolder(['/Photos/Originals'], 'Backup/')).toEqual(['/Photos/Originals', '/Backup'])
	})

	// spec: SETTINGS-001.42
	it('does not add a folder twice or the home folder', () => {
		expect(addPriorityFolder(['/Backup'], '/Backup/')).toEqual(['/Backup'])
		expect(addPriorityFolder(['/Backup'], '/')).toEqual(['/Backup'])
		expect(addPriorityFolder([], '  ')).toEqual([])
	})
})

describe('removePriorityFolder', () => {
	// spec: SETTINGS-001.42
	it('drops the folder and keeps the order of the rest', () => {
		expect(removePriorityFolder(['/A', '/B', '/C'], '/B')).toEqual(['/A', '/C'])
		expect(removePriorityFolder(['/A'], '/Z')).toEqual(['/A'])
	})
})

describe('movePriorityFolder', () => {
	// spec: SETTINGS-001.42
	it('moves a folder one place up or down', () => {
		expect(movePriorityFolder(['/A', '/B', '/C'], '/C', -1)).toEqual(['/A', '/C', '/B'])
		expect(movePriorityFolder(['/A', '/B', '/C'], '/A', 1)).toEqual(['/B', '/A', '/C'])
	})

	// spec: SETTINGS-001.42
	it('leaves the order at the ends and for an unknown folder', () => {
		expect(movePriorityFolder(['/A', '/B'], '/A', -1)).toEqual(['/A', '/B'])
		expect(movePriorityFolder(['/A', '/B'], '/B', 1)).toEqual(['/A', '/B'])
		expect(movePriorityFolder(['/A', '/B'], '/Z', 1)).toEqual(['/A', '/B'])
	})
})

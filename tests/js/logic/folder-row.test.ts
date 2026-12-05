// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { leadFolder } from '../../../src/logic/folder-row.ts'
import { doneRow, row } from './folder-fixtures.ts'

describe('leadFolder', () => {
	// spec: FOLDERS-007.25
	it('is the folder with the latest activity among those with a main action', () => {
		const rows = [row({ fileId: 1, lastActivity: 10 }), row({ fileId: 2, lastActivity: 30 }), row({ fileId: 3, lastActivity: 20 })]

		expect(leadFolder(rows)).toBe(2)
	})

	// spec: FOLDERS-007.25
	it('is the first folder with a main action when none has activity', () => {
		const rows = [doneRow({ fileId: 1 }), row({ fileId: 2, permissions: 1 }), row({ fileId: 3 }), row({ fileId: 4 })]

		expect(leadFolder(rows)).toBe(3)
	})

	// spec: FOLDERS-007.25
	it('counts a complete folder and a done one with new photos, not a plain done or read-only one', () => {
		const complete = row({ fileId: 1, undecided: 0, picked: 100, lastActivity: 5 })
		const withNew = doneRow({ fileId: 2, photos: 104, lastActivity: 7 }, 100)
		const plainDone = doneRow({ fileId: 3, lastActivity: 99 })
		const readOnly = row({ fileId: 4, permissions: 1, lastActivity: 99 })

		expect(leadFolder([complete, plainDone, readOnly])).toBe(1)
		expect(leadFolder([complete, withNew, plainDone, readOnly])).toBe(2)
	})

	// spec: FOLDERS-007.25
	it('is none without a folder to act on', () => {
		expect(leadFolder([])).toBeNull()
		expect(leadFolder([doneRow({ fileId: 1 }), row({ fileId: 2, permissions: 1 })])).toBeNull()
		expect(leadFolder([row({ fileId: 1, photos: 0, undecided: 0, picked: 0, rejected: 0 })])).toBeNull()
	})
})

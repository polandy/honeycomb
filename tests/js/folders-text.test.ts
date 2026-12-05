// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { progressTexts } from '../../src/folders/folders-text.ts'
import { folderProgress } from '../../src/logic/folder-progress.ts'
import { doneRow, row } from './logic/folder-fixtures.ts'

const NOW = new Date(Date.UTC(2026, 10, 20))
const textsOf = (rows: Parameters<typeof folderProgress>[0]) => progressTexts(folderProgress(rows, ['/Photos'], NOW).total)

describe('progressTexts', () => {
	// spec: FOLDERS-003.6
	it('words the headline as open photos and done folders in one sentence', () => {
		const rows = [doneRow({ path: '/Photos/a', photos: 410 }, 410), ...Array.from({ length: 17 }, (_, index) => row({ path: `/Photos/f${index}`, photos: 590 / 17, undecided: 590 / 17, picked: 0, rejected: 0 }))]

		expect(textsOf(rows).headline).toBe('590 of 1,000 photos open, 1 of 18 folders done')
	})

	// spec: FOLDERS-003.6
	it('keeps the singular for one photo and one folder, and says 0 of 0 for an empty library', () => {
		expect(textsOf([row({ photos: 1, undecided: 1, picked: 0, rejected: 0 })]).headline).toBe('1 of 1 photo open, 0 of 1 folder done')
		expect(textsOf([]).headline).toBe('0 of 0 photos open, 0 of 0 folders done')
	})
})

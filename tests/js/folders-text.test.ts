// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { directionLabel, listedText, progressTexts, sortLabel } from '../../src/folders/folders-text.ts'
import { FOLDER_SORTS } from '../../src/logic/folder-list.ts'
import { folderProgress } from '../../src/logic/folder-progress.ts'
import { doneRow, row } from './logic/folder-fixtures.ts'

const NOW = new Date(Date.UTC(2026, 10, 20))
const textsOf = (rows: Parameters<typeof folderProgress>[0]) => progressTexts(folderProgress(rows, ['/Photos'], NOW).total)

const GB = 1024 ** 3

describe('sort texts', () => {
	// spec: FOLDERS-003.6
	it('labels the sorts in the menu order, Size in place of Largest', () => {
		expect(FOLDER_SORTS.map(sortLabel)).toEqual(['Suggested', 'Name', 'Size', 'Progress', 'Most undecided', 'Oldest', 'Newest'])
	})

	// spec: FOLDERS-003.6
	it('labels each direction of Name, Size and Progress and none of the other sorts', () => {
		expect(['name', 'size', 'progress'].flatMap((sort) => (['ascending', 'descending'] as const).map((direction) => directionLabel(sort as 'name', direction))))
			.toEqual(['A–Z', 'Z–A', 'Smallest', 'Largest', 'Least done', 'Most done'])
		expect(directionLabel('suggested', 'ascending')).toBeNull()
		expect(directionLabel('newest', 'descending')).toBeNull()
	})

	// spec: FOLDERS-003.6
	it('words the listed folders and their size, singular for one', () => {
		expect(listedText(8, 29.4 * GB)).toBe('8 folders · 29.4 GB')
		expect(listedText(1, 512 * 1024)).toBe('1 folder · 512 kB')
	})
})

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

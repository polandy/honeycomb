// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { doneFolderDecided } from '../../../src/logic/done-folder.ts'
import { doneRow, row } from './folder-fixtures.ts'

interface Shot {
	readonly name: string
	readonly folder: string
	readonly open: boolean
	readonly mtime: number
}

/** A picture of the folder, modified at `mtime`, open unless said otherwise. */
function shot(name: string, folder: string, mtime = 1, open = true): Shot {
	return { name, folder, open, mtime }
}

/** The names of the pictures the done folders of `rows` decide, sorted. */
function decided(pictures: readonly Shot[], rows: Parameters<typeof doneFolderDecided>[1]): string[] {
	return [...doneFolderDecided(pictures, rows, {
		key: (picture: Shot) => picture.name,
		folder: (picture) => picture.folder,
		open: (picture) => picture.open,
		mtime: (picture) => picture.mtime,
	})].sort()
}

describe('doneFolderDecided', () => {
	// spec: FOLDERS-006.19
	it('holds every open picture of a done folder and none of an open folder', () => {
		const pictures = [shot('a', '/Done'), shot('b', '/Done'), shot('c', '/Done', 1, false), shot('d', '/Open')]

		expect(decided(pictures, [doneRow({ path: '/Done', photos: 3 }, 3), row({ path: '/Open' })])).toEqual(['a', 'b'])
	})

	// spec: FOLDERS-006.19
	it('leaves the n new open pictures out, the latest modified first, the earlier listed on a tie', () => {
		const pictures = [shot('a', '/Done', 5), shot('b', '/Done', 9), shot('c', '/Done', 7), shot('d', '/Done', 7), shot('e', '/Done', 9, false)]

		expect(decided(pictures, [doneRow({ path: '/Done', photos: 5 }, 3)])).toEqual(['a', 'd'])
	})

	// spec: FOLDERS-006.19
	it('holds none with more new photos than open pictures, and none without a done folder', () => {
		const pictures = [shot('a', '/Done'), shot('b', '/Done')]

		expect(decided(pictures, [doneRow({ path: '/Done', photos: 12 }, 2)])).toEqual([])
		expect(decided(pictures, [])).toEqual([])
		expect(decided([], [doneRow({ path: '/Done' })])).toEqual([])
	})
})

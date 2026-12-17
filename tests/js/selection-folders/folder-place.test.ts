// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { compareFolderPaths, folderPlace, matchesFolderQuery } from '../../../src/selection-folders/folder-place.ts'

describe('folderPlace', () => {
	// spec: SELFOLDERS-001.10
	it('splits a path into the parent path from the user root and the name', () => {
		expect(folderPlace('/2019/2019-07 Sardinien/Selektion')).toEqual({ parent: '2019/2019-07 Sardinien', name: 'Selektion', full: '2019/2019-07 Sardinien/Selektion' })
	})

	// spec: SELFOLDERS-001.10
	it('has no parent for a folder at the top, and drops a trailing slash', () => {
		expect(folderPlace('/Selektion')).toEqual({ parent: '', name: 'Selektion', full: 'Selektion' })
		expect(folderPlace('Trips/Auswahl/')).toEqual({ parent: 'Trips', name: 'Auswahl', full: 'Trips/Auswahl' })
		expect(folderPlace('')).toEqual({ parent: '', name: '', full: '' })
	})
})

describe('compareFolderPaths', () => {
	// spec: SELFOLDERS-001.11
	it('groups same-named folders under their trips, segment by segment with numbers in order', () => {
		const paths = ['/2019/2019-10 Rom/Selektion', '/2019/2019-07 Sardinien/Selektion', '/2019 extra/Selektion', '/2019/2019-07 Sardinien/Auswahl/Selektion', '/trip 10/Selektion', '/trip 2/Selektion']

		expect([...paths].sort(compareFolderPaths)).toEqual([
			'/2019/2019-07 Sardinien/Auswahl/Selektion',
			'/2019/2019-07 Sardinien/Selektion',
			'/2019/2019-10 Rom/Selektion',
			'/2019 extra/Selektion',
			'/trip 2/Selektion',
			'/trip 10/Selektion',
		])
	})

	// spec: SELFOLDERS-001.11
	it('sorts a parent before its subfolders and letters alphabetically whatever their case, equal paths compare equal', () => {
		expect(compareFolderPaths('/a/b', '/a/b/c')).toBeLessThan(0)
		expect(compareFolderPaths('/x/a', '/x/B')).toBeLessThan(0)
		expect(compareFolderPaths('/x/B', '/x/c')).toBeLessThan(0)
		expect(compareFolderPaths('/a/b', '/a/b')).toBe(0)
	})
})

describe('matchesFolderQuery', () => {
	// spec: SELFOLDERS-001.11
	it('finds a folder by any part of its full path, every word, case-insensitive', () => {
		expect(matchesFolderQuery('/2019/2019-07 Sardinien/Selektion', 'sardinien')).toBe(true)
		expect(matchesFolderQuery('/2019/2019-07 Sardinien/Selektion', '2019 selek')).toBe(true)
		expect(matchesFolderQuery('/2019/2019-10 Rom/Selektion', 'sardinien')).toBe(false)
		expect(matchesFolderQuery('/2019/2019-10 Rom/Selektion', 'rom sardinien')).toBe(false)
	})

	// spec: SELFOLDERS-001.11
	it('finds every folder for an empty or blank query', () => {
		expect(matchesFolderQuery('/2019/Selektion', '')).toBe(true)
		expect(matchesFolderQuery('/2019/Selektion', '   ')).toBe(true)
	})
})

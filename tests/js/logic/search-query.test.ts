// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { buildHierarchy, findLevel } from '../../../src/logic/folder-hierarchy.ts'
import { folderMatches, markedName, matchesWords, searchWords } from '../../../src/logic/search-query.ts'
import { row } from './folder-fixtures.ts'

const TREE = buildHierarchy(['/Photos', '/Archive'], [
	row({ fileId: 1, path: '/Photos/2025/2025-08-01 Dolomites', photos: 40 }),
	row({ fileId: 2, path: '/Photos/2026/2026-10-12 Dolomites', photos: 120 }),
	row({ fileId: 3, path: '/Photos/2026/2026-10-12 Dolomites/Day 2', photos: 30 }),
	row({ fileId: 4, path: '/Photos/2026/Garda', photos: 80 }),
	row({ fileId: 5, path: '/Archive/Dolomiti old', photos: 10, root: '/Archive' }),
])

describe('searchWords', () => {
	it('splits the trimmed text at white space into lower-case words', () => {
		expect(searchWords('  IMG\t120  Dolo ')).toEqual(['img', '120', 'dolo'])
	})

	it('has no word for an empty or blank text', () => {
		expect(searchWords('')).toEqual([])
		expect(searchWords('   ')).toEqual([])
	})
})

describe('matchesWords', () => {
	// spec: SEARCH-001.5
	it('matches a name holding every word anywhere, whatever the case', () => {
		const words = searchWords('img 120')

		expect(['IMG_1200', 'img_1201 dolomites', 'DSC_1200'].filter((name) => matchesWords(name, words)))
			.toEqual(['IMG_1200', 'img_1201 dolomites'])
	})

	it('matches nothing without a word', () => {
		expect(matchesWords('IMG_1200', [])).toBe(false)
	})
})

describe('folderMatches', () => {
	// spec: SEARCH-001.7
	it('finds folders by their own name across every library root, in tree order', () => {
		const found = folderMatches(TREE, null, searchWords('dolo'))

		expect(found.map((match) => match.path)).toEqual([
			'/Photos/2025/2025-08-01 Dolomites',
			'/Photos/2026/2026-10-12 Dolomites',
			'/Archive/Dolomiti old',
		])
	})

	it('names the parent path and counts the photos of the whole subtree', () => {
		const [, dolomites] = folderMatches(TREE, null, searchWords('dolo'))

		expect(dolomites).toEqual({ name: '2026-10-12 Dolomites', path: '/Photos/2026/2026-10-12 Dolomites', parent: '/Photos/2026', photos: 150 })
	})

	it('matches by the folder\'s own name, not by a parent\'s', () => {
		expect(folderMatches(TREE, null, searchWords('dolo day')).map((match) => match.path)).toEqual([])
		expect(folderMatches(TREE, null, searchWords('day')).map((match) => match.path)).toEqual(['/Photos/2026/2026-10-12 Dolomites/Day 2'])
	})

	it('matches a library root by its name, with no parent', () => {
		expect(folderMatches(TREE, null, searchWords('archive'))).toEqual([{ name: 'Archive', path: '/Archive', parent: null, photos: 10 }])
	})

	// spec: SEARCH-001.4
	it('keeps to the folder and its subfolders, leaving the folder itself out', () => {
		const scope = findLevel(TREE, '/Photos/2026')

		expect(folderMatches(TREE, scope, searchWords('dolo')).map((match) => match.path)).toEqual(['/Photos/2026/2026-10-12 Dolomites'])
		expect(folderMatches(TREE, scope, searchWords('2026')).map((match) => match.path)).toEqual(['/Photos/2026/2026-10-12 Dolomites'])
	})

	it('finds nothing without a word', () => {
		expect(folderMatches(TREE, null, [])).toEqual([])
	})
})

describe('markedName', () => {
	it('marks the earliest match of any word', () => {
		expect(markedName('2026-10-12 Dolomites', searchWords('mites 10'))).toEqual([
			{ text: '2026-', marked: false },
			{ text: '10', marked: true },
			{ text: '-12 Dolomites', marked: false },
		])
	})

	it('keeps the name\'s own case in the marked part', () => {
		expect(markedName('Dolomites', searchWords('dolo'))).toEqual([
			{ text: 'Dolo', marked: true },
			{ text: 'mites', marked: false },
		])
	})

	it('leaves a name without a match unmarked', () => {
		expect(markedName('Garda', searchWords('dolo'))).toEqual([{ text: 'Garda', marked: false }])
	})
})

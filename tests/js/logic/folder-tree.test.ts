// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Branch, TreeFolder } from '../../../src/logic/folder-tree.ts'

import { describe, expect, it } from 'vitest'
import { excludedBelow, excludedFrom, foldersToExpand, includedBy, isBare, OUTSIDE_GROUP, ownPhotosMissing, ROOT, rowNoPhotos, rowOrphans, rowPictures, tickedBelow, treeKey, visibleRows } from '../../../src/logic/folder-tree.ts'

const folder = (path: string, hasSubfolders = false): TreeFolder => ({ name: path.split('/').pop()!, path, hasSubfolders, pictures: 0, picturesBelow: 0, picturesBelowApproximate: false, orphanedSidecars: 0, orphanedSidecarsBelow: 0 })
const loaded = (...folders: TreeFolder[]): Branch => ({ state: 'loaded', folders })

const BRANCHES = new Map<string, Branch>([
	[ROOT, loaded(folder('/A', true), folder('/B', true), folder('/C'))],
	['/A', loaded(folder('/A/1', true), folder('/A/2'))],
	['/A/1', loaded(folder('/A/1/x'))],
	['/B', { state: 'loading' }],
])

/** The visible rows as `path@level` for folders and `note:parent@level` for notes. */
function shown(expanded: string[], branches = BRANCHES) {
	return visibleRows(branches, new Set(expanded)).map((row) => (row.kind === 'folder'
		? `${row.folder.path}@${row.level}${row.expanded ? '+' : ''}`
		: row.kind === 'group'
			? `group:${row.count}${row.open ? '+' : ''}@${row.level}`
			: `${row.note}:${row.parent}@${row.level}`))
}

describe('isBare', () => {
	const rows = (root: Branch, outside?: { isOutside: () => boolean, open: boolean }) => visibleRows(new Map([[ROOT, root]]), new Set(), outside)

	it.each<[string, Branch, boolean]>([
		['no folder', loaded(), true],
		['a failed list', { state: 'failed' }, true],
		['a list on the way', { state: 'loading' }, false],
		['a folder', loaded(folder('/A')), false],
	])('is judged for %s', (_, root, bare) => {
		expect(isBare(rows(root))).toBe(bare)
	})

	// spec: LISTING-003.32
	it('is not bare with only the closed group of folders outside the roots', () => {
		expect(isBare(rows(loaded(folder('/A')), { isOutside: () => true, open: false }))).toBe(false)
	})
})

describe('visibleRows', () => {
	// spec: LISTING-003.4
	it('shows the root folders, collapsed', () => {
		expect(shown([])).toEqual(['/A@1', '/B@1', '/C@1'])
	})

	// spec: LISTING-003.4
	it('shows the child folders of every expanded folder below it, one level deeper', () => {
		expect(shown(['/A', '/A/1'])).toEqual(['/A@1+', '/A/1@2+', '/A/1/x@3', '/A/2@2', '/B@1', '/C@1'])
	})

	it('hides the children of an expanded folder under a collapsed one', () => {
		expect(shown(['/A/1'])).toEqual(['/A@1', '/B@1', '/C@1'])
	})

	it('never expands a folder without subfolders', () => {
		expect(shown(['/C'])).toEqual(['/A@1', '/B@1', '/C@1'])
	})

	// spec: LISTING-003.10
	it.each([
		['loading', { state: 'loading' }],
		['failed', { state: 'failed' }],
		['empty', { state: 'loaded', folders: [] }],
	] as const)('notes a %s branch under its folder', (note, branch) => {
		const branches = new Map([...BRANCHES, ['/B', branch]])

		expect(shown(['/B'], branches)).toEqual(['/A@1', '/B@1+', `${note}:/B@2`, '/C@1'])
	})

	it('notes the root while it loads', () => {
		expect(shown([], new Map())).toEqual([`loading:${ROOT}@1`])
	})
})

describe('treeKey', () => {
	const rows = visibleRows(BRANCHES, new Set(['/A', '/B']))

	// spec: LISTING-003.16
	it.each([
		['ArrowDown', '/A', { focus: '/A/1' }],
		['ArrowDown', '/C', null],
		['ArrowUp', '/A/1', { focus: '/A' }],
		['ArrowUp', '/A', null],
		['Home', '/B', { focus: '/A' }],
		['End', '/A', { focus: '/C' }],
		['ArrowRight', '/A/1', { expand: '/A/1' }],
		['ArrowRight', '/A', { focus: '/A/1' }],
		['ArrowRight', '/C', null],
		['ArrowLeft', '/A', { collapse: '/A' }],
		['ArrowLeft', '/A/2', { focus: '/A' }],
		['ArrowLeft', '/C', null],
		['Enter', '/A', null],
	])('%s on %s: %o', (key, path, move) => {
		expect(treeKey(rows, path, key)).toEqual(move)
	})

	it('skips a note row on the way down', () => {
		expect(treeKey(rows, '/B', 'ArrowDown')).toEqual({ focus: '/C' })
	})

	it('stays put when the children of an expanded folder are still loading', () => {
		expect(treeKey(rows, '/B', 'ArrowRight')).toBeNull()
	})

	it('ignores a folder that is not shown', () => {
		expect(treeKey(rows, '/gone', 'ArrowDown')).toBeNull()
	})
})

describe('foldersToExpand', () => {
	// spec: LISTING-003.11
	it('expands the folders above every ticked one, outermost first, each once', () => {
		expect(foldersToExpand(['/A/1/x', '/A/2', '/C'])).toEqual(['/A', '/A/1'])
	})

	it('expands nothing for root folders', () => {
		expect(foldersToExpand(['/A'])).toEqual([])
	})
})

describe('tickedBelow', () => {
	// spec: LISTING-003.17
	it('counts the ticked folders at any depth below a folder, but not the folder itself', () => {
		expect(tickedBelow(['/A', '/A/1', '/A/1/x', '/B/1'], '/A')).toBe(2)
	})

	it('does not count a folder whose name only starts with the same letters', () => {
		expect(tickedBelow(['/AB', '/AB/1'], '/A')).toBe(0)
	})
})

describe('includedBy', () => {
	// spec: LISTING-003.18
	it('names the nearest ticked folder above a folder that is not ticked itself', () => {
		expect(includedBy({ paths: ['/A', '/A/1'] }, '/A/1/x/y')).toBe('/A/1')
		expect(includedBy({ paths: ['/A'] }, '/A/1')).toBe('/A')
	})

	// spec: LISTING-003.18
	it('leaves out a ticked folder, one with no ticked folder above it, and a look-alike name', () => {
		expect(includedBy({ paths: ['/A', '/A/1'] }, '/A/1')).toBeNull()
		expect(includedBy({ paths: ['/A/1'] }, '/A')).toBeNull()
		expect(includedBy({ paths: ['/A'] }, '/AB/1')).toBeNull()
	})

	// spec: LISTING-003.18
	it('leaves out a hidden folder and every folder inside one, which the listing skips', () => {
		expect(includedBy({ paths: ['/A'] }, '/A/.cache')).toBeNull()
		expect(includedBy({ paths: ['/A'] }, '/A/.cache/1')).toBeNull()
	})

	// spec: LISTING-003.21
	it('leaves out an excluded folder and every folder inside it, but not a ticked one inside it', () => {
		const set = { paths: ['/A', '/A/1/x'], excluded: ['/A/1'] }

		expect(includedBy(set, '/A/1')).toBeNull()
		expect(includedBy(set, '/A/1/y')).toBeNull()
		expect(includedBy(set, '/A/1/x/z')).toBe('/A/1/x')
		expect(includedBy(set, '/A/2')).toBe('/A')
	})
})

describe('excludedFrom', () => {
	// spec: LISTING-003.21
	it('names the ticked folder an excluded folder is left out of', () => {
		expect(excludedFrom({ paths: ['/A'], subfolders: true, excluded: ['/A/1/x'] }, '/A/1/x')).toBe('/A')
	})

	// spec: LISTING-003.22
	it.each([
		['a folder not excluded', { paths: ['/A'], subfolders: true, excluded: ['/A/1'] }, '/A/2'],
		['the switch off', { paths: ['/A'], subfolders: false, excluded: ['/A/1'] }, '/A/1'],
		['no ticked folder above', { paths: ['/B'], subfolders: true, excluded: ['/A/1'] }, '/A/1'],
		['an excluded folder above', { paths: ['/A'], subfolders: true, excluded: ['/A/1', '/A/1/x'] }, '/A/1/x'],
	])('gives none for %s', (_case, set, path) => {
		expect(excludedFrom(set, path)).toBeNull()
	})
})

describe('excludedBelow', () => {
	// spec: LISTING-003.22
	it('counts the excluded folders that leave something out at any depth below a folder, but not the folder itself', () => {
		const set = { paths: ['/A', '/B'], subfolders: true, excluded: ['/A/1', '/A/1/x', '/A/2/y', '/B', '/C/1'] }

		expect(excludedBelow(set, '/A')).toBe(2)
		expect(excludedBelow(set, '/A/1')).toBe(0)
		expect(excludedBelow(set, '')).toBe(2)
		expect(excludedBelow({ ...set, subfolders: false }, '/A')).toBe(0)
	})
})

describe('rowPictures', () => {
	const counted = (hasSubfolders: boolean, pictures: number | null, picturesBelow: number | null, picturesBelowApproximate = false): TreeFolder => ({ name: 'A', path: '/A', hasSubfolders, pictures, picturesBelow, picturesBelowApproximate, orphanedSidecars: 0, orphanedSidecarsBelow: 0 })

	// spec: LISTING-003.20
	it('counts the files below a collapsed folder with subfolders', () => {
		expect(rowPictures(counted(true, 3, 1203), false)).toEqual({ count: 1203, below: true, approximate: false })
	})

	// spec: LISTING-003.20
	it('counts its own files while expanded or without subfolders', () => {
		expect(rowPictures(counted(true, 3, 1203), true)).toEqual({ count: 3, below: false, approximate: false })
		expect(rowPictures(counted(false, 2, 2), false)).toEqual({ count: 2, below: false, approximate: false })
	})

	// spec: LISTING-003.20
	it('marks the count below as approximate, never the own count', () => {
		expect(rowPictures(counted(true, 3, 1203, true), false)).toEqual({ count: 1203, below: true, approximate: true })
		expect(rowPictures(counted(true, 3, 1203, true), true)).toEqual({ count: 3, below: false, approximate: false })
	})

	// spec: LISTING-003.19, LISTING-003.20
	it('counts nothing for none or an unknown count', () => {
		expect(rowPictures(counted(true, 3, 0), false)).toBeNull()
		expect(rowPictures(counted(true, 3, null), false)).toBeNull()
		expect(rowPictures(counted(true, 0, 9), true)).toBeNull()
		expect(rowPictures(counted(false, null, null), false)).toBeNull()
	})
})

describe('rowOrphans', () => {
	const orphaned = (hasSubfolders: boolean, own: number | null, below: number | null): TreeFolder => ({ name: 'A', path: '/A', hasSubfolders, pictures: 5, picturesBelow: 5, picturesBelowApproximate: false, orphanedSidecars: own, orphanedSidecarsBelow: below })

	// spec: LISTING-003.23
	it('counts the orphaned sidecars below a collapsed folder with subfolders', () => {
		expect(rowOrphans(orphaned(true, 1, 7), false)).toBe(7)
	})

	// spec: LISTING-003.23
	it('counts its own while expanded or without subfolders', () => {
		expect(rowOrphans(orphaned(true, 1, 7), true)).toBe(1)
		expect(rowOrphans(orphaned(false, 2, 2), false)).toBe(2)
	})

	// spec: LISTING-003.23
	it('shows nothing for none or an unknown count', () => {
		expect(rowOrphans(orphaned(true, 1, 0), false)).toBeNull()
		expect(rowOrphans(orphaned(true, 1, null), false)).toBeNull()
		expect(rowOrphans(orphaned(false, null, null), false)).toBeNull()
	})
})

describe('visibleRows outside the library roots', () => {
	const outside = (open: boolean) => ({ isOutside: (path: string) => path === '/B' || path === '/C', open })
	const rows = (open: boolean) => visibleRows(BRANCHES, new Set(), outside(open)).map((row) => (row.kind === 'folder' ? row.folder.path : row.kind === 'group' ? `group:${row.count}:${row.open}` : row.note))

	// spec: LISTING-003.27
	it('lists the folders in the roots first and the others as one collapsed group', () => {
		expect(rows(false)).toEqual(['/A', 'group:2:false'])
	})

	// spec: LISTING-003.27
	it('lists the folders of an open group right below it', () => {
		expect(rows(true)).toEqual(['/A', 'group:2:true', '/B', '/C'])
	})

	// spec: LISTING-003.27
	it('shows no group while every folder lies in a root', () => {
		const none = { isOutside: () => false, open: false }

		expect(visibleRows(BRANCHES, new Set(), none).map((row) => row.kind)).toEqual(['folder', 'folder', 'folder'])
	})

	// spec: LISTING-003.27
	it('keeps every folder in the list while all lie outside, as one group', () => {
		const all = { isOutside: () => true, open: false }

		expect(visibleRows(BRANCHES, new Set(), all).map((row) => row.kind)).toEqual(['group'])
	})

	// spec: LISTING-003.27
	it('leaves the folders below the top level alone', () => {
		const below = visibleRows(BRANCHES, new Set(['/A']), { isOutside: (path) => path === '/A/2', open: false })

		expect(below.map((row) => (row.kind === 'folder' ? row.folder.path : row.kind))).toEqual(['/A', '/A/1', '/A/2', '/B', '/C'])
	})
})

describe('rowNoPhotos', () => {
	const sized = (own: number | null, below: number | null, hasSubfolders: boolean): TreeFolder => ({ ...folder('/F', hasSubfolders), pictures: own, picturesBelow: below })

	// spec: FOLDERS-007.27
	it.each([
		['a folder without subfolders and without pictures', sized(0, 0, false), false, true],
		['a collapsed folder with nothing below it', sized(0, 0, true), false, true],
		['a collapsed folder with pictures only in a subfolder', sized(0, 5, true), false, false],
		['an expanded folder with no pictures of its own', sized(0, 5, true), true, true],
		['a folder with pictures', sized(2, 2, false), false, false],
		['a hidden or unlistable folder', sized(null, null, false), false, false],
		['a collapsed folder whose count below is unknown', sized(0, null, true), false, false],
	])('is %s: %s', (_name, row, expanded, expected) => {
		expect(rowNoPhotos(row, expanded)).toBe(expected)
	})
})

describe('ownPhotosMissing', () => {
	// spec: LISTING-003.28
	it.each([
		[0, true, true],
		[0, false, false],
		[3, true, false],
		[null, true, false],
	])('is true only for a folder with subfolders and no pictures of its own (%s, %s)', (pictures, hasSubfolders, expected) => {
		expect(ownPhotosMissing({ ...folder('/F', hasSubfolders), pictures })).toBe(expected)
	})
})

describe('treeKey on the group outside the library roots', () => {
	const withGroup = (open: boolean) => visibleRows(BRANCHES, new Set(), { isOutside: (path) => path === '/B' || path === '/C', open })

	// spec: LISTING-003.27
	it('opens a closed group by Right and folds an open one by Left', () => {
		expect(treeKey(withGroup(false), OUTSIDE_GROUP, 'ArrowRight')).toEqual({ expand: OUTSIDE_GROUP })
		expect(treeKey(withGroup(true), OUTSIDE_GROUP, 'ArrowLeft')).toEqual({ collapse: OUTSIDE_GROUP })
		expect(treeKey(withGroup(false), OUTSIDE_GROUP, 'ArrowLeft')).toBeNull()
	})

	// spec: LISTING-003.27
	it('moves between the folders in the roots, the group and the folders in it', () => {
		expect(treeKey(withGroup(true), '/A', 'ArrowDown')).toEqual({ focus: OUTSIDE_GROUP })
		expect(treeKey(withGroup(true), OUTSIDE_GROUP, 'ArrowDown')).toEqual({ focus: '/B' })
		expect(treeKey(withGroup(true), OUTSIDE_GROUP, 'ArrowRight')).toEqual({ focus: '/B' })
		expect(treeKey(withGroup(true), OUTSIDE_GROUP, 'ArrowUp')).toEqual({ focus: '/A' })
		expect(treeKey(withGroup(false), OUTSIDE_GROUP, 'ArrowDown')).toBeNull()
	})
})

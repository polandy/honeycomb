// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { buildHierarchy, scopeSums } from '../../../src/logic/folder-hierarchy.ts'
import { firstFolder, libraryTreeRows, neighbourFolder, nextOpenFolder, pathsToOpen, treeMark, treeTops } from '../../../src/logic/library-tree.ts'
import { doneRow, row } from './folder-fixtures.ts'

/** /Photos without photos of its own: 2025 (done, 3 new), 2026 with A and B, then C. */
const TREE = buildHierarchy(['/Photos'], [
	doneRow({ fileId: 1, path: '/Photos/2025', photos: 103, picked: 100, undecided: 3 }, 100),
	row({ fileId: 2, path: '/Photos/2026/A', photos: 50, picked: 10, rejected: 10, undecided: 30 }),
	row({ fileId: 3, path: '/Photos/2026/B', photos: 80, picked: 80, rejected: 0, undecided: 0 }),
	row({ fileId: 4, path: '/Photos/C', photos: 10, picked: 5, rejected: 5, undecided: 0 }),
])

describe('treeTops', () => {
	it('starts the tree at the folders of the one library root without photos of its own', () => {
		expect(treeTops(TREE).map((node) => node.path)).toEqual(['/Photos/2025', '/Photos/2026', '/Photos/C'])
	})

	it('shows each root with photos as a top row when there are several roots, or the one root has photos of its own', () => {
		const roots = buildHierarchy(['/Photos', '/Empty', '/Camera'], [row({ root: '/Camera', path: '/Camera' }), row({ fileId: 2, path: '/Photos/a' })])
		expect(treeTops(roots).map((node) => node.path)).toEqual(['/Photos', '/Camera'])
		const own = buildHierarchy(['/Camera'], [row({ root: '/Camera', path: '/Camera' }), row({ fileId: 2, root: '/Camera', path: '/Camera/a' })])
		expect(treeTops(own).map((node) => node.path)).toEqual(['/Camera'])
	})

	it('has no top row without roots or photos', () => {
		expect(treeTops([])).toEqual([])
		expect(treeTops(buildHierarchy(['/Photos'], []))).toEqual([])
	})
})

describe('libraryTreeRows', () => {
	it('shows the top rows, and the children of each open row below it one level deeper', () => {
		const rows = libraryTreeRows(TREE, new Set(['/Photos/2026']))
		expect(rows.map((each) => [each.path, each.level, each.parent, each.expandable, each.open])).toEqual([
			['/Photos/2025', 1, null, false, false],
			['/Photos/2026', 1, null, true, true],
			['/Photos/2026/A', 2, '/Photos/2026', false, false],
			['/Photos/2026/B', 2, '/Photos/2026', false, false],
			['/Photos/C', 1, null, false, false],
		])
		expect(libraryTreeRows(TREE, new Set()).map((each) => each.path)).toEqual(['/Photos/2025', '/Photos/2026', '/Photos/C'])
	})

	// spec: BROWSE-001.2
	it('counts a row over its whole subtree', () => {
		const parent = libraryTreeRows(TREE, new Set()).find((each) => each.path === '/Photos/2026')!
		expect(parent.name).toBe('2026')
		expect(parent.sums.photos).toBe(130)
		expect(parent.sums.undecided).toBe(30)
	})

	// spec: FOLDERS-009.28
	it('gives each row the sums the Folders list shows for the same folder', () => {
		for (const each of libraryTreeRows(TREE, new Set(['/Photos/2026']))) {
			expect(each.sums).toEqual(scopeSums(each.node, true))
		}
	})
})

describe('treeMark', () => {
	// spec: BROWSE-001.2
	it('marks new photos first, then a done subtree, else shows the bar', () => {
		const [done, open, , , complete] = libraryTreeRows(TREE, new Set(['/Photos/2026']))
		expect(treeMark(done!.sums)).toBe('new')
		expect(treeMark(scopeSums(buildHierarchy(['/P'], [doneRow({ root: '/P', path: '/P/a' })])[0]!, true))).toBe('done')
		expect(treeMark(open!.sums)).toBe('split')
		expect(treeMark(complete!.sums)).toBe('split')
	})
})

describe('pathsToOpen', () => {
	it('opens the rows above a folder, outermost first, and none for a top row or a folder the tree does not hold', () => {
		const deep = buildHierarchy(['/Photos'], [row({ path: '/Photos/a/b/c' }), row({ fileId: 2, path: '/Photos/d' })])
		expect(pathsToOpen(deep, '/Photos/a/b/c')).toEqual(['/Photos/a', '/Photos/a/b'])
		expect(pathsToOpen(deep, '/Photos/d')).toEqual([])
		expect(pathsToOpen(deep, '/Elsewhere/x')).toEqual([])
		expect(pathsToOpen(deep, '/Photos/a/zz')).toEqual([])
	})

	it('opens the root itself when the roots are the top rows', () => {
		const roots = buildHierarchy(['/Photos', '/Camera'], [row({ path: '/Photos/a' }), row({ fileId: 2, root: '/Camera', path: '/Camera/b' })])
		expect(pathsToOpen(roots, '/Camera/b')).toEqual(['/Camera'])
	})
})

describe('firstFolder', () => {
	it('is the first folder in tree order with photos of its own', () => {
		expect(firstFolder(TREE)).toBe('/Photos/2025')
		expect(firstFolder(buildHierarchy(['/Photos'], [row({ path: '/Photos/x/y' }), row({ fileId: 2, path: '/Photos/z' })]))).toBe('/Photos/x/y')
	})

	it('is null without photos', () => {
		expect(firstFolder(buildHierarchy(['/Photos'], []))).toBeNull()
	})
})

describe('neighbourFolder', () => {
	// spec: BROWSE-003.7
	it('steps to the next and previous folder in tree order, skipping folders without photos of their own', () => {
		expect(neighbourFolder(TREE, '/Photos/2025', false, 1)).toBe('/Photos/2026/A')
		expect(neighbourFolder(TREE, '/Photos/2026/A', false, 1)).toBe('/Photos/2026/B')
		expect(neighbourFolder(TREE, '/Photos/2026/A', false, -1)).toBe('/Photos/2025')
		expect(neighbourFolder(TREE, '/Photos/C', false, -1)).toBe('/Photos/2026/B')
	})

	// spec: BROWSE-003.6
	it('has no next folder after the last and no previous before the first', () => {
		expect(neighbourFolder(TREE, '/Photos/C', false, 1)).toBeNull()
		expect(neighbourFolder(TREE, '/Photos/2025', false, -1)).toBeNull()
	})

	it('steps past the whole subtree when the subfolders are included', () => {
		const own = buildHierarchy(['/Photos'], [row({ path: '/Photos/a' }), row({ fileId: 2, path: '/Photos/a/b' }), row({ fileId: 3, path: '/Photos/c' })])
		expect(neighbourFolder(own, '/Photos/a', true, 1)).toBe('/Photos/c')
		expect(neighbourFolder(own, '/Photos/a', false, 1)).toBe('/Photos/a/b')
		expect(neighbourFolder(TREE, '/Photos/2026', true, 1)).toBe('/Photos/C')
		expect(neighbourFolder(TREE, '/Photos/2026', true, -1)).toBe('/Photos/2025')
	})

	// spec: BROWSE-003.17
	it('has no previous folder for the first folder of a nested tree, and skips a parent without photos going back', () => {
		expect(neighbourFolder(TREE, '/Photos/2025', true, -1)).toBeNull()
		expect(neighbourFolder(TREE, '/Photos/2026/A', true, -1)).toBe('/Photos/2025')
		expect(neighbourFolder(TREE, '/Photos/2026/B', false, -1)).toBe('/Photos/2026/A')
	})

	it('steps from a folder without photos of its own to the first folder below it', () => {
		expect(neighbourFolder(TREE, '/Photos/2026', false, 1)).toBe('/Photos/2026/A')
	})

	it('is null for a folder the tree does not hold', () => {
		expect(neighbourFolder(TREE, '/Elsewhere', false, 1)).toBeNull()
		expect(neighbourFolder([], '/Photos/a', false, -1)).toBeNull()
	})
})

describe('nextOpenFolder', () => {
	const done = (fileId: number, path: string) => doneRow({ fileId, path, photos: 10, picked: 10, undecided: 0 }, 10)
	const tree = (...rows: ReturnType<typeof row>[]) => buildHierarchy(['/Photos'], rows)

	// spec: BROWSE-003.27
	it('is the next folder in tree order when it is not done', () => {
		expect(nextOpenFolder(TREE, '/Photos/2026/A', false)).toBe('/Photos/2026/B')
	})

	// spec: BROWSE-003.27
	it('skips a done next folder', () => {
		const rows = tree(row({ fileId: 1, path: '/Photos/a' }), done(2, '/Photos/b'), row({ fileId: 3, path: '/Photos/c' }))
		expect(neighbourFolder(rows, '/Photos/a', false, 1)).toBe('/Photos/b')
		expect(nextOpenFolder(rows, '/Photos/a', false)).toBe('/Photos/c')
	})

	// spec: BROWSE-003.27
	it('skips several done folders in a row, also past 2.9 to 2.10', () => {
		const rows = tree(row({ fileId: 1, path: '/Photos/2.2' }), done(2, '/Photos/2.9'), done(3, '/Photos/2.10'), done(4, '/Photos/2.11'), row({ fileId: 5, path: '/Photos/2.12' }))
		expect(nextOpenFolder(rows, '/Photos/2.2', false)).toBe('/Photos/2.12')
	})

	// spec: BROWSE-003.27
	it('is the last open folder when only it is left after the open one', () => {
		const rows = tree(row({ fileId: 1, path: '/Photos/a' }), done(2, '/Photos/b'), row({ fileId: 3, path: '/Photos/c' }))
		expect(nextOpenFolder(rows, '/Photos/b', false)).toBe('/Photos/c')
	})

	// spec: BROWSE-003.27
	it('is null when every folder after the open one is done, though a neighbour exists', () => {
		const rows = tree(row({ fileId: 1, path: '/Photos/a' }), done(2, '/Photos/b'), done(3, '/Photos/c'))
		expect(nextOpenFolder(rows, '/Photos/a', false)).toBeNull()
		expect(neighbourFolder(rows, '/Photos/a', false, 1)).toBe('/Photos/b')
	})

	// spec: BROWSE-003.27
	it('does not look back at an open folder before the open one', () => {
		const rows = tree(row({ fileId: 1, path: '/Photos/a' }), row({ fileId: 2, path: '/Photos/b' }))
		expect(nextOpenFolder(rows, '/Photos/b', false)).toBeNull()
	})

	// spec: BROWSE-003.27
	it('steps past the whole subtree when the subfolders are included, and skips a done subfolder otherwise', () => {
		const rows = tree(row({ fileId: 1, path: '/Photos/a' }), row({ fileId: 2, path: '/Photos/a/x' }), done(3, '/Photos/b'), row({ fileId: 4, path: '/Photos/c' }))
		expect(nextOpenFolder(rows, '/Photos/a', true)).toBe('/Photos/c')
		expect(nextOpenFolder(rows, '/Photos/a', false)).toBe('/Photos/a/x')
		const doneSub = tree(row({ fileId: 1, path: '/Photos/a' }), done(2, '/Photos/a/x'), row({ fileId: 3, path: '/Photos/c' }))
		expect(nextOpenFolder(doneSub, '/Photos/a', false)).toBe('/Photos/c')
	})

	// spec: BROWSE-003.27
	it('offers nothing while the folders are not loaded or for a folder the tree does not hold', () => {
		expect(nextOpenFolder([], '/Photos/a', false)).toBeNull()
		expect(nextOpenFolder(buildHierarchy(['/Photos'], []), '/Photos/a', true)).toBeNull()
		expect(nextOpenFolder(TREE, '/Elsewhere', false)).toBeNull()
	})
})

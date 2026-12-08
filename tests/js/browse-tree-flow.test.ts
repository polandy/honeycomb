import type { PageView } from '../../src/logic/browse-preset.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderRow } from '../../src/logic/folder-row.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'

import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref, shallowRef } from 'vue'
import { useBrowseTree } from '../../src/browse/browse-tree-flow.ts'
import { row } from './logic/folder-fixtures.ts'

const ROWS = [
	row({ fileId: 1, path: '/Photos/2025/A', photos: 30 }),
	row({ fileId: 2, path: '/Photos/2026/A', photos: 120 }),
	row({ fileId: 3, path: '/Photos/2026/B', photos: 80 }),
]

/** The flow over /Photos with a cull that opens a set as soon as it is asked to, resetting the view to Cull. */
function flow(rows: readonly FolderRow[] = ROWS, roots: readonly string[] = ['/Photos'], opens = true) {
	const folderSet = shallowRef<FolderSet | null>(null)
	const pageView = ref<PageView>('cull')
	const opened: FolderSet[] = []
	const announce = vi.fn()
	const showFolders = vi.fn()
	const tree = useBrowseTree({
		roots: () => roots,
		rows: () => rows,
		folderSet: () => folderSet.value,
		pageView: () => pageView.value,
		setPageView: (view) => (pageView.value = view),
		openSet: async (set) => {
			opened.push(set)
			folderSet.value = opens ? set : folderSet.value
			pageView.value = opens ? 'cull' : pageView.value
			return opens
		},
		announce,
		showFolders,
	})
	return { tree, folderSet, pageView, opened, announce, showFolders }
}

describe('useBrowseTree', () => {
	// spec: BROWSE-001.1
	it('builds the tree from the folder summaries alone', () => {
		const { tree, opened } = flow()

		expect(tree.tree.value.map((node) => node.path)).toEqual(['/Photos'])
		expect(tree.tree.value[0]!.children.map((node) => node.name)).toEqual(['2025', '2026'])
		expect(opened).toEqual([])
	})

	// spec: BROWSE-001.3, BROWSE-001.12
	it('opens the folder selected without its subfolders, marks it selected and announces it once', async () => {
		const { tree, opened, announce } = flow()

		tree.select('/Photos/2026/B')
		await nextTick()

		expect(opened).toEqual([{ paths: ['/Photos/2026/B'], subfolders: false }])
		expect(tree.selected.value).toBe('/Photos/2026/B')
		expect(announce.mock.calls).toEqual([['B, 80 photos']])
	})

	// spec: BROWSE-001.5
	it('keeps the view the page is in when a folder is selected', async () => {
		const { tree, pageView } = flow()

		pageView.value = 'browse'
		tree.select('/Photos/2026/A')
		await nextTick()
		expect(pageView.value).toBe('browse')

		pageView.value = 'cull'
		tree.select('/Photos/2026/B')
		await nextTick()
		expect(pageView.value).toBe('cull')
	})

	it('changes nothing for a folder set opened elsewhere, and selects no row for one the tree does not hold', async () => {
		const { tree, folderSet, pageView, announce } = flow()

		folderSet.value = { paths: ['/Elsewhere'], subfolders: false }
		pageView.value = 'cull'
		await nextTick()
		expect(tree.selected.value).toBeNull()
		folderSet.value = { paths: ['/Photos/2026/A', '/Photos/2026/B'], subfolders: false }
		await nextTick()

		expect(tree.selected.value).toBeNull()
		expect(pageView.value).toBe('cull')
		expect(announce).not.toHaveBeenCalled()
	})

	it('shows the open set\'s Include subfolders and opens the selected folder again when the switch turns', async () => {
		const { tree, opened, folderSet, pageView, announce } = flow()
		folderSet.value = { paths: ['/Photos/2026'], subfolders: false }
		pageView.value = 'browse'
		expect(tree.includeSubfolders.value).toBe(false)

		tree.setIncludeSubfolders(true)
		await nextTick()

		expect(opened).toEqual([{ paths: ['/Photos/2026'], subfolders: true }])
		expect(tree.includeSubfolders.value).toBe(true)
		expect(pageView.value).toBe('browse')
		expect(announce.mock.calls).toEqual([['2026, 200 photos']])
	})

	it('turns the switch without a folder selected into nothing', () => {
		const { tree, opened } = flow()

		tree.setIncludeSubfolders(true)

		expect(opened).toEqual([])
	})

	// spec: BROWSE-004.5
	it('opens the first folder of the tree in the Browse view by the navigation\'s Browse', async () => {
		const { tree, opened, pageView } = flow()

		tree.browse()
		await nextTick()

		expect(opened).toEqual([{ paths: ['/Photos/2025/A'], subfolders: false }])
		expect(pageView.value).toBe('browse')
	})

	it('shows Folders by Browse while the tree holds no folder', () => {
		const { tree, opened, showFolders } = flow([], [])

		tree.browse()

		expect(opened).toEqual([])
		expect(showFolders).toHaveBeenCalledOnce()
	})

	it('hides and shows the tree', () => {
		const { tree } = flow()

		expect(tree.shown.value).toBe(true)
		tree.toggle()
		expect(tree.shown.value).toBe(false)
		tree.toggle()
		expect(tree.shown.value).toBe(true)
	})

	// spec: BROWSE-001.6
	it('closes the drawer when a folder is chosen in it, and by close without opening a folder', async () => {
		const { tree, opened } = flow()

		expect(tree.drawerOpen.value).toBe(false)
		tree.openDrawer()
		expect(tree.drawerOpen.value).toBe(true)
		tree.select('/Photos/2026/A')
		await nextTick()
		expect(tree.drawerOpen.value).toBe(false)
		expect(opened).toEqual([{ paths: ['/Photos/2026/A'], subfolders: false }])

		tree.openDrawer()
		tree.closeDrawer()
		expect(tree.drawerOpen.value).toBe(false)
		expect(opened).toHaveLength(1)
	})
})

describe('useBrowseTree folder stepping', () => {
	// spec: BROWSE-003.1, BROWSE-003.6
	it('names the open folder and its next folder for the end card, and no next after the last', async () => {
		const { tree } = flow()
		expect(tree.end.value).toBeNull()

		tree.select('/Photos/2026/A')
		await nextTick()
		expect(tree.end.value).toEqual({ folder: 'A', next: 'B' })

		tree.select('/Photos/2026/B')
		await nextTick()
		expect(tree.end.value).toEqual({ folder: 'B', next: null })
	})

	// spec: BROWSE-003.5
	it('opens the next and the previous folder in the view the page is in, and answers whether it opened one', async () => {
		const { tree, opened, pageView } = flow()
		pageView.value = 'browse'
		tree.select('/Photos/2026/A')
		await nextTick()

		expect(await tree.step(1)).toBe(true)
		await nextTick()
		expect(await tree.step(-1)).toBe(true)
		await nextTick()

		expect(opened.slice(1)).toEqual([{ paths: ['/Photos/2026/B'], subfolders: false }, { paths: ['/Photos/2026/A'], subfolders: false }])
		expect(pageView.value).toBe('browse')
	})

	// spec: BROWSE-003.8
	it('answers that it opened nothing when the switch asked instead', async () => {
		const { tree, opened, folderSet } = flow(ROWS, ['/Photos'], false)
		folderSet.value = { paths: ['/Photos/2026/A'], subfolders: false }
		await nextTick()

		expect(await tree.step(1)).toBe(false)
		expect(opened).toEqual([{ paths: ['/Photos/2026/B'], subfolders: false }])
	})

	// spec: BROWSE-003.6
	it('opens nothing past the last folder, nor for a folder set the tree does not hold', async () => {
		const { tree, opened, folderSet } = flow()
		tree.select('/Photos/2026/B')
		await nextTick()
		expect(await tree.step(1)).toBe(false)

		folderSet.value = { paths: ['/Photos/2025/A', '/Photos/2026/A'], subfolders: false }
		await nextTick()
		expect(tree.end.value).toBeNull()
		expect(await tree.step(-1)).toBe(false)
		expect(opened).toHaveLength(1)
	})
})

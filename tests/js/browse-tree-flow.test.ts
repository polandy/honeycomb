// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderTreeRead } from '../../src/browse/browse-tree-flow.ts'
import type { BrowsePosition } from '../../src/logic/browse-position.ts'
import type { PageView } from '../../src/logic/browse-preset.ts'
import type { FolderNode } from '../../src/logic/folder-hierarchy.ts'
import type { FolderRow } from '../../src/logic/folder-row.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref, shallowRef } from 'vue'
import { FOLDER_TREE_READ, useBrowseTree } from '../../src/browse/browse-tree-flow.ts'
import { doneRow, row } from './logic/folder-fixtures.ts'

const ROWS = [
	row({ fileId: 1, path: '/Photos/2025/A', photos: 30 }),
	row({ fileId: 2, path: '/Photos/2026/A', photos: 120 }),
	row({ fileId: 3, path: '/Photos/2026/B', photos: 80 }),
]

const PICTURES = [12, 300, 310].map((fileId) => ({ baseName: `IMG_${fileId}`, folder: '/Photos/2026/A', rendered: { fileId }, raw: null, sidecars: [], ambiguous: false }))

/** The flow over /Photos with a cull that opens a set as soon as it is asked to, resetting the view to Cull. */
function flow(rows: readonly FolderRow[] = ROWS, roots: readonly string[] = ['/Photos'], stored: BrowsePosition | null = null, opens = true) {
	const folderSet = shallowRef<FolderSet | null>(null)
	const pageView = ref<PageView>('cull')
	const opened: FolderSet[] = []
	const announce = vi.fn()
	const showFolders = vi.fn()
	const sectioned: FolderNode[] = []
	const ready = ref(true)
	const held = shallowRef(rows)
	const read = ref<FolderTreeRead>(FOLDER_TREE_READ.READ)
	const scanning = ref(false)
	const toast = vi.fn()
	const opening = ref(false)
	const position = vi.fn(() => Promise.resolve(stored))
	const focusOf = vi.fn((_path: string): number | null => null)
	const reveal = vi.fn((_index: number) => Promise.resolve())
	const openLoupeAt = vi.fn()
	const tree = useBrowseTree({
		roots: () => roots,
		rows: () => held.value,
		read: () => read.value,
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
		flush: async () => {},
		scanning: () => scanning.value,
		showFolders,
		ready: () => ready.value,
		toast,
		stored: position,
		opening: () => opening.value,
		focusOf,
		pictures: () => PICTURES,
		reveal,
		openLoupeAt,
		closeLoupe: () => {},
		folderMode: () => ({ kind: 'same-folder' }),
		openSections: (node) => {
			sectioned.push(node)
			folderSet.value = { paths: [node.path], subfolders: true }
			return Promise.resolve(true)
		},
	})
	return { tree, held, read, scanning, folderSet, pageView, opened, announce, showFolders, ready, toast, opening, position, focusOf, reveal, openLoupeAt, sectioned }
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
		await flushPromises()

		expect(opened).toEqual([{ paths: ['/Photos/2025/A'], subfolders: false }])
		expect(pageView.value).toBe('browse')
	})

	it('shows Folders by Browse while the tree holds no folder', async () => {
		const { tree, opened, showFolders, toast } = flow([], [], { path: '/Photos/2026/B', subfolders: false, fileId: null })

		tree.browse()
		await flushPromises()

		expect(opened).toEqual([])
		expect(showFolders).toHaveBeenCalledOnce()
		expect(toast).not.toHaveBeenCalled()
	})

	// spec: BROWSE-004.1
	it('opens the Browse position\'s folder in the Browse view with its photo focused', async () => {
		const { tree, opened, pageView, reveal, openLoupeAt } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/B', subfolders: true, fileId: 310 })

		tree.browse()
		await flushPromises()

		expect(opened).toEqual([{ paths: ['/Photos/2026/B'], subfolders: true }])
		expect(pageView.value).toBe('browse')
		expect(reveal).toHaveBeenCalledWith(2)
		expect(openLoupeAt).not.toHaveBeenCalled()
	})

	// spec: BROWSE-004.3
	it('focuses nothing for a Browse position without a photo, so the grid keeps its first', async () => {
		const { tree, opened, reveal } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/B', subfolders: false, fileId: null })

		tree.browse()
		await flushPromises()

		expect(opened).toEqual([{ paths: ['/Photos/2026/B'], subfolders: false }])
		expect(reveal).not.toHaveBeenCalled()
	})

	// spec: BROWSE-004.4
	it('opens the tree\'s first folder with a toast when the Browse position\'s folder is gone', async () => {
		const { tree, opened, toast, reveal } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/Gone', subfolders: false, fileId: 310 })

		tree.browse()
		await flushPromises()

		expect(opened).toEqual([{ paths: ['/Photos/2025/A'], subfolders: false }])
		expect(toast.mock.calls).toEqual([['The last folder is no longer there']])
		expect(reveal).not.toHaveBeenCalled()
	})

	// spec: BROWSE-006.7
	it('opens the folder, view and loupe an address names', async () => {
		const { tree, opened, pageView, openLoupeAt, reveal } = flow()
		pageView.value = 'browse'

		await tree.openAddress({ path: '/Photos/2026/B', subfolders: false, view: 'cull', fileId: 4711 })
		await nextTick()

		expect(opened).toEqual([{ paths: ['/Photos/2026/B'], subfolders: false }])
		expect(pageView.value).toBe('cull')
		expect(openLoupeAt).toHaveBeenCalledWith(4711)
		expect(reveal).not.toHaveBeenCalled()
	})

	// spec: BROWSE-006.3
	it('focuses the folder\'s last focused photo of the visit for an address without a photo', async () => {
		const { tree, focusOf, reveal, openLoupeAt, pageView } = flow()
		focusOf.mockImplementation((path) => (path === '/Photos/2026/A' ? 12 : null))

		await tree.openAddress({ path: '/Photos/2026/A', subfolders: false, view: 'browse', fileId: null })
		await nextTick()

		expect(pageView.value).toBe('browse')
		expect(reveal).toHaveBeenCalledWith(0)
		expect(openLoupeAt).not.toHaveBeenCalled()
	})

	// spec: BROWSE-006.7
	it('waits for the tree before it opens an address', async () => {
		const { tree, opened, ready } = flow()
		ready.value = false

		const opening = tree.openAddress({ path: '/Photos/2026/B', subfolders: false, view: 'browse', fileId: null })
		await flushPromises()
		expect(opened).toEqual([])
		ready.value = true
		await opening

		expect(opened).toEqual([{ paths: ['/Photos/2026/B'], subfolders: false }])
	})

	// spec: BROWSE-006.10
	it('opens the tree\'s first folder with a toast when the address\'s folder is gone', async () => {
		const { tree, opened, toast } = flow()

		await tree.openAddress({ path: '/Photos/gone', subfolders: false, view: 'browse', fileId: null })

		expect(opened).toEqual([{ paths: ['/Photos/2025/A'], subfolders: false }])
		expect(toast.mock.calls).toEqual([['This folder is no longer there']])
	})

	// spec: BROWSE-004.10, BROWSE-006.10
	it.each([
		['the Browse position', null, 'The last folder is no longer there'],
		['an address', { path: '/Photos/2026/Gone', subfolders: false, view: 'browse' as const, fileId: null }, 'This folder is no longer there'],
	])('reports the folder of %s gone only once the running scan has ended', async (_case, address, gone) => {
		const { tree, opened, toast, scanning } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/Gone', subfolders: false, fileId: null })
		scanning.value = true

		const opening = tree.openAddress(address)
		await flushPromises()
		expect(opened).toEqual([])
		expect(toast).not.toHaveBeenCalled()
		scanning.value = false
		await opening

		expect(opened).toEqual([{ paths: ['/Photos/2025/A'], subfolders: false }])
		expect(toast.mock.calls).toEqual([[gone]])
	})

	// spec: BROWSE-004.10
	it('opens the Browse position\'s folder as soon as the running scan adds it, without a toast', async () => {
		const { tree, held, opened, toast, scanning } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/C', subfolders: false, fileId: null })
		scanning.value = true

		tree.browse()
		await flushPromises()
		expect(opened).toEqual([])
		held.value = [...ROWS, row({ fileId: 4, path: '/Photos/2026/C', photos: 5 })]
		await flushPromises()

		expect(opened).toEqual([{ paths: ['/Photos/2026/C'], subfolders: false }])
		expect(toast).not.toHaveBeenCalled()
	})

	// spec: BROWSE-004.10
	it('opens a folder the partial tree holds without waiting for the scan', async () => {
		const { tree, opened, scanning } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/B', subfolders: false, fileId: null })
		scanning.value = true

		tree.browse()
		await flushPromises()

		expect(opened).toEqual([{ paths: ['/Photos/2026/B'], subfolders: false }])
	})

	// spec: BROWSE-004.10, BROWSE-006.16
	it.each([
		['in the tree', (early: ReturnType<typeof flow>) => early.tree.select('/Photos/2026/A')],
		['elsewhere in the page', (early: ReturnType<typeof flow>) => (early.folderSet.value = { paths: ['/Photos/2026/A'], subfolders: false })],
	])('leaves a folder chosen %s while it waits for the scan', async (_where, choose) => {
		const early = flow(ROWS, ['/Photos'], { path: '/Photos/2026/Gone', subfolders: false, fileId: null })
		early.scanning.value = true

		const opening = early.tree.openAddress(null)
		await flushPromises()
		choose(early)

		// The scan still runs: the choice itself ends the wait.
		expect(await opening).toBeNull()
		expect(early.folderSet.value).toEqual({ paths: ['/Photos/2026/A'], subfolders: false })
		expect(early.toast).not.toHaveBeenCalled()
	})

	// spec: BROWSE-004.10, BROWSE-006.16
	it.each([
		['the Browse position', null],
		['an address', { path: '/Photos/2026/B', subfolders: false, view: 'browse' as const, fileId: null }],
	])('leaves a folder chosen while %s waits for the tree to be ready', async (_case, address) => {
		const early = flow(ROWS, ['/Photos'], { path: '/Photos/2026/B', subfolders: false, fileId: null })
		early.ready.value = false

		const opening = early.tree.openAddress(address)
		await flushPromises()
		early.tree.select('/Photos/2026/A')

		expect(await opening).toBeNull()
		expect(early.opened).toEqual([{ paths: ['/Photos/2026/A'], subfolders: false }])
	})

	// spec: BROWSE-004.10, BROWSE-006.16
	it('leaves a folder chosen while the Browse position is read, also without a stored one', async () => {
		const early = flow()
		let answer = (_position: BrowsePosition | null) => {}
		early.position.mockReturnValue(new Promise((resolve) => (answer = resolve)))

		const opening = early.tree.openAddress(null)
		await flushPromises()
		early.tree.select('/Photos/2026/A')
		answer(null)

		expect(await opening).toBeNull()
		expect(early.opened).toEqual([{ paths: ['/Photos/2026/A'], subfolders: false }])
	})

	// spec: BROWSE-004.10
	it('gives up the wait for the scan once a folder from elsewhere in the page is on its way', async () => {
		const { tree, opened, toast, scanning, opening } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/Gone', subfolders: false, fileId: null })
		scanning.value = true

		const waiting = tree.openAddress(null)
		await flushPromises()
		opening.value = true

		expect(await waiting).toBeNull()
		expect(opened).toEqual([])
		expect(toast).not.toHaveBeenCalled()
	})

	// spec: BROWSE-004.10
	it('waits on when a folder was already on its way as Browse was asked for', async () => {
		const { tree, opened, scanning, opening } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/Gone', subfolders: false, fileId: null })
		scanning.value = true
		opening.value = true

		const waiting = tree.openAddress(null)
		await flushPromises()
		opening.value = false
		scanning.value = false
		await waiting

		expect(opened).toEqual([{ paths: ['/Photos/2025/A'], subfolders: false }])
	})

	// spec: BROWSE-006.8
	it('opens Browse as its navigation entry does for an address that cannot be read', async () => {
		const { tree, opened, toast } = flow(ROWS, ['/Photos'], { path: '/Photos/2026/A', subfolders: false, fileId: null })

		await tree.openAddress(null)

		expect(opened).toEqual([{ paths: ['/Photos/2026/A'], subfolders: false }])
		expect(toast).not.toHaveBeenCalled()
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

	// spec: SEARCH-003.9
	it('searches the folders of its tree and opens a found folder in the Browse view with the results behind the chip', async () => {
		const { tree, opened, pageView } = flow()
		tree.select('/Photos/2026/A')
		await nextTick()

		tree.search.setText('2026')
		tree.search.submit()
		expect(tree.search.folders.value.map((match) => match.path)).toEqual(['/Photos/2026'])
		tree.search.openFolder('/Photos/2026')
		await nextTick()

		expect(opened.at(-1)).toEqual({ paths: ['/Photos/2026'], subfolders: false })
		expect(pageView.value).toBe('browse')
		expect(tree.search.open.value).toBe(true)
		expect(tree.search.away.value).toBe(true)
	})

	// spec: BROWSE-005.10
	it('opens a subtree over the picture limit by section, and one within it or without subfolders whole', async () => {
		const { tree, opened, sectioned, pageView } = flow([row({ fileId: 1, path: '/Photos/A', photos: 15_000 }), row({ fileId: 2, path: '/Photos/B', photos: 5_001 })])
		pageView.value = 'browse'

		tree.select('/Photos/A')
		await nextTick()
		tree.setIncludeSubfolders(true)
		await nextTick()
		tree.select('/Photos')
		await nextTick()

		expect(opened).toEqual([{ paths: ['/Photos/A'], subfolders: false }, { paths: ['/Photos/A'], subfolders: true }])
		expect(sectioned.map((node) => node.path)).toEqual(['/Photos'])
		expect(pageView.value).toBe('browse')
	})
})

describe('useBrowseTree folder stepping', () => {
	// spec: BROWSE-003.1, BROWSE-003.6, BROWSE-003.25
	it('names the open folder with its path and its next folder for the end card, and no next after the last', async () => {
		const { tree } = flow()
		expect(tree.end.value).toBeNull()

		tree.select('/Photos/2026/A')
		await nextTick()
		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/2026/A', previous: 'A', next: 'B', restDone: false })

		tree.select('/Photos/2025/A')
		await nextTick()
		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/2025/A', previous: null, next: 'A', restDone: false })

		tree.select('/Photos/2026/B')
		await nextTick()
		expect(tree.end.value).toEqual({ folder: 'B', path: '/Photos/2026/B', previous: 'A', next: null, restDone: false })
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
		const { tree, opened, folderSet } = flow(ROWS, ['/Photos'], null, false)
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

describe('useBrowseTree end while the tree is read', () => {
	const SET = { paths: ['/Photos/2026/A'], subfolders: false }

	/** The flow with the folder open before the first read of the tree answered. */
	function openEarly(set: FolderSet = SET) {
		const early = flow([])
		early.read.value = FOLDER_TREE_READ.READING
		early.folderSet.value = set
		return early
	}

	// spec: BROWSE-003.29, LOUPE-001.37
	it('names the folder without neighbours while the first read runs, steps nowhere, and names them once it answered', async () => {
		const { tree, held, read, opened } = openEarly()

		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/2026/A', previous: null, next: null, unread: 'reading' })
		expect(await tree.step(1)).toBe(false)
		expect(await tree.stepOpen()).toBe(false)
		expect(opened).toEqual([])

		held.value = ROWS
		read.value = FOLDER_TREE_READ.READ
		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/2026/A', previous: 'A', next: 'B', restDone: false })
	})

	// spec: BROWSE-003.29
	it('does not call an open library root the end of the library before the tree is read', () => {
		const { tree, read } = openEarly({ paths: ['/Photos'], subfolders: true })

		expect(tree.end.value).toEqual({ folder: 'Photos', path: '/Photos', previous: null, next: null, unread: 'reading' })
		read.value = FOLDER_TREE_READ.READ
		expect(tree.end.value).toMatchObject({ folder: 'Photos', restDone: false })
		expect(tree.end.value).not.toHaveProperty('unread')
	})

	// spec: BROWSE-003.29, LOUPE-001.3
	it('waits for a folder the scan has not reached, and has no end once the finished tree does not hold it', () => {
		const { tree, held, read, scanning } = openEarly({ paths: ['/Photos/New'], subfolders: false })
		held.value = ROWS
		read.value = FOLDER_TREE_READ.READ
		scanning.value = true
		expect(tree.end.value).toMatchObject({ folder: 'New', next: null, unread: 'reading' })

		scanning.value = false
		expect(tree.end.value).toBeNull()
	})

	// spec: BROWSE-003.30
	it('says that the tree could not be read after a failed read, but keeps the neighbours the tree already holds', () => {
		const { tree, held, read } = openEarly()
		read.value = FOLDER_TREE_READ.FAILED
		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/2026/A', previous: null, next: null, unread: 'failed' })

		held.value = ROWS
		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/2026/A', previous: 'A', next: 'B', restDone: false })
	})

	// spec: LOUPE-001.3
	it.each([
		['several folders', { paths: ['/Photos/2025/A', '/Photos/2026/A'], subfolders: false }],
		['a folder outside every library root', { paths: ['/PhotosOld/A'], subfolders: false }],
	])('has no end for %s, whatever the read', (_name, set) => {
		const { tree, read } = openEarly(set)

		for (const state of Object.values(FOLDER_TREE_READ)) {
			read.value = state
			expect(tree.end.value).toBeNull()
		}
	})
})

describe('useBrowseTree end while the scan runs', () => {
	/** The flow with `path` open while a root is still scanned. */
	function scanningAt(path: string, rows = ROWS) {
		const partial = flow(rows)
		partial.scanning.value = true
		partial.folderSet.value = { paths: [path], subfolders: false }
		return partial
	}

	// spec: BROWSE-003.31
	it('does not end the library at the last folder the scan has reached, keeping the previous one, until the scan ends', async () => {
		const { tree, scanning } = scanningAt('/Photos/2026/B')

		expect(tree.end.value).toEqual({ folder: 'B', path: '/Photos/2026/B', previous: 'A', next: null, unread: 'reading' })
		expect(await tree.stepOpen()).toBe(false)
		scanning.value = false
		expect(tree.end.value).toEqual({ folder: 'B', path: '/Photos/2026/B', previous: 'A', next: null, restDone: false })
	})

	// spec: BROWSE-003.31
	it('does not end the library at a root that is not summarised yet', () => {
		const { tree } = scanningAt('/Photos', [])

		expect(tree.end.value).toEqual({ folder: 'Photos', path: '/Photos', previous: null, next: null, unread: 'reading' })
	})

	// spec: BROWSE-003.31
	it('does not say no open folder is left while folders may still follow', () => {
		const { tree, scanning } = scanningAt('/Photos/A', [row({ fileId: 1, path: '/Photos/A' }), doneRow({ fileId: 2, path: '/Photos/B' })])

		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/A', previous: null, next: null, unread: 'reading' })
		scanning.value = false
		expect(tree.end.value).toMatchObject({ next: null, restDone: true })
	})

	// spec: BROWSE-003.31
	it('names a next folder the scan has already reached', () => {
		const { tree } = scanningAt('/Photos/2026/A')

		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/2026/A', previous: 'A', next: 'B', restDone: false })
	})

	// spec: BROWSE-003.31
	it('says the folders could not be read at the last folder a failed scan has reached', () => {
		const { tree, read, folderSet } = flow(ROWS)
		folderSet.value = { paths: ['/Photos/2026/B'], subfolders: false }
		read.value = FOLDER_TREE_READ.FAILED

		expect(tree.end.value).toEqual({ folder: 'B', path: '/Photos/2026/B', previous: 'A', next: null, unread: 'failed' })
	})
})

describe('useBrowseTree next open folder', () => {
	const A = row({ fileId: 1, path: '/Photos/A' })
	const B = doneRow({ fileId: 2, path: '/Photos/B' })
	const C = row({ fileId: 3, path: '/Photos/C' })

	// spec: BROWSE-003.27
	it('names the first folder after the open one that is not done, and opens it by stepOpen while step still opens the neighbour', async () => {
		const { tree, opened } = flow([A, B, C])
		tree.select('/Photos/A')
		await nextTick()

		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/A', previous: null, next: 'C', restDone: false })
		expect(await tree.stepOpen()).toBe(true)
		await nextTick()
		expect(opened.at(-1)).toEqual({ paths: ['/Photos/C'], subfolders: false })
		tree.select('/Photos/A')
		await nextTick()
		expect(await tree.step(1)).toBe(true)
		expect(opened.at(-1)).toEqual({ paths: ['/Photos/B'], subfolders: false })
	})

	// spec: BROWSE-003.27
	it('offers no next and says so when every later folder is done, and opens nothing', async () => {
		const { tree, opened } = flow([A, B, doneRow({ fileId: 3, path: '/Photos/C' })])
		tree.select('/Photos/A')
		await nextTick()

		expect(tree.end.value).toEqual({ folder: 'A', path: '/Photos/A', previous: null, next: null, restDone: true })
		expect(await tree.stepOpen()).toBe(false)
		expect(opened).toHaveLength(1)
	})

	// spec: BROWSE-003.27
	it('has no rest for the last folder of the library', async () => {
		const { tree } = flow([A, B, C])
		tree.select('/Photos/C')
		await nextTick()

		expect(tree.end.value).toMatchObject({ next: null, restDone: false })
	})
})

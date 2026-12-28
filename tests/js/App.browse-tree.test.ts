// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderDoneApi } from '../../src/folders/folder-done.ts'
import type { LibraryApi } from '../../src/folders/folders.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import BrowseTree from '../../src/components/BrowseTree.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import GridEndRow from '../../src/components/GridEndRow.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import SearchField from '../../src/components/SearchField.vue'
import { memberIds } from '../../src/logic/pairing.ts'
import { statusRegion } from '../../src/shared/status-region.ts'
import { ENTRIES, mountApp, NO_LIBRARY, SEARCH_TOOLBAR } from './app-cull.ts'
import { row } from './logic/folder-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

const TRIP = { paths: ['/Photos/Trip'], subfolders: false }
/** Trip lists one pair, Alps the three of `ENTRIES`, so a loupe left on the old folder shows. */
const TRIP_ENTRIES = [listingEntry(7, '/Photos/Trip/IMG_7.JPG')]

/** The app with the root /Photos holding Alps and Trip, whose rows wait for `held` and are scanned by `scanned`, and the folder sets it lists. */
function openApp(stubs: Record<string, unknown> = {}, held: Promise<void> = Promise.resolve(), scanned: Partial<LibraryApi> = {}, seams: Record<string, unknown> = {}) {
	const listed: string[] = []
	const reads: string[] = []
	const marked: string[] = []
	const library: LibraryApi & FolderDoneApi = {
		...NO_LIBRARY,
		markFolderDone: async (fileId, photos) => {
			marked.push(`${fileId} ${photos}`)
			return { by: null, at: Date.UTC(2026, 11, 8) / 1000, photos }
		},
		listLibraryFolders: async (root) => {
			reads.push(root)
			await held
			return { folders: [row({ fileId: 1, path: '/Photos/Alps', photos: 12 }), row({ fileId: 2, path: '/Photos/Trip', photos: 3 })], nextCursor: null, withoutPhotos: 0, scanning: scanned.scanLibrary === undefined ? null : { done: 0, total: 1 } }
		},
		...scanned,
	}
	const mounted = mountApp({
		library,
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		listEntries: async (path: string, subfolders: boolean) => {
			listed.push(`${path}${subfolders ? ' +' : ''}`)
			return { entries: path === TRIP.paths[0] ? TRIP_ENTRIES : ENTRIES, truncated: false, folders: [] }
		},
		...seams,
	}, [], stubs)
	return { ...mounted, listed, reads, marked }
}

type App = ReturnType<typeof openApp>['wrapper']

const toolbar = (wrapper: App) => wrapper.findComponent(GridToolbar)

enableAutoUnmount(afterEach)

describe('App: Browse and the folder tree', () => {
	// spec: APP-001.38, BROWSE-004.5
	it('opens the tree\'s first folder in the Browse view by the navigation\'s Browse', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()

		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'browse')
		await flushPromises()

		expect(listed).toEqual(['/Photos/Alps'])
		expect(toolbar(wrapper).props('view').pageView).toBe('browse')
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Alps')
	})

	// spec: FOLDERS-007.32
	it('opens a folder from the list\'s Browse in the Browse view with every photo shown', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()

		wrapper.findComponent(FoldersHome).props('home').browse(TRIP)
		await flushPromises()

		expect(listed).toEqual(['/Photos/Trip'])
		expect(toolbar(wrapper).props('view').pageView).toBe('browse')
		expect(toolbar(wrapper).props('view').flags).toEqual(new Set())
		expect(toolbar(wrapper).props('folders')).toMatchObject({ set: TRIP, back: true, tree: true })
	})

	// spec: BROWSE-001.1, BROWSE-001.3, BROWSE-001.5, BROWSE-001.12
	it('opens the folder the tree selects in the view the page is in, with no request for the tree', async () => {
		const announce = vi.spyOn(statusRegion, 'announce')
		const { wrapper, listed, reads } = openApp()
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse(TRIP)
		await flushPromises()
		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'cull')
		await flushPromises()
		announce.mockClear()

		wrapper.findComponent(BrowseTree).vm.$emit('select', '/Photos/Alps')
		await flushPromises()

		expect(reads).toEqual(['/Photos'])
		expect(listed).toEqual(['/Photos/Trip', '/Photos/Alps'])
		expect(toolbar(wrapper).props('view').pageView).toBe('cull')
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Alps')
		expect(announce.mock.calls.filter(([text]) => !text.startsWith('Listing photos'))).toEqual([['Alps, 12 photos']])
	})

	it('hides and shows the tree by the toolbar\'s Folder tree', async () => {
		const { wrapper } = openApp()
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse(TRIP)
		await flushPromises()

		toolbar(wrapper).vm.$emit('toggleTree')
		await flushPromises()
		expect(wrapper.findComponent(BrowseTree).exists()).toBe(false)
		expect(toolbar(wrapper).props('folders').tree).toBe(false)

		toolbar(wrapper).vm.$emit('toggleTree')
		await flushPromises()
		expect(wrapper.findComponent(BrowseTree).exists()).toBe(true)
	})

	// spec: BROWSE-003.4, BROWSE-003.5, BROWSE-003.12, KEYS-001.17, GRID-001.36
	it('steps folders by Alt+Down and Alt+Up from the grid, and by the grid\'s end row', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse({ paths: ['/Photos/Alps'], subfolders: false })
		await flushPromises()
		expect(wrapper.findComponent(GridEndRow).props()).toMatchObject({ folder: 'Alps', previous: null, next: 'Trip' })

		altKey('ArrowDown')
		await flushPromises()
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Trip')
		expect(toolbar(wrapper).props('view').pageView).toBe('browse')
		expect(wrapper.findComponent(GridEndRow).props()).toMatchObject({ folder: 'Trip', previous: 'Alps', next: null })

		altKey('ArrowDown')
		altKey('ArrowUp')
		await flushPromises()
		wrapper.findComponent(GridEndRow).vm.$emit('next')
		await flushPromises()
		wrapper.findComponent(GridEndRow).vm.$emit('previous')
		await flushPromises()
		expect(listed).toEqual(['/Photos/Alps', '/Photos/Trip', '/Photos/Alps', '/Photos/Trip', '/Photos/Alps'])
	})

	// spec: BROWSE-003.2, BROWSE-003.5
	it('opens the next folder at its first photo from the loupe\'s end card, and Alt+Up the previous at its last', async () => {
		const { wrapper } = openApp()
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse({ paths: ['/Photos/Alps'], subfolders: false })
		await flushPromises()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		const loupe = () => wrapper.findComponent(PhotoLoupe)
		expect(loupe().props('folderEnd')).toMatchObject({ folder: 'Alps', next: 'Trip', decided: 0, total: loupe().props('pictures').length, busy: false })

		loupe().vm.$emit('nextFolder')
		await flushPromises()
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Trip')
		expect(loupe().props('pictures').flatMap(memberIds)).toEqual([7])
		expect(loupe().props('index')).toBe(0)
		expect(loupe().props('folderEnd')).toMatchObject({ folder: 'Trip', previous: 'Alps', next: null })

		altKey('ArrowUp')
		await flushPromises()
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Alps')
		expect(loupe().props('pictures')).toHaveLength(3)
		expect(loupe().props('index')).toBe(2)

		loupe().vm.$emit('nextFolder')
		await flushPromises()
		loupe().vm.$emit('previousFolder')
		await flushPromises()
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Alps')
		expect(loupe().props('index')).toBe(2)
	})

	// spec: BROWSE-003.29, BROWSE-003.30, LOUPE-001.3
	it.each([
		['answers', '/Photos/Alps', { unread: 'reading', next: null }, { folder: 'Alps', next: 'Trip', count: 'final' }],
		['fails', '/Photos/Alps', { unread: 'reading', next: null }, { unread: 'failed', next: null, count: 'unknown' }],
		['answers for a folder outside the library', '/Other/Alps', null, null],
	])('hands the loupe the folder\'s end while the tree is read, and what is known once the read %s', async (outcome, path, before, after) => {
		let settle = () => {}
		const held = new Promise<void>((resolve, reject) => (settle = outcome === 'fails' ? () => reject(new Error('unreadable')) : resolve))
		const { wrapper } = openApp({}, held)
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse({ paths: [path], subfolders: false })
		await flushPromises()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		const end = () => wrapper.findComponent(PhotoLoupe).props('folderEnd')
		expect(end()).toEqual(before === null ? null : expect.objectContaining(before))
		expect(wrapper.findComponent(GridEndRow).exists()).toBe(false)

		settle()
		await flushPromises()
		expect(end()).toEqual(after === null ? null : expect.objectContaining(after))
	})

	// spec: BROWSE-003.29, BROWSE-003.30
	it('ends in a card that says the folders could not be read when the scan that would add the folder fails', async () => {
		let fail = () => {}
		const scan = new Promise<never>((_resolve, reject) => (fail = () => reject(new Error('scan failed'))))
		const { wrapper } = openApp({}, undefined, { scanLibrary: () => scan })
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse({ paths: ['/Photos/New'], subfolders: false })
		await flushPromises()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('folderEnd')).toMatchObject({ folder: 'New', unread: 'reading' })

		fail()
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('folderEnd')).toMatchObject({ folder: 'New', previous: null, next: null, unread: 'failed' })
	})

	// spec: BROWSE-003.31
	it('does not end the library while a scan runs on unseen after the page showed again', async () => {
		let showAgain = () => {}
		const onPageShow = (run: () => void) => {
			showAgain = run
			return () => undefined
		}
		const { wrapper, reads } = openApp({}, undefined, { scanLibrary: () => new Promise(() => undefined) }, { onPageShow })
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse(TRIP)
		await flushPromises()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		const end = () => wrapper.findComponent(PhotoLoupe).props('folderEnd')
		expect(end()).toMatchObject({ folder: 'Trip', next: null, unread: 'reading' })

		showAgain()
		await flushPromises()

		expect(reads).toEqual(['/Photos', '/Photos'])
		expect(end()).toMatchObject({ folder: 'Trip', next: null, unread: 'reading' })
	})

	// spec: BROWSE-004.10
	it('opens only the folder chosen in Folders when a quiet scan ends while that folder is still listing', async () => {
		let showAgain = () => {}
		const onPageShow = (run: () => void) => {
			showAgain = run
			return () => undefined
		}
		let finishScan = () => {}
		const scan = new Promise<{ done: number, total: number }>((resolve) => (finishScan = () => resolve({ done: 1, total: 1 })))
		let finishListing = () => {}
		const listing = new Promise<void>((resolve) => (finishListing = resolve))
		let reads = 0
		const listed: string[] = []
		const { wrapper } = openApp({}, undefined, {
			// The first read is complete; the one after the page showed again has a folder to scan.
			listLibraryFolders: async () => ({ folders: [row({ fileId: 1, path: '/Photos/Alps', photos: 12 }), row({ fileId: 2, path: '/Photos/Trip', photos: 3 })], nextCursor: null, withoutPhotos: 0, scanning: ++reads === 2 ? { done: 0, total: 1 } : null }),
			scanLibrary: () => scan,
		}, {
			onPageShow,
			viewState: { loadViewState: async () => ({ browse_position: { path: '/Photos/Gone', subfolders: false, fileId: null } }), saveViewState: async () => undefined },
			listEntries: async (path: string) => {
				listed.push(path)
				await listing
				return { entries: TRIP_ENTRIES, truncated: false, folders: [] }
			},
		})
		await flushPromises()
		showAgain()
		await flushPromises()
		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'browse')
		await flushPromises()
		expect(listed).toEqual([])

		wrapper.findComponent(FoldersHome).props('home').browse(TRIP)
		await flushPromises()
		finishScan()
		await flushPromises()
		finishListing()
		await flushPromises()

		expect(listed).toEqual(['/Photos/Trip'])
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Trip')
	})

	// spec: BROWSE-003.9
	it('marks the folder done and opens the next at its first photo from the loupe\'s end card', async () => {
		const { wrapper, marked } = openApp()
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse({ paths: ['/Photos/Alps'], subfolders: false })
		await flushPromises()
		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'cull')
		await flushPromises()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		const loupe = () => wrapper.findComponent(PhotoLoupe)
		expect(loupe().props('folderEnd')?.offer).toMatchObject({ state: 'open', doneLine: null })

		loupe().vm.$emit('markDoneNext')
		await flushPromises()

		expect(marked).toEqual(['1 12'])
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Trip')
		expect(loupe().props('pictures').flatMap(memberIds)).toEqual([7])
		expect(loupe().props('index')).toBe(0)
	})

	// spec: BROWSE-003.10, BROWSE-003.11, BROWSE-003.14
	it('marks done from the grid\'s end row, staying, and Alt+Shift+Down then opens the next folder', async () => {
		const { wrapper, listed, marked } = openApp()
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse({ paths: ['/Photos/Alps'], subfolders: false })
		await flushPromises()
		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'cull')
		await flushPromises()

		wrapper.findComponent(GridEndRow).vm.$emit('markDone')
		await flushPromises()
		expect(marked).toEqual(['1 12'])
		expect(wrapper.findComponent(GridEndRow).props('offer')).toMatchObject({ state: 'done' })
		expect(listed).toEqual(['/Photos/Alps'])

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, shiftKey: true }))
		await flushPromises()
		expect(marked).toHaveLength(1)
		expect(listed).toEqual(['/Photos/Alps', '/Photos/Trip'])
	})

	// spec: FOLDERS-008.35
	it('offers no Mark done at the end of Browse and Alt+Shift+Down marks nothing', async () => {
		const { wrapper, listed, marked } = openApp()
		await flushPromises()
		wrapper.findComponent(FoldersHome).props('home').browse({ paths: ['/Photos/Alps'], subfolders: false })
		await flushPromises()

		expect(wrapper.findComponent(GridEndRow).props('offer')).toBeNull()
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, shiftKey: true }))
		await flushPromises()

		expect(marked).toEqual([])
		expect(listed).toEqual(['/Photos/Alps'])
	})

	// spec: KEYS-001.14
	it('opens Browse with the search field focused by / on Folders', async () => {
		const { wrapper, listed } = openApp({ GridToolbar: SEARCH_TOOLBAR })
		await flushPromises()
		expect(wrapper.findComponent(FoldersHome).isVisible()).toBe(true)

		document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }))
		await flushPromises()

		expect(listed).toEqual(['/Photos/Alps'])
		expect(wrapper.findComponent(BrowseTree).props('selected')).toBe('/Photos/Alps')
		expect(wrapper.findComponent(SearchField).props('fieldOpen')).toBe(true)
		expect(wrapper.findComponent(SearchField).emitted('focused')).toEqual([[]])
	})
})

/** Presses Alt with the key on the window, as the app listens. */
function altKey(key: string) {
	document.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true }))
}

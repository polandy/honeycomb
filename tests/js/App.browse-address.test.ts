// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderDoneApi } from '../../src/folders/folder-done.ts'
import type { LibraryApi } from '../../src/folders/folders.ts'
import type { ViewStatePatch } from '../../src/logic/view-state.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import BrowseTree from '../../src/components/BrowseTree.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { locationHash } from '../../src/logic/cull-location.ts'
import { ENTRIES, mountApp, NO_LIBRARY, shownNames } from './app-cull.ts'
import { row } from './logic/folder-fixtures.ts'

const FOLDERS = [row({ fileId: 1, path: '/Photos/Alps', photos: 12 }), row({ fileId: 2, path: '/Photos/Trip', photos: 3 })]

/** The app with the root /Photos holding Alps and Trip, an address that is `hash` and a stored view state. */
function openApp(hash = '', browsePosition: unknown = null, listLibraryFolders: LibraryApi['listLibraryFolders'] = async () => ({ folders: FOLDERS, nextCursor: null, withoutPhotos: 0, scanning: null })) {
	const listed: string[] = []
	const replaced: string[] = []
	const pushed: string[] = []
	let address = hash
	let changed = () => {}
	const saved: ViewStatePatch[] = []
	const library: LibraryApi & FolderDoneApi = {
		...NO_LIBRARY,
		listLibraryFolders,
		scanLibrary: async () => ({ done: 2, total: 2 }),
	}
	const mounted = mountApp({
		library,
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		listEntries: async (path: string) => {
			listed.push(path)
			return { entries: ENTRIES, truncated: false, folders: [] }
		},
		onHashChange: (run: () => void) => {
			changed = run
			return () => undefined
		},
		location: {
			read: () => address,
			write: (next: string) => replaced.push(address = next),
			push: (next: string) => pushed.push(address = next),
			entry: () => 0,
			back: () => undefined,
		},
		viewState: {
			loadViewState: async () => ({ info_panel_open: null, gesture_guide_seen: true, series_hint_seen: true, reject_hint_seen: true, xmp_setup_seen: true, browse_position: browsePosition }),
			saveViewState: async (patch: ViewStatePatch) => void saved.push(patch),
		},
	})
	return { ...mounted, listed, replaced, pushed, saved, back: (to: string) => {
		address = to
		changed()
	} }
}

type App = ReturnType<typeof openApp>['wrapper']

const pageView = (wrapper: App) => wrapper.findComponent(GridToolbar).props('view').pageView

describe('App: the Browse address and position', () => {
	// spec: BROWSE-006.7
	it('opens the folder and the loupe a Browse address names on load', async () => {
		const { wrapper, listed } = openApp('#/browse/Photos/Trip?v=1&photo=4')
		await flushPromises()

		expect(listed).toEqual(['/Photos/Trip'])
		expect(pageView(wrapper)).toBe('browse')
		expect(wrapper.findComponent(PhotoLoupe).props('index')).toBe(shownNames(wrapper).indexOf('IMG_9'))
	})

	// spec: BROWSE-006.7
	it('opens the folder an address names once the server has summarised a new library', async () => {
		let reads = 0
		const { listed } = openApp('#/browse/Photos/Trip?v=1', null, async () => (reads++ === 0
			? { folders: [], nextCursor: null, withoutPhotos: 0, scanning: { done: 0, total: 2 } }
			: { folders: FOLDERS, nextCursor: null, withoutPhotos: 0, scanning: null }))
		await flushPromises()

		expect(listed).toEqual(['/Photos/Trip'])
	})

	// spec: BROWSE-006.10
	it('opens the tree\'s first folder for an address whose folder is gone', async () => {
		const { wrapper, listed, pushed, replaced } = openApp('#/browse/Photos/gone?v=1')
		await flushPromises()

		expect(listed).toEqual(['/Photos/Alps'])
		expect(wrapper.findComponent(UndoToast).text()).toContain('This folder is no longer there')
		expect(pushed).toEqual([])
		expect(replaced.at(-1)).toBe('#/browse/Photos/Alps?v=1')
	})

	// spec: BROWSE-006.12
	it('keeps the cull address of a folder outside the library roots, its loupe open again', async () => {
		const hash = locationHash({ paths: ['/Elsewhere'], subfolders: false }, 4)
		const { wrapper, listed, replaced, pushed } = openApp(hash)
		await flushPromises()

		expect(listed).toEqual(['/Elsewhere'])
		expect(wrapper.findComponent(PhotoLoupe).props('index')).toBe(shownNames(wrapper).indexOf('IMG_9'))
		expect(replaced.at(-1)).toBe(hash)
		expect(pushed).toEqual([])
	})

	// spec: BROWSE-006.3
	it('adds a history entry when the tree opens another folder', async () => {
		const { wrapper, replaced, pushed } = openApp('#/browse/Photos/Alps?v=1')
		await flushPromises()

		wrapper.findComponent(BrowseTree).vm.$emit('select', '/Photos/Trip')
		await flushPromises()

		expect(replaced.at(-1)).toBe('#/browse/Photos/Alps?v=1')
		expect(pushed).toEqual(['#/browse/Photos/Trip?v=1'])
	})

	// spec: BROWSE-004.1
	it('reopens the Browse position by the navigation\'s Browse, its photo focused', async () => {
		const { wrapper, listed, grid } = openApp('', { path: '/Photos/Trip', subfolders: false, fileId: 4 })
		await flushPromises()

		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'browse')
		await flushPromises()

		expect(listed).toEqual(['/Photos/Trip'])
		expect(pageView(wrapper)).toBe('browse')
		expect(grid.revealed).toEqual([shownNames(wrapper).indexOf('IMG_9')])
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
	})

	// spec: BROWSE-004.1, BROWSE-004.2
	it('writes the Browse position when a folder opens in Browse, and none for a cull', async () => {
		const { wrapper, saved } = openApp('', { path: '/Photos/Trip', subfolders: false, fileId: 4 })
		await flushPromises()

		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'browse')
		await flushPromises()
		expect(saved.filter((patch) => 'browse_position' in patch)).toEqual([{ browse_position: { path: '/Photos/Trip', subfolders: false, fileId: null } }])

		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'cull')
		wrapper.findComponent(BrowseTree).vm.$emit('select', '/Photos/Alps')
		await flushPromises()
		expect(saved.filter((patch) => 'browse_position' in patch)).toHaveLength(1)
	})

	// spec: BROWSE-006.4
	it('closes the open loupe when Back returns to another folder', async () => {
		const { wrapper, listed, back } = openApp('#/browse/Photos/Trip?v=1&photo=4')
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(true)

		back('#/browse/Photos/Alps?v=1')
		await flushPromises()

		expect(listed).toEqual(['/Photos/Trip', '/Photos/Alps'])
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
	})
})

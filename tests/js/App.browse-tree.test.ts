// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderDoneApi } from '../../src/folders/folder-done.ts'
import type { LibraryApi } from '../../src/folders/folders.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import BrowseTree from '../../src/components/BrowseTree.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import { statusRegion } from '../../src/shared/status-region.ts'
import { ENTRIES, mountApp, NO_LIBRARY } from './app-cull.ts'
import { row } from './logic/folder-fixtures.ts'

const TRIP = { paths: ['/Photos/Trip'], subfolders: false }

/** The app with the root /Photos holding Alps and Trip, and the folder sets it lists. */
function openApp() {
	const listed: string[] = []
	const reads: string[] = []
	const library: LibraryApi & FolderDoneApi = {
		...NO_LIBRARY,
		listLibraryFolders: async (root) => {
			reads.push(root)
			return { folders: [row({ fileId: 1, path: '/Photos/Alps', photos: 12 }), row({ fileId: 2, path: '/Photos/Trip', photos: 3 })], nextCursor: null, withoutPhotos: 0, scanning: null }
		},
	}
	const mounted = mountApp({
		library,
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		listEntries: async (path: string, subfolders: boolean) => {
			listed.push(`${path}${subfolders ? ' +' : ''}`)
			return { entries: ENTRIES, truncated: false, folders: [] }
		},
	})
	return { ...mounted, listed, reads }
}

type App = ReturnType<typeof openApp>['wrapper']

const toolbar = (wrapper: App) => wrapper.findComponent(GridToolbar)

describe('App: Browse and the folder tree', () => {
	// spec: APP-001.38, BROWSE-004.5
	it('opens the tree\'s first folder in the Browse view by the navigation\'s Browse', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()

		wrapper.findComponent(AppNavigation).vm.$emit('openBrowse')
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
		toolbar(wrapper).vm.$emit('update:pageView', 'cull')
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
})

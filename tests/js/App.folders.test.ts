// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderDoneApi } from '../../src/folders/folder-done.ts'
import type { LibraryApi } from '../../src/folders/folders.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FolderPicker from '../../src/components/FolderPicker.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import MoveDialogs from '../../src/components/MoveDialogs.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import { ENTRIES, mountApp, openCull, shownNames } from './app-cull.ts'
import { row } from './logic/folder-fixtures.ts'

const TRIP = { paths: ['/Photos/Trip'], subfolders: false }
const NEW = { paths: ['/Photos/New'], subfolders: false }
const position = { folderSet: TRIP, fileId: 4, decided: 1, total: 3, updatedAt: 2 }

/** The app with the root /Photos, a stored position in /Photos/Trip, and a library that records its reads. */
function openApp() {
	const listed: string[] = []
	const reads: string[] = []
	const library: LibraryApi & FolderDoneApi = {
		listLibraryFolders: async (root) => {
			reads.push(root)
			return { folders: [row({ path: '/Photos/Trip' })], nextCursor: null, withoutPhotos: 0, scanning: null }
		},
		checkLibraryRoot: async () => undefined,
		scanLibrary: async () => ({ done: 0, total: 0 }),
		markFolderDone: async () => ({ by: '', at: 0, photos: 0 }),
		reopenFolder: async () => undefined,
		markFoldersDone: async () => ({ done: [], skipped: [] }),
		reopenFolders: async () => undefined,
	}
	const mounted = mountApp({
		library,
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		positions: { loadPositions: async () => [position], savePosition: async () => undefined },
		listEntries: async (path: string, subfolders: boolean) => {
			listed.push(`${path}${subfolders ? ' +' : ''}`)
			return { entries: ENTRIES, truncated: false, folders: [] }
		},
	})
	return { ...mounted, listed, reads }
}

type App = ReturnType<typeof openApp>['wrapper']

/** Whether the list shows; the app is not attached, so its `v-show` style says it. */
function listShown(wrapper: App): boolean {
	return !(wrapper.findComponent(FoldersHome).attributes('style') ?? '').includes('display: none')
}

async function cull(wrapper: App, set: typeof TRIP) {
	wrapper.findComponent(FoldersHome).props('home').cull(set)
	await flushPromises()
}

describe('App: Folders', () => {
	// spec: FOLDERS-007.1
	it('reads the list of the roots once the settings are read', async () => {
		const { wrapper, reads } = openApp()
		await flushPromises()

		expect(reads).toEqual(['/Photos'])
		expect(wrapper.findComponent(FoldersHome).props('home').rows.value).toHaveLength(1)
	})

	// spec: FOLDERS-007.13
	it('opens a folder with a stored position in the loupe at it, as Recent does', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()

		await cull(wrapper, TRIP)

		expect(listed).toEqual(['/Photos/Trip'])
		expect(listShown(wrapper)).toBe(false)
		expect(wrapper.findComponent(PhotoLoupe).props('index')).toBe(shownNames(wrapper).indexOf('IMG_9'))
	})

	// spec: FOLDERS-007.13
	it('opens a folder without a stored position at the start of its grid', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()

		await cull(wrapper, NEW)

		expect(listed).toEqual(['/Photos/New'])
		expect(wrapper.findComponent(PhotoGrid).props('folderSet')).toEqual(NEW)
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
	})

	// spec: FOLDERS-007.26
	it('continues the last folder set in the loupe at its first undecided photo, with Back to folders', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()

		wrapper.findComponent(FoldersHome).props('home').continueLast()
		await flushPromises()

		expect(listed).toEqual(['/Photos/Trip'])
		expect(listShown(wrapper)).toBe(false)
		expect(wrapper.findComponent(GridToolbar).props('folders')).toMatchObject({ set: TRIP, back: true })
		expect(wrapper.findComponent(PhotoLoupe).props('index')).toBe(0)
	})

	// spec: MOVE-005.12
	it('moves a folder with a stored position through its grid from the start, with Back to folders and the move dialog on every picture', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()

		wrapper.findComponent(FoldersHome).props('home').moveFolder(TRIP)
		await flushPromises()

		expect(listed).toEqual(['/Photos/Trip'])
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
		expect(wrapper.findComponent(GridToolbar).props('folders')).toMatchObject({ set: TRIP, back: true })
		expect(shownNames(wrapper)).toHaveLength(3)
		expect(wrapper.findComponent(MoveDialogs).props('flow').pictures.value?.map((each) => each.baseName)).toEqual(shownNames(wrapper))
	})

	// spec: FOLDERS-007.14
	it('offers Back to folders on a cull from the list and shows the list again with its rows read again', async () => {
		const { wrapper, reads } = openApp()
		await flushPromises()
		await cull(wrapper, NEW)
		expect(wrapper.findComponent(GridToolbar).props('folders')).toMatchObject({ set: NEW, back: true })

		wrapper.findComponent(GridToolbar).vm.$emit('back')
		await flushPromises()

		expect(listShown(wrapper)).toBe(true)
		expect(wrapper.findComponent(PhotoGrid).exists()).toBe(false)
		expect(reads).toEqual(['/Photos', '/Photos'])
	})

	// spec: FOLDERS-007.15
	it('keeps Change folders on a cull from the folder picker', async () => {
		const { wrapper } = openApp()
		await flushPromises()
		await cull(wrapper, NEW)

		await openCull(wrapper, TRIP)

		expect(wrapper.findComponent(GridToolbar).props('folders')).toMatchObject({ set: TRIP, back: false })
	})

	// spec: FOLDERS-007.15
	it('shows the list from the grid by the toolbar\'s Home on a cull from the folder picker', async () => {
		const { wrapper } = openApp()
		await flushPromises()
		await cull(wrapper, NEW)
		await openCull(wrapper, TRIP)
		expect(listShown(wrapper)).toBe(false)

		wrapper.findComponent(GridToolbar).vm.$emit('home')
		await flushPromises()

		expect(listShown(wrapper)).toBe(true)
		expect(wrapper.findComponent(FolderPicker).exists()).toBe(false)
	})

	// spec: FOLDERS-007.16
	it('shows the list from the grid by the navigation\'s Folders', async () => {
		const { wrapper } = openApp()
		await flushPromises()
		await openCull(wrapper, NEW)
		expect(listShown(wrapper)).toBe(false)

		wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
		await flushPromises()

		expect(listShown(wrapper)).toBe(true)
		expect(wrapper.findComponent(PhotoGrid).exists()).toBe(false)
	})

	// spec: FOLDERS-007.5
	it('saves the roots the setup chose', async () => {
		const { wrapper, savedLists } = mountApp()
		await flushPromises()

		wrapper.findComponent(FoldersHome).props('home').saveRoots(['/Photos', '/Phone'])
		await flushPromises()

		expect(savedLists.at(-1)).toEqual(['libraryRoots', ['/Photos', '/Phone']])
	})
})

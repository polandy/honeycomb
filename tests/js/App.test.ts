// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FolderPicker from '../../src/components/FolderPicker.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { logger } from '../../src/shared/logger.ts'
import { ENTRIES, fakeStorage, gridStub, mountApp, openCull, SET, shownNames, stored, toolbarProps } from './app-cull.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue, untranslatedText } from './l10n/marked-catalogue.ts'
import { listingEntry } from './logic/listing-entries.ts'

const MARK = TRANSLATED_MARK

enableAutoUnmount(afterEach)

describe('App', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		vi.restoreAllMocks()
	})

	// spec: APP-001.3, FOLDERS-007.2
	it('starts on the library setup without a library root, with the folder picker closed', async () => {
		const { wrapper } = mountApp()
		await flushPromises()

		expect(wrapper.findComponent(FoldersHome).props('home').roots.value).toEqual([])
		expect(wrapper.findComponent(FolderPicker).exists()).toBe(false)
		expect(wrapper.findComponent(PhotoGrid).exists()).toBe(false)
	})

	// spec: FOLDERS-007.1
	it('starts on Folders with the library roots', async () => {
		const { wrapper } = mountApp({ loadSettings: async () => ({ libraryRoots: ['/Photos'] }) })
		await flushPromises()

		expect(wrapper.findComponent(FoldersHome).props('home').roots.value).toEqual(['/Photos'])
		expect(wrapper.findComponent(FoldersHome).attributes('style') ?? '').not.toContain('display: none')
		expect(wrapper.findComponent(FolderPicker).exists()).toBe(false)
	})

	// spec: FOLDERS-007.16
	it('opens the folder picker from the navigation', async () => {
		const { wrapper } = mountApp()
		await flushPromises()

		wrapper.findComponent(AppNavigation).vm.$emit('chooseFolders')
		await flushPromises()

		expect(wrapper.findComponent(FolderPicker).props('current')).toBeNull()
	})

	// spec: IMAGES-001.10
	it('shows the grid of the chosen folders in order and warms their previews in that order', async () => {
		const { wrapper, warmed } = mountApp()

		await openCull(wrapper)

		expect(wrapper.findComponent(FolderPicker).exists()).toBe(false)
		expect(wrapper.text()).not.toContain(`${MARK}No folder chosen`)
		const grid = wrapper.findComponent(PhotoGrid)
		expect(shownNames(wrapper)).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
		expect(grid.props('folderSet')).toEqual(SET)
		expect(warmed).toEqual([[1, 4, 2]])
		expect(toolbarProps(wrapper)).toMatchObject({ folderSet: SET, folders: 2, sortOrder: 'capture-time', flags: new Set(['picked', 'unflagged']) })
	})

	// spec: IMAGES-001.11
	it('logs a failed warm-up and keeps the grid', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { wrapper } = mountApp({ warmPreviews: () => Promise.reject(new Error('down')) })

		await openCull(wrapper)

		expect(error).toHaveBeenCalledOnce()
		expect(wrapper.findComponent(PhotoGrid).exists()).toBe(true)
	})

	// spec: LISTING-003.11
	it('reopens the folder picker on the open cull from the toolbar and closes it on cancel', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)

		wrapper.findComponent(GridToolbar).vm.$emit('changeFolders')
		await flushPromises()
		expect(wrapper.findComponent(FolderPicker).props('current')).toEqual(SET)

		wrapper.findComponent(FolderPicker).vm.$emit('cancel')
		await flushPromises()
		expect(wrapper.findComponent(FolderPicker).exists()).toBe(false)
	})

	// spec: GRID-001.9
	it('groups by folder only while the cull spans more than one folder', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)

		wrapper.findComponent(GridToolbar).vm.$emit('update:groupByFolder', true)
		await flushPromises()
		expect(wrapper.findComponent(PhotoGrid).props('groupByFolder')).toBe(true)

		wrapper.findComponent(GridToolbar).vm.$emit('changeFolders')
		await flushPromises()
		await openCull(wrapper, { paths: ['/Trip/A'], subfolders: false }, ENTRIES.slice(1))
		expect(wrapper.findComponent(PhotoGrid).props('groupByFolder')).toBe(false)
	})

	// spec: GRID-001.8
	it('reads the thumbnail size from the browser and saves every change', async () => {
		const stored = { 'honeycomb.tileSize': '200' }
		const { wrapper } = mountApp({ storage: fakeStorage(stored) })
		await openCull(wrapper)
		expect(wrapper.findComponent(PhotoGrid).props('tileSize')).toBe(200)

		wrapper.findComponent(PhotoGrid).vm.$emit('update:tileSize', 250.5)
		await flushPromises()

		expect(toolbarProps(wrapper).tileSize).toBe(250.5)
		expect(stored['honeycomb.tileSize']).toBe('250.5')
		wrapper.findComponent(GridToolbar).vm.$emit('update:tileSize', 120)
		await flushPromises()
		expect(stored['honeycomb.tileSize']).toBe('120')
	})

	// spec: GRID-001.8
	it('uses the default thumbnail size when the browser keeps no site data', async () => {
		const { wrapper } = mountApp({ storage: fakeStorage({}, true) })
		await openCull(wrapper)

		wrapper.findComponent(PhotoGrid).vm.$emit('update:tileSize', 250)
		await flushPromises()

		expect(wrapper.findComponent(PhotoGrid).props('tileSize')).toBe(250)
	})

	// spec: APP-001.4
	it('renders no text that bypasses the catalogue', async () => {
		const { wrapper } = mountApp()
		expect(untranslatedText(wrapper.element as Element)).toEqual([])

		await openCull(wrapper, SET, [])
		expect(untranslatedText(wrapper.element as Element)).toEqual([])
	})

	// spec: LISTING-002.11
	it('warns above the grid about a base name several files of a folder share', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper, SET, [...ENTRIES, listingEntry(5, '/Trip/B/IMG_2.jpg')])

		expect(wrapper.text()).toContain('2 files share the name IMG_2; shown as singles')
	})
})

describe('App: the image URL', () => {
	it('hands the folder source\'s image URLs, built on its image URL seam, to the grid and the loupe through the cull context', async () => {
		const imageUrl = (fileId: number | string, size: number, mtime: number) => `/fake/${fileId}/${size}/${mtime}`
		const { wrapper } = mountApp({ imageUrl }, [], { PhotoGrid: gridStub().component })
		await openCull(wrapper)

		const gridUrl = wrapper.findComponent(PhotoGrid).props('imageUrl')
		expect(gridUrl?.(7, 512, 3)).toBe('/fake/7/512/3')
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('imageUrl')).toBe(gridUrl)
	})
})

describe('App: Write picks/rejects to XMP with the flags kept out of the sidecars', () => {
	// spec: XMP-003.39, XMP-003.41, GRID-001.21
	it('counts the sidecars to write, writes them on the menu entry, says so and falls to none', async () => {
		const { wrapper, sidecarSaves } = mountApp({ loadSettings: async () => ({ writeFlagsToXmp: false }) }, [stored(1, 'picked'), stored(4, 'rejected')])
		await openCull(wrapper)
		const before = toolbarProps(wrapper).xmpToWrite
		expect(before).toBeGreaterThan(0)

		wrapper.findComponent(GridToolbar).vm.$emit('writeXmp')
		await flushPromises()

		expect(sidecarSaves.flat()).toHaveLength(before)
		expect(wrapper.findComponent(UndoToast).props('toast')!.message).toBe(`${before} XMP files written`)
		expect(toolbarProps(wrapper).xmpToWrite).toBe(0)
	})
})

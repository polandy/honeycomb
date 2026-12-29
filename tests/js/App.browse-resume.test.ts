// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ResumePosition } from '../../src/logic/resume-position.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import { decidedFlags, ENTRIES, mountApp, NO_LIBRARY, shownNames } from './app-cull.ts'
import { row } from './logic/folder-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

const ALPS = { paths: ['/Photos/Alps'], subfolders: false }
const SERIES = [1, 2, 3, 4].map((id) => listingEntry(id, `/Photos/Alps/IMG_${id}.JPG`, { captureTime: 100 + id }))

/** Browse on /Photos/Alps, which lists `entries` as /Photos/Trip does, and the positions saved. */
async function browseAlps(entries = ENTRIES) {
	const saved: ResumePosition[] = []
	const mounted = mountApp({
		library: { ...NO_LIBRARY, listLibraryFolders: async () => ({ folders: [row({ fileId: 1, path: '/Photos/Alps', photos: 3 }), row({ fileId: 2, path: '/Photos/Trip', photos: 3 })], nextCursor: null, withoutPhotos: 0, scanning: null }) },
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		listEntries: async () => ({ entries, truncated: false, folders: [] }),
		positions: {
			loadPositions: async () => [],
			savePosition: async (position: ResumePosition) => {
				saved.push(position)
			},
		},
	})
	await flushPromises()
	mounted.wrapper.findComponent(FoldersHome).props('home').browse(ALPS)
	await flushPromises()
	return { ...mounted, saved }
}

type App = Awaited<ReturnType<typeof browseAlps>>['wrapper']

const recent = (wrapper: App) => wrapper.findComponent(AppNavigation).props('items')!.map(({ position }: { position: ResumePosition }) => position.folderSet)

async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

async function showCull(wrapper: App) {
	wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'cull')
	await flushPromises()
}

enableAutoUnmount(afterEach)

describe('App: Browse and the resume position', () => {
	// spec: DECISIONS-002.21, DECISIONS-002.22
	it('lists a browsed folder under Recent only after the switch to Cull and a decision', async () => {
		const { wrapper, grid, saved } = await browseAlps()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		wrapper.findComponent(PhotoLoupe).vm.$emit('update:index', 1)
		await flushPromises()
		wrapper.findComponent(PhotoLoupe).vm.$emit('close')
		await flushPromises()
		expect(saved).toEqual([])
		expect(recent(wrapper)).toEqual([])

		await showCull(wrapper)
		grid.focused = shownNames(wrapper).indexOf('IMG_9')
		await press('p')

		expect(saved).toEqual([{ folderSet: ALPS, fileId: 4, decided: 1, total: 3 }])
		expect(recent(wrapper)).toEqual([ALPS])
	})

	// spec: DECISIONS-002.22
	it('stores the position with a first rating after the switch to Cull, which decides nothing', async () => {
		const { wrapper, grid, saved } = await browseAlps()
		await showCull(wrapper)
		grid.focused = shownNames(wrapper).indexOf('IMG_9')

		await press('3')

		expect(saved).toEqual([{ folderSet: ALPS, fileId: 4, decided: 0, total: 3 }])
	})

	// spec: DECISIONS-002.21
	it('stores no position for the folder a step in the loupe opens', async () => {
		const { wrapper, saved } = await browseAlps()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()

		await press('ArrowDown', { altKey: true })

		expect(wrapper.findComponent(PhotoGrid).props('folderSet')).toEqual({ paths: ['/Photos/Trip'], subfolders: false })
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(true)
		expect(saved).toEqual([])
	})
})

describe('App: Shift+P in Browse', () => {
	// spec: BROWSE-002.10
	it('picks the focused photo of a series and rejects the others, as in Cull', async () => {
		const { wrapper, grid } = await browseAlps(SERIES)
		grid.focused = 1

		await press('P', { shiftKey: true })

		expect(decidedFlags(wrapper, SERIES)).toEqual(['1 rejected', '2 picked', '3 rejected', '4 rejected'])
		expect(grid.steps).toEqual([])
	})
})

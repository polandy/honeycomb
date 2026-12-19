// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LibraryPage } from '../../src/api/index.ts'
import type { FolderDoneApi } from '../../src/folders/folder-done.ts'
import type { LibraryApi } from '../../src/folders/folders.ts'
import type { ResumePosition } from '../../src/logic/resume-position.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FolderPicker from '../../src/components/FolderPicker.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import { ENTRIES, mountApp, openCull, SET } from './app-cull.ts'
import { doneRow, row } from './logic/folder-fixtures.ts'

/** /Trip/A is done with its 2 photos, /Trip/B holds 1 undecided: the server tallies 2 of 3 decided. */
const ROWS = [
	doneRow({ fileId: 11, root: '/Trip', path: '/Trip/A', photos: 2, picked: 0, rejected: 0, unflagged: 2, undecided: 0 }, 2),
	row({ fileId: 12, root: '/Trip', path: '/Trip/B', photos: 1, picked: 0, rejected: 0, undecided: 1 }),
]
/** The rows of a server that counts /Trip/A's 2 unflagged photos as decided though it is not done: a tally the toolbar does not share. */
const ASTRAY = [
	row({ fileId: 11, root: '/Trip', path: '/Trip/A', photos: 2, picked: 0, rejected: 0, unflagged: 2, undecided: 0 }),
	row({ fileId: 12, root: '/Trip', path: '/Trip/B', photos: 1, picked: 0, rejected: 0, undecided: 1 }),
]
/** A position the client saved before the folder rows were read: 0 of 3 decided. */
const STALE = { folderSet: SET, fileId: 4, decided: 0, total: 3, updatedAt: 2 }

/** The app with the library root /Trip, whose rows answer once `release` runs, and a server that stores positions. */
function openApp(rows = ROWS) {
	const saved: ResumePosition[] = []
	const reads = { positions: 0, rows: 0 }
	const waiting: (() => void)[] = []
	const release = () => waiting.splice(0).forEach((run) => run())
	const library: LibraryApi & FolderDoneApi = {
		listLibraryFolders: () => {
			reads.rows++
			return new Promise<LibraryPage>((resolve) => waiting.push(() => resolve({ folders: rows, nextCursor: null, withoutPhotos: 0, scanning: null })))
		},
		checkLibraryRoot: async () => undefined,
		scanLibrary: async () => ({ done: 0, total: 0 }),
		markFolderDone: async () => ({ by: 'andy', at: 1, photos: 1 }),
		reopenFolder: async () => undefined,
		markFoldersDone: async () => ({ done: [], skipped: [] }),
		reopenFolders: async () => undefined,
	}
	const mounted = mountApp({
		library,
		loadSettings: async () => ({ libraryRoots: ['/Trip'] }),
		positions: {
			loadPositions: async () => {
				reads.positions++
				return [STALE]
			},
			savePosition: async (position: ResumePosition) => {
				saved.push(position)
			},
		},
		listEntries: async () => ({ entries: ENTRIES, truncated: false, folders: [] }),
	})
	return { ...mounted, saved, reads, release }
}

/** Presses a key on the page. */
async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

type Item = { decided: number, total: number }
const counts = (items: readonly Item[] = []) => items.map(({ decided, total }) => `${decided} of ${total}`)

enableAutoUnmount(afterEach)

describe('App: one decided count per folder set', () => {
	// spec: DECISIONS-002.24
	it('shows a folder set that is not open with the count its toolbar saved in Recent, the picker and Continue, not the folder rows\' tally', async () => {
		const { wrapper, release } = openApp(ASTRAY)
		await flushPromises()
		release()
		await flushPromises()

		expect(counts(wrapper.findComponent(AppNavigation).props('items'))).toEqual(['0 of 3'])
		wrapper.findComponent(AppNavigation).vm.$emit('chooseFolders')
		await flushPromises()
		release()
		await flushPromises()
		expect(counts(wrapper.findComponent(FolderPicker).props('recent'))).toEqual(['0 of 3'])
		expect(wrapper.findComponent(FoldersHome).props('home').last.value).toMatchObject({ decided: 0, total: 3 })
	})

	// spec: DECISIONS-002.24
	it('keeps the toolbar, Recent and Continue on one count while photos are decided and undone, whatever the folder rows tally', async () => {
		const { wrapper, grid, saved, release } = openApp(ASTRAY)
		await flushPromises()
		release()
		await openCull(wrapper)
		release()
		await flushPromises()
		const shown = () => {
			const toolbar = wrapper.findComponent(GridToolbar).props('progress') as Item
			const home = wrapper.findComponent(FoldersHome).props('home').last.value as Item
			return [...counts([toolbar]), ...counts(wrapper.findComponent(AppNavigation).props('items')), ...counts([home])]
		}
		expect(shown()).toEqual(['0 of 3', '0 of 3', '0 of 3'])

		grid.focused = 0
		await press('p')
		grid.focused = 1
		await press('x')
		expect(shown()).toEqual(['2 of 3', '2 of 3', '2 of 3'])

		await press('z', { ctrlKey: true })
		expect(shown()).toEqual(['1 of 3', '1 of 3', '1 of 3'])
		await press('z', { ctrlKey: true })
		expect(shown()).toEqual(['0 of 3', '0 of 3', '0 of 3'])
		expect(saved.at(-1)).toMatchObject({ decided: 0, total: 3 })
	})

	// spec: DECISIONS-002.8, DECISIONS-002.24
	it('opens a folder set before its rows are read without saving a lower count, and the toolbar and Recent then agree', async () => {
		const { wrapper, saved, release } = openApp()
		await flushPromises()
		wrapper.findComponent(AppNavigation).vm.$emit('openRecent', STALE)
		await flushPromises()
		expect(saved).toEqual([])

		release()
		await flushPromises()

		expect(saved.map(({ decided, total }) => `${decided} of ${total}`)).toEqual(['2 of 3'])
		expect(wrapper.findComponent(GridToolbar).props('progress')).toMatchObject({ decided: 2, total: 3 })
		expect(counts(wrapper.findComponent(AppNavigation).props('items'))).toEqual(['2 of 3'])
	})

	// spec: DECISIONS-002.25
	it('reads the positions and the folder rows again when the page shows again and when the picker opens', async () => {
		const { wrapper, reads, release } = openApp()
		await flushPromises()
		release()
		await flushPromises()
		const before = { ...reads }

		document.dispatchEvent(new Event('visibilitychange'))
		await flushPromises()
		release()
		await flushPromises()
		expect(reads).toEqual({ positions: before.positions + 1, rows: before.rows + 1 })

		wrapper.findComponent(AppNavigation).vm.$emit('chooseFolders')
		await flushPromises()
		release()
		await flushPromises()
		expect(reads).toEqual({ positions: before.positions + 2, rows: before.rows + 2 })
	})
})

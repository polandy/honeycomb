// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LibraryPage } from '../../src/api/index.ts'
import type { FolderDoneApi } from '../../src/folders/folder-done.ts'
import type { LibraryApi } from '../../src/folders/folders.ts'
import type { ResumePosition } from '../../src/logic/resume-position.ts'
import type { XmpCacheRow } from '../../src/logic/xmp-cache.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppLayout from '../../src/components/AppLayout.vue'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FolderPicker from '../../src/components/FolderPicker.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import { ENTRIES, mountApp, openCull, SET, sidecarApi } from './app-cull.ts'
import { doneRow, row } from './logic/folder-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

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

/** The app with the library root /Trip, whose rows answer once `release` runs and fail once `fail` runs, and a server that stores positions. */
function openApp(rows = ROWS, stubs: Record<string, unknown> = {}, listEntries = async () => ({ entries: ENTRIES, truncated: false, folders: [] }), sidecars = sidecarApi()) {
	const saved: ResumePosition[] = []
	const reads = { positions: 0, rows: 0 }
	const waiting: (() => void)[] = []
	const release = () => waiting.splice(0).forEach((run) => run())
	const failing: (() => void)[] = []
	const fail = () => failing.splice(0).forEach((run) => run())
	const library: LibraryApi & FolderDoneApi = {
		listLibraryFolders: () => {
			reads.rows++
			return new Promise<LibraryPage>((resolve, reject) => {
				waiting.push(() => resolve({ folders: rows, nextCursor: null, withoutPhotos: 0, scanning: null }))
				failing.push(() => reject(new Error('unreadable')))
			})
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
		listEntries,
		sidecars,
	}, [], stubs)
	return { ...mounted, saved, reads, release, fail }
}

/** Presses a key on the page. */
async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

type Item = { decided: number, total: number }
const counts = (items: readonly Item[] = []) => items.map(({ decided, total }) => `${decided} of ${total}`)

/** Renders the toolbar and the navigation, which the other tests stub. */
const RENDERED = { GridToolbar: false, AppNavigation: false }

/** The count the toolbar and *Recent* read as text. */
function said(wrapper: ReturnType<typeof mountApp>['wrapper']) {
	return {
		toolbar: wrapper.find('.cull-progress__count').text(),
		recent: wrapper.findComponent(AppNavigation).find('.recent-folder-sets').text(),
		settled: wrapper.findComponent(AppLayout).props('settled'),
	}
}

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

	// spec: DECISIONS-002.26, APP-001.27
	it('shows no decided count and is not settled until the folder rows answer, then both', async () => {
		const { wrapper, release } = openApp(ROWS, RENDERED)
		await flushPromises()
		wrapper.findComponent(AppNavigation).vm.$emit('openRecent', STALE)
		await flushPromises()

		const before = said(wrapper)
		expect(before.settled).toBe(false)
		expect(before.toolbar).not.toMatch(/\d+ of/)
		expect(before.recent).not.toMatch(/\d+ of/)
		expect(wrapper.find('.cull-progress [data-count-placeholder]').exists()).toBe(true)

		release()
		await flushPromises()

		const after = said(wrapper)
		expect(after.settled).toBe(true)
		expect(after.toolbar).toBe('2 of 3 photos decided')
		expect(after.recent).toContain('2 of 3 photos decided')
		expect(wrapper.find('[data-count-placeholder]').exists()).toBe(false)
	})

	// spec: DECISIONS-002.26, APP-001.27, XMP-006.15
	it('settles on the rows of the version before while their sidecars are read again for the edit', async () => {
		const entries = [...ENTRIES, listingEntry(14, '/Trip/A/IMG_9.JPG.xmp', { etag: 'e' })]
		const picked: XmpCacheRow = { fileId: 14, kind: 'sidecar', etag: 'e', reader: 3, state: 'read', reason: null, rating: null, flag: 'picked', colourLabel: null, keepRaw: null, orientation: null, edit: null, tags: null }
		const lookupSidecars = vi.fn(() => new Promise<never>(() => undefined))
		const { wrapper, release } = openApp(ASTRAY, RENDERED, async () => ({ entries, truncated: false, folders: [] }), { ...sidecarApi(), lookupXmpCache: async () => [picked], lookupSidecars })
		await flushPromises()
		release()
		wrapper.findComponent(AppNavigation).vm.$emit('openRecent', STALE)
		await flushPromises()

		expect(lookupSidecars).toHaveBeenCalledOnce()
		expect(said(wrapper)).toMatchObject({ settled: true, toolbar: '1 of 3 photos decided' })
	})

	// spec: DECISIONS-002.26, APP-001.27
	it('settles with the count without its decided part when the folder rows cannot be read', async () => {
		const { wrapper, fail } = openApp(ROWS, RENDERED)
		await flushPromises()
		wrapper.findComponent(AppNavigation).vm.$emit('openRecent', STALE)
		await flushPromises()
		expect(said(wrapper).settled).toBe(false)

		fail()
		await flushPromises()

		const after = said(wrapper)
		expect(after.settled).toBe(true)
		expect(after.toolbar).toBe('3 photos')
		expect(after.recent).toContain('3 photos')
		expect(after.recent).not.toContain('decided')
		expect(wrapper.find('[data-count-placeholder]').exists()).toBe(false)
	})

	// spec: DECISIONS-002.26
	it.each([
		['held', 'settling'],
		['unreadable', 'unknown'],
	])('hands Continue, the picker, the loupe and its end card no decided number while the folder rows are %s', async (rows, count) => {
		const { wrapper, release, fail } = openApp()
		await flushPromises()
		wrapper.findComponent(AppNavigation).vm.$emit('openRecent', STALE)
		await flushPromises()
		if (rows === 'unreadable') {
			fail()
			await flushPromises()
		}
		if (!wrapper.findComponent(PhotoLoupe).exists()) {
			wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
			await flushPromises()
		}

		expect(wrapper.findComponent(PhotoLoupe).props('mode')?.progress).toBeNull()
		expect(wrapper.findComponent(PhotoLoupe).props('folderEnd')).toMatchObject({ count })
		expect(wrapper.findComponent(FoldersHome).props('home').last.value).toMatchObject({ count })
		wrapper.findComponent(AppNavigation).vm.$emit('chooseFolders')
		await flushPromises()
		expect(wrapper.findComponent(FolderPicker).props('recent')).toMatchObject([{ count }])
		if (rows === 'held') {
			release()
			await flushPromises()
			expect(wrapper.findComponent(PhotoLoupe).props('mode')?.progress).toMatchObject({ decided: 2, total: 3 })
		}
	})

	// spec: APP-001.27
	it('is not settled while the folder set is listed, though the folder rows answered', async () => {
		let answer = () => {}
		const { wrapper, release } = openApp(ROWS, {}, () => new Promise((resolve) => (answer = () => resolve({ entries: ENTRIES, truncated: false, folders: [] }))))
		await flushPromises()
		release()
		await flushPromises()
		expect(wrapper.findComponent(AppLayout).props('settled')).toBe(true)

		wrapper.findComponent(AppNavigation).vm.$emit('openRecent', STALE)
		await flushPromises()
		release()
		await flushPromises()
		expect(wrapper.findComponent(AppLayout).props('settled')).toBe(false)

		answer()
		await flushPromises()
		release()
		await flushPromises()
		expect(wrapper.findComponent(AppLayout).props('settled')).toBe(true)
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

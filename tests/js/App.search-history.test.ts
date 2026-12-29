// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListOptions } from '../../src/api/listing.ts'
import type { SearchPageRequest } from '../../src/api/search.ts'
import type { Listing } from '../../src/logic/cull.ts'
import type { SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import AppNavigation from '../../src/components/AppNavigation.vue'
import BrowseTree from '../../src/components/BrowseTree.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import SearchBackChip from '../../src/components/SearchBackChip.vue'
import SearchField from '../../src/components/SearchField.vue'
import SearchResults from '../../src/components/SearchResults.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { locationHash } from '../../src/logic/cull-location.ts'
import { positionFileId } from '../../src/logic/resume-position.ts'
import { ENTRIES, mountApp, NO_LIBRARY, sidecarApi } from './app-cull.ts'
import { fakeHistory } from './fake-history.ts'
import { row } from './logic/folder-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

const A = '#/browse/Photos/A?v=1'
const B = '#/browse/Photos/B?v=1'
const C = '#/browse/Photos/C?v=1'
const DOLO = '#/browse/search?v=1&q=dolo'
const XYZ = '#/browse/search?v=1&q=xyz'

const SET_A = { paths: ['/Photos/A'], subfolders: false }

const LISTING: Listing = { entries: ENTRIES, truncated: false, folders: [] }

/** A toolbar that shows its search field and the *← Results* chip. */
const TOOLBAR = defineComponent({
	setup(_props, { slots }) {
		return () => h('div', [slots.back?.(), slots.search?.()])
	},
})

enableAutoUnmount(afterEach)

/** The app loaded at `start` with the folders A, B and C, and a search that finds one photo of B. */
async function openApp(start = A, holding = false) {
	const history = fakeHistory(start)
	const requests: SearchPageRequest[] = []
	/** The listings that wait for the test's answer, once it holds them. */
	const held: { path: string, answer: () => void, fail: () => void }[] = []
	/** The sidecar saves and searches the server saw, in order. */
	const sent: string[] = []
	const { wrapper, grid } = mountApp({
		library: {
			...NO_LIBRARY,
			listLibraryFolders: async () => ({ folders: ['A', 'B', 'C'].map((name, index) => row({ fileId: index + 1, path: `/Photos/${name}`, photos: 3 })), nextCursor: null, withoutPhotos: 0, scanning: null }),
			scanLibrary: async () => ({ done: 3, total: 3 }),
		},
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		listEntries: (path: string, _subfolders: boolean, _excluded?: readonly string[], options?: ListOptions) => (holding
			? new Promise<Listing>((resolve, reject) => {
					options?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
					held.push({ path, answer: () => resolve(LISTING), fail: () => reject(new Error('offline')) })
				})
			: Promise.resolve(LISTING)),
		onHashChange: history.onHashChange,
		location: history.location,
		schedule: () => () => undefined,
		searchPage: async (request: SearchPageRequest) => {
			requests.push(request)
			sent.push('search')
			return { matches: [{ root: '/Photos', folder: '/Photos/B', name: 'IMG_901', permissions: 31, files: [listingEntry(901, '/Photos/B/IMG_901.jpg')] }], scanned: 9, folder: '/Photos/B', nextCursor: null, unreadable: [] }
		},
		sidecars: {
			...sidecarApi(),
			saveSidecars: (items: readonly SidecarSaveItem[]) => {
				sent.push('sidecar')
				return sidecarApi().saveSidecars(items)
			},
		},
		viewState: {
			loadViewState: async () => ({ info_panel_open: null, gesture_guide_seen: true, series_hint_seen: true, reject_hint_seen: true, xmp_setup_seen: true, browse_position: null }),
			saveViewState: async () => undefined,
		},
	}, [], { GridToolbar: TOOLBAR })
	await flushPromises()
	/** Types the text and presses Enter. */
	const search = async (text: string) => {
		wrapper.findComponent(SearchField).vm.$emit('update:text', text)
		wrapper.findComponent(SearchField).vm.$emit('submit')
		await flushPromises()
	}
	/** Runs a step in the page or its history and waits for what it opens. */
	const after = async (step: () => void) => {
		step()
		await flushPromises()
	}
	return {
		wrapper,
		grid,
		history,
		requests,
		held,
		hold: () => (holding = true),
		sent,
		search,
		after,
		openResultFolder: (path: string) => after(() => wrapper.findComponent(SearchResults).vm.$emit('open', path)),
		select: (path: string) => after(() => wrapper.findComponent(BrowseTree).vm.$emit('select', path)),
		pageView: () => (wrapper.findComponent(TOOLBAR).vm.$attrs.view as { pageView: string }).pageView,
		folder: () => wrapper.findComponent(BrowseTree).props('selected'),
		results: () => (wrapper.findComponent(SearchResults).exists() ? wrapper.findComponent(SearchResults).props('query') : null),
		chip: () => (wrapper.findComponent(SearchBackChip).exists() ? wrapper.findComponent(SearchBackChip).props('query') : null),
	}
}

describe('App: the search in the browser history', () => {
	// spec: BROWSE-006.5
	it('adds one entry for a search and its refined queries, and Back shows the folder without it', async () => {
		const { history, search, after, folder, results } = await openApp()
		for (const text of ['do', 'dol', 'dolo']) {
			await search(text)
		}
		expect(history.entries).toEqual([A, DOLO])

		await after(history.back)

		expect([folder(), results(), history.shown()]).toEqual(['/Photos/A', null, A])
		expect(history.entries).toEqual([A, DOLO])
	})

	// spec: BROWSE-006.6
	it('goes back from a result folder to the same results without a new run, and forward to the folder again', async () => {
		const { history, requests, search, openResultFolder, after, folder, results, chip } = await openApp()
		await search('dolo')
		await openResultFolder('/Photos/B')
		expect(history.entries).toEqual([A, DOLO, B])
		expect([folder(), results(), chip()]).toEqual(['/Photos/B', null, 'dolo'])

		await after(history.back)
		expect([results(), chip(), history.shown()]).toEqual(['dolo', null, DOLO])
		expect(requests).toHaveLength(1)

		await after(history.forward)
		expect([folder(), results(), chip(), history.shown()]).toEqual(['/Photos/B', null, 'dolo', B])
		expect(history.entries).toEqual([A, DOLO, B])
	})

	// spec: BROWSE-006.6
	it('takes the ← Results chip as the same step as Back', async () => {
		const { wrapper, history, search, openResultFolder, after, results } = await openApp()
		await search('dolo')
		await openResultFolder('/Photos/B')

		await after(() => wrapper.findComponent(SearchBackChip).vm.$emit('back'))

		expect([results(), history.shown()]).toEqual(['dolo', DOLO])
		expect(history.entries).toEqual([A, DOLO, B])
	})

	// spec: BROWSE-006.6
	it('cancels a result folder still on its way on Back, and shows the folder from before the search', async () => {
		const { history, held, hold, search, openResultFolder, after, folder, results, chip } = await openApp()
		await search('dolo')
		hold()
		await openResultFolder('/Photos/B')

		await after(history.back)
		for (const { answer } of held) {
			await after(answer)
		}

		expect([folder(), results(), chip(), history.shown()]).toEqual(['/Photos/A', null, null, A])
		expect(history.entries).toEqual([A, DOLO])
	})

	// spec: BROWSE-006.6
	it('adds no entry for a result folder that cannot be listed', async () => {
		const { history, held, hold, search, openResultFolder, after, folder, chip } = await openApp()
		await search('dolo')
		hold()
		await openResultFolder('/Photos/B')

		await after(held[0]!.fail)

		expect([folder(), chip()]).toEqual(['/Photos/A', 'dolo'])
		expect(history.entries).toEqual([A, A])
	})

	// spec: BROWSE-006.5
	it('closes a second search, started from a result folder, on Back to that folder', async () => {
		const { history, search, openResultFolder, after, folder, results, chip } = await openApp()
		await search('dolo')
		await openResultFolder('/Photos/B')
		await search('xyz')
		expect(history.entries).toEqual([A, DOLO, B, XYZ])

		await after(history.back)

		expect([folder(), results(), chip(), history.shown()]).toEqual(['/Photos/B', null, null, B])
	})

	// spec: BROWSE-006.5, BROWSE-006.17
	it('closes a pasted search on Back to the folder before it', async () => {
		const { history, select, openResultFolder, after, folder, results, chip } = await openApp()
		await select('/Photos/C')
		await after(() => history.paste(DOLO))
		await openResultFolder('/Photos/B')
		expect(history.entries).toEqual([A, C, DOLO, B])

		await after(history.back)
		expect(results()).toBe('dolo')
		await after(history.back)

		expect([folder(), results(), chip(), history.shown()]).toEqual(['/Photos/C', null, null, C])
	})

	// spec: BROWSE-006.5
	it('closes the search on Back twice from a result folder and runs it again on Forward', async () => {
		const { history, requests, search, openResultFolder, after, folder, results, chip } = await openApp()
		await search('dolo')
		await openResultFolder('/Photos/B')

		await after(history.back)
		await after(history.back)
		expect([folder(), results(), chip(), history.shown()]).toEqual(['/Photos/A', null, null, A])
		await after(history.forward)

		expect([results(), history.shown()]).toEqual(['dolo', DOLO])
		expect(requests).toHaveLength(2)
		expect(history.entries).toEqual([A, DOLO, B])
	})

	it('replaces the entry when the search closes', async () => {
		const { wrapper, history, search, after } = await openApp()
		await search('dolo')

		await after(() => wrapper.findComponent(SearchField).vm.$emit('clear'))

		expect(history.entries).toEqual([A, A])

		await search('xyz')

		expect(history.entries).toEqual([A, XYZ])
		await after(history.back)
		expect(history.shown()).toBe(A)
	})

	it('keeps the folder a reloaded search closed to, before the next search', async () => {
		const { wrapper, history, search, after } = await openApp(DOLO)
		await after(() => wrapper.findComponent(SearchField).vm.$emit('clear'))

		await search('xyz')

		expect(history.entries).toEqual([A, XYZ])
	})

	it('keeps the entry of a closed search whose folder changed since, before the next search', async () => {
		const { wrapper, history, search, after } = await openApp()
		await search('dolo')
		await after(() => wrapper.findComponent(SearchField).vm.$emit('clear'))
		await after(() => wrapper.findComponent(BrowseTree).vm.$emit('update:includeSubfolders', true))
		expect(history.entries).toEqual([A, `${A}&sub=1`])

		await search('xyz')

		expect(history.entries).toEqual([A, `${A}&sub=1`, XYZ])
	})

	it('keeps the entry of a search closed over another folder than it started from, before the next search', async () => {
		const { wrapper, history, search, openResultFolder, after } = await openApp()
		await search('dolo')
		await openResultFolder('/Photos/B')
		await after(history.back)
		await after(() => wrapper.findComponent(SearchField).vm.$emit('clear'))

		await search('xyz')

		expect(history.entries).toEqual([A, B, XYZ])
	})

	// spec: BROWSE-006.5
	it('adds a search again after Back from the last one', async () => {
		const { history, search, after } = await openApp()
		await search('dolo')
		await after(history.back)

		await search('xyz')

		expect(history.entries).toEqual([A, XYZ])
	})

	it('adds a search after a folder opened since the last one closed', async () => {
		const { wrapper, history, search, select, after } = await openApp()
		await search('dolo')
		await after(() => wrapper.findComponent(SearchField).vm.$emit('clear'))
		await after(history.back)
		await select('/Photos/C')

		await search('xyz')

		expect(history.entries).toEqual([A, C, XYZ])
	})

	// spec: BROWSE-006.6
	it('shows the held results by the chip after a result folder failed and another one opened', async () => {
		const { wrapper, history, held, hold, search, openResultFolder, select, after, results } = await openApp()
		await search('dolo')
		hold()
		await openResultFolder('/Photos/B')
		await after(held[0]!.fail)
		await select('/Photos/C')
		await after(held.at(-1)!.answer)
		expect(history.entries).toEqual([A, A, C])

		await after(() => wrapper.findComponent(SearchBackChip).vm.$emit('back'))

		expect(results()).toBe('dolo')
		expect(history.entries).toEqual([A, A, C, DOLO])
	})

	// spec: BROWSE-006.6
	it('shows the held results on Back from Folders, without a new run', async () => {
		const { wrapper, history, requests, search, openResultFolder, after, results } = await openApp()
		await search('dolo')
		await openResultFolder('/Photos/B')
		await after(() => wrapper.findComponent(AppNavigation).vm.$emit('openFolders'))
		// *Folders* takes the place of the results in the page.
		expect(results()).toBeNull()

		await after(history.back)

		expect([results(), history.shown(), requests.length]).toEqual(['dolo', DOLO, 1])
	})

	// spec: BROWSE-006.18
	it('puts the results aside for a folder chosen in the tree, with an entry of its own', async () => {
		const { history, search, select, after, folder, results, chip } = await openApp()
		await search('dolo')

		await select('/Photos/C')
		expect([folder(), results(), chip()]).toEqual(['/Photos/C', null, 'dolo'])
		expect(history.entries).toEqual([A, DOLO, C])

		await after(history.back)
		expect(results()).toBe('dolo')
	})

	it('closes the loupe over the results on Back', async () => {
		const { wrapper, history, search, after, folder, results } = await openApp()
		await search('dolo')
		await after(() => wrapper.findComponent(PhotoGrid).vm.$emit('open', 0))
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(true)
		expect(history.shown()).toBe(DOLO)

		await after(history.back)

		expect([wrapper.findComponent(PhotoLoupe).exists(), folder(), results()]).toEqual([false, '/Photos/A', null])
	})

	// spec: BROWSE-006.6
	it('opens the loupe of the result folder again on Forward', async () => {
		const { wrapper, history, search, openResultFolder, after } = await openApp()
		await search('dolo')
		await openResultFolder('/Photos/B')
		await after(() => wrapper.findComponent(PhotoGrid).vm.$emit('open', 1))
		const photo = history.shown()
		expect(photo).toMatch(/&photo=\d+$/)

		await after(history.back)
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
		await after(history.forward)

		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(true)
		expect(history.shown()).toBe(photo)
	})
})

describe('App: a search opened from its address', () => {
	// spec: BROWSE-006.17
	it('opens the first folder and runs the search over the library on a reload', async () => {
		const { wrapper, history, requests, folder, results } = await openApp(DOLO)

		expect(requests).toEqual([{ q: 'dolo', root: null, path: null, cursor: null }])
		expect([folder(), results(), wrapper.findComponent(SearchField).props('text')]).toEqual(['/Photos/A', 'dolo', 'dolo'])
		expect(history.entries).toEqual([DOLO])
	})

	// spec: BROWSE-006.17
	it('searches in the folder the address names, and keeps that folder when a result folder opens', async () => {
		const { history, requests, folder, results, openResultFolder, after } = await openApp(`${DOLO}&in=Photos/C`)
		expect(requests).toEqual([{ q: 'dolo', root: '/Photos', path: '/Photos/C', cursor: null }])
		expect([folder(), results()]).toEqual(['/Photos/C', 'dolo'])

		await openResultFolder('/Photos/B')
		await after(history.back)

		expect(history.entries).toEqual([`${DOLO}&in=Photos/C`, B])
		expect([results(), requests.length]).toEqual(['dolo', 1])
	})

	// spec: BROWSE-006.17
	it('opens the first folder with the toast and no search when the folder is gone', async () => {
		const { wrapper, history, requests, folder, results } = await openApp(`${DOLO}&in=Photos/gone`)

		expect([folder(), results(), requests]).toEqual(['/Photos/A', null, []])
		expect(wrapper.findComponent(UndoToast).props('toast')?.message).toBe('This folder is no longer there')
		expect(history.entries).toEqual([A])
	})

	// spec: BROWSE-006.17
	it('shows a pasted search in place of Folders', async () => {
		const { wrapper, history, results, after } = await openApp()
		await after(() => wrapper.findComponent(AppNavigation).vm.$emit('openFolders'))

		await after(() => history.paste(XYZ))

		expect([results(), history.shown()]).toEqual(['xyz', XYZ])
	})

	// spec: BROWSE-006.17
	it('closes the open search when a pasted one names a folder that is gone', async () => {
		const { history, search, after, folder, results, chip } = await openApp()
		await search('dolo')

		await after(() => history.paste('#/browse/search?v=1&q=xyz&in=Photos/gone'))

		expect([folder(), results(), chip()]).toEqual(['/Photos/A', null, null])
		expect(history.entries).toEqual([A, DOLO, A])
	})

	// spec: BROWSE-006.17
	it('keeps the address of a search whose folder cannot be listed, so a reload tries again', async () => {
		const address = `${DOLO}&in=Photos/C`
		const { history, requests, after, held } = await openApp(address, true)

		await after(held[0]!.fail)

		expect(requests).toEqual([])
		expect(history.entries).toEqual([address])
	})

	// spec: BROWSE-006.5, DECISIONS-002.28
	it.each([
		['a Browse address in the Cull view', `${A}&view=cull`, null],
		['a Browse address in the Cull view with a photo', `${A}&view=cull&photo=4`, 4],
		['a cull address', locationHash(SET_A, null), null],
		['a cull address with a photo', locationHash(SET_A, 4), 4],
	])('leaves the results and switches the view for %s of the folder under them', async (_, address, photo) => {
		const { wrapper, history, search, after, folder, results, pageView } = await openApp()
		expect(pageView()).toBe('browse')
		await search('dolo')

		await after(() => history.paste(address))

		expect([folder(), results(), pageView()]).toEqual(['/Photos/A', null, 'cull'])
		const loupe = wrapper.findComponent(PhotoLoupe)
		expect(loupe.exists() ? positionFileId(loupe.props('pictures')[loupe.props('index')]!) : null).toBe(photo)
		expect(history.entries).toHaveLength(3)
		expect(history.pushed).toEqual([DOLO])
	})

	// spec: BROWSE-006.5, DECISIONS-002.28
	it('goes back from the results to an entry of the open folder in the other view', async () => {
		const { history, search, after, results, pageView } = await openApp()
		await after(() => history.paste(`${A}&view=cull`))
		await search('dolo')
		expect(history.entries).toEqual([A, `${A}&view=cull`, DOLO])

		await after(history.back)
		expect([results(), pageView(), history.shown()]).toEqual([null, 'cull', `${A}&view=cull`])
		await after(history.back)

		expect([results(), pageView(), history.shown()]).toEqual([null, 'browse', A])
		expect(history.entries).toEqual([A, `${A}&view=cull`, DOLO])
	})

	it('opens Browse for a search address that cannot be read', async () => {
		const { history, requests, folder } = await openApp('#/browse/search?v=1&q=d')

		expect([folder(), requests]).toEqual(['/Photos/A', []])
		expect(history.entries).toEqual([A])
	})

	// spec: BROWSE-006.17, XMP-008.25
	it('writes the waiting sidecar before a pasted search asks the server', async () => {
		const { grid, history, sent, results, after } = await openApp()
		grid.focused = 1
		await after(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true, cancelable: true })))
		expect(sent).toEqual([])

		await after(() => history.paste(DOLO))

		expect(sent).toEqual(['sidecar', 'search'])
		expect(results()).toBe('dolo')
		expect(history.entries).toEqual([A, DOLO])
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListOptions } from '../../src/api/listing.ts'
import type { Listing } from '../../src/logic/cull.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BrowseTree from '../../src/components/BrowseTree.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import { PICTURE_CAP } from '../../src/logic/picture-order.ts'
import { ENTRIES, mountApp, NO_LIBRARY } from './app-cull.ts'
import { row } from './logic/folder-fixtures.ts'

const START = '#/browse/Photos/Start?v=1'
const A = '#/browse/Photos/A?v=1'
const B = '#/browse/Photos/B?v=1'
const LARGE = '#/browse/Photos/Large?v=1&sub=1'
const B_PHOTO = `${B}&photo=4`
const LISTING: Listing = { entries: ENTRIES, truncated: false, folders: [] }

/** A browser history that records what is pushed and tells each step as the browser does: popstate, then hashchange. */
function fakeHistory(start: string) {
	const entries = [start]
	const pushed: string[] = []
	let at = 0
	let changed = () => {}
	function go(delta: 1 | -1) {
		if (entries[at + delta] === undefined) {
			throw new Error(`No history entry at ${at + delta}`)
		}
		at += delta
		changed()
		changed()
	}
	return {
		entries,
		pushed,
		shown: () => entries[at],
		back: () => go(-1),
		forward: () => go(1),
		onHashChange: (run: () => void) => {
			changed = run
			return () => undefined
		},
		location: {
			read: () => entries[at]!,
			write: (hash: string) => void (entries[at] = hash),
			push: (hash: string) => {
				pushed.push(hash)
				entries.splice(++at, entries.length, hash)
			},
		},
	}
}

/** The app on B, reached from Start over A, with a history that has recorded nothing yet; `hold` keeps the next listings waiting. */
async function openOnB() {
	const history = fakeHistory(START)
	const held: { path: string, answer: () => void, fail: () => void }[] = []
	let holding = false
	const { wrapper } = mountApp({
		library: {
			...NO_LIBRARY,
			listLibraryFolders: async () => ({ folders: ['Start', 'A', 'B', 'C', 'Large'].map((name, index) => row({ fileId: index + 1, path: `/Photos/${name}`, photos: name === 'Large' ? PICTURE_CAP + 1 : 3 })), nextCursor: null, withoutPhotos: 0, scanning: null }),
			scanLibrary: async () => ({ done: 5, total: 5 }),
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
		viewState: {
			loadViewState: async () => ({ info_panel_open: null, gesture_guide_seen: true, series_hint_seen: true, reject_hint_seen: true, xmp_setup_seen: true, browse_position: null }),
			saveViewState: async () => undefined,
		},
	})
	const select = (path: string) => wrapper.findComponent(BrowseTree).vm.$emit('select', path)
	await flushPromises()
	for (const path of ['/Photos/A', '/Photos/B']) {
		select(path)
		await flushPromises()
	}
	expect(history.entries).toEqual([START, A, B])
	history.pushed.length = 0
	return {
		history,
		held,
		select,
		includeSubfolders: async () => {
			wrapper.findComponent(BrowseTree).vm.$emit('update:includeSubfolders', true)
			await flushPromises()
		},
		hold: () => (holding = true),
		folder: () => wrapper.findComponent(BrowseTree).props('selected'),
		loupeOpen: () => wrapper.findComponent(PhotoLoupe).exists(),
		openLoupe: async () => {
			wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
			await flushPromises()
			expect(history.shown()).toBe(B_PHOTO)
		},
		closeLoupe: async () => {
			wrapper.findComponent(PhotoLoupe).vm.$emit('close')
			await flushPromises()
		},
		step: async (direction: 'back' | 'forward') => {
			history[direction]()
			await flushPromises()
		},
	}
}

describe('App: Back and Forward after a loupe', () => {
	// spec: BROWSE-006.14
	it.each([{ loupe: 'closed', entryOfB: B }, { loupe: 'open', entryOfB: B_PHOTO }])('walks the entries and adds none after a loupe that is $loupe', async ({ loupe, entryOfB }) => {
		const { history, folder, loupeOpen, openLoupe, closeLoupe, step } = await openOnB()
		await openLoupe()
		if (loupe === 'closed') {
			await closeLoupe()
		}

		await step('back')
		expect([folder(), loupeOpen(), history.shown()]).toEqual(['/Photos/A', false, A])
		await step('forward')
		expect([folder(), loupeOpen(), history.shown()]).toEqual(['/Photos/B', loupe === 'open', entryOfB])
		await step('back')
		await step('back')
		expect([folder(), loupeOpen(), history.shown()]).toEqual(['/Photos/Start', false, START])

		expect(history.pushed).toEqual([])
		expect(history.entries).toEqual([START, A, entryOfB])
	})

	// spec: BROWSE-006.14
	it('writes nothing while the folder of the entry is still listed', async () => {
		const { history, held, hold, folder, openLoupe, step } = await openOnB()
		await openLoupe()
		hold()

		await step('back')
		expect(folder()).toBe('/Photos/B')
		expect(history.entries).toEqual([START, A, B_PHOTO])
		held.at(-1)!.answer()
		await flushPromises()

		expect(folder()).toBe('/Photos/A')
		expect(history.entries).toEqual([START, A, B_PHOTO])
		expect(history.pushed).toEqual([])
	})

	// spec: BROWSE-006.14
	it('returns to the folder still open when Forward overtakes a Back that is listed', async () => {
		const { history, held, hold, folder, loupeOpen, openLoupe, step } = await openOnB()
		await openLoupe()
		hold()

		await step('back')
		await step('forward')
		held.forEach(({ answer }) => answer())
		await flushPromises()

		expect(held.at(-1)!.path).toBe('/Photos/B')
		expect([folder(), loupeOpen(), history.shown()]).toEqual(['/Photos/B', true, B_PHOTO])
		expect(history.entries).toEqual([START, A, B_PHOTO])
		expect(history.pushed).toEqual([])
	})

	// spec: BROWSE-006.15
	it('names the folder that stayed open when the folder of the entry cannot be listed', async () => {
		const { history, held, hold, folder, openLoupe, step } = await openOnB()
		await openLoupe()
		hold()

		await step('back')
		held.at(-1)!.fail()
		await flushPromises()

		expect(folder()).toBe('/Photos/B')
		expect(history.entries).toEqual([START, B, B_PHOTO])
		expect(history.pushed).toEqual([])
	})

	// spec: BROWSE-006.16
	it.each([
		{ chosen: '/Photos/C', address: '#/browse/Photos/C?v=1' },
		{ chosen: '/Photos/B', address: B },
	])('keeps the entry of a Back still listed when the user chooses $chosen', async ({ chosen, address }) => {
		const { history, held, hold, folder, select, step } = await openOnB()
		hold()

		await step('back')
		select(chosen)
		await flushPromises()
		expect(history.entries).toEqual([START, A, B])
		held.at(-1)!.answer()
		await flushPromises()

		expect(held.at(-1)!.path).toBe(chosen)
		expect(folder()).toBe(chosen)
		expect(history.entries).toEqual([START, A, address])
		expect(history.shown()).toBe(address)
		expect(history.pushed).toEqual([address])
	})

	// spec: BROWSE-006.16
	it('keeps the entry of a Back still listed when the user chooses a large subtree, which opens at once', async () => {
		const { history, hold, folder, select, step, includeSubfolders } = await openOnB()
		await includeSubfolders()
		hold()

		await step('back')
		select('/Photos/Large')
		await flushPromises()

		expect(folder()).toBe('/Photos/Large')
		expect(history.entries).toEqual([START, A, LARGE])
		expect(history.shown()).toBe(LARGE)
		expect(history.pushed).toEqual([LARGE])
	})

	// spec: BROWSE-006.14
	it('adds no entry for a Back to a large subtree', async () => {
		const { history, folder, select, step, includeSubfolders } = await openOnB()
		await includeSubfolders()
		select('/Photos/Large')
		await flushPromises()
		select('/Photos/C')
		await flushPromises()
		const entries = [...history.entries]
		expect(entries.at(-2)).toBe(LARGE)
		history.pushed.length = 0

		await step('back')

		expect(folder()).toBe('/Photos/Large')
		expect(history.shown()).toBe(LARGE)
		expect(history.entries).toEqual(entries)
		expect(history.pushed).toEqual([])
	})

	// spec: BROWSE-006.14
	it('stays in the folder still open when Forward returns to it before a chosen folder opens', async () => {
		const { history, held, hold, folder, select, step } = await openOnB()
		hold()

		await step('back')
		select('/Photos/C')
		await flushPromises()
		await step('forward')
		held.forEach(({ answer }) => answer())
		await flushPromises()

		expect(folder()).toBe('/Photos/B')
		expect(history.shown()).toBe(B)
		expect(history.entries).toEqual([START, A, B])
		expect(history.pushed).toEqual([])
	})

	// spec: BROWSE-006.15, BROWSE-006.16
	it('names the folder that stayed open when neither the entry nor the folder chosen after it opens', async () => {
		const { history, held, hold, folder, select, step } = await openOnB()
		hold()

		await step('back')
		select('/Photos/C')
		await flushPromises()
		held.at(-1)!.fail()
		await flushPromises()

		expect(folder()).toBe('/Photos/B')
		expect(history.entries).toEqual([START, B, B])
		expect(history.pushed).toEqual([])
	})
})

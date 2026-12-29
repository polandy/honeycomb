// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderDoneApi } from '../../src/folders/folder-done.ts'
import type { LibraryApi } from '../../src/folders/folders.ts'
import type { SidecarSaveAnswer, SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import BrowseTree from '../../src/components/BrowseTree.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import LeaveCullDialog from '../../src/components/LeaveCullDialog.vue'
import { ENTRIES, mountApp, NO_LIBRARY, openCull, sidecarApi } from './app-cull.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { row } from './logic/folder-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

enableAutoUnmount(afterEach)

const TRIP = { paths: ['/Photos/Trip'], subfolders: false }
const ALPS = { paths: ['/Photos/Alps'], subfolders: false }
const ALPS_ADDRESS = '#/browse/Photos/Alps?v=1'
const ALPS_ENTRIES = [listingEntry(11, '/Photos/Alps/IMG_5.JPG'), listingEntry(12, '/Photos/Alps/IMG_6.JPG')]

/** How the sidecar save answers: saved, refused by the server, or not reaching it. */
type Answer = 'saved' | 'failed' | 'gone'

/** The app on /Photos with Alps and Trip in the tree, Trip open in the cull, sidecar saves answered as `answer` says and no sidecar read before `read`. */
async function openTrip(answer: Answer = 'saved', props: Record<string, unknown> = {}, read: Promise<void> = Promise.resolve()) {
	const saves: SidecarSaveItem[][] = []
	const listed: string[] = []
	const scheduler = fakeScheduler()
	const library: LibraryApi & FolderDoneApi = {
		...NO_LIBRARY,
		listLibraryFolders: async () => ({ folders: [row({ fileId: 1, path: '/Photos/Alps', photos: 4 }), row({ fileId: 2, path: '/Photos/Trip', photos: 4 })], nextCursor: null, withoutPhotos: 0, scanning: null }),
	}
	const saved = sidecarApi()
	const { wrapper } = mountApp({
		library,
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		listEntries: async (path: string) => {
			listed.push(path)
			return { entries: path === '/Photos/Alps' ? ALPS_ENTRIES : ENTRIES, truncated: false, folders: [] }
		},
		schedule: scheduler.schedule,
		sidecars: {
			...saved,
			lookupXmpCache: async () => {
				await read
				return []
			},
			saveSidecars: async (items: readonly SidecarSaveItem[]): Promise<SidecarSaveAnswer[]> => {
				saves.push([...items])
				if (answer === 'gone') {
					throw new TypeError('Failed to fetch')
				}
				return answer === 'failed' ? items.map(() => ({ result: 'failed' })) : saved.saveSidecars(items)
			},
		},
		...props,
	})
	await openCull(wrapper, TRIP)
	saves.length = 0
	listed.length = 0
	return { wrapper, saves, listed }
}

type App = Awaited<ReturnType<typeof openTrip>>['wrapper']

/** Presses a key on the page. */
async function press(key: string) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
	await flushPromises()
}

/** Selects the folder in the tree and lets the writes answer. */
async function select(wrapper: App, path: string) {
	wrapper.findComponent(BrowseTree).vm.$emit('select', path)
	await flushPromises()
}

/** Whether the browser would ask before the page is left. */
const asksToLeave = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

/** Each save's sidecars, by path for a new one and by file ID for an existing one. */
const written = (saves: SidecarSaveItem[][]) => saves.map((items) => items.map((item) => 'path' in item ? item.path : item.fileId))
const openSet = (wrapper: App) => wrapper.findComponent(GridToolbar).props('folders').set
const dialog = (wrapper: App) => wrapper.findComponent(LeaveCullDialog)

/** Rates a picture with saves answered as `answer`, selects Alps, and checks the dialog asks, and presses Cancel. */
async function cancelAfter(answer: Answer) {
	const { wrapper, saves, listed } = await openTrip(answer)
	await press('ArrowRight')
	await press('3')

	await select(wrapper, '/Photos/Alps')

	expect(written(saves)).toEqual([['/Trip/B/IMG_2.JPG.xmp']])
	expect(dialog(wrapper).props('failed')).toBe(true)
	expect(listed).toEqual([])
	dialog(wrapper).vm.$emit('cancel')
	await flushPromises()
	expect(dialog(wrapper).exists()).toBe(false)
	return openSet(wrapper)
}

describe('App: a folder switch writes waiting sidecars', () => {
	// spec: XMP-008.24
	it('writes the waiting sidecar at once and opens the other folder without asking', async () => {
		const { wrapper, saves, listed } = await openTrip()
		await press('ArrowRight')
		await press('3')
		expect(saves).toEqual([])

		await select(wrapper, '/Photos/Alps')

		expect(written(saves)).toEqual([['/Trip/B/IMG_2.JPG.xmp']])
		expect(dialog(wrapper).exists()).toBe(false)
		expect(listed).toEqual(['/Photos/Alps'])
		expect(openSet(wrapper)).toEqual(ALPS)
	})

	// spec: XMP-008.19, XMP-008.24
	it('writes a rating given before the sidecars were read, then opens the other folder', async () => {
		let answer: () => void = () => undefined
		const { wrapper, saves, listed } = await openTrip('saved', {}, new Promise<void>((resolve) => (answer = resolve)))
		await press('ArrowRight')
		expect(asksToLeave()).toBe(false)
		await press('5')
		expect(asksToLeave()).toBe(true)

		await select(wrapper, '/Photos/Alps')
		expect(listed).toEqual([])
		answer()
		await flushPromises()

		expect(written(saves)).toEqual([['/Trip/B/IMG_2.JPG.xmp']])
		expect(dialog(wrapper).exists()).toBe(false)
		expect(openSet(wrapper)).toEqual(ALPS)
		expect(asksToLeave()).toBe(false)
	})

	// spec: XMP-008.24
	it('writes a rating given before the sidecars were read when the folder picker opens another folder set', async () => {
		let answer: () => void = () => undefined
		const { wrapper, saves } = await openTrip('saved', {}, new Promise<void>((resolve) => (answer = resolve)))
		await press('ArrowRight')
		await press('5')

		await openCull(wrapper, ALPS, ALPS_ENTRIES)
		expect(openSet(wrapper)).toEqual(TRIP)
		answer()
		await flushPromises()
		expect(openSet(wrapper)).toEqual(ALPS)
		await press('ArrowRight')
		await press('3')

		expect(written(saves)).toEqual([['/Trip/B/IMG_2.JPG.xmp']])
	})

	// spec: XMP-008.24
	it('writes first and opens without asking on the subfolders switch, while the Browse entry only switches the view', async () => {
		const { wrapper, saves, listed } = await openTrip()
		await select(wrapper, '/Photos/Alps')
		await press('ArrowRight')
		await press('3')

		wrapper.findComponent(AppNavigation).vm.$emit('chooseView', 'browse')
		await flushPromises()
		expect(listed).toEqual(['/Photos/Alps'])
		expect(saves).toEqual([])

		wrapper.findComponent(BrowseTree).vm.$emit('update:includeSubfolders', true)
		await flushPromises()
		expect(saves).toHaveLength(1)
		expect(dialog(wrapper).exists()).toBe(false)
		expect(openSet(wrapper)).toEqual({ ...ALPS, subfolders: true })
	})

	// spec: XMP-008.24
	it('writes nothing for a folder only looked at', async () => {
		const { wrapper, saves, listed } = await openTrip()
		await press('ArrowRight')
		await press('ArrowRight')

		await select(wrapper, '/Photos/Alps')

		expect(saves).toEqual([])
		expect(dialog(wrapper).exists()).toBe(false)
		expect(listed).toEqual(['/Photos/Alps'])
	})

	// spec: XMP-008.24
	it('writes and switches the same way with protect_originals on', async () => {
		const { wrapper, saves, listed } = await openTrip('saved', { originalsProtected: () => true })
		await press('ArrowRight')
		await press('3')

		await select(wrapper, '/Photos/Alps')

		expect(written(saves)).toEqual([['/Trip/B/IMG_2.JPG.xmp']])
		expect(dialog(wrapper).exists()).toBe(false)
		expect(listed).toEqual(['/Photos/Alps'])
	})

	// spec: XMP-008.26
	it('asks after a write the server refused, and Cancel keeps the folder open', async () => {
		expect(await cancelAfter('failed')).toEqual(TRIP)
	})

	// spec: XMP-008.26
	it('asks after a write that did not reach the server, and Cancel keeps the folder open', async () => {
		expect(await cancelAfter('gone')).toEqual(TRIP)
	})

	// spec: XMP-008.26
	it('opens the other folder on Leave after a failed write', async () => {
		const { wrapper, listed } = await openTrip('failed')
		await press('ArrowRight')
		await press('3')
		await select(wrapper, '/Photos/Alps')

		dialog(wrapper).vm.$emit('confirm')
		await flushPromises()

		expect(listed).toEqual(['/Photos/Alps'])
		expect(openSet(wrapper)).toEqual(ALPS)
	})

	// spec: BROWSE-006.9, BROWSE-006.14
	it.each([
		{ answer: 'confirm', set: ALPS, address: ALPS_ADDRESS },
		{ answer: 'cancel', set: TRIP, address: '#/browse/Photos/Trip?v=1&view=cull' },
	] as const)('adds no history entry when Back asks after a failed write and the user answers $answer', async ({ answer, set, address }) => {
		let shown = ''
		let changed = () => {}
		const pushed: string[] = []
		const { wrapper } = await openTrip('failed', {
			onHashChange: (run: () => void) => {
				changed = run
				return () => undefined
			},
			location: { read: () => shown, write: (hash: string) => (shown = hash), push: (hash: string) => pushed.push(shown = hash), entry: () => 0, back: () => undefined },
		})
		await press('ArrowRight')
		await press('3')

		shown = ALPS_ADDRESS
		changed()
		await flushPromises()
		dialog(wrapper).vm.$emit('confirm')
		await flushPromises()
		expect(dialog(wrapper).props('failed')).toBe(true)
		dialog(wrapper).vm.$emit(answer)
		await flushPromises()

		expect(openSet(wrapper)).toEqual(set)
		expect(shown).toBe(address)
		expect(pushed).toEqual([])
	})
})

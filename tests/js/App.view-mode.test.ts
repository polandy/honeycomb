// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import { targetHash } from '../../src/logic/cull-location.ts'
import { ENTRIES, mountApp, NO_LIBRARY } from './app-cull.ts'

const POSITION = { folderSet: { paths: ['/Wedding'], subfolders: false }, fileId: 1, decided: 0, total: 3 }

/** The app with the stored resume positions, listing `ENTRIES` for every folder. */
function openApp(positions: unknown[] = [POSITION], hash = '') {
	const listed: string[] = []
	const mounted = mountApp({
		library: NO_LIBRARY,
		positions: { loadPositions: async () => positions, savePosition: async () => {} },
		location: { read: () => hash, write: () => {}, push: () => {}, entry: () => 0, back: () => {} },
		listEntries: async (path: string) => {
			listed.push(path)
			return { entries: ENTRIES, truncated: false, folders: [] }
		},
	}, [])
	return { ...mounted, listed }
}

type App = ReturnType<typeof openApp>['wrapper']

const navigation = (wrapper: App) => wrapper.findComponent(AppNavigation)

async function choose(wrapper: App, view: 'browse' | 'cull') {
	navigation(wrapper).vm.$emit('chooseView', view)
	await flushPromises()
}

enableAutoUnmount(afterEach)

describe('App: the view entries of the navigation', () => {
	// spec: BROWSE-002.14
	it('opens the newest resume position in the Cull view by Cull from Folders', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()
		expect(navigation(wrapper).props('modes')).toEqual({ shown: null, words: { browse: null, cull: 'Wedding' } })

		await choose(wrapper, 'cull')

		expect(listed).toEqual(['/Wedding'])
		expect(wrapper.findComponent(GridToolbar).props('view').pageView).toBe('cull')
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(true)
		expect(navigation(wrapper).props('modes')!.shown).toBe('cull')
	})

	// spec: BROWSE-002.14
	it('stays on Folders with a hint by Cull without a resume position', async () => {
		const { wrapper, listed } = openApp([])
		await flushPromises()

		await choose(wrapper, 'cull')

		expect(listed).toEqual([])
		expect(wrapper.findComponent(FoldersHome).isVisible()).toBe(true)
		expect(document.body.textContent).toContain('Choose a folder to cull')
	})

	// spec: BROWSE-002.14
	it('opens the newest resume position when a page of its own asked for Cull', async () => {
		const { wrapper, listed } = openApp([POSITION], targetHash('cull'))
		await flushPromises()

		expect(listed).toEqual(['/Wedding'])
		expect(navigation(wrapper).props('modes')!.shown).toBe('cull')
	})

	// spec: BROWSE-002.2, KEYS-001.21
	it('switches in place by the entry and by V in grid and loupe, listing nothing again', async () => {
		const { wrapper, listed } = openApp()
		await flushPromises()
		await choose(wrapper, 'cull')
		wrapper.findComponent(PhotoLoupe).vm.$emit('close')
		await flushPromises()
		const view = () => wrapper.findComponent(GridToolbar).props('view').pageView

		await choose(wrapper, 'browse')
		expect(view()).toBe('browse')
		expect(document.body.textContent).toContain('Browse view: every photo, stays on the photo')
		expect(navigation(wrapper).props('modes')).toMatchObject({ shown: 'browse', words: { browse: null, cull: 'switch here' } })
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }))
		await flushPromises()
		expect(view()).toBe('cull')
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }))
		await flushPromises()

		expect(view()).toBe('browse')
		expect(wrapper.findComponent(PhotoLoupe).props('mode')).toMatchObject({ view: 'browse' })
		expect(listed).toEqual(['/Wedding'])
	})
})

describe('App: a view switch in the loupe and an open from Recent', () => {
	/** The app with the Wedding cull open in the grid. */
	async function openCulled(failing: string[] = []) {
		const mounted = mountApp({
			library: NO_LIBRARY,
			positions: { loadPositions: async () => [POSITION], savePosition: async () => {} },
			listEntries: async (path: string) => {
				if (failing.includes(path)) {
					throw new Error('offline')
				}
				return { entries: ENTRIES, truncated: false, folders: [] }
			},
		}, [])
		await flushPromises()
		await choose(mounted.wrapper, 'cull')
		mounted.wrapper.findComponent(PhotoLoupe).vm.$emit('close')
		await flushPromises()
		return mounted.wrapper
	}

	const view = (wrapper: App) => wrapper.findComponent(GridToolbar).props('view')

	// spec: BROWSE-002.17
	it('pages the new view\'s photos after a switch in the loupe', async () => {
		const wrapper = await openCulled()
		const open = async () => {
			wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
			await flushPromises()
			return wrapper.findComponent(PhotoLoupe)
		}
		const first = await open()
		first.vm.$emit('decide', { kind: 'flag', flag: 'picked' }, first.props('pictures')[0])
		first.vm.$emit('close')
		wrapper.findComponent(GridToolbar).vm.$emit('update:flags', new Set(['picked']))
		await flushPromises()
		const loupe = await open()
		expect(loupe.props('pictures')).toHaveLength(1)

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }))
		await flushPromises()

		expect(loupe.props('pictures')).toHaveLength(3)
	})

	// spec: BROWSE-002.14
	it('keeps the filters when Recent opens the set already open in Cull', async () => {
		const wrapper = await openCulled()
		wrapper.findComponent(GridToolbar).vm.$emit('update:flags', new Set(['rejected']))
		await flushPromises()

		navigation(wrapper).vm.$emit('openRecent', POSITION)
		await flushPromises()

		expect(view(wrapper).flags).toEqual(new Set(['rejected']))
	})

	// spec: BROWSE-002.14
	it('switches the open set to Cull when Recent resumes it from Browse', async () => {
		const wrapper = await openCulled()
		await choose(wrapper, 'browse')

		navigation(wrapper).vm.$emit('openRecent', POSITION)
		await flushPromises()

		expect(view(wrapper).pageView).toBe('cull')
	})

	// spec: BROWSE-002.14
	it('leaves the open view alone when the listing of another Recent set fails', async () => {
		const wrapper = await openCulled(['/Gone'])
		await choose(wrapper, 'browse')

		navigation(wrapper).vm.$emit('openRecent', { ...POSITION, folderSet: { paths: ['/Gone'], subfolders: false } })
		await flushPromises()

		expect(view(wrapper).pageView).toBe('browse')
	})
})

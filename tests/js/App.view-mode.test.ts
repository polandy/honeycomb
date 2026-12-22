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
		location: { read: () => hash, write: () => {}, push: () => {} },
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
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }))
		await flushPromises()
		expect(view()).toBe('cull')
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }))
		await flushPromises()

		expect(view()).toBe('browse')
		expect(wrapper.findComponent(PhotoLoupe).props('mode')).toMatchObject({ view: 'browse' })
		expect(listed).toEqual(['/Wedding'])
	})
})

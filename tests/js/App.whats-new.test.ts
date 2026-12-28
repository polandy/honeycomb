// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ViewStatePatch } from '../../src/logic/view-state.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FolderPicker from '../../src/components/FolderPicker.vue'
import SettingsDialog from '../../src/components/SettingsDialog.vue'
import WhatsNewCard from '../../src/whatsnew/WhatsNewCard.vue'
import { statusRegion } from '../../src/shared/status-region.ts'
import { mountApp, NO_LIBRARY, NO_REJECTS_RUN, openCull } from './app-cull.ts'
import { fakeRejectsRun } from './trash/fake-rejects-run.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.restoreAllMocks()
})

const SOURCE = '# What\'s new\nlanguages: en\nsince: 0.22.0\n\n## 0.23.0\n### en\n- **Crop.** Drag a corner. `Edit`\n'

/** The app after an update from 0.22.0 to 0.23.0, on *Folders* with a library root. */
async function updatedApp(props: Record<string, unknown> = {}, seen: string | null = '0.22.0') {
	const saved: ViewStatePatch[] = []
	const { wrapper } = mountApp({
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		whatsNew: { source: SOURCE, running: '0.23.0' },
		viewState: { loadViewState: async () => ({ gesture_guide_seen: true, series_hint_seen: true, reject_hint_seen: true, xmp_setup_seen: true, whats_new_seen: seen }), saveViewState: async (patch: ViewStatePatch) => void saved.push(patch) },
		...props,
	})
	await flushPromises()
	return { wrapper, seenWrites: () => saved.filter((patch) => 'whats_new_seen' in patch), card: () => wrapper.findComponent(WhatsNewCard) }
}

describe('App: what is new', () => {
	// spec: APP-007.5, APP-007.10
	it('shows the notice on Folders after an update until it is closed', async () => {
		const announce = vi.spyOn(statusRegion, 'announce')
		const { seenWrites, card } = await updatedApp()

		expect(card().props()).toMatchObject({ shown: true, version: '0.23.0' })
		expect(announce).toHaveBeenCalledWith('What\'s new in honeycomb 0.23.0: Crop')
		expect(seenWrites()).toEqual([])

		card().vm.$emit('close')
		await flushPromises()

		expect(card().props('shown')).toBe(false)
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.13
	it('closes on Escape', async () => {
		const { seenWrites, card } = await updatedApp()

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
		await flushPromises()

		expect(card().props('shown')).toBe(false)
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.11
	it('opens Settings at About from the notice, which lists the releases', async () => {
		const { wrapper, seenWrites, card } = await updatedApp()

		card().vm.$emit('more')
		await flushPromises()

		const dialog = wrapper.findComponent(SettingsDialog)
		expect(dialog.props()).toMatchObject({ open: true, section: 'about' })
		expect(dialog.props('releases')!.map(({ version }) => version)).toEqual(['0.23.0'])
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.11
	it('counts the version line, not the settings opened at the top', async () => {
		const { wrapper, seenWrites, card } = await updatedApp()
		const navigation = wrapper.findComponent(AppNavigation)

		navigation.vm.$emit('openSettings')
		await flushPromises()
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])
		wrapper.findComponent(SettingsDialog).vm.$emit('update:open', false)
		await flushPromises()
		expect(card().props('shown')).toBe(true)

		navigation.vm.$emit('openSettings', 'about')
		await flushPromises()
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.10, APP-007.12
	it('waits behind the folder picker and counts as seen once a folder is open', async () => {
		const { wrapper, seenWrites, card } = await updatedApp()

		wrapper.findComponent(AppNavigation).vm.$emit('chooseFolders')
		await flushPromises()
		expect(wrapper.findComponent(FolderPicker).exists()).toBe(true)
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])

		await openCull(wrapper)
		expect(card().props('shown')).toBe(false)
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.12
	it.each([
		['before the library is set up', { loadSettings: async () => ({ libraryRoots: [] }) }],
		['when the folders could not be loaded', { library: { ...NO_LIBRARY, listLibraryFolders: async () => Promise.reject(new Error('offline')) } }],
		['while the folders load', { library: { ...NO_LIBRARY, listLibraryFolders: () => new Promise(() => undefined) } }],
	])('does not show %s', async (_case, props) => {
		const { seenWrites, card } = await updatedApp(props)

		expect([card().props('shown'), seenWrites()]).toEqual([false, []])
	})

	// spec: APP-007.12
	it('does not show while a delete run has its strip', async () => {
		const server = fakeRejectsRun()
		await server.api.start([{ id: 0, folder: '/Alps', files: [{ fileId: 0, etag: 'e0' }], bytes: 1 }])
		const { wrapper, seenWrites, card } = await updatedApp({ rejects: { ...NO_REJECTS_RUN, run: server.api } })

		expect(wrapper.find('.job-strip').exists()).toBe(true)
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])
	})

	// spec: APP-007.12
	it('does not show on a page of its own and shows on the way back', async () => {
		const { wrapper, card } = await updatedApp()

		wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'orphaned-sidecars')
		await flushPromises()
		expect(card().props('shown')).toBe(false)

		wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
		await flushPromises()
		expect(card().props('shown')).toBe(true)
	})
})

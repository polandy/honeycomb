// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import DownloadMenu from '../../src/components/DownloadMenu.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { mountApp, openCull } from './app-cull.ts'

enableAutoUnmount(afterEach)

/** The app on the cull, its download check counting what it was sent and its download kept. */
async function openApp() {
	const checked: number[][][] = []
	const started: number[][][] = []
	const download = {
		check: async (pictures: number[][]) => {
			checked.push(pictures)
			return { pictures: pictures.length, files: pictures.flat().length, skipped: 0, bytes: 2048 }
		},
		start: (pictures: number[][]) => void started.push(pictures),
	}
	const mounted = mountApp({ download })
	await openCull(mounted.wrapper)
	return { ...mounted, checked, started }
}

async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

describe('App: download', () => {
	// spec: DOWNLOAD-001.14
	it('downloads the focused tile by D, with its sidecars by Shift+D, and says what started', async () => {
		const { wrapper, started } = await openApp()

		await press('d')
		await press('D', { shiftKey: true })

		expect(started).toEqual([[[1]], [[1]]])
		expect(wrapper.findComponent(UndoToast).text()).toContain('Downloading 1 photo · 2 kB')
	})

	// spec: DOWNLOAD-001.12
	it('downloads the selection from the selection bar', async () => {
		const { wrapper, started } = await openApp()
		const toolbar = wrapper.findComponent(GridToolbar)
		toolbar.vm.$emit('update:selecting', true)
		toolbar.vm.$emit('selectAll')
		await flushPromises()

		wrapper.findComponent(DownloadMenu).vm.$emit('download', false)
		await flushPromises()

		expect(started).toEqual([[[1], [4], [3, 2]]])
	})

	// spec: DOWNLOAD-001.13
	it('downloads the loupe\'s photo from its menu', async () => {
		const { wrapper, started } = await openApp()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
		await flushPromises()

		wrapper.findComponent(PhotoLoupe).vm.$emit('download', true)
		await flushPromises()

		expect(started).toEqual([[[4]]])
	})
})

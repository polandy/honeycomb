// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ResumePosition } from '../../src/logic/resume-position.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import SelectionBar from '../../src/components/SelectionBar.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { mountApp, openCull, SET, shownNames, toolbarProps } from './app-cull.ts'

/** The app over a server that holds `stored` and records each saved position. */
async function openApp(stored: unknown[]) {
	const saved: ResumePosition[] = []
	const { wrapper } = mountApp({
		positions: {
			loadPositions: async () => stored,
			savePosition: async (position: ResumePosition) => {
				saved.push(position)
			},
		},
	})
	await openCull(wrapper)
	return { wrapper, saved }
}

describe('App: the resume position', () => {
	// spec: DECISIONS-002.7
	it('offers to continue at the picture stored on another device, from the toolbar and the More menu', async () => {
		const { wrapper } = await openApp([{ folderSet: { paths: ['/Trip'], subfolders: true }, fileId: 4, decided: 0, total: 3, updatedAt: 1 }])
		const at = shownNames(wrapper).indexOf('IMG_9')

		expect(wrapper.findComponent(UndoToast).props('toast')).toBeNull()
		expect(toolbarProps(wrapper).resumeOffered).toBe(true)
		expect(toolbarProps(wrapper).resumeName).toBe('IMG_9')
		wrapper.findComponent(GridToolbar).vm.$emit('resume')
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('index')).toBe(at)

		wrapper.findComponent(PhotoLoupe).vm.$emit('close')
		await flushPromises()
		wrapper.findComponent(GridToolbar).vm.$emit('resume')
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('index')).toBe(at)
	})

	// spec: DECISIONS-002.7
	it('saves the picture the loupe shows with the progress of the cull', async () => {
		const { wrapper, saved } = await openApp([])
		expect(toolbarProps(wrapper).resumeOffered).toBe(false)

		wrapper.findComponent(PhotoGrid).vm.$emit('open', shownNames(wrapper).indexOf('IMG_10'))
		await flushPromises()

		expect(saved).toEqual([{ folderSet: SET, fileId: 2, decided: 0, total: 3 }])
	})
	// spec: DECISIONS-002.14
	it('closes the offer when the user opens a photo, decides or scrolls the grid', async () => {
		const stored = [{ folderSet: { paths: ['/Trip'], subfolders: true }, fileId: 4, decided: 0, total: 3, updatedAt: 1 }]
		const offered = (wrapper: Awaited<ReturnType<typeof openApp>>['wrapper']) => toolbarProps(wrapper).resumeOffered

		const opening = (await openApp(stored)).wrapper
		opening.findComponent(PhotoGrid).vm.$emit('open', shownNames(opening).indexOf('IMG_10'))
		await flushPromises()
		expect(offered(opening)).toBe(false)

		const deciding = (await openApp(stored)).wrapper
		deciding.findComponent(GridToolbar).vm.$emit('update:selecting', true)
		deciding.findComponent(PhotoGrid).vm.$emit('update:selection', { ids: new Set([1]), anchor: 1 })
		await flushPromises()
		deciding.findComponent(SelectionBar).vm.$emit('decide', { kind: 'flag', flag: 'picked' })
		await flushPromises()
		expect(offered(deciding)).toBe(false)

		const scrolling = (await openApp(stored)).wrapper
		scrolling.findComponent(PhotoGrid).vm.$emit('scroll')
		await flushPromises()
		expect(offered(scrolling)).toBe(false)
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarSaveAnswer, SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'
import type { AppWrapper } from './app-cull.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SearchField from '../../src/components/SearchField.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { useSearch } from '../../src/search/search-flow.ts'
import { logger } from '../../src/shared/logger.ts'
import { mountApp, openCull, SEARCH_TOOLBAR, sidecarApi } from './app-cull.ts'

/** What reached the server, in order. */
const sent: string[] = []

/** A search endpoint that finds nothing. */
async function searchPage() {
	sent.push('search')
	return { matches: [], scanned: 4, folder: '/Trip', nextCursor: null, unreadable: [] }
}

enableAutoUnmount(afterEach)
beforeEach(() => void (sent.length = 0))

/** The app with a cull open, whose sidecar saves answer what `answer` resolves. */
async function openApp(answer: (items: readonly SidecarSaveItem[]) => Promise<SidecarSaveAnswer[]>) {
	const { wrapper } = mountApp({
		searchPage,
		sidecars: {
			...sidecarApi(),
			saveSidecars: (items: readonly SidecarSaveItem[]) => {
				sent.push('sidecar')
				return answer(items)
			},
		},
		schedule: () => () => undefined,
	}, [], { GridToolbar: SEARCH_TOOLBAR })
	await openCull(wrapper)
	sent.length = 0
	return wrapper
}

/** Presses a key on the page. */
async function press(key: string) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
	await flushPromises()
}

/** Rates the second picture, so its sidecar waits for its write. */
async function rate() {
	await press('ArrowRight')
	await press('3')
}

/** Types a query and presses Enter. */
async function searchFor(wrapper: AppWrapper, text: string) {
	const field = wrapper.findComponent(SearchField)
	field.vm.$emit('update:text', text)
	field.vm.$emit('submit')
	await flushPromises()
}

const saved = (items: readonly SidecarSaveItem[]) => sidecarApi().saveSidecars(items)

describe('App: starting a search writes waiting sidecars', () => {
	// spec: XMP-008.25
	it('writes the waiting sidecar at once and asks the server only once it is saved', async () => {
		let answer = () => {}
		const wrapper = await openApp((items) => new Promise((resolve) => (answer = () => resolve(saved(items)))))
		await rate()
		expect(sent).toEqual([])

		await searchFor(wrapper, 'img')
		expect(sent).toEqual(['sidecar'])

		answer()
		await flushPromises()
		expect(sent).toEqual(['sidecar', 'search'])
	})

	// spec: XMP-008.25
	it('says a write failed and still runs the search', async () => {
		const wrapper = await openApp(async (items) => items.map(() => ({ result: 'failed' })))
		await rate()

		await searchFor(wrapper, 'img')

		expect(sent).toEqual(['sidecar', 'search'])
		const toast = wrapper.findComponent(UndoToast).props('toast')!
		expect(toast.kind).toBe('error')
		expect(toast.message).toBe('Could not write 1 sidecar. The server failed on the sidecar; the Nextcloud log names the cause')
	})

	// spec: XMP-008.25
	it('writes nothing for a search after only looking', async () => {
		const wrapper = await openApp(saved)
		await press('ArrowRight')

		await searchFor(wrapper, 'img')

		expect(sent).toEqual(['search'])
	})
})

/** A search of the library alone, whose writes end as `flush` says. */
function search(flush: () => Promise<void>) {
	return useSearch({ tree: () => [], selected: () => null, openFolder: () => undefined, roots: () => ['/Photos'], scanning: () => false, announce: () => undefined, flush, fetchPage: searchPage })
}

describe('useSearch: the writes before a run', () => {
	// spec: XMP-008.25
	it('logs writes that threw and searches all the same', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const broken = new Error('broken')
		const flow = search(async () => Promise.reject(broken))

		flow.setText('img')
		flow.submit()
		await flushPromises()

		expect(sent).toEqual(['search'])
		expect(error).toHaveBeenCalledExactlyOnceWith('Could not write the decisions before the search', { error: broken })
		error.mockRestore()
	})

	// spec: XMP-008.25, SEARCH-002.5
	it('asks nothing for a run stopped while the writes are still on their way', async () => {
		let written = () => {}
		const flow = search(() => new Promise((resolve) => (written = resolve)))
		flow.setText('img')
		flow.submit()

		flow.stop()
		written()
		await flushPromises()

		expect(sent).toEqual([])
		expect(flow.status.value.state).toBe('stopped')
	})
})

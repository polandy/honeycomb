// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import ActionBar from '../../../src/components/ActionBar.vue'
import CompareTwo from '../../../src/components/CompareTwo.vue'
import FlagButtons from '../../../src/components/FlagButtons.vue'
import GestureGuide from '../../../src/components/GestureGuide.vue'
import LoupeMoreMenu from '../../../src/components/LoupeMoreMenu.vue'
import PhotoLoupe from '../../../src/components/PhotoLoupe.vue'
import PairViewer from '../../../src/selection-folders/components/PairViewer.vue'
import { NO_SWIPES } from '../../../src/logic/loupe-gesture.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { usePairViewer } from '../../../src/selection-folders/pair-viewer.ts'
import { previewOf } from '../../../src/selection-folders/preview-model.ts'
import { DialogStub } from '../components/stubs.ts'
import { fakeCullContext, mountInCullContext } from '../cull-context-fake.ts'
import { listingEntry } from '../logic/listing-entries.ts'
import { latest } from './selection-folders-fixtures.ts'

enableAutoUnmount(afterEach)

beforeEach(() => {
	// No network: the face lookups of the compare find nothing.
	vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ sidecars: [], packets: [] })))
})
afterEach(() => {
	vi.unstubAllGlobals()
})

const ENTRIES: ListingEntry[] = [
	listingEntry(1, '/Photos/selektion-trip-a-2010/016-IMG_3107.jpg', { flag: 'picked', flagUpdated: 5 }),
	listingEntry(10, '/Photos/01-city-a/IMG_3107.jpg'),
	listingEntry(5, '/Photos/Auswahl 2011/IMG_9.jpg'),
]

/** The viewer opened on the fixture's copy `copyId`, mounted as the page mounts it. */
async function opened(copyId: number, from: HTMLElement | null = null, stored: Record<string, unknown> = {}) {
	const viewer = usePairViewer({ photos: async (ids) => ENTRIES.filter((entry) => ids.includes(entry.fileId as number)), pairing: () => DEFAULT_PAIRING_SETTINGS, showError: () => undefined, log: () => undefined })
	const fake = await fakeCullContext()
	Object.assign(fake.context, stored)
	const wrapper = mountInCullContext(defineComponent({ setup: () => () => (viewer.shown.value === null ? null : h(PairViewer, { viewer })) }), fake.context, { NcDialog: DialogStub })
	await viewer.open(previewOf(latest()).folders.flatMap((folder) => folder.verdicts).find((verdict) => verdict.facts.fileId === copyId)!, from)
	await flushPromises()
	return { viewer, wrapper, calls: fake.calls }
}

describe('PairViewer', () => {
	// spec: SELFOLDERS-003.6
	it('gives the pressed thumbnails the focus again on leaving, whatever held it meanwhile', async () => {
		const pressed = document.body.appendChild(document.createElement('button'))
		const { viewer } = await opened(5, pressed)

		viewer.close()
		await flushPromises()

		expect(document.activeElement).toBe(pressed)
		pressed.remove()
	})

	// spec: SELFOLDERS-003.6, SELFOLDERS-003.15
	it('shows a pair in the two-photo compare that only looks, and closes', async () => {
		const { viewer, wrapper } = await opened(1)
		const compare = wrapper.findComponent(CompareTwo)

		expect([compare.props('viewOnly'), compare.props('origin')]).toEqual([true, 'folders'])
		expect(compare.props('pictures').map((picture) => picture.baseName)).toEqual(['016-IMG_3107', 'IMG_3107'])
		expect(compare.props('decisionOf')(compare.props('pictures')[0]).flag).toBe('picked')
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)

		compare.vm.$emit('swap')
		await flushPromises()
		expect(compare.props('pictures').map((picture) => picture.baseName)).toEqual(['IMG_3107', '016-IMG_3107'])
		compare.vm.$emit('close')
		await flushPromises()
		expect(viewer.shown.value).toBeNull()
		expect(wrapper.findComponent(CompareTwo).exists()).toBe(false)
	})

	// spec: SELFOLDERS-003.6, SELFOLDERS-003.15
	it('shows a copy without original in a loupe that decides nothing, and closes on Escape', async () => {
		const { viewer, wrapper, calls } = await opened(5)
		const loupe = document.body.querySelector('.photo-loupe')!

		expect(wrapper.findComponent(PhotoLoupe).props('pictures').map((picture) => picture.baseName)).toEqual(['IMG_9'])
		expect(wrapper.findAllComponents(FlagButtons)).toHaveLength(0)
		expect(wrapper.findComponent(ActionBar).exists()).toBe(false)
		expect(wrapper.findComponent(LoupeMoreMenu).props('flagButtonsShown')).toBeNull()
		expect(wrapper.findComponent(GestureGuide).exists()).toBe(false)
		expect(document.activeElement).toBe(loupe)
		expect(wrapper.findComponent(PhotoLoupe).props('settings')).toMatchObject({ swipes: NO_SWIPES, flagButtonsShown: false })
		for (const key of ['p', 'x', 'u', 'b']) {
			loupe.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
		}
		await flushPromises()
		expect(calls.filter(([name]) => name !== 'reveal')).toEqual([])
		expect(Object.keys(wrapper.findComponent(PhotoLoupe).emitted()).filter((name) => ['decide', 'updateSettings', 'toast'].includes(name))).toEqual([])

		loupe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		await flushPromises()
		expect(viewer.shown.value).toBeNull()
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
	})
})

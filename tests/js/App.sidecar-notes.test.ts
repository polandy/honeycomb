// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'
import type { StoredViewState } from '../../src/logic/view-state.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import ActionBar from '../../src/components/ActionBar.vue'
import DeleteSummary from '../../src/components/DeleteSummary.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import RejectReview from '../../src/components/RejectReview.vue'
import { ENTRIES, mountApp, openCull, SET } from './app-cull.ts'
import { DialogStub } from './components/stubs.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { listingEntry } from './logic/listing-entries.ts'
import { xmp } from './logic/sidecar-answers.ts'
import { CANONICAL_TIME } from './logic/xmp/xmp-builders.ts'

const SEEN: StoredViewState = { info_panel_open: true, gesture_guide_seen: true, series_hint_seen: true, reject_hint_seen: true, xmp_setup_seen: true }

/** The app culling IMG_9 with its sidecar stating `sidecar`, its JPEG embedding `embedded`, under the stored view state; view state writes land in `savedViewState`. */
async function openApp(sidecar: Record<string, string>, embedded: Record<string, string> | null, viewState: StoredViewState = SEEN, sidecarMtime = 1000, stubs: Record<string, unknown> = { PhotoLoupe: false }) {
	const saves: SidecarSaveItem[][] = []
	const savedViewState: object[] = []
	const bytes = xmp(sidecar)
	const sidecars = {
		lookupSidecars: async (fileIds: readonly number[]) => fileIds.map(() => ({ result: 'read' as const, bytes, etag: 'e', size: bytes.length, mtime: sidecarMtime })),
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupEmbeddedXmp: async (fileIds: readonly number[]) => fileIds.map((id) => (id === 4 && embedded !== null ? { result: 'read' as const, bytes: xmp(embedded) } : { result: 'none' as const })),
		saveSidecars: async (items: readonly SidecarSaveItem[]) => {
			saves.push([...items])
			return items.map(() => ({ result: 'saved' as const, fileId: 50, etag: 's', size: 1, mtime: 2 }))
		},
		now: () => CANONICAL_TIME,
	}
	const state = {
		loadViewState: async () => viewState,
		saveViewState: async (patch: object) => {
			savedViewState.push(patch)
		},
	}
	const mounted = mountApp({ sidecars, viewState: state, schedule: fakeScheduler().schedule }, [], { NcDialog: DialogStub, ...stubs })
	await flushPromises()
	await openCull(mounted.wrapper, SET, [...ENTRIES, listingEntry(5, '/Trip/A/IMG_9.JPG.xmp', { mtime: sidecarMtime })])
	return { ...mounted, saves, savedViewState }
}

async function press(key: string) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
	await flushPromises()
}

const names = (pictures: readonly { baseName: string }[] | undefined) => (pictures ?? []).map((picture) => picture.baseName)
const SETUP = '[role="dialog"][name="digiKam needs two settings"]'
const GUIDE = '[role="dialog"][name="How to cull"]'

enableAutoUnmount(afterEach)

describe('App: the sidecar notes', () => {
	// spec: XMP-003.51
	it('warns in the loupe info when the newer JPEG states another decision than the sidecar, and not when both agree', async () => {
		const stale = await openApp({ 'xmp:Rating': '1' }, { 'xmp:Rating': '3' }, SEEN, 500)
		stale.wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
		await flushPromises()
		expect(document.body.textContent).toContain('digiKam writes into the file, not the sidecar')
		stale.wrapper.unmount()

		const agreeing = await openApp({ 'xmp:Rating': '3' }, { 'xmp:Rating': '3' }, SEEN, 500)
		agreeing.wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
		await flushPromises()
		expect(document.body.textContent).toContain('IMG_9')
		expect(document.body.textContent).not.toContain('digiKam writes into the file, not the sidecar')
	})

	// spec: XMP-003.50
	it('shows the digiKam setup note after the first saved sidecar and stores it as seen', async () => {
		const { wrapper, saves, savedViewState } = await openApp({ 'xmp:Rating': '1' }, null, { ...SEEN, xmp_setup_seen: false })
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
		await flushPromises()
		expect(wrapper.find(SETUP).exists()).toBe(false)

		await press('3')
		await press('ArrowRight')
		expect(saves).toHaveLength(1)
		expect(wrapper.find(SETUP).attributes('data-container')).toBe('.photo-loupe')
		expect(savedViewState).toContainEqual({ xmp_setup_seen: true })
	})

	// spec: XMP-003.52
	it('shows the digiKam setup note only after the how-to-cull guide is closed', async () => {
		const { wrapper, saves } = await openApp({ 'xmp:Rating': '1' }, null, { ...SEEN, gesture_guide_seen: false, xmp_setup_seen: false })
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
		await flushPromises()
		expect(document.querySelector(GUIDE) !== null).toBe(true)

		wrapper.findComponent(ActionBar).vm.$emit('decide', { kind: 'flag', flag: 'picked' })
		await flushPromises()
		expect(saves).toHaveLength(1)
		expect(document.querySelector(GUIDE) !== null).toBe(true)
		expect(wrapper.find(SETUP).exists()).toBe(false)

		await (document.querySelector(`${GUIDE} button`) as HTMLButtonElement).click()
		await flushPromises()
		expect(document.querySelector(GUIDE) !== null).toBe(false)
		expect(wrapper.find(SETUP).exists()).toBe(true)
	})

	// spec: DELETE-002.32
	it('names in the delete summary the reject derived from a sidecar rating of -1', async () => {
		const { wrapper } = await openApp({ 'xmp:Rating': '-1' }, null)
		wrapper.findComponent(GridToolbar).vm.$emit('reviewRejects')
		await flushPromises()
		const review = wrapper.findComponent(RejectReview)
		expect(names(review.props('pictures'))).toEqual(['IMG_9'])

		review.vm.$emit('confirm')
		await flushPromises()
		const summary = wrapper.findComponent(DeleteSummary)
		expect(names(summary.props('ratingOnlyRejects'))).toEqual(['IMG_9'])
	})
})

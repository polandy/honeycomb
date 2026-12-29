// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LeftBehind } from '../../src/api/index.ts'
import type { StoredDecision } from '../../src/logic/decision.ts'
import type { TrashRequestFile } from '../../src/logic/trash-report.ts'
import type { AppWrapper } from './app-cull.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import ConfirmDialog from '../../src/components/ConfirmDialog.vue'
import DeleteSummary from '../../src/components/DeleteSummary.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import RawRemovalSummary from '../../src/components/RawRemovalSummary.vue'
import RejectReview from '../../src/components/RejectReview.vue'
import SelectionBar from '../../src/components/SelectionBar.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { ENTRIES, mountApp, openCull, shownNames, stored, toolbarProps } from './app-cull.ts'
import { DialogStub } from './components/stubs.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { listingEntry } from './logic/listing-entries.ts'
import { xmp } from './logic/sidecar-answers.ts'

const REJECTED = [stored(1, 'rejected'), stored(2, 'rejected'), stored(3, 'rejected')]

/** The app on a cull with IMG_2 and IMG_10 rejected in their JPEGs, so the grid shows IMG_9; a fresh listing answers the same files and the trash endpoint trashes every file. */
async function openApp(decisions: StoredDecision[] = REJECTED, held: Promise<void> = Promise.resolve(), entries = ENTRIES, settings: object = {}) {
	const sent: TrashRequestFile[][][] = []
	const expectations: (string | null)[] = []
	const kept: (LeftBehind | null)[] = []
	const trashPictures = async (request: TrashRequestFile[][], expect: string | null = null, left: LeftBehind | null = null) => {
		sent.push(request)
		expectations.push(expect)
		kept.push(left)
		await held
		return request.map((files) => files.map(({ fileId }) => ({ fileId, result: 'trashed' })))
	}
	const flags = new Map(decisions.map(({ fileId, flag }) => [fileId, flag]))
	const sidecars = {
		lookupSidecars: async (ids: readonly number[]) => ids.map(() => ({ result: 'notFound' })),
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupEmbeddedXmp: async (ids: readonly number[]) => ids.map((id) => (flags.get(id) === 'rejected' ? { result: 'read', bytes: xmp({ 'digiKam:PickLabel': '1' }) } : { result: 'none' })),
		saveSidecars: async (items: readonly unknown[]) => items.map((_, index) => ({ result: 'saved', fileId: 100 + index, etag: 'e', size: 1, mtime: 1 })),
		now: () => ({ epochMs: 0, offsetMinutes: 0 }),
	}
	const listEntries = async () => ({ entries })
	const mounted = mountApp({ trashPictures, sidecars, listEntries, schedule: fakeScheduler().schedule, loadSettings: async () => settings }, [], { NcDialog: DialogStub })
	await openCull(mounted.wrapper, undefined, entries)
	return { ...mounted, sent, expectations, kept }
}

async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

async function openLoupe(wrapper: AppWrapper) {
	wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
	await flushPromises()
	return wrapper.findComponent(PhotoLoupe)
}

const names = (pictures: readonly { baseName: string }[]) => pictures.map((picture) => picture.baseName)
const toastText = (wrapper: AppWrapper) => wrapper.findComponent(UndoToast).text()
const summaryOf = (wrapper: AppWrapper) => wrapper.findComponent(DeleteSummary)

enableAutoUnmount(afterEach)

describe('App: deleting rejects', () => {
	// spec: DELETE-002.1, DELETE-002.26
	it('reviews the rejects from the toolbar, rescues one, and moves the rest to the trash bin while still rejected', async () => {
		const { wrapper, sent, expectations } = await openApp()
		const toolbar = wrapper.findComponent(GridToolbar)
		expect(toolbarProps(wrapper).rejected).toBe(2)

		toolbar.vm.$emit('reviewRejects')
		await flushPromises()
		const review = wrapper.findComponent(RejectReview)
		expect(names(review.props('pictures'))).toEqual(['IMG_2', 'IMG_10'])
		review.vm.$emit('rescue', review.props('pictures')[0])
		await flushPromises()
		expect(names(review.props('pictures'))).toEqual(['IMG_10'])
		expect(toastText(wrapper)).toContain('IMG_2')

		review.vm.$emit('confirm')
		await flushPromises()
		expect(summaryOf(wrapper).props('fromReview')).toBe(true)
		summaryOf(wrapper).vm.$emit('confirm')
		await flushPromises()

		expect(sent).toEqual([[[{ fileId: 2, etag: 'etag-2' }, { fileId: 3, etag: 'etag-3' }]]])
		expect(expectations).toEqual(['rejected'])
		expect(summaryOf(wrapper).exists()).toBe(false)
		expect(toolbarProps(wrapper).rejected).toBe(0)
		expect(toolbarProps(wrapper).total).toBe(2)
		expect(shownNames(wrapper)).toEqual(['IMG_2', 'IMG_9'])
		expect(toastText(wrapper)).toContain('Moved 1 photo · 2 files')
	})

	// spec: DELETE-002.2
	it('reviews the rejects by Ctrl+Backspace, closing the loupe first, and holds the cull keys while a dialog is open', async () => {
		const { wrapper } = await openApp()
		await openLoupe(wrapper)

		await press('Backspace', { ctrlKey: true })
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
		expect(wrapper.findComponent(RejectReview).exists()).toBe(true)

		await press('Delete')
		expect(summaryOf(wrapper).exists()).toBe(false)
		wrapper.findComponent(RejectReview).vm.$emit('cancel')
		await flushPromises()
		expect(wrapper.findComponent(RejectReview).exists()).toBe(false)
	})

	// spec: DELETE-002.3
	it('offers the review in the empty grid and after the loupe decided the last photo, never without rejects', async () => {
		const { wrapper } = await openApp([...REJECTED, stored(4, 'picked')])
		const loupe = await openLoupe(wrapper)
		loupe.vm.$emit('allDecided')
		await flushPromises()
		expect(toastText(wrapper)).toBe('All photos decided·Review rejects')
		await wrapper.findComponent(UndoToast).find('button').trigger('click')
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
		wrapper.findComponent(RejectReview).vm.$emit('cancel')

		const empty = await openApp([1, 2, 3, 4].map((fileId) => stored(fileId, 'rejected')))
		const button = empty.wrapper.findAll('button').find((each) => each.text() === 'Review rejects')!
		await button.trigger('click')
		expect(empty.wrapper.findComponent(RejectReview).exists()).toBe(true)

		const none = await openApp([stored(4, 'picked'), stored(1, 'picked'), stored(2, 'picked'), stored(3, 'picked')])
		none.wrapper.findComponent(GridToolbar).vm.$emit('update:flags', new Set(['rejected']))
		await flushPromises()
		expect(none.wrapper.findAll('button').map((each) => each.text())).not.toContain('Review rejects')
	})
})

describe('App: the Delete key and Delete…', () => {
	// spec: DELETE-002.5
	it('summarises the focused tile, and the selection from the action bar and the key', async () => {
		const { wrapper } = await openApp([])
		await press('Delete')
		expect(names(summaryOf(wrapper).props('pictures'))).toEqual(['IMG_2'])
		expect(summaryOf(wrapper).props('fromReview')).toBe(false)
		summaryOf(wrapper).vm.$emit('cancel')
		await flushPromises()

		const toolbar = wrapper.findComponent(GridToolbar)
		toolbar.vm.$emit('update:selecting', true)
		toolbar.vm.$emit('selectAll')
		await flushPromises()
		await wrapper.findComponent(SelectionBar).findAll('button').find((each) => each.text() === 'Delete…')!.trigger('click')
		expect(names(summaryOf(wrapper).props('pictures'))).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
		summaryOf(wrapper).vm.$emit('cancel')
		await flushPromises()
		await press('Delete')
		expect(names(summaryOf(wrapper).props('pictures'))).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
	})

	// spec: DELETE-002.5, DELETE-002.8, LOUPE-002.31
	it('deletes the loupe\'s photo and keeps the empty loupe when no photo is left in it', async () => {
		const { wrapper, sent, expectations } = await openApp()
		await openLoupe(wrapper)

		await press('Delete')
		expect(names(summaryOf(wrapper).props('pictures'))).toEqual(['IMG_9'])
		expect(summaryOf(wrapper).findComponent(ConfirmDialog).props('container')).toBe('.photo-loupe')
		summaryOf(wrapper).vm.$emit('confirm')
		await flushPromises()

		expect(sent).toEqual([[[{ fileId: 4, etag: 'etag-4' }]]])
		expect(expectations).toEqual([null])
		expect(wrapper.findComponent(PhotoLoupe).props('pictures')).toEqual([])

		await press('Delete')
		expect(summaryOf(wrapper).exists()).toBe(false)
		wrapper.findComponent(PhotoLoupe).vm.$emit('close')
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(false)
	})
})

describe('App: deleting the last photo in Browse', () => {
	// spec: LOUPE-002.31
	it('closes the loupe, which has no bar to keep', async () => {
		const { wrapper, sent } = await openApp()
		await press('v')
		await openLoupe(wrapper)
		expect(wrapper.findComponent(PhotoLoupe).props('preset')?.autoAdvance).toBe(false)

		while (wrapper.findComponent(PhotoLoupe).exists()) {
			await press('Delete')
			summaryOf(wrapper).vm.$emit('confirm')
			await flushPromises()
		}

		expect(sent).toHaveLength(3)
	})
})

describe('App: removing RAWs', () => {
	// spec: DELETE-003.1, DELETE-003.4, DELETE-003.6, DELETE-003.11
	it('removes the RAWs of the view from the More menu, after a Keep RAW toggled there and back', async () => {
		const { wrapper, sent, expectations } = await openApp([])
		const toolbar = wrapper.findComponent(GridToolbar)
		expect(toolbarProps(wrapper).rawRemovable).toBe(1)

		toolbar.vm.$emit('removeRaws')
		await flushPromises()
		const summary = wrapper.findComponent(RawRemovalSummary)
		const [pair] = summary.props('removal').removed
		summary.vm.$emit('toggle', pair)
		await flushPromises()
		expect(names(summary.props('removal').kept)).toEqual(['IMG_10'])
		expect(toolbarProps(wrapper).rawRemovable).toBe(0)
		expect(toastText(wrapper)).toContain('Marked IMG_10 Keep RAW')
		summary.vm.$emit('toggle', pair)
		await flushPromises()

		summary.vm.$emit('confirm')
		await flushPromises()

		expect(sent).toEqual([[[{ fileId: 3, etag: 'etag-3' }]]])
		expect(expectations).toEqual(['rawRemovable'])
		expect(wrapper.findComponent(RawRemovalSummary).exists()).toBe(false)
		expect(toolbarProps(wrapper).rawRemovable).toBe(0)
		expect(shownNames(wrapper)).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
		expect(toastText(wrapper)).toContain('Removed the RAWs of 1 photo · 1 file')
	})

	// spec: DELETE-002.12
	it('does not bring pictures back with Ctrl+Z after Delete… or Remove RAWs', async () => {
		const { wrapper } = await openApp()
		await press('Backspace', { ctrlKey: true })
		wrapper.findComponent(RejectReview).vm.$emit('confirm')
		await flushPromises()
		summaryOf(wrapper).vm.$emit('confirm')
		await flushPromises()
		const afterDelete = shownNames(wrapper)
		expect(afterDelete).toEqual(['IMG_9'])

		await press('z', { ctrlKey: true })
		expect(shownNames(wrapper)).toEqual(afterDelete)

		const raws = await openApp([])
		raws.wrapper.findComponent(GridToolbar).vm.$emit('removeRaws')
		await flushPromises()
		raws.wrapper.findComponent(RawRemovalSummary).vm.$emit('confirm')
		await flushPromises()
		expect(toolbarProps(raws.wrapper).rawRemovable).toBe(0)

		await press('z', { ctrlKey: true })
		expect(toolbarProps(raws.wrapper).rawRemovable).toBe(0)
		expect(shownNames(raws.wrapper)).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
	})
})

describe('App: removing RAWs in separate subfolders', () => {
	// spec: DELETE-001.27
	it('sends the JPEG each RAW leaves behind with the subfolder names of the settings', async () => {
		const entries = [
			listingEntry(1, '/Trip/NEF/IMG_1.CR3', { mime: 'image/x-dcraw' }),
			listingEntry(2, '/Trip/JPG/IMG_1.JPG'),
		]
		const settings = { folderMode: { kind: 'separate-subfolders', rawSubfolder: 'NEF', renderedSubfolder: 'JPG' } }
		const { wrapper, kept } = await openApp([], Promise.resolve(), entries, settings)

		wrapper.findComponent(GridToolbar).vm.$emit('removeRaws')
		await flushPromises()
		wrapper.findComponent(RawRemovalSummary).vm.$emit('confirm')
		await flushPromises()

		expect(kept).toEqual([{ keep: [[2]], rawSubfolder: 'NEF', renderedSubfolder: 'JPG' }])
	})
})

describe('App: leaving while a delete runs', () => {
	// spec: DELETE-002.34
	it('asks before the window closes while the request is out, and not before or after', async () => {
		let release = () => {}
		const { wrapper } = await openApp([], new Promise<void>((resolve) => {
			release = resolve
		}))
		const leave = () => {
			const event = new Event('beforeunload', { cancelable: true })
			window.dispatchEvent(event)
			return event.defaultPrevented
		}
		await press('Delete')
		expect(leave()).toBe(false)

		summaryOf(wrapper).vm.$emit('confirm')
		await flushPromises()
		expect(leave()).toBe(true)
		release()
		await flushPromises()

		expect(leave()).toBe(false)
	})
})

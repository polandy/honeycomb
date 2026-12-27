// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { StoredDecision } from '../../src/logic/decision.ts'
import type { MoveRequestFile, Probe } from '../../src/logic/move-plan.ts'
import type { MoveFlow } from '../../src/move/move-flow.ts'
import type { AppWrapper } from './app-cull.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import FilterBar from '../../src/components/FilterBar.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import MoveDialogs from '../../src/components/MoveDialogs.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import SelectionBar from '../../src/components/SelectionBar.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { TrashBinOffError } from '../../src/api/index.ts'
import { DEFAULT_FILTERS } from '../../src/logic/picture-filter.ts'
import { decidedRows, ENTRIES, mountApp, openCull, shownNames, stored, toolbarProps } from './app-cull.ts'
import { DialogStub } from './components/stubs.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { listingEntry } from './logic/listing-entries.ts'
import { allMoved } from './move-fixtures.ts'

type Move = (request: MoveRequestFile[][]) => Promise<unknown>

/** The app on the cull with the stored settings, its probe finding `/Out` empty, a listing before the move answering `relisted` and its move endpoint answering `move`. */
async function openApp(decisions: StoredDecision[] = [], move: Move = allMoved(), probeTargets = async (folders: readonly string[], sources: readonly string[]): Promise<Probe> => ({ folders: folders.map((path) => ({ path, storage: '/', children: [] })), sources: sources.map((path) => ({ path, storage: '/' })) }), settings: object = { moveJobCodes: ['Trip'] }, relisted = ENTRIES) {
	const sent: MoveRequestFile[][][] = []
	const movePictures = async (request: MoveRequestFile[][]) => {
		sent.push(request)
		return move(request)
	}
	const mounted = mountApp({ move: { probeTargets, movePictures }, listEntries: async () => ({ entries: relisted }), schedule: fakeScheduler().schedule, loadSettings: async () => settings }, decisions, { NcDialog: DialogStub })
	await openCull(mounted.wrapper)
	return { ...mounted, sent }
}

async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

const flowOf = (wrapper: AppWrapper): MoveFlow => wrapper.findComponent(MoveDialogs).props('flow')
const opened = (wrapper: AppWrapper) => flowOf(wrapper).pictures.value?.map((picture) => picture.baseName) ?? null
const toastText = (wrapper: AppWrapper) => wrapper.findComponent(UndoToast).text()
const toastButtons = (wrapper: AppWrapper) => wrapper.findComponent(UndoToast).findAll('button').map((each) => each.text())

/** Chooses `/Out` and confirms the move. */
async function moveToOut(wrapper: AppWrapper) {
	flowOf(wrapper).choose('/Out')
	await flushPromises()
	await flowOf(wrapper).confirm()
	await flushPromises()
}

enableAutoUnmount(afterEach)

describe('App: opening the move dialog', () => {
	// spec: MOVE-004.1
	it('opens on the focused tile by M, on the selection by Move…, and on the loupe\'s photo, holding the cull keys', async () => {
		const { wrapper } = await openApp()
		await press('m')
		expect(opened(wrapper)).toEqual(['IMG_2'])
		await press('p')
		expect(decidedRows(wrapper)).toEqual([])
		flowOf(wrapper).close()
		await flushPromises()

		const toolbar = wrapper.findComponent(GridToolbar)
		toolbar.vm.$emit('update:selecting', true)
		toolbar.vm.$emit('selectAll')
		await flushPromises()
		await wrapper.findComponent(SelectionBar).findAll('button').find((each) => each.text() === 'Move…')!.trigger('click')
		expect(opened(wrapper)).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
		flowOf(wrapper).close()
		await flushPromises()

		wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
		await flushPromises()
		wrapper.findComponent(PhotoLoupe).vm.$emit('move')
		await flushPromises()
		expect(opened(wrapper)).toEqual(['IMG_9'])
		expect(wrapper.findComponent(MoveDialogs).props('container')).toBe('.photo-loupe')
	})

	// spec: MOVE-004.2
	it('opens on the picks from the More menu, and on the view while a filter is on', async () => {
		const { wrapper } = await openApp([stored(1, 'picked'), stored(4, 'picked')])
		const toolbar = wrapper.findComponent(GridToolbar)
		expect(toolbarProps(wrapper).movable).toBe(2)
		toolbar.vm.$emit('move')
		await flushPromises()
		expect(opened(wrapper)).toEqual(['IMG_2', 'IMG_9'])
		flowOf(wrapper).close()

		toolbar.vm.$emit('update:filtersOpen', true)
		await flushPromises()
		wrapper.findComponent(FilterBar).vm.$emit('update:filters', { ...DEFAULT_FILTERS, folders: new Set(['/Trip/A']) })
		await flushPromises()
		expect(toolbarProps(wrapper).movable).toBe(2)
		toolbar.vm.$emit('move')
		await flushPromises()
		expect(opened(wrapper)).toEqual(['IMG_9', 'IMG_10'])
	})

	// spec: MOVE-005.1
	it('opens Move all on every picture of the folder set, the view first, the hidden ones after it in listing order', async () => {
		const { wrapper } = await openApp()
		const toolbar = wrapper.findComponent(GridToolbar)
		expect(toolbarProps(wrapper).allMovable).toBe(3)

		toolbar.vm.$emit('update:filtersOpen', true)
		await flushPromises()
		wrapper.findComponent(FilterBar).vm.$emit('update:filters', { ...DEFAULT_FILTERS, folders: new Set(['/Trip/A']) })
		await flushPromises()
		expect(toolbarProps(wrapper).allMovable).toBe(3)
		toolbar.vm.$emit('moveAll')
		await flushPromises()
		expect(opened(wrapper)).toEqual(['IMG_9', 'IMG_10', 'IMG_2'])
	})
})

describe('App: the last target', () => {
	// spec: MOVE-004.34
	it('chooses the last target on opening unless it is a folder of the open folder set', async () => {
		const { wrapper } = await openApp([], allMoved(), undefined, { moveRecent: ['/Trip'] })
		await press('m')
		expect(flowOf(wrapper).target.value).toBeNull()
		flowOf(wrapper).close()
		wrapper.unmount()

		const other = await openApp([], allMoved(), undefined, { moveRecent: ['/Out'] })
		await press('m')
		expect(flowOf(other.wrapper).target.value).toBe('/Out')
	})
})

describe('App: the name template', () => {
	// spec: SETTINGS-001.21
	it('names the moved files by the template in the settings', async () => {
		const { wrapper, sent } = await openApp([], allMoved(), undefined, { moveTemplate: 'Kept/{name:lower}.{ext}' })
		await press('m')
		await moveToOut(wrapper)

		expect(flowOf(wrapper).template.template.value).not.toBeNull()
		expect([flowOf(wrapper).template.folder.value, flowOf(wrapper).template.file.value]).toEqual(['Kept', '{name:lower}.{ext}'])
		expect(sent[0]!.flat().map((file) => file.path)).toEqual(['/Out/Kept/img_2.JPG'])
	})
})

describe('App: the move', () => {
	// spec: MOVE-004.9, MOVE-004.11
	it('takes the moved pictures out of the grid, and Ctrl+Z undoes the latest decision instead', async () => {
		const { wrapper, sent } = await openApp()
		await press('p')
		await press('m')
		expect(opened(wrapper)).toEqual(['IMG_2'])
		await moveToOut(wrapper)

		expect(sent).toHaveLength(1)
		expect(shownNames(wrapper)).toEqual(['IMG_9', 'IMG_10'])
		expect(toastText(wrapper)).toContain('Moved IMG_2 to Out')

		await press('z', { ctrlKey: true })
		expect(decidedRows(wrapper).map((row) => row.flag)).toEqual(['picked'])
		expect(shownNames(wrapper)).toEqual(['IMG_9', 'IMG_10'])
	})

	// spec: MOVE-004.42
	it('sends a sidecar that the folder holds only since it was opened', async () => {
		const { wrapper, sent } = await openApp([], allMoved(), undefined, undefined, [...ENTRIES, listingEntry(40, '/Trip/B/IMG_2.JPG.xmp')])
		await press('m')
		await moveToOut(wrapper)

		expect(sent[0]!.flat().map(({ fileId }) => fileId)).toEqual([1, 40])
	})

	// spec: MOVE-004.11
	it('moves the pictures back by Undo in its toast', async () => {
		const { wrapper, sent } = await openApp()
		await press('m')
		await moveToOut(wrapper)
		await wrapper.findComponent(UndoToast).findAll('button').find((each) => each.text() === 'Undo')!.trigger('click')
		await flushPromises()

		expect(sent).toHaveLength(2)
		expect(shownNames(wrapper)).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
		expect(toastText(wrapper)).toContain('Moved 1 file back')
	})

	// spec: MOVE-004.13
	it('changes nothing when the trash bin is off, and says so', async () => {
		const { wrapper } = await openApp([], async () => {
			throw new TrashBinOffError()
		})
		await press('m')
		await moveToOut(wrapper)

		expect(shownNames(wrapper)).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
		expect(opened(wrapper)).toBeNull()
		expect(toastText(wrapper)).toContain('The Nextcloud trash bin is off')
	})

	// spec: DECISIONS-002.18
	it('offers Reload folder on a failed move', async () => {
		const { wrapper } = await openApp([], async () => {
			throw new Error('stale')
		})
		await press('m')
		await moveToOut(wrapper)

		expect(toastButtons(wrapper)).toContain('Reload folder')
	})

	// spec: DECISIONS-002.18
	it('offers no Reload folder when the trash bin is off', async () => {
		const { wrapper } = await openApp([], async () => {
			throw new TrashBinOffError()
		})
		await press('m')
		await moveToOut(wrapper)

		expect(toastText(wrapper)).toContain('The Nextcloud trash bin is off')
		expect(toastButtons(wrapper)).not.toContain('Reload folder')
	})
})

describe('App: leaving while a move runs', () => {
	// spec: MOVE-004.29
	it('asks before the window closes while the request is out, and not before or after', async () => {
		let release = () => {}
		const { wrapper } = await openApp([], (request) => new Promise((resolve) => {
			release = () => void allMoved()(request).then(resolve)
		}))
		const leave = () => {
			const event = new Event('beforeunload', { cancelable: true })
			window.dispatchEvent(event)
			return event.defaultPrevented
		}
		await press('m')
		flowOf(wrapper).choose('/Out')
		await flushPromises()
		expect(leave()).toBe(false)

		const done = flowOf(wrapper).confirm()
		await flushPromises()
		expect(leave()).toBe(true)
		release()
		await done

		expect(leave()).toBe(false)
	})
})

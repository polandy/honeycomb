// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListedAccess } from '../../src/logic/writability.ts'
import type { AppWrapper } from './app-cull.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import PickRestButton from '../../src/components/PickRestButton.vue'
import RejectRestButton from '../../src/components/RejectRestButton.vue'
import SeriesCompare from '../../src/components/SeriesCompare.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { decidedFlags, mountApp, openCull, SET } from './app-cull.ts'
import { DialogStub } from './components/stubs.ts'
import { listingEntry } from './logic/listing-entries.ts'

const SHOTS = [
	listingEntry(1, '/Trip/IMG_1.JPG', { captureTime: 100 }),
	listingEntry(2, '/Trip/IMG_2.JPG', { captureTime: 101 }),
	listingEntry(3, '/Trip/IMG_3.JPG', { captureTime: 102 }),
	listingEntry(4, '/Trip/IMG_4.JPG', { captureTime: 200 }),
	listingEntry(5, '/Trip/IMG_5.JPG', { captureTime: 201 }),
]

const WITH_LONE = [...SHOTS, listingEntry(6, '/Trip/IMG_6.JPG', { captureTime: 900 })]

/** The app with the loupe open on the picture at `index`. */
async function openLoupe(index: number) {
	const mounted = mountApp({}, [], { NcDialog: DialogStub, SeriesCompare: false, PhotoLoupe: false })
	await openCull(mounted.wrapper, SET, SHOTS)
	mounted.wrapper.findComponent(PhotoGrid).vm.$emit('open', index)
	await flushPromises()
	return mounted
}

async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

const compare = (wrapper: AppWrapper) => wrapper.findComponent(SeriesCompare)
const toastText = (wrapper: AppWrapper) => wrapper.findComponent(UndoToast).text()
const shown = (wrapper: AppWrapper) => compare(wrapper).props('series')?.members.map((picture: { baseName: string }) => picture.baseName) ?? null
/** The loupe's status line. */
const statusText = (wrapper: AppWrapper) => wrapper.findComponent(PhotoLoupe).props('status')?.text
/** The name of the picture the loupe shows. */
function inLoupe(wrapper: AppWrapper) {
	const loupe = wrapper.findComponent(PhotoLoupe)
	return loupe.props('pictures')[loupe.props('index')]!.baseName
}

enableAutoUnmount(afterEach)

describe('App: the series compare opened from the loupe', () => {
	// spec: LOUPE-001.25, SERIES-001.24
	it('opens on the loupe\'s series by N inside the loupe and returns on the active picture by Esc', async () => {
		const { wrapper } = await openLoupe(1)
		await press('n')

		expect(shown(wrapper)).toEqual(['IMG_1', 'IMG_2', 'IMG_3'])
		expect(compare(wrapper).props()).toMatchObject({ oneSeries: true, active: 1, container: '.photo-loupe' })
		await press('ArrowRight')
		await press('Escape')
		expect(compare(wrapper).exists()).toBe(false)
		expect(inLoupe(wrapper)).toBe('IMG_3')
	})

	// spec: SERIES-001.24
	it('lands on the first picture after the series on Shift+P', async () => {
		const { wrapper } = await openLoupe(1)
		await press('n')
		await press('P', { shiftKey: true })

		expect(compare(wrapper).exists()).toBe(false)
		expect(inLoupe(wrapper)).toBe('IMG_4')
	})

	// spec: SERIES-001.24
	it('stays on the picked picture when no picture follows the series', async () => {
		const { wrapper } = await openLoupe(3)
		await press('n')
		await press('ArrowRight')
		await press('P', { shiftKey: true })

		expect(inLoupe(wrapper)).toBe('IMG_5')
	})

	// spec: SERIES-001.6
	it('opens on every series from the grid, in the page', async () => {
		const { wrapper } = await openLoupe(1)
		await press('Escape')
		await press('n')

		expect(compare(wrapper).props()).toMatchObject({ oneSeries: false, count: 2, container: 'body' })
	})
})

describe('App: Pick this, reject the rest in the loupe', () => {
	// spec: LOUPE-002.15
	it('picks the shown photo by Shift+P, rejects the rest in one step and lands on the first photo after the series', async () => {
		const { wrapper } = await openLoupe(1)
		await press('P', { shiftKey: true })

		expect(decidedFlags(wrapper, SHOTS)).toEqual(['1 rejected', '2 picked', '3 rejected'])
		expect(toastText(wrapper)).toContain('Picked 1, rejected 2')
		expect(inLoupe(wrapper)).toBe('IMG_4')
		await press('z', { ctrlKey: true })
		expect(decidedFlags(wrapper, SHOTS)).toEqual([])
	})

	// spec: LOUPE-002.15
	it('does the same by the rating row\'s button and stays on the picked photo when no photo follows the series', async () => {
		const { wrapper } = await openLoupe(4)
		await wrapper.findComponent(PickRestButton).trigger('click')
		await flushPromises()

		expect(decidedFlags(wrapper, SHOTS)).toEqual(['4 rejected', '5 picked'])
		expect(inLoupe(wrapper)).toBe('IMG_5')
	})
})

describe('App: Reject the rest in the loupe', () => {
	const FIVE = [1, 2, 3, 4, 5].map((id) => listingEntry(id, `/Trip/IMG_${id}.JPG`, { captureTime: 100 + id }))

	/** The app with the loupe open on the picture at `index` of `entries`. */
	async function openOn(entries: typeof FIVE, index: number, access?: ListedAccess) {
		const mounted = mountApp({}, [], { NcDialog: DialogStub, SeriesCompare: false, PhotoLoupe: false })
		await openCull(mounted.wrapper, SET, entries, access)
		mounted.wrapper.findComponent(PhotoGrid).vm.$emit('open', index)
		await flushPromises()
		return mounted
	}

	const rejectRest = (wrapper: AppWrapper) => wrapper.findComponent(RejectRestButton).trigger('click').then(() => flushPromises())

	// spec: LOUPE-002.33
	it('rejects the 4 others of a series of 5, leaves the shown photo unflagged, says so and takes all back by one undo', async () => {
		const { wrapper } = await openOn(FIVE, 2)
		await rejectRest(wrapper)

		expect(decidedFlags(wrapper, FIVE)).toEqual(['1 rejected', '2 rejected', '4 rejected', '5 rejected'])
		expect(statusText(wrapper)).toBe('Rejected 4 photos')
		await press('z', { ctrlKey: true })
		expect(decidedFlags(wrapper, FIVE)).toEqual([])
	})

	// spec: LOUPE-002.33
	it('lands on the first photo after the series and stays when none follows', async () => {
		const first = await openOn(SHOTS, 1)
		await rejectRest(first.wrapper)
		expect(inLoupe(first.wrapper)).toBe('IMG_4')

		const last = await openOn(SHOTS, 3)
		await rejectRest(last.wrapper)
		expect(decidedFlags(last.wrapper, SHOTS)).toEqual(['5 rejected'])
		expect(inLoupe(last.wrapper)).toBe('IMG_4')
	})

	// spec: LOUPE-002.33
	it('leaves a picked member picked and an already rejected one rejected, and says the one it rejected', async () => {
		const { wrapper } = await openOn(SHOTS, 1)
		wrapper.findComponent(PhotoLoupe).vm.$emit('decide', { kind: 'flag', flag: 'picked' }, wrapper.findComponent(PhotoLoupe).props('pictures')[0])
		await flushPromises()
		await rejectRest(wrapper)

		expect(decidedFlags(wrapper, SHOTS)).toEqual(['1 picked', '3 rejected'])
		expect(statusText(wrapper)).toBe('Rejected IMG_3')
	})

	// spec: LOUPE-002.33
	it('rejects the writable others and reports the read-only one', async () => {
		const mixed = [listingEntry(1, '/Trip/A/IMG_1.JPG', { captureTime: 100 }), listingEntry(2, '/Trip/B/IMG_2.JPG', { captureTime: 101 }), listingEntry(3, '/Trip/B/IMG_3.JPG', { captureTime: 102 })]
		const { wrapper } = await openOn(mixed, 1, { folders: [{ path: '/Trip/A', permissions: 1 }] })
		await rejectRest(wrapper)

		expect(decidedFlags(wrapper, mixed)).toEqual(['3 rejected'])
		expect(statusText(wrapper)).toBe('Rejected IMG_3; 1 photo not changed: read only')
	})
})

describe('App: Pick this, reject the rest in the grid', () => {
	/** The app's grid on the shots and a lone photo, focused on the picture at `index`. */
	async function openGrid(index: number) {
		const mounted = mountApp({}, [], { NcDialog: DialogStub, SeriesCompare: false })
		await openCull(mounted.wrapper, SET, WITH_LONE)
		mounted.grid.focused = index
		return mounted
	}

	// spec: KEYS-001.13
	it('picks the focused photo by Shift+P, rejects the rest of its series in one step that one undo takes back', async () => {
		const { wrapper } = await openGrid(1)
		await press('P', { shiftKey: true })

		expect(decidedFlags(wrapper, WITH_LONE)).toEqual(['1 rejected', '2 picked', '3 rejected'])
		expect(toastText(wrapper)).toBe('Picked 1, rejected 2·Undo')
		await press('z', { ctrlKey: true })
		expect(decidedFlags(wrapper, WITH_LONE)).toEqual([])
	})

	// spec: KEYS-001.13
	it('rejects another picked photo of the series too and says so', async () => {
		const { wrapper, grid } = await openGrid(0)
		await press('p')
		grid.focused = 2
		await press('P', { shiftKey: true })

		expect(decidedFlags(wrapper, WITH_LONE)).toEqual(['1 rejected', '2 rejected', '3 picked'])
		expect(toastText(wrapper)).toBe('Picked 1, rejected 2·Undo')
		await press('z', { ctrlKey: true })
		expect(decidedFlags(wrapper, WITH_LONE)).toEqual(['1 picked'])
	})

	// spec: KEYS-001.13
	it('decides nothing and only gives a short hint by Shift+P on a photo outside a series', async () => {
		const { wrapper } = await openGrid(5)
		await press('P', { shiftKey: true })

		expect(decidedFlags(wrapper, WITH_LONE)).toEqual([])
		expect(toastText(wrapper)).toBe('Not in a series · Shift+P picks a photo and rejects the rest of its series')
	})
})

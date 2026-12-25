// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../../src/logic/decision.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { LoupeCounter } from '../../../src/logic/immich-paging.ts'
import type { Pixel } from '../fake-canvas-2d.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeStage from '../../../src/components/LoupeStage.vue'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { formatDateTime } from '../../../src/shared/l10n.ts'
import { exposed, fakeEditContext, photo } from '../edit/edit-fakes.ts'
import { mountWithEdit, withFrames } from '../edit/mount-edit.ts'
import { useCanvas2d } from '../fake-canvas-2d.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { pointer, tap } from './loupe-pointer.ts'
import { ActionsStub } from './stubs.ts'

withFrames()

const SIZE = { width: 3000, height: 2000 }
const TAKEN = 1_789_411_320
const PICTURES = [photo(1), photo(2, { ...SIZE, captureTime: TAKEN }), photo(3), pictureOf(listingEntry(4, '/P/CLIP_4.MP4', { mime: 'video/mp4', captureTime: TAKEN }))]
/** The levels of each photo, by the photo's name. */
const RED: Readonly<Record<string, number>> = { IMG_1: 0, IMG_2: 128, IMG_3: 255 }

interface Setup {
	index?: number
	state?: string
	info?: { decision: Decision, counter: LoupeCounter | null } | null
	stored?: Map<number, EditSettings>
	pixelOf?: (image: unknown) => Pixel | Error
}

/** The stage over the photos with the stored state of the overlay, its writes recorded. */
async function mountStage({ index = 1, state = 'off', info = { decision: UNDECIDED, counter: null }, stored = new Map(), pixelOf = (image) => [RED[(image as HTMLImageElement).alt] ?? 64, 0, 0, 255] }: Setup = {}) {
	const canvas = useCanvas2d(pixelOf)
	const saved: unknown[] = []
	const { context } = fakeEditContext({ stored, viewState: { info_overlay: state }, saveViewState: async (patch) => void saved.push(patch) })
	const mounted = mountWithEdit(LoupeStage, {
		pictures: PICTURES,
		index,
		imageUrl: (fileId: number, size: number) => `/img/${fileId}/${size}`,
		load: async () => undefined,
		ready: new Set<string>(),
		devicePixelRatio: 1,
		observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
			onSize(1000, 600)
			return () => undefined
		},
		info,
	}, { context })
	await flushPromises()
	const { wrapper } = mounted
	/** The photo's image has loaded. */
	const loads = async (name: string) => {
		const image = wrapper.findAll('img').find((each) => each.attributes('src')?.startsWith(`/img/${name.slice(4)}/`))!
		Object.defineProperties(image.element, { naturalWidth: { value: 600, configurable: true }, naturalHeight: { value: 400, configurable: true } })
		await image.trigger('load')
	}
	return { ...mounted, ...canvas, context, saved, loads, stage: wrapper.find('.loupe-stage'), overlay: () => wrapper.find('.info-overlay'), digest: () => wrapper.find('.info-overlay canvas').attributes('data-histogram') }
}

/** Two fingers at the stage's middle that go down and up again, the second moving by `travel`. */
async function twoFingers(stage: Awaited<ReturnType<typeof mountStage>>['stage'], { travel = 0, ms = 100, third = false } = {}) {
	await pointer(stage, 'pointerdown', { id: 1, x: 400, time: 0 })
	await pointer(stage, 'pointerdown', { id: 2, x: 600, time: 10 })
	if (third) {
		await pointer(stage, 'pointerdown', { id: 3, x: 500, time: 20 })
	}
	await pointer(stage, 'pointermove', { id: 2, x: 600 + travel, time: 30 })
	await pointer(stage, 'pointerup', { id: 2, x: 600 + travel, time: ms })
	await pointer(stage, 'pointerup', { id: 1, x: 400, time: ms })
	if (third) {
		await pointer(stage, 'pointerup', { id: 3, x: 500, time: ms })
	}
}

describe('the info overlay in the loupe', () => {
	// spec: EDIT-009.3, EDIT-009.7
	it('steps by a two-finger tap, which leaves the zoom and pages nothing', async () => {
		const { stage, overlay, saved, wrapper } = await mountStage()
		await twoFingers(stage, { travel: 4 })

		expect(overlay().attributes('data-state')).toBe('histogram')
		expect(saved).toEqual([{ info_overlay: 'histogram' }])
		expect(wrapper.get('img[alt="IMG_2"]').attributes('style')).toContain('scale(1)')
		expect(wrapper.emitted()).not.toHaveProperty('page')
		expect(wrapper.emitted()).not.toHaveProperty('overlays')
	})

	// spec: EDIT-009.3
	it.each([['a pinch', { travel: 200 }, 'scale(2)'], ['three fingers', { third: true }, 'scale(1)'], ['a long touch', { ms: 351 }, 'scale(1)']])('does not step by %s', async (_name, fingers, scale) => {
		const { stage, overlay, saved, wrapper } = await mountStage()
		await twoFingers(stage, fingers)

		expect(wrapper.get('img[alt="IMG_2"]').attributes('style')).toContain(scale)
		expect(overlay().exists()).toBe(false)
		expect(saved).toEqual([])
	})

	// spec: EDIT-009.8
	it('leaves a tap and a swipe on it to the photo', async () => {
		const { wrapper, overlay, stage } = await mountStage({ state: 'details' })
		expect(overlay().classes()).toContain('info-overlay')
		await tap(overlay(), 950, 0)
		expect(wrapper.emitted('page')).toEqual([[1]])

		await pointer(stage, 'pointerdown', { x: 500, y: 500, time: 1000 })
		await pointer(stage, 'pointermove', { x: 500, y: 100, time: 1020 })
		await pointer(stage, 'pointerup', { x: 500, y: 100, time: 1040 })
		expect(wrapper.emitted('swipe')).toEqual([['up']])
	})

	// spec: EDIT-009.6, EDIT-009.7
	it('shows the details of each photo without another key', async () => {
		const { live, overlay } = await mountStage({ state: 'details', info: { decision: { ...UNDECIDED, flag: 'picked', rating: 3 }, counter: null }, stored: new Map([[3, exposed(1)]]) })
		expect(overlay().text()).toContain('2 of 4 | Original')
		expect(overlay().text()).toContain(formatDateTime(TAKEN))
		expect(overlay().text()).toMatch(/Picked\s*·\s*★★★/)

		live.index = 2
		live.info = { decision: UNDECIDED, counter: null }
		await flushPromises()
		expect(overlay().text()).toContain('3 of 4 | Edited')
		expect(overlay().text()).toContain('IMG_3')
		expect(overlay().text()).toContain('Unflagged')
		expect(overlay().text()).not.toContain('IMG_2')
	})

	// spec: EDIT-009.4, EDIT-009.7
	it('counts the shown photo, drops what loads for the photo before, and is an empty panel meanwhile', async () => {
		const { live, loads, digest, overlay, copies } = await mountStage({ state: 'histogram' })
		expect(overlay().find('canvas').exists()).toBe(true)
		expect(digest()).toBeUndefined()

		await loads('IMG_2')
		const second = digest()
		expect(second).toMatch(/^[1-9]\d*-0-0$/)
		expect(copies.at(-1)).toMatchObject({ width: 256, height: 171 })

		live.index = 2
		await flushPromises()
		expect(digest()).toBeUndefined()
		await loads('IMG_2')
		expect(digest()).toBeUndefined()
		await loads('IMG_3')
		expect(digest()).toMatch(/^[1-9]\d*-0-0$/)
		expect(digest()).not.toBe(second)
	})

	it('counts nothing while the histogram is off', async () => {
		const { loads, copies } = await mountStage({ state: 'details' })
		await loads('IMG_2')

		expect(copies).toEqual([])
	})

	// spec: EDIT-009.4
	it('counts the drawn edit of an edited photo', async () => {
		const { copies, digest } = await mountStage({ state: 'histogram', stored: new Map([[2, exposed(1)]]) })
		await flushPromises()

		expect(copies.at(-1)!.image).toBeInstanceOf(HTMLCanvasElement)
		expect(digest()).toMatch(/^[1-9]\d*-0-0$/)
	})

	// spec: EDIT-009.4
	it('draws nothing over a video in the histogram state and reads its details as for a photo', async () => {
		const { overlay, stage, context } = await mountStage({ index: 3, state: 'histogram' })
		expect(stage.find('video').exists()).toBe(true)
		expect(overlay().exists()).toBe(false)

		context.infoOverlay.step()
		await flushPromises()
		expect(overlay().text()).toContain('4 of 4 | Original')
		expect(overlay().text()).toContain('CLIP_4')
		expect(overlay().text()).toContain(formatDateTime(TAKEN))
	})

	it('shows no histogram of a picture the browser lets nobody read, but its details', async () => {
		const { loads, overlay, context } = await mountStage({ state: 'histogram', pixelOf: () => new DOMException('tainted', 'SecurityError') })
		await loads('IMG_2')
		expect(overlay().exists()).toBe(false)

		context.infoOverlay.step()
		await flushPromises()
		expect(overlay().text()).toContain('IMG_2')
	})

	it('takes the place of an Immich photo from the listing, or only their number where it is not known', async () => {
		const { live, overlay } = await mountStage({ state: 'details', info: { decision: UNDECIDED, counter: { position: 10, total: 1200 } } })
		expect(overlay().text()).toContain('10 of 1,200 | Original')

		live.info = { decision: UNDECIDED, counter: { position: null, total: 1200 } }
		await flushPromises()
		expect(overlay().text()).toContain('1,200 photos | Original')
	})

	it('has no overlay and steps nothing where the stage gets no info, as in the series viewer', async () => {
		const { stage, overlay, saved } = await mountStage({ state: 'details', info: null })
		await twoFingers(stage)

		expect(overlay().exists()).toBe(false)
		expect(saved).toEqual([])
	})
})

describe('the button in the title row', () => {
	afterEach(() => vi.unstubAllGlobals())
	const atWidth = (phone: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	const ROW = { name: 'IMG_7', index: 36, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true }

	// spec: EDIT-009.2
	it('steps the same state, is pressed while one is on, and names its key', async () => {
		const { context } = fakeEditContext()
		const { wrapper } = mountWithEdit(LoupeTitleRow, ROW, { context })
		const button = wrapper.get('button[aria-label="Photo info overlay"]')
		expect(button.attributes()).toMatchObject({ 'aria-pressed': 'false', 'data-tip': 'Photo info overlay', 'data-tip-key': 'Shift+I' })
		expect(button.attributes('title')).toBeUndefined()
		expect(button.attributes('aria-haspopup')).toBeUndefined()

		const seen: unknown[] = []
		for (let press = 0; press < 3; press += 1) {
			await button.trigger('click')
			seen.push([context.infoOverlay.state.value, button.attributes('aria-pressed')])
		}
		expect(seen).toEqual([['histogram', 'true'], ['details', 'true'], ['off', 'false']])
	})

	it('is not there on a page without the editing, nor is its entry on a phone', () => {
		for (const phone of [false, true]) {
			atWidth(phone)
			const { wrapper } = mountWithEdit(LoupeTitleRow, ROW, { stubs: { NcActions: ActionsStub } })
			expect(wrapper.find('button[aria-label="Photo info overlay"]').exists()).toBe(false)
			expect(wrapper.get('[data-actions="More"]').text()).toContain('Filmstrip')
			expect(wrapper.get('[data-actions="More"]').text()).not.toContain('Photo info overlay')
		}
	})

	// spec: EDIT-009.2
	it('is an entry of the More menu on a phone, and only there', async () => {
		const entries = (wrapper: ReturnType<typeof mountWithEdit>['wrapper']) => wrapper.findAll('[data-actions="More"] li').filter((item) => item.text() === 'Photo info overlay')
		atWidth(true)
		const { context } = fakeEditContext()
		const { wrapper } = mountWithEdit(LoupeTitleRow, ROW, { context, stubs: { NcActions: ActionsStub } })
		expect(wrapper.find('button[aria-label="Photo info overlay"]').exists()).toBe(false)
		expect(entries(wrapper)).toHaveLength(1)
		await entries(wrapper)[0]!.get('button').trigger('click')
		expect(context.infoOverlay.state.value).toBe('histogram')

		atWidth(false)
		expect(entries(mountWithEdit(LoupeTitleRow, ROW, { context, stubs: { NcActions: ActionsStub } }).wrapper)).toHaveLength(0)
	})
})

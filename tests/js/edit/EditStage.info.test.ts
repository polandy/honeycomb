// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { InfoState } from '../../../src/logic/info-overlay/state.ts'

import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import EditStage from '../../../src/edit/EditStage.vue'
import { pointer } from '../components/loupe-pointer.ts'
import { useCanvas2d } from '../fake-canvas-2d.ts'
import { exposed } from './edit-fakes.ts'
import { fakeStageSize, greySource, mountWithEdit, runFrames, useWebGl, withFrames } from './mount-edit.ts'

withFrames()

const PHOTO = { width: 1200, height: 800 }
const LINES = { position: { index: 1, total: 4 }, edited: true, name: 'IMG_1', captureTime: null, flag: 'unflagged', rating: 0 } as const
const infoOf = (state: InfoState) => ({ state, lines: LINES })

/** The stage of 300 × 300 with one frame drawn and the overlay in the state. */
async function mountStage(state: InfoState, props: Record<string, unknown> = {}) {
	const webgl = useWebGl()
	useCanvas2d()
	const { wrapper, live } = mountWithEdit(EditStage, { name: 'IMG_1', source: greySource(PHOTO), settings: exposed(1), dragging: false, devicePixelRatio: () => 2, observeSize: fakeStageSize().observeSize, info: infoOf(state), ...props })
	const frame = async () => {
		await nextTick()
		runFrames()
		await nextTick()
	}
	/** Each draw since the last ask: whether it was the small sample, and its exposure. */
	let told = 0
	const draws = () => {
		const [offscreen, exposures] = [webgl.offscreen.slice(told), webgl.draws.slice(told).map((draw) => draw.get('u_exposure')![0])]
		told += offscreen.length
		return offscreen.map((small, at) => [small ? 'sample' : 'canvas', exposures[at]])
	}
	await frame()
	return { wrapper, live, webgl, frame, draws, digest: () => wrapper.find('.info-overlay canvas').attributes('data-histogram') }
}

/** Two fingers that go down and up on the element, the second moving by `travel`. */
async function twoFingers(target: Parameters<typeof pointer>[0], travel = 0) {
	await pointer(target, 'pointerdown', { id: 1, x: 100, y: 150, time: 0 })
	await pointer(target, 'pointerdown', { id: 2, x: 200, y: 150, time: 10 })
	await pointer(target, 'pointermove', { id: 2, x: 200 + travel, y: 150, time: 20 })
	await pointer(target, 'pointerup', { id: 2, x: 200 + travel, y: 150, time: 100 })
	await pointer(target, 'pointerup', { id: 1, x: 100, y: 150, time: 100 })
}

describe('the info overlay in Edit', () => {
	// spec: EDIT-009.4
	it('counts a small sample with each rendered frame and draws the photo no second time', async () => {
		const { live, frame, draws, digest, webgl } = await mountStage('histogram')
		expect(draws()).toEqual([['canvas', 1], ['sample', 1]])
		expect(webgl.viewports.at(-1)).toEqual([0, 0, 256, 171])
		expect(digest()).toMatch(/^\d+-\d+-\d+$/)

		live.settings = exposed(2)
		await frame()
		live.settings = exposed(3)
		await frame()
		expect(draws()).toEqual([['canvas', 2], ['sample', 2], ['canvas', 3], ['sample', 3]])
	})

	// spec: EDIT-009.4
	it('counts the original while Before is held and the edit again after', async () => {
		const { live, frame, draws } = await mountStage('histogram')
		draws()
		live.before = true
		await frame()
		expect(draws()).toEqual([['canvas', 0], ['sample', 0]])

		live.before = false
		await frame()
		expect(draws()).toEqual([['canvas', 1], ['sample', 1]])
	})

	it('counts the edit on both sides of the split', async () => {
		const { draws, webgl } = await mountStage('histogram', { split: 0.5 })

		expect(draws()).toEqual([['canvas', 1], ['canvas', 0], ['sample', 1]])
		expect(webgl.scissors.at(-1)).toBeNull()
	})

	it('samples nothing in the other states, and at once when the histogram comes on', async () => {
		const { wrapper, live, draws, digest } = await mountStage('off')
		expect(wrapper.find('.info-overlay').exists()).toBe(false)
		live.info = infoOf('details')
		await nextTick()
		expect(wrapper.get('.info-overlay').text()).toContain('1 of 4 | Edited')
		expect(draws()).toEqual([['canvas', 1]])

		live.info = infoOf('histogram')
		await nextTick()
		expect(draws()).toEqual([['sample', 1]])
		expect(digest()).toMatch(/^\d+-\d+-\d+$/)
	})

	it('is an empty panel while the next photo loads', async () => {
		const { wrapper, live, frame, digest } = await mountStage('histogram')
		live.source = null
		await frame()
		expect(wrapper.find('.info-overlay canvas').exists()).toBe(true)
		expect(digest()).toBeUndefined()

		live.source = greySource(PHOTO)
		await frame()
		expect(digest()).toMatch(/^\d+-\d+-\d+$/)
	})

	it('says that the browser cannot draw when the context is gone as the histogram comes on', async () => {
		const { wrapper, live, webgl } = await mountStage('off')
		webgl.loseSilently()
		live.info = infoOf('histogram')
		await nextTick()

		expect(wrapper.emitted('available')).toEqual([[false]])
	})

	// spec: EDIT-009.3
	it('steps by a two-finger tap and by no pinch, and the picture is sharp again after either', async () => {
		const { wrapper, webgl, frame } = await mountStage('off')
		const stage = wrapper.find('.edit-stage')
		await twoFingers(stage, 100)
		expect(wrapper.get('.edit-stage__photo').attributes('style')).toContain('scale(2)')
		expect(wrapper.emitted('stepInfo')).toBeUndefined()

		await twoFingers(stage, 4)
		await frame()
		expect(wrapper.emitted('stepInfo')).toHaveLength(1)
		expect(wrapper.get('.edit-stage__photo').attributes('style')).toContain('scale(2)')
		expect(webgl.viewports.at(-1)).toEqual([0, 0, 1200, 800])
	})

	// spec: EDIT-005.9, EDIT-009.3
	it('never steps in the crop tool, where a pinch after the tap still zooms', async () => {
		const { wrapper } = await mountStage('off', { cropping: true })
		const overlay = wrapper.find('.crop-overlay')
		await twoFingers(overlay)
		await twoFingers(overlay, 100)

		expect(wrapper.get('.edit-stage__photo').attributes('style')).toContain('scale(2)')
		expect(wrapper.emitted('stepInfo')).toBeUndefined()
	})

	// spec: EDIT-009.8
	it('moves the Before label to the bottom while a state is on', async () => {
		const { wrapper, live } = await mountStage('off', { split: 0.5 })
		const top = () => wrapper.get<HTMLElement>('.split-handle__label--before').element.style.top
		expect(top()).toBe('50px')

		live.info = infoOf('details')
		await nextTick()
		expect(top()).toBe('250px')
	})
})

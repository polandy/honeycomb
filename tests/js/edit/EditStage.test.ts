// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Faults } from './fake-webgl.ts'

import { describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import EditStage from '../../../src/edit/EditStage.vue'
import { pointer } from '../components/loupe-pointer.ts'
import { exposed, NO_CHANGE } from './edit-fakes.ts'
import { fakeStageSize, greySource, mountWithEdit, runFrames, useWebGl, withFrames } from './mount-edit.ts'

const PHOTO = { width: 1200, height: 800 }
withFrames()

/** The stage of 300 × 300 on a screen of two device pixels per CSS pixel. */
function mountStage(props: Record<string, unknown> = {}, faults: Faults | null = {}) {
	const webgl = useWebGl(faults)
	const room = fakeStageSize()
	const { wrapper, live, close } = mountWithEdit(EditStage, { name: 'IMG_1', source: greySource(PHOTO), settings: NO_CHANGE, dragging: false, devicePixelRatio: () => 2, observeSize: room.observeSize, ...props }, { slots: { default: (slot) => h('p', { class: 'waiting' }, JSON.stringify(slot)) } })
	const canvas = () => wrapper.get('canvas')
	const pixels = () => webgl.viewports.at(-1)?.slice(2)
	return { wrapper, live, close, webgl, room, canvas, pixels, stage: wrapper.find('.edit-stage'), exposed: wrapper.vm as InstanceType<typeof EditStage> }
}

describe('EditStage', () => {
	it('fits the photo into its room and names it, showing what waits until the first frame', async () => {
		const { wrapper, exposed: view, canvas, pixels } = mountStage()
		await nextTick()

		expect(wrapper.get('.waiting').text()).toBe('{"size":{"width":300,"height":300}}')
		expect(canvas().classes()).toContain('edit-stage__photo--waiting')
		expect(view.settled).toBe(false)
		runFrames()
		await nextTick()

		expect(wrapper.find('.waiting').exists()).toBe(false)
		expect(canvas().classes()).not.toContain('edit-stage__photo--waiting')
		expect(canvas().attributes()).toMatchObject({ role: 'img', 'aria-label': 'IMG_1' })
		expect(canvas().attributes('style')).toContain('width: 300px; height: 200px')
		expect(view.settled).toBe(true)
		expect(pixels()).toEqual([600, 400])
	})

	// spec: EDIT-002.11
	it('draws one device pixel per CSS pixel while a slider is dragged and the full ratio after it', async () => {
		const { live, pixels } = mountStage()
		runFrames()

		live.dragging = true
		live.settings = exposed(1)
		await nextTick()
		runFrames()
		expect(pixels()).toEqual([300, 200])

		live.dragging = false
		await nextTick()
		runFrames()
		expect(pixels()).toEqual([600, 400])
	})

	it('draws a burst of changes with one frame', async () => {
		const { live, webgl } = mountStage()
		runFrames()
		const before = webgl.draws.length

		for (const exposure of [0.1, 0.2, 0.3]) {
			live.settings = exposed(exposure)
			await nextTick()
		}

		expect(runFrames()).toBe(1)
		expect(webgl.draws).toHaveLength(2 * before)
	})

	it('never draws more pixels than the photo has', () => {
		const { pixels } = mountStage({ source: greySource({ width: 150, height: 100 }) })
		runFrames()

		expect(pixels()).toEqual([150, 100])
	})

	it('waits for its pixels and for its room', async () => {
		const { live, exposed: view, webgl, room } = mountStage({ source: null })
		expect(runFrames()).toBe(0)
		expect(view.settled).toBe(true)
		room.resize(0, 0)
		live.source = greySource(PHOTO)
		await nextTick()
		runFrames()
		expect(webgl.draws).toEqual([])

		room.resize(600, 600)
		await nextTick()
		runFrames()

		expect(webgl.viewports.at(-1)?.slice(2)).toEqual([1200, 800])
	})

	it('zooms by a pinch at a coarser ratio, pans, and goes back to fit below it', async () => {
		const { stage, canvas, pixels } = mountStage()
		runFrames()
		await pointer(stage, 'pointerdown', { id: 1, x: 100, y: 150, time: 0 })
		await pointer(stage, 'pointerdown', { id: 2, x: 200, y: 150, time: 10 })
		await pointer(stage, 'pointermove', { id: 2, x: 300, y: 150, time: 20 })
		runFrames()
		expect(pixels()).toEqual([600, 400])
		expect(canvas().attributes('style')).toContain('scale(2)')

		await pointer(stage, 'pointerup', { id: 2, x: 300, y: 150, time: 30 })
		await pointer(stage, 'pointerup', { id: 1, x: 100, y: 150, time: 40 })
		runFrames()
		expect(pixels()).toEqual([1200, 800])

		const zoomedStyle = canvas().attributes('style')
		await pointer(stage, 'pointerdown', { id: 3, x: 150, y: 150, time: 1000, kind: 'mouse' })
		await pointer(stage, 'pointermove', { id: 3, x: 110, y: 150, time: 1010, kind: 'mouse' })
		await pointer(stage, 'pointermove', { id: 3, x: 90, y: 150, time: 1020, kind: 'mouse' })
		await pointer(stage, 'pointercancel', { id: 3, x: 90, y: 150, time: 1030, kind: 'mouse' })
		expect(canvas().attributes('style')).not.toBe(zoomedStyle)
		expect(canvas().attributes('style')).toContain('scale(2)')
	})

	it('switches between fit and 100 % and starts the next photo at fit', async () => {
		const { exposed: view, live, canvas } = mountStage()
		view.toggleZoom()
		await nextTick()
		expect(canvas().attributes('style')).toContain('scale(2)')
		view.toggleZoom()
		await nextTick()
		expect(canvas().attributes('style')).toContain('scale(1)')

		view.toggleZoom()
		live.source = null
		await nextTick()
		live.source = greySource(PHOTO)
		await nextTick()
		expect(canvas().attributes('style')).toContain('scale(1)')
	})

	it('keeps the sharper picture off a device whose textures are too small for it', async () => {
		const { live, wrapper, webgl } = mountStage({ source: greySource({ width: 60, height: 40 }) }, { maxTexture: 100 })
		runFrames()
		const uploads = webgl.uploads.length
		live.source = greySource({ width: 120, height: 80 })
		await nextTick()
		runFrames()

		expect(webgl.uploads).toHaveLength(uploads)
		expect(wrapper.emitted('available')).toBeUndefined()
	})

	// spec: EDIT-002.12
	it('says that the browser cannot draw without WebGL2, and when it takes the context away', async () => {
		expect(mountStage({}, null).wrapper.emitted('available')).toEqual([[false]])

		vi.restoreAllMocks()
		const { wrapper, canvas } = mountStage()
		await canvas().trigger('webglcontextlost')
		await canvas().trigger('webglcontextrestored')
		expect(wrapper.emitted('available')).toEqual([[false], [true]])
	})

	describe('with a crop', () => {
		const CROPPED = { ...NO_CHANGE, crop: { cx: 100, cy: 0, w: 400, h: 200, angle: 0 } }
		const cropping = { settings: CROPPED, cropping: true }

		// spec: EDIT-005.7
		it('shows the cropped photo in every other tool and no frame', async () => {
			const { wrapper, canvas } = mountStage({ settings: CROPPED })
			await nextTick()

			expect(canvas().attributes('style')).toContain('width: 300px; height: 150px')
			expect(wrapper.find('.crop-overlay').exists()).toBe(false)
		})

		it('shows the whole photo in the crop tool, with room for the handles, and the frame on it', async () => {
			const { wrapper, canvas, webgl } = mountStage(cropping)
			await nextTick()
			runFrames()

			expect(canvas().attributes('style')).toContain('width: 244px')
			const frame = wrapper.get<HTMLElement>('.crop-overlay__frame').element.style
			const scale = 244 / 1200
			expect(parseFloat(frame.width)).toBeCloseTo(400 * scale, 3)
			expect(parseFloat(frame.left)).toBeCloseTo(150 + (100 - 200) * scale, 3)
			expect(webgl.draws.at(-1)?.get('u_cropSize')).toEqual([400, 200])
		})

		// spec: EDIT-005.5
		it('turns the canvas and gives the photo its new shape without loading it again', async () => {
			const { canvas, webgl, live } = mountStage()
			runFrames()
			const uploads = webgl.uploads.length

			live.orientation = 6
			await nextTick()
			runFrames()

			expect(canvas().attributes('style')).toContain('width: 300px; height: 200px')
			expect(canvas().attributes('style')).toContain('matrix(0, 1, -1, 0, 0, 0)')
			live.settings = { ...NO_CHANGE, crop: { cx: 0, cy: 100, w: 200, h: 400, angle: 0 } }
			await nextTick()
			runFrames()
			// The frame stands upright on the turned photo, so it lies on the pixels.
			expect(webgl.draws.at(-1)?.get('u_cropSize')).toEqual([400, 200])
			expect(canvas().attributes('style')).toContain('width: 300px; height: 150px')
			expect(webgl.uploads).toHaveLength(uploads)
		})

		// spec: EDIT-002.11
		it('draws one device pixel per CSS pixel while the frame is dragged', async () => {
			const { live, pixels } = mountStage(cropping)
			runFrames()
			const full = pixels()!

			live.dragging = true
			await nextTick()
			runFrames()

			expect(full[0]).toBe(488)
			expect(pixels()![0]).toBe(244)
		})

		it('pinches the photo under the frame with two fingers and leaves one finger to the frame', async () => {
			const { wrapper, canvas } = mountStage(cropping)
			await nextTick()
			const overlay = wrapper.find('.crop-overlay')
			await pointer(overlay, 'pointerdown', { id: 1, x: 100, y: 150, time: 0 })
			await pointer(overlay, 'pointerdown', { id: 2, x: 200, y: 150, time: 10 })
			await pointer(overlay, 'pointermove', { id: 2, x: 300, y: 150, time: 20 })
			const zoomed = canvas().attributes('style')
			expect(zoomed).toContain('scale(2)')
			expect(wrapper.emitted('crop')).toBeUndefined()

			await pointer(overlay, 'pointerup', { id: 2, x: 300, y: 150, time: 30 })
			await pointer(overlay, 'pointerup', { id: 1, x: 100, y: 150, time: 40 })
			await pointer(overlay, 'pointerdown', { id: 3, x: 5, y: 5, time: 1000 })
			await pointer(overlay, 'pointermove', { id: 3, x: 90, y: 90, time: 1010 })
			await pointer(overlay, 'pointerup', { id: 3, x: 90, y: 90, time: 1020 })
			expect(canvas().attributes('style')).toBe(zoomed)
		})

		it('goes back to the fitted photo when the tool changes', async () => {
			const { live, canvas, exposed: view } = mountStage()
			runFrames()
			view.toggleZoom()
			await nextTick()
			expect(canvas().attributes('style')).not.toContain('scale(1)')

			live.cropping = true
			await nextTick()

			expect(canvas().attributes('style')).toContain('scale(1)')
		})
	})

	it('frees its textures and stops drawing when it closes', () => {
		const { close, webgl, room } = mountStage()
		runFrames()
		expect(webgl.textures.size).toBeGreaterThan(0)

		close()

		expect(webgl.textures.size).toBe(0)
		expect(room.watchers.size).toBe(0)
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Faults } from './fake-webgl.ts'

import { describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import EditStage from '../../../src/edit/EditStage.vue'
import { pointer } from '../components/loupe-pointer.ts'
import { fakeScheduler } from '../fake-scheduler.ts'
import { exposed, NO_CHANGE } from './edit-fakes.ts'
import { fakeStageSize, greySource, mountWithEdit, runFrames, useWebGl, withFrames } from './mount-edit.ts'

const PHOTO = { width: 1200, height: 800 }
withFrames()

/** The stage of 300 × 300 on a screen of two device pixels per CSS pixel. */
function mountStage(props: Record<string, unknown> = {}, faults: Faults | null = {}) {
	const webgl = useWebGl(faults)
	const room = fakeStageSize()
	const scheduler = fakeScheduler()
	const { wrapper, live, close } = mountWithEdit(EditStage, { name: 'IMG_1', source: greySource(PHOTO), settings: NO_CHANGE, dragging: false, before: false, split: null, schedule: scheduler.schedule, devicePixelRatio: () => 2, observeSize: room.observeSize, ...props }, { slots: { default: (slot) => h('p', { class: 'waiting' }, JSON.stringify(slot)) } })
	const canvas = () => wrapper.get('canvas')
	const pixels = () => webgl.viewports.at(-1)?.slice(2)
	return { wrapper, live, close, webgl, room, scheduler, canvas, pixels, stage: wrapper.find('.edit-stage'), exposed: wrapper.vm as InstanceType<typeof EditStage> }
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

describe('holding the photo for Before', () => {
	const holds = (wrapper: ReturnType<typeof mountStage>['wrapper']) => (wrapper.emitted('holdPhoto') ?? []).map(([down]) => down)

	// spec: EDIT-004.15
	it('starts after a press of 500 ms and ends on release', async () => {
		const { wrapper, stage, scheduler } = mountStage()
		await pointer(stage, 'pointerdown', { x: 100, y: 150, time: 0 })
		expect(scheduler.timers.map(({ ms }) => ms)).toEqual([500])
		expect(holds(wrapper)).toEqual([])

		scheduler.fire()
		await pointer(stage, 'pointerup', { x: 100, y: 150, time: 900 })

		expect(holds(wrapper)).toEqual([true, false])
	})

	// spec: EDIT-004.15
	it('ends when the pointer is cancelled and when the window loses the focus', async () => {
		const { wrapper, stage, scheduler } = mountStage()
		await pointer(stage, 'pointerdown', { x: 100, y: 150, time: 0 })
		scheduler.fire()
		await pointer(stage, 'pointercancel', { x: 100, y: 150, time: 900 })
		await pointer(stage, 'pointerdown', { x: 100, y: 150, time: 1000 })
		scheduler.fire()
		window.dispatchEvent(new Event('blur'))

		expect(holds(wrapper)).toEqual([true, false, true, false])
	})

	it('ends by a second finger, and a finger that comes first starts nothing', async () => {
		const { wrapper, stage, scheduler } = mountStage()
		await pointer(stage, 'pointerdown', { id: 1, x: 100, y: 150, time: 0 })
		scheduler.fire()
		await pointer(stage, 'pointerdown', { id: 2, x: 200, y: 150, time: 600 })
		expect(holds(wrapper)).toEqual([true, false])

		await pointer(stage, 'pointerup', { id: 2, x: 200, y: 150, time: 700 })
		await pointer(stage, 'pointerup', { id: 1, x: 100, y: 150, time: 800 })
		await pointer(stage, 'pointerdown', { id: 3, x: 100, y: 150, time: 2000 })
		await pointer(stage, 'pointerdown', { id: 4, x: 200, y: 150, time: 2100 })
		scheduler.fire()

		expect(holds(wrapper)).toEqual([true, false])
	})

	it.each([['a drag', 'move'], ['a lost window focus', 'blur']] as const)('never starts after %s', async (_name, way) => {
		const { wrapper, stage, scheduler } = mountStage()
		await pointer(stage, 'pointerdown', { x: 100, y: 150, time: 0 })
		if (way === 'move') {
			await pointer(stage, 'pointermove', { x: 111, y: 150, time: 100 })
		} else {
			window.dispatchEvent(new Event('blur'))
		}
		scheduler.fire()

		expect(holds(wrapper)).toEqual([])
	})

	it('takes a press that moves 10 px, and does not pan while it holds', async () => {
		const { wrapper, stage, scheduler, canvas, exposed: view } = mountStage()
		view.toggleZoom()
		await nextTick()
		const style = canvas().attributes('style')
		await pointer(stage, 'pointerdown', { x: 150, y: 150, time: 0, kind: 'mouse' })
		await pointer(stage, 'pointermove', { x: 160, y: 150, time: 100, kind: 'mouse' })
		const moved = canvas().attributes('style')
		scheduler.fire()
		await pointer(stage, 'pointermove', { x: 60, y: 150, time: 900, kind: 'mouse' })

		expect(holds(wrapper)).toEqual([true])
		expect(moved).not.toBe(style)
		expect(canvas().attributes('style')).toBe(moved)
	})

	// spec: EDIT-004.15
	it('takes the browser\'s timer where none is given', async () => {
		vi.useFakeTimers()
		const { wrapper, stage } = mountStage({ schedule: undefined })
		await pointer(stage, 'pointerdown', { x: 100, y: 150, time: 0 })
		vi.advanceTimersByTime(499)
		expect(holds(wrapper)).toEqual([])
		vi.advanceTimersByTime(1)
		vi.useRealTimers()

		expect(holds(wrapper)).toEqual([true])
	})

	// spec: EDIT-004.15
	it('never starts in the crop tool, and ends when that opens', async () => {
		const { wrapper, live, stage, scheduler } = mountStage()
		await pointer(stage, 'pointerdown', { x: 100, y: 150, time: 0 })
		scheduler.fire()
		live.cropping = true
		await nextTick()
		expect(holds(wrapper)).toEqual([true, false])

		await pointer(stage, 'pointerup', { x: 100, y: 150, time: 700 })
		const { length } = scheduler.timers
		await pointer(stage, 'pointerdown', { x: 100, y: 150, time: 2000 })
		expect(scheduler.timers).toHaveLength(length)
	})

	it('does nothing on the right mouse button', () => {
		const { stage, scheduler } = mountStage()
		stage.element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 2 }))

		expect(scheduler.timers).toEqual([])
	})
})

describe('the unedited picture', () => {
	const settingsOf = (draw: ReadonlyMap<string, readonly number[]> | undefined) => draw?.get('u_exposure')

	// spec: EDIT-004.15
	it('draws the whole photo unedited while Before is held, and the edit again after', async () => {
		const { live, webgl } = mountStage({ settings: exposed(1), split: 0.5 })
		runFrames()
		live.before = true
		await nextTick()
		runFrames()
		expect(settingsOf(webgl.draws.at(-1))).toEqual([0])
		expect(webgl.scissors.at(-1)).toBeNull()

		live.before = false
		await nextTick()
		runFrames()
		expect(webgl.draws.slice(-2).map(settingsOf)).toEqual([[1], [0]])
		expect(webgl.scissors.at(-1)).toEqual([0, 0, 300, 400])
	})

	// spec: EDIT-004.16
	it('keeps the divider where it is on the screen while the photo zooms and pans', async () => {
		const { wrapper, stage, webgl, exposed: view } = mountStage({ split: 0.5 })
		runFrames()
		await nextTick()
		const divider = () => wrapper.get('[role=slider]').attributes('style')
		const atFit = divider()
		expect(atFit).toContain('left: 150px')
		expect(webgl.scissors.at(-1)).toEqual([0, 0, 300, 400])

		view.toggleZoom()
		await nextTick()
		runFrames()
		expect(webgl.scissors.at(-1)).toEqual([0, 0, 600, 800])

		await pointer(stage, 'pointerdown', { x: 200, y: 150, time: 0, kind: 'mouse' })
		await pointer(stage, 'pointermove', { x: 100, y: 150, time: 10, kind: 'mouse' })
		await pointer(stage, 'pointerup', { x: 100, y: 150, time: 20, kind: 'mouse' })
		await nextTick()
		runFrames()

		expect(divider()).toContain('left: 150px')
		expect(webgl.scissors.at(-1)).toEqual([0, 0, 800, 800])
	})

	// spec: EDIT-004.16
	it.each([
		['turned right', 6, [0, 0, 600, 100]],
		['turned left', 8, [0, 300, 600, 100]],
		['upside down', 3, [450, 0, 150, 400]],
		['mirrored', 2, [450, 0, 150, 400]],
		['mirrored and turned', 5, [0, 300, 600, 100]],
	])('leaves the photo unedited left of the divider as the user sees it when it is %s', async (_name, orientation, area) => {
		const { webgl } = mountStage({ split: 0.25, orientation })
		await nextTick()
		runFrames()

		expect(webgl.scissors.at(-1)).toEqual(area)
	})

	it('finds the left half of a turned photo twice as wide as high, whose half is a square', async () => {
		const { webgl } = mountStage({ source: greySource({ width: 800, height: 1600 }), split: 0.5, orientation: 6 })
		await nextTick()
		runFrames()

		expect(webgl.scissors.at(-1)).toEqual([0, 0, 300, 300])
	})

	it('draws the turned crop unedited while Before is held', async () => {
		const { webgl } = mountStage({ settings: { ...exposed(1), crop: { cx: 0, cy: 100, w: 200, h: 400, angle: 0 } }, orientation: 6, before: true })
		await nextTick()
		runFrames()

		expect(settingsOf(webgl.draws.at(-1))).toEqual([0])
		expect(webgl.draws.at(-1)?.get('u_cropSize')).toEqual([400, 200])
	})

	it('draws all edited with the divider at the left end, and all unedited at the right end', async () => {
		const { live, webgl } = mountStage({ split: 0 })
		runFrames()
		expect(webgl.scissors).toEqual([null])

		live.split = 1
		await nextTick()
		runFrames()
		expect(webgl.scissors.at(-1)).toEqual([0, 0, 600, 400])
	})

	it('has no divider without the split, and hears it move', async () => {
		const { wrapper, live } = mountStage()
		runFrames()
		expect(wrapper.find('[role=slider]').exists()).toBe(false)

		live.split = 0.5
		runFrames()
		await nextTick()
		await wrapper.get('[role=slider]').trigger('keydown', { key: 'ArrowRight' })
		expect(wrapper.emitted('split')).toEqual([[0.52]])
	})

	// spec: EDIT-004.16
	it('puts the divider out of sight while Before is held and keeps it, with its focus', async () => {
		const { wrapper, live } = mountStage({ split: 0.5 })
		runFrames()
		await nextTick()
		const slider = wrapper.get<HTMLElement>('[role=slider]')
		document.body.append(wrapper.element)
		slider.element.focus()
		const away = () => wrapper.get('.split-handle').classes('split-handle--away')
		expect(away()).toBe(false)

		live.before = true
		await nextTick()
		expect(away()).toBe(true)
		expect(document.activeElement).toBe(slider.element)

		live.before = false
		await nextTick()
		expect(away()).toBe(false)
		expect(document.activeElement).toBe(slider.element)
		wrapper.element.remove()
	})

	it('starts no press on the divider', async () => {
		const { wrapper, scheduler } = mountStage({ split: 0.5 })
		runFrames()
		await nextTick()
		await pointer(wrapper.find('[role=slider]'), 'pointerdown', { x: 150, y: 150, time: 0 })

		expect(scheduler.timers).toEqual([])
	})
})

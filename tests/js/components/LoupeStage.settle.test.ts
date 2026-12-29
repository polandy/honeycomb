// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LoupeStage from '../../../src/components/LoupeStage.vue'
import { SHARPNESS_METHOD } from '../../../src/logic/sharpness.ts'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { pointer } from './loupe-pointer.ts'

const PICTURES = picturesOf([1, 2].map((id) => listingEntry(id, `/P/IMG_${id}.JPG`, { width: 3000, height: 2000 })))
/** Every photo is sharpest in its top left corner. */
const cornerQuality = () => ({ sharpness: 1, focusTile: 0, method: SHARPNESS_METHOD })

/** The stage before its size is known, with no image loaded; `resize` reports a size. */
function mountUnmeasured(props: Record<string, unknown> = {}) {
	let report = (_width: number, _height: number) => undefined as void
	const wrapper = mount(LoupeStage, {
		props: {
			pictures: PICTURES,
			index: 0,
			imageUrl: (fileId: number, size: number) => `/img/${fileId}/${size}`,
			load: async () => undefined,
			ready: new Set<string>(),
			devicePixelRatio: 1,
			qualityOf: cornerQuality,
			observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
				report = onSize
				return () => undefined
			},
			...props,
		},
	})
	const resize = async (width: number, height: number) => {
		report(width, height)
		await wrapper.vm.$nextTick()
	}
	const shown = (name = 'IMG_1') => wrapper.find(`img[alt="${name}"]`)
	const percent = () => wrapper.emitted('update:zoom')!.at(-1)![0]
	return { wrapper, resize, shown, percent }
}

describe('LoupeStage zoom while the stage settles', () => {
	// spec: LOUPE-001.49
	it('keeps a zoom asked for before the stage has a size and lands on the focus tile once it has one', async () => {
		const { wrapper, resize, shown, percent } = mountUnmeasured()

		expect(wrapper.vm.toggleZoom()).toBe(true)
		await wrapper.vm.$nextTick()
		expect(percent()).toBeNull()
		await resize(1500, 1000)

		expect(shown().attributes('style')).toContain('translate(750px, 500px) scale(2)')
		expect(percent()).toBe(100)
	})

	// spec: LOUPE-001.49
	it('keeps the zoom waiting over a report of an empty stage', async () => {
		const { wrapper, resize, shown } = mountUnmeasured()
		wrapper.vm.toggleZoom()

		await resize(0, 0)
		await resize(1500, 0)
		await resize(1500, 1000)

		expect(shown().attributes('style')).toContain('translate(750px, 500px) scale(2)')
	})

	// spec: LOUPE-001.49
	it('takes a waiting zoom back on the second press, and zooms in or out only from the other state', async () => {
		const { wrapper, resize, shown, percent } = mountUnmeasured()

		expect(wrapper.vm.toggleZoom(true)).toBe(false)
		expect(wrapper.vm.toggleZoom(false)).toBe(true)
		expect(wrapper.vm.toggleZoom(false)).toBe(false)
		expect(wrapper.vm.toggleZoom()).toBe(true)
		await resize(1500, 1000)

		expect(shown().attributes('style')).toContain('translate(0px, 0px) scale(1)')
		expect(percent()).toBeNull()
	})

	// spec: LOUPE-001.49
	it.each([
		['drops a waiting zoom on another picture', false, 'translate(0px, 0px) scale(1)'],
		['carries a waiting zoom to another picture with keepZoom', true, 'translate(750px, 500px) scale(2)'],
	])('%s', async (_title, keepZoom, transform) => {
		const { wrapper, resize, shown } = mountUnmeasured({ keepZoom })
		wrapper.vm.toggleZoom()

		await wrapper.setProps({ index: 1 })
		await resize(1500, 1000)

		expect(shown('IMG_2').attributes('style')).toContain(transform)
	})

	// spec: LOUPE-001.49
	it('stays at 100 % on the same spot when the stage changes its size', async () => {
		const { wrapper, resize, shown, percent } = mountUnmeasured()
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()

		await resize(750, 500)

		expect(shown().attributes('style')).toContain('translate(750px, 500px) scale(4)')
		expect(percent()).toBe(100)
	})

	// spec: LOUPE-001.49
	it('keeps the zoom while the stage is hidden and has no size', async () => {
		const { wrapper, resize, shown, percent } = mountUnmeasured()
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()

		await resize(0, 0)
		await resize(1500, 1000)

		expect(shown().attributes('style')).toContain('translate(750px, 500px) scale(2)')
		expect(percent()).toBe(100)
	})

	// spec: LOUPE-001.49
	it('stays at 100 % when the loaded image has another aspect than the listing said', async () => {
		const { wrapper, resize, shown, percent } = mountUnmeasured({ qualityOf: () => null })
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		const image = shown()
		Object.defineProperties(image.element, { naturalWidth: { value: 2000 }, naturalHeight: { value: 3000 } })

		await image.trigger('load')

		expect(shown().attributes('style')).toContain('translate(0px, 0px) scale(3)')
		expect(percent()).toBe(100)
	})

	// spec: LOUPE-001.49
	it('keeps a spot carried to a photo of another shape when that photo loads, so paging back shows it again', async () => {
		const pictures = picturesOf([
			listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000 }),
			listingEntry(2, '/P/IMG_2.JPG', { width: 2000, height: 3000 }),
		])
		const { wrapper, resize, shown } = mountUnmeasured({ pictures, keepZoom: true })
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		await wrapper.setProps({ index: 1 })
		const image = shown('IMG_2')
		Object.defineProperties(image.element, { naturalWidth: { value: 683 }, naturalHeight: { value: 1024 } })

		await image.trigger('load')
		await wrapper.setProps({ index: 0 })

		expect(shown().attributes('style')).toMatch(/translate\(750(\.\d+)?px, 500(\.\d+)?px\) scale\(2\)/)
	})

	// spec: LOUPE-001.49
	it.each([
		['loads with another aspect than listed', async (image: ReturnType<ReturnType<typeof mountUnmeasured>['shown']>) => {
			Object.defineProperties(image.element, { naturalWidth: { value: 2000 }, naturalHeight: { value: 3000 } })
			await image.trigger('load')
		}, 'scale(2)'],
		['shows while the stage changes its size', async (_image: unknown, resize: (width: number, height: number) => Promise<void>) => resize(1500, 500), 'scale(4)'],
	])('keeps the zoom of the photo it was made on when a photo paged to %s', async (_title, change, scale) => {
		const pictures = picturesOf([
			listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000 }),
			listingEntry(2, '/P/IMG_2.JPG', { width: 6000, height: 1500 }),
		])
		const { wrapper, resize, shown, percent } = mountUnmeasured({ pictures, keepZoom: true })
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		await wrapper.setProps({ index: 1 })

		await change(shown('IMG_2'), resize)
		await wrapper.setProps({ index: 0 })

		expect(shown().attributes('style')).toContain(scale)
		expect(percent()).toBe(100)
	})

	// spec: LOUPE-001.49
	it.each([
		['fits', false, 'translate(0px, 0px) scale(1)'],
		['keeps the zoom with keepZoom on', true, 'translate(750px, 500px) scale(2)'],
	])('%s the next photo when the zoomed one leaves the list and it takes its place', async (_title, keepZoom, transform) => {
		const { wrapper, resize, shown } = mountUnmeasured({ keepZoom })
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		await wrapper.vm.$nextTick()

		await wrapper.setProps({ pictures: PICTURES.slice(1) })

		expect(shown('IMG_2').attributes('style')).toContain(transform)
	})

	// spec: LOUPE-001.49
	it('keeps the zoom when the list comes again with the same photo', async () => {
		const { wrapper, resize, shown } = mountUnmeasured()
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		await wrapper.vm.$nextTick()

		await wrapper.setProps({ pictures: picturesOf([listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000 })]) })

		expect(shown().attributes('style')).toContain('translate(750px, 500px) scale(2)')
	})

	// spec: LOUPE-001.49
	it.each([
		['the photo pinched last after a pinch', 900, 1000, 'scale(3)'],
		['the photo zoomed on first after a two-finger tap', 802, 100, 'scale(2)'],
	])('counts a carried zoom against %s', async (_title, x, time, before) => {
		const pictures = picturesOf([
			listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000 }),
			listingEntry(2, '/P/IMG_2.JPG', { width: 2000, height: 3000 }),
		])
		const { wrapper, resize, shown } = mountUnmeasured({ pictures, keepZoom: true, qualityOf: () => null })
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		await wrapper.setProps({ index: 1 })
		const stage = wrapper.find('.loupe-stage')
		await pointer(stage, 'pointerdown', { id: 1, x: 600, y: 500, time: 0 })
		await pointer(stage, 'pointerdown', { id: 2, x: 800, y: 500, time: 0 })
		await pointer(stage, 'pointermove', { id: 2, x, y: 500, time: 50 })
		await pointer(stage, 'pointerup', { id: 2, x, y: 500, time })
		await pointer(stage, 'pointerup', { id: 1, x: 600, y: 500, time })
		expect(shown('IMG_2').attributes('style')).toContain(before)

		await resize(1000, 1000)

		expect(shown('IMG_2').attributes('style')).toContain('scale(3)')
	})

	// spec: LOUPE-001.49
	it('moves only the spot by a drag on a photo the zoom was carried to', async () => {
		const pictures = picturesOf([
			listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000 }),
			listingEntry(2, '/P/IMG_2.JPG', { width: 2000, height: 3000 }),
		])
		const { wrapper, resize, shown, percent } = mountUnmeasured({ pictures, keepZoom: true, qualityOf: () => null })
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		await wrapper.setProps({ index: 1 })
		const stage = wrapper.find('.loupe-stage')
		await pointer(stage, 'pointerdown', { x: 700, y: 500, time: 0 })
		await pointer(stage, 'pointermove', { x: 700, y: 400, time: 100 })
		await pointer(stage, 'pointerup', { x: 700, y: 400, time: 200 })

		await resize(1000, 1000)
		await wrapper.setProps({ index: 0 })

		expect(shown().attributes('style')).toContain('translate(0px, -100px) scale(3)')
		expect(percent()).toBe(100)
	})

	// spec: LOUPE-001.49
	it('goes on with a drag at the new size when the stage changes under it', async () => {
		const { wrapper, resize, shown } = mountUnmeasured({ qualityOf: () => null })
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		const stage = wrapper.find('.loupe-stage')
		await pointer(stage, 'pointerdown', { x: 700, time: 0 })
		await pointer(stage, 'pointermove', { x: 600, time: 100 })

		await resize(750, 500)
		await pointer(stage, 'pointermove', { x: 500, time: 200 })

		expect(shown().attributes('style')).toContain('translate(-200px, 0px) scale(4)')
	})

	// spec: LOUPE-001.49
	it('goes on with a pinch at the new size when the stage changes under it', async () => {
		const { wrapper, resize, shown } = mountUnmeasured({ qualityOf: () => null })
		await resize(1500, 1000)
		wrapper.vm.toggleZoom()
		const stage = wrapper.find('.loupe-stage')
		await pointer(stage, 'pointerdown', { id: 1, x: 650, y: 300, time: 0 })
		await pointer(stage, 'pointerdown', { id: 2, x: 850, y: 300, time: 0 })

		await resize(750, 500)
		await pointer(stage, 'pointermove', { id: 2, x: 800, y: 300, time: 100 })

		expect(shown().attributes('style')).toContain('translate(68.75px, 12.5px) scale(3)')
	})
})

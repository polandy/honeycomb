// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LoupeStage from '../../../src/components/LoupeStage.vue'
import { SHARPNESS_METHOD } from '../../../src/logic/sharpness.ts'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'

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
})

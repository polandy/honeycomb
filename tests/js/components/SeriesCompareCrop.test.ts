// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { pointer } from './loupe-pointer.ts'
import { mountSeriesCompare } from './mount-compare.ts'

enableAutoUnmount(afterEach)

const PHOTOS = picturesOf([1, 2, 3].map((id) => listingEntry(id, `/Trip/IMG_${id}.JPG`, { width: 3000, height: 2000 })))
const toggle = (wrapper: ReturnType<typeof mountSeriesCompare>) => wrapper.findAll('button').find((found) => found.text() === '100 % crop')!
const crops = (wrapper: ReturnType<typeof mountSeriesCompare>) => wrapper.findAll('.series-compare__crop')
const positions = (wrapper: ReturnType<typeof mountSeriesCompare>) => crops(wrapper).map((crop) => (crop.element as HTMLElement).style.backgroundPosition)

async function mountCropped() {
	const wrapper = mountSeriesCompare({}, PHOTOS)
	await flushPromises()
	await toggle(wrapper).trigger('click')
	return wrapper
}

describe('the series compare\'s 100 % crop', () => {
	// spec: SERIES-001.26
	it('starts off, with the photos fitted', async () => {
		const wrapper = mountSeriesCompare({}, PHOTOS)
		await flushPromises()

		expect(toggle(wrapper).attributes('aria-pressed')).toBe('false')
		expect(crops(wrapper)).toHaveLength(0)
		expect(wrapper.findAll('.series-compare__photo img')).toHaveLength(3)
	})

	// spec: SERIES-001.26
	it('shows every photo at its own pixel size around the same spot, and fits them again when toggled off', async () => {
		const wrapper = await mountCropped()

		expect(toggle(wrapper).attributes('aria-pressed')).toBe('true')
		expect(wrapper.findAll('.series-compare__photo img')).toHaveLength(0)
		expect(crops(wrapper).map((crop) => (crop.element as HTMLElement).style.backgroundImage)).toEqual(['url("/image/1/0")', 'url("/image/2/0")', 'url("/image/3/0")'])
		expect(crops(wrapper).map((crop) => (crop.element as HTMLElement).style.backgroundSize)).toEqual(Array(3).fill('3000px 2000px'))
		expect(positions(wrapper)).toEqual(Array(3).fill('50% 50%'))
		expect(crops(wrapper).map((crop) => crop.attributes('aria-label'))).toEqual(['100 % crop of IMG_1', '100 % crop of IMG_2', '100 % crop of IMG_3'])

		await toggle(wrapper).trigger('click')

		expect(crops(wrapper)).toHaveLength(0)
		expect(wrapper.findAll('.series-compare__photo img')).toHaveLength(3)
	})

	// spec: SERIES-001.26
	it('moves the same spot in every photo while one is dragged, and keeps the spot at the next toggle', async () => {
		const wrapper = await mountCropped()
		const second = crops(wrapper)[1]!

		await pointer(second, 'pointerdown', { x: 500, y: 300, time: 0, kind: 'mouse' })
		await pointer(second, 'pointermove', { x: 400, y: 300, time: 10, kind: 'mouse' })
		await pointer(second, 'pointerup', { x: 400, y: 300, time: 20, kind: 'mouse' })

		const x = 100 * (0.5 + 100 / (3000 - 453))
		expect(positions(wrapper).map((position) => position.split(' ').map(parseFloat))).toEqual(Array(3).fill([expect.closeTo(x, 3), 50]))
		await toggle(wrapper).trigger('click')
		await toggle(wrapper).trigger('click')
		expect(positions(wrapper).map((position) => parseFloat(position))).toEqual(Array(3).fill(expect.closeTo(x, 3)))
	})

	// spec: SERIES-001.26
	it('does not move on a move without a pressed pointer', async () => {
		const wrapper = await mountCropped()

		await pointer(crops(wrapper)[0]!, 'pointermove', { x: 100, y: 100, time: 10, kind: 'mouse' })

		expect(positions(wrapper)).toEqual(Array(3).fill('50% 50%'))
	})

	// spec: SERIES-001.26
	it('lets a drag pass without making the card active, and a plain tap make it active', async () => {
		const wrapper = await mountCropped()
		const first = crops(wrapper)[0]!

		await pointer(first, 'pointerdown', { x: 500, y: 300, time: 0, kind: 'mouse' })
		await pointer(first, 'pointermove', { x: 400, y: 300, time: 10, kind: 'mouse' })
		await pointer(first, 'pointerup', { x: 400, y: 300, time: 20, kind: 'mouse' })
		await wrapper.findAll('.series-compare__photo')[0]!.trigger('click')
		expect(wrapper.emitted('activate')).toBeUndefined()

		await wrapper.findAll('.series-compare__photo')[0]!.trigger('click')
		expect(wrapper.emitted('activate')).toEqual([[0]])
	})
})

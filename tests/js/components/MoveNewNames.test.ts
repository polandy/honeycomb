// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { listingEntry } from '../logic/listing-entries.ts'
import { confirmButton, mountDialogs } from './mount-move-dialogs.ts'

const nameOf = (index: number) => `IMG_${String(index).padStart(4, '0')}`
const LISTED = Array.from({ length: 450 }, (_, index) => listingEntry(index + 1, `/Trip/${nameOf(index + 1)}.JPG`))

/** The dialogs open on 450 pictures moving to /Out, which holds the names of pictures 300 and 400. */
async function bigMove() {
	const mounted = mountDialogs({ listed: LISTED, held: [`${nameOf(300)}.JPG`, `${nameOf(400)}.JPG`] })
	mounted.moving.open(mounted.pictures.value)
	mounted.moving.choose('/Out')
	await flushPromises()
	return mounted
}

describe('MoveSummary: pages of 200', () => {
	// spec: MOVE-005.10
	it('lists the first 200 pictures and Show 200 more, its counts and All conflicts covering every picture', async () => {
		const { wrapper } = await bigMove()
		const files = wrapper.findAll('.move-summary__file')

		expect(files).toHaveLength(200)
		expect(files.at(-1)!.text()).toContain(`${nameOf(200)}.JPG`)
		expect(wrapper.find('.move-summary__more').text()).toBe('Show 200 more')
		expect(wrapper.find('.delete-stats').text()).toBe('450photos450files2conflicts')
		expect(wrapper.find('.move-summary__all').exists()).toBe(true)
		expect(wrapper.findAll('.move-summary__conflict')).toHaveLength(0)
		wrapper.unmount()
	})

	// spec: MOVE-005.10
	it('lists the next 200 per press, the last press the 50 left, and then offers no more', async () => {
		const { wrapper } = await bigMove()

		await wrapper.find('.move-summary__more').trigger('click')
		expect(wrapper.findAll('.move-summary__file')).toHaveLength(400)
		expect(wrapper.findAll('.move-summary__conflict').map((row) => row.text())).toEqual([
			expect.stringContaining(`${nameOf(300)}: a file with this name is already in Out`),
			expect.stringContaining(`${nameOf(400)}: a file with this name is already in Out`),
		])
		expect(wrapper.find('.move-summary__more').text()).toBe('Show 50 more')

		await wrapper.find('.move-summary__more').trigger('click')
		expect(wrapper.findAll('.move-summary__file')).toHaveLength(450)
		expect(wrapper.find('.move-summary__more').exists()).toBe(false)
		wrapper.unmount()
	})

	// spec: MOVE-005.10
	it('settles the conflicts beyond the listed page through All conflicts', async () => {
		const { wrapper } = await bigMove()

		await wrapper.findAll('.move-summary__all .conflict-choice__option').find((option) => option.text() === 'Skip')!.trigger('click')

		expect(wrapper.find('.delete-stats').text()).toBe('450photos448files2conflicts')
		expect(confirmButton(wrapper).text()).toBe('Move 448 files')
		wrapper.unmount()
	})

	it('offers no more for a move of 200 pictures or fewer', async () => {
		const { wrapper, moving, pair, single } = mountDialogs()
		moving.open([pair, single])
		moving.choose('/Out')
		await flushPromises()

		expect(wrapper.findAll('.move-summary__file')).toHaveLength(3)
		expect(wrapper.find('.move-summary__more').exists()).toBe(false)
		wrapper.unmount()
	})
})

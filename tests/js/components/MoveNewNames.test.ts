// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { listingEntry } from '../logic/listing-entries.ts'
import { mountDialogs } from './mount-move-dialogs.ts'

const nameOf = (index: number) => `IMG_${String(index).padStart(4, '0')}`
const LISTED = Array.from({ length: 450 }, (_, index) => listingEntry(index + 1, `/Trip/${nameOf(index + 1)}.JPG`))

const filters = (wrapper: ReturnType<typeof mountDialogs>['wrapper']) => wrapper.findAll('.new-names__filter').map((chip) => chip.text())

/** The dialogs open on 450 pictures moving to /Out, which holds the names of pictures 300 and 400. */
async function bigMove() {
	const mounted = mountDialogs({ listed: LISTED, held: [`${nameOf(300)}.JPG`, `${nameOf(400)}.JPG`] })
	mounted.moving.open(mounted.pictures.value)
	mounted.moving.choose('/Out')
	mounted.moving.go(2)
	await flushPromises()
	return mounted
}

describe('MoveNewNames: pages of 200', () => {
	// spec: MOVE-005.10
	it('lists the first 200 pictures and Show 200 more, its counts and All conflicts covering every picture', async () => {
		const { wrapper } = await bigMove()
		const rows = wrapper.findAll('.new-name__old')

		expect(rows).toHaveLength(200)
		expect(rows.at(-1)!.text()).toBe(nameOf(200))
		expect(wrapper.find('.new-names__more').text()).toBe('Show 200 more')
		expect(filters(wrapper)).toEqual(['All450', 'Conflicts2', 'Not moved0'])
		expect(wrapper.find('.new-names__header').text()).toBe('/Out450 photos · 450 files')
		expect(wrapper.find('.new-names__all').exists()).toBe(true)
		expect(wrapper.findAll('.new-name__clash')).toHaveLength(0)
		wrapper.unmount()
	})

	// spec: MOVE-005.10
	it('lists the next 200 per press, the last press the 50 left, and then offers no more', async () => {
		const { wrapper } = await bigMove()

		await wrapper.find('.new-names__more').trigger('click')
		expect(wrapper.findAll('.new-name__old')).toHaveLength(400)
		expect(wrapper.findAll('.new-name').filter((row) => row.find('.new-name__clash').exists()).map((row) => row.find('.new-name__old').text())).toEqual([nameOf(300), nameOf(400)])
		expect(wrapper.find('.new-names__more').text()).toBe('Show 50 more')

		await wrapper.find('.new-names__more').trigger('click')
		expect(wrapper.findAll('.new-name__old')).toHaveLength(450)
		expect(wrapper.find('.new-names__more').exists()).toBe(false)
		wrapper.unmount()
	})

	// spec: MOVE-005.10
	it('settles the conflicts beyond the listed page through All conflicts', async () => {
		const { wrapper, moving } = await bigMove()

		await wrapper.findAll('.new-names__all .conflict-choice__option').find((option) => option.text() === 'Skip')!.trigger('click')

		expect(filters(wrapper)).toEqual(['All450', 'Conflicts2', 'Not moved2'])
		expect(moving.counts.value.files).toBe(448)
		wrapper.unmount()
	})

	it('offers no more for a move of 200 pictures or fewer', async () => {
		const { wrapper, moving, pair, single } = mountDialogs()
		moving.open([pair, single])
		moving.choose('/Out')
		moving.go(2)
		await flushPromises()

		expect(wrapper.findAll('.new-name')).toHaveLength(2)
		expect(wrapper.find('.new-names__more').exists()).toBe(false)
		wrapper.unmount()
	})
})

const FILTERED = [
	listingEntry(1, '/Trip/IMG_1.JPG'),
	listingEntry(2, '/Trip/IMG_2.JPG'),
	listingEntry(3, '/Shared/IMG_3.JPG'),
]

describe('MoveNewNames: filter chips', () => {
	// spec: MOVE-004.27
	it('counts and lists the conflicts, the photos not moved and all, each in its groups', async () => {
		const { wrapper, moving, pictures } = mountDialogs({ listed: FILTERED, held: ['IMG_1.JPG', 'IMG_2.JPG'], storages: { '/Shared': '/Shared' } })
		const second = pictures.value.find((picture) => picture.baseName === 'IMG_2')!
		moving.open(pictures.value)
		moving.choose('/Out')
		moving.go(2)
		await flushPromises()
		moving.setChoice(second, 'skip')
		await flushPromises()
		const listed = () => wrapper.findAll('.new-names__group').map((group) => [group.find('.new-names__header').text(), group.findAll('.new-name__old').map((name) => name.text())])
		const chip = (label: string) => wrapper.findAll('.new-names__filter').find((each) => each.text().startsWith(label))!

		expect(filters(wrapper)).toEqual(['All3', 'Conflicts2', 'Not moved2'])
		expect(chip('All').attributes('aria-pressed')).toBe('true')

		await chip('Conflicts').trigger('click')
		expect(listed()).toEqual([['/Out2 photos · 2 files', ['IMG_1', 'IMG_2']]])
		expect(chip('Conflicts').attributes('aria-pressed')).toBe('true')

		await chip('Not moved').trigger('click')
		expect(listed()).toEqual([['/Out1 photo · 1 file', ['IMG_2']], ['Not moved1 photo · 1 file', ['IMG_3']]])

		await chip('All').trigger('click')
		expect(listed()).toEqual([['/Out2 photos · 2 files', ['IMG_1', 'IMG_2']], ['Not moved1 photo · 1 file', ['IMG_3']]])
		wrapper.unmount()
	})
})

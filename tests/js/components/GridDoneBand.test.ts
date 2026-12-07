// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { GridDoneOffer } from '../../../src/folders/grid-done-flow.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GridDoneBand from '../../../src/components/GridDoneBand.vue'
import { doneRow, row } from '../logic/folder-fixtures.ts'

const TRIP = row({ fileId: 7, path: '/Photos/Trip' })
const DONE = doneRow({ fileId: 7, path: '/Photos/Trip', done: { by: 'andy', at: Date.UTC(2026, 11, 6, 9) / 1000, photos: 412 } })
const SKITAG = row({ fileId: 8, path: '/Photos/2026-01-12 Skitag', undecided: 19 })

const offer = (change: Partial<GridDoneOffer>): GridDoneOffer => ({ row: TRIP, state: 'complete', undecided: 0, total: 412, next: SKITAG, ...change })

describe('GridDoneBand', () => {
	// spec: FOLDERS-008.16
	it('asks to mark the folder done once every photo is decided, with Not yet and Mark done', async () => {
		const wrapper = mount(GridDoneBand, { props: { offer: offer({}), prompt: true } })
		const prompt = wrapper.find('[data-done-prompt]')

		expect(prompt.attributes('role')).toBe('status')
		expect(prompt.text()).toContain('All 412 photos decided')
		expect(prompt.text()).toContain('Mark this folder done? It leaves the Suggested list. Reopen any time.')
		await prompt.findAll('button').find((each) => each.text() === 'Not yet')!.trigger('click')
		await prompt.findAll('button').find((each) => each.text() === 'Mark done')!.trigger('click')
		expect(wrapper.emitted('notYet')).toHaveLength(1)
		expect(wrapper.emitted('markDone')).toHaveLength(1)
	})

	it('shows nothing while the banner is hidden and the folder is not done', () => {
		expect(mount(GridDoneBand, { props: { offer: offer({}), prompt: false } }).find('[data-done-prompt], [data-done-band]').exists()).toBe(false)
		expect(mount(GridDoneBand, { props: { offer: offer({ state: 'open', undecided: 3 }), prompt: false } }).html()).not.toContain('decided')
	})

	// spec: FOLDERS-008.17, FOLDERS-008.21
	it('shows a done folder\'s done line, its undecided photos and the next suggested folder to open', async () => {
		const wrapper = mount(GridDoneBand, { props: { offer: offer({ row: DONE, state: 'done', undecided: 98 }), prompt: false } })
		const band = wrapper.find('[data-done-band]')

		expect(wrapper.find('[data-done-prompt]').exists()).toBe(false)
		expect(band.text()).toContain('Done 2026-12-06 · by andy')
		expect(band.text()).toContain('98 photos are still undecided. They stay in the grid and can be decided later.')
		expect(band.text()).toContain('Next suggested')
		expect(band.text()).toContain('2026-01-12 Skitag · 19 undecided')
		await band.find('[aria-label="Open next folder"]').trigger('click')
		expect(wrapper.emitted('openNext')).toHaveLength(1)
	})

	// spec: FOLDERS-008.21
	it('names no next folder and offers no Open next folder without one, and says when all are decided', () => {
		const band = mount(GridDoneBand, { props: { offer: offer({ row: DONE, state: 'done', next: null }), prompt: false } }).find('[data-done-band]')

		expect(band.text()).toContain('All 412 photos decided.')
		expect(band.text()).not.toContain('Next suggested')
		expect(band.find('[aria-label="Open next folder"]').exists()).toBe(false)
	})
})

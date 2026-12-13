// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LoupeFolderEnd } from '../../../src/loupe/photo-loupe-props.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LoupeEndCard from '../../../src/components/LoupeEndCard.vue'
import { DONE_OFFER, OPEN_OFFER } from './end-done-offers.ts'

const DOLOMITES: LoupeFolderEnd = { folder: '2026-10-12 Dolomites', previous: null, next: '2026-10-13 Seiser Alm', decided: 42, total: 120 }

/** The end card of the Dolomites folder. */
function mountCard(end: Partial<LoupeFolderEnd>) {
	return mount(LoupeEndCard, { props: { end: { ...DOLOMITES, ...end } } })
}

type Card = ReturnType<typeof mountCard>

const buttons = (wrapper: Card) => wrapper.findAll('button').map((button) => button.text())
/** The button reading `text`, or else the first starting with it. */
function button(wrapper: Card, text: string) {
	const all = wrapper.findAll('button')
	return all.find((each) => each.text() === text) ?? all.find((each) => each.text().startsWith(text))!
}
const variant = (wrapper: Card, text: string) => wrapper.findAllComponents({ name: 'NcButton' }).find((each) => each.text().startsWith(text))!.props('variant')

describe('LoupeEndCard', () => {
	// spec: BROWSE-003.1
	it('offers Next folder as the primary button where Mark done is not offered', () => {
		const wrapper = mountCard({})

		expect(buttons(wrapper)).toEqual(['Next folder: 2026-10-13 Seiser Alm ›', 'Back to the grid'])
		expect(variant(wrapper, 'Next folder')).toBe('primary')
	})

	// spec: BROWSE-003.9, BROWSE-003.10
	it('offers Mark done and open next first, then Mark done, Next folder and Back to the grid, each asking for its own', async () => {
		const wrapper = mountCard({ offer: OPEN_OFFER })

		expect(wrapper.text()).toContain('End of 2026-10-12 Dolomites. 42 of 120 decided.')
		expect(buttons(wrapper)).toEqual(['Mark done and open next ›', 'Mark done', 'Next folder: 2026-10-13 Seiser Alm ›', 'Back to the grid'])
		expect(variant(wrapper, 'Mark done and open next')).toBe('primary')
		expect(variant(wrapper, 'Next folder')).toBe('secondary')
		for (const text of ['Mark done and open next', 'Mark done', 'Next folder', 'Back to the grid']) {
			await button(wrapper, text).trigger('click')
		}
		expect(['markDoneNext', 'markDone', 'next', 'grid'].map((name) => wrapper.emitted(name)?.length)).toEqual([1, 1, 1, 1])
	})

	// spec: BROWSE-003.17
	it('offers Previous folder before Next folder and asks for the previous folder on a press', async () => {
		const wrapper = mountCard({ previous: '2026-10-11 Lake' })

		expect(buttons(wrapper)).toEqual(['Previous folder: 2026-10-11 Lake ‹', 'Next folder: 2026-10-13 Seiser Alm ›', 'Back to the grid'])
		await button(wrapper, 'Previous folder').trigger('click')
		expect(wrapper.emitted('previous')).toHaveLength(1)
	})

	// spec: BROWSE-003.17
	it('offers Previous folder at the end of the library, before Back to the grid', () => {
		expect(buttons(mountCard({ previous: '2026-10-11 Lake', next: null }))).toEqual(['Previous folder: 2026-10-11 Lake ‹', 'Back to the grid'])
	})

	// spec: BROWSE-003.10
	it('shows the pressed Mark done busy while the write runs', async () => {
		const wrapper = mountCard({ offer: OPEN_OFFER })
		await button(wrapper, 'Mark done').trigger('click')
		await wrapper.setProps({ end: { ...DOLOMITES, offer: OPEN_OFFER, busy: true } })

		expect(buttons(wrapper)).toEqual(['Mark done and open next ›', 'Marking…', 'Next folder: 2026-10-13 Seiser Alm ›', 'Back to the grid'])
		expect(wrapper.find('button[aria-busy="true"]').text()).toBe('Marking…')
	})

	// spec: BROWSE-003.11
	it('shows a done folder\'s done line with Reopen instead of Mark done, Next folder primary', async () => {
		const wrapper = mountCard({ offer: DONE_OFFER })

		expect(wrapper.text()).toContain('Done 2026-11-02 · by Andy')
		expect(buttons(wrapper)).toEqual(['Reopen', 'Next folder: 2026-10-13 Seiser Alm ›', 'Back to the grid'])
		expect(variant(wrapper, 'Next folder')).toBe('primary')
		await button(wrapper, 'Reopen').trigger('click')
		expect(wrapper.emitted('reopen')).toHaveLength(1)
	})

	// spec: BROWSE-003.12
	it('offers Mark done and Back to the grid at the end of the library', () => {
		const wrapper = mountCard({ next: null, offer: OPEN_OFFER })

		expect(wrapper.text()).toContain('End of the library.')
		expect(buttons(wrapper)).toEqual(['Mark done', 'Back to the grid'])
	})

	// spec: BROWSE-003.18
	it('shows the bar of rejected, unflagged and picked in Cull in place of the decided count, its buttons in the card', () => {
		const wrapper = mountCard({ offer: OPEN_OFFER, flags: { rejected: 40, unflagged: 78, picked: 2 } })

		expect(wrapper.find('.loupe-end-card__text').text()).toBe('End of 2026-10-12 Dolomites.')
		expect(wrapper.text()).not.toContain('decided')
		expect(wrapper.findAll('.flag-split__word').map((word) => word.text())).toEqual(['40 rejected', '78 unflagged', '2 picked'])
		expect(wrapper.find('.flag-split__stay').text()).toBe('80 of 120 photos stay')
		expect(wrapper.find('.loupe-end-card__actions').findAll('button').map((each) => each.text())).toEqual(['Mark done and open next ›', 'Mark done', 'Next folder: 2026-10-13 Seiser Alm ›', 'Back to the grid'])
	})

	// spec: BROWSE-003.18
	it('shows the bar at the end of the library too', () => {
		const wrapper = mountCard({ next: null, flags: { rejected: 0, unflagged: 120, picked: 0 } })

		expect(wrapper.find('.loupe-end-card__text').text()).toBe('End of the library.')
		expect(wrapper.find('.flag-split__stay').text()).toBe('120 of 120 photos stay')
	})

	// spec: BROWSE-003.19
	it('ends a folder set of several folders with their number, the three counts and Back to the grid', async () => {
		const wrapper = mountCard({ folder: '', next: null, folders: 3, flags: { rejected: 4, unflagged: 5, picked: 1 } })

		expect(wrapper.find('.loupe-end-card__text').text()).toBe('End of 3 folders.')
		expect(wrapper.findAll('.flag-split__word').map((word) => word.text())).toEqual(['4 rejected', '5 unflagged', '1 picked'])
		expect(buttons(wrapper)).toEqual(['Back to the grid'])
		await button(wrapper, 'Back to the grid').trigger('click')
		expect(wrapper.emitted('grid')).toHaveLength(1)
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EndDoneOffer } from '../../../src/logic/grid-done.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GridEndRow from '../../../src/components/GridEndRow.vue'
import { DONE_OFFER, OPEN_OFFER } from './end-done-offers.ts'

const FOLDER = '2026-10-12 Dolomites'
const NEXT = '2026-10-13 Seiser Alm'

/** The end row of the Dolomites folder. */
function mountRow(next: string | null, offer: EndDoneOffer | null = null, busy = false, previous: string | null = null) {
	return mount(GridEndRow, { props: { folder: FOLDER, previous, next, offer, busy } })
}

type Row = ReturnType<typeof mountRow>

const buttons = (wrapper: Row) => wrapper.findAll('button').map((button) => button.text())
/** The button reading `text`, or else the first starting with it. */
function button(wrapper: Row, text: string) {
	const all = wrapper.findAll('button')
	return all.find((each) => each.text() === text) ?? all.find((each) => each.text().startsWith(text))!
}
const variant = (wrapper: Row, text: string) => wrapper.findAllComponents({ name: 'NcButton' }).find((each) => each.text().startsWith(text))!.props('variant')

describe('GridEndRow', () => {
	// spec: BROWSE-003.27
	it('says no open folder is left when only done folders follow, offering no next button', () => {
		const wrapper = mount(GridEndRow, { props: { folder: FOLDER, next: null, restDone: true } })

		expect(wrapper.text()).toContain('No open folder is left.')
		expect(buttons(wrapper)).toEqual([])
	})

	// spec: BROWSE-003.4, GRID-001.36
	it('reads End of the folder with Next folder and its key, asking for the next folder on a press', async () => {
		const wrapper = mountRow(NEXT)

		expect(wrapper.text()).toMatch(/^End of 2026-10-12 Dolomites\s*Next folder: 2026-10-13 Seiser Alm ›\s*Alt\+↓$/)
		expect(wrapper.find('button kbd').text()).toBe('Alt+↓')
		await wrapper.find('button').trigger('click')
		expect(wrapper.emitted('next')).toHaveLength(1)
	})

	// spec: BROWSE-003.17
	it('offers Previous folder with Alt+↑ before Next folder, and none at the first folder', async () => {
		const wrapper = mountRow(NEXT, null, false, '2026-10-11 Lake')

		expect(buttons(wrapper)).toEqual(['Previous folder: 2026-10-11 Lake ‹ Alt+↑', 'Next folder: 2026-10-13 Seiser Alm › Alt+↓'])
		await button(wrapper, 'Previous folder').trigger('click')
		expect(wrapper.emitted('previous')).toHaveLength(1)
		expect(buttons(mountRow(NEXT))).toEqual(['Next folder: 2026-10-13 Seiser Alm › Alt+↓'])
	})

	// spec: GRID-001.36
	it('is a row of the grid headed by one cell holding its buttons, so the grid has no stray children and no extra photo cell', () => {
		const wrapper = mountRow(NEXT, OPEN_OFFER)

		expect(wrapper.attributes('role')).toBe('row')
		expect(wrapper.findAll('[role="gridcell"]')).toHaveLength(0)
		expect(wrapper.findAll('[role="rowheader"]')).toHaveLength(1)
		expect(wrapper.findAll('[role="rowheader"] button')).toHaveLength(3)
	})

	// spec: BROWSE-003.9, BROWSE-003.10
	it('offers Mark done and open next first, with its key, then Mark done and Next folder, each asking for its own', async () => {
		const wrapper = mountRow(NEXT, OPEN_OFFER)

		expect(buttons(wrapper)).toEqual(['Mark done and open next › Alt+Shift+↓', 'Mark done', 'Next folder: 2026-10-13 Seiser Alm › Alt+↓'])
		expect(variant(wrapper, 'Mark done and open next')).toBe('primary')
		expect(variant(wrapper, 'Next folder')).toBe('secondary')
		await button(wrapper, 'Mark done and open next').trigger('click')
		await button(wrapper, 'Mark done').trigger('click')
		await button(wrapper, 'Next folder').trigger('click')
		expect(Object.keys(wrapper.emitted())).toEqual(expect.arrayContaining(['markDoneNext', 'markDone', 'next']))
		expect([wrapper.emitted('markDoneNext'), wrapper.emitted('markDone'), wrapper.emitted('next')].map((each) => each?.length)).toEqual([1, 1, 1])
	})

	// spec: BROWSE-003.10
	it('shows the pressed Mark done busy while the write runs, and sends no second press', async () => {
		const wrapper = mountRow(NEXT, OPEN_OFFER)
		await button(wrapper, 'Mark done and open next').trigger('click')
		await wrapper.setProps({ busy: true })

		expect(buttons(wrapper)).toEqual(['Marking…', 'Mark done', 'Next folder: 2026-10-13 Seiser Alm › Alt+↓'])
		expect(wrapper.find('button[aria-busy="true"]').text()).toBe('Marking…')
		await button(wrapper, 'Marking…').trigger('click')
		expect(wrapper.emitted('markDoneNext')).toHaveLength(1)
	})

	// spec: BROWSE-003.10, BROWSE-003.11
	it('shows a done folder\'s done line with Reopen instead of Mark done, Next folder primary', async () => {
		const wrapper = mountRow(NEXT, DONE_OFFER)

		expect(wrapper.text()).toContain('Done 2026-11-02 · by Andy')
		expect(buttons(wrapper)).toEqual(['Reopen', 'Next folder: 2026-10-13 Seiser Alm › Alt+↓'])
		expect(variant(wrapper, 'Next folder')).toBe('primary')
		await button(wrapper, 'Reopen').trigger('click')
		expect(wrapper.emitted('reopen')).toHaveLength(1)
	})

	// spec: BROWSE-003.12
	it('offers Mark done only at the end of the library, and Reopen for a done last folder', async () => {
		const wrapper = mountRow(null, OPEN_OFFER)
		expect(wrapper.text()).toMatch(/^End of 2026-10-12 Dolomites\s*Mark done$/)

		await wrapper.setProps({ offer: DONE_OFFER })
		expect(buttons(wrapper)).toEqual(['Reopen'])
	})
})

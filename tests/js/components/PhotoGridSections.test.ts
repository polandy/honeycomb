// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { GridSection } from '../../../src/logic/subtree-sections.ts'

import { describe, expect, it } from 'vitest'
import { mountGrid, picturesIn } from './mount-grid.ts'

type Grid = { step: (move: string) => Promise<void>, focusedIndex: () => number }

const section = (folder: string, pending: number, state: GridSection['state']): GridSection => ({ folder, pending, state })

/** /P/a with 8 photos waiting, /P/b listed with 4 and /P/c with 4 whose listing failed. */
const SECTIONS = [section('/P/a', 8, 'waiting'), section('/P/b', 0, 'listed'), section('/P/c', 4, 'failed')]

/** The grid of the sections, 4 columns of 102 px tiles under 40 px headers. */
async function mountSections(sections: readonly GridSection[] = SECTIONS, pictures = picturesIn({ '/P/b': 4 }), height = 600) {
	const mounted = mountGrid({ pictures, sections, groupByFolder: true })
	await mounted.resize(432, height)
	return mounted
}

describe('PhotoGrid sections', () => {
	// spec: BROWSE-005.1
	it('keeps the full height of the sections not listed with placeholders and a header that says so', async () => {
		const { wrapper } = await mountSections()

		// headers at 8, 276 and 434; a's two placeholder rows, b's tile row and c's error row of 102 px.
		expect(wrapper.find('.photo-grid__spacer').attributes('style')).toContain('height: 584px')
		expect(wrapper.findAll('.photo-grid__placeholder')).toHaveLength(8)
		expect(wrapper.findAll('[role="gridcell"]')).toHaveLength(4)
		const headers = wrapper.findAll('.photo-grid__header').map((header) => header.text())
		expect(headers[0]).toContain('listing this folder…')
		expect(headers[1]).not.toContain('listing this folder…')
	})

	// spec: BROWSE-005.2
	it('tells which sections not listed are near the viewport', async () => {
		const { wrapper } = await mountSections()

		expect(wrapper.emitted('near')!.at(-1)).toEqual([['/P/a', '/P/c']])
	})

	// spec: BROWSE-005.3
	it('keeps its place when a section above lists', async () => {
		const { wrapper } = await mountSections(SECTIONS, picturesIn({ '/P/b': 4 }), 220)
		const scroller = wrapper.find('[role="grid"]')
		Object.defineProperty(scroller.element, 'scrollTop', { value: 276, writable: true, configurable: true })
		await scroller.trigger('scroll')

		await wrapper.setProps({ pictures: picturesIn({ '/P/a': 8, '/P/b': 4 }), sections: [section('/P/a', 0, 'listed'), ...SECTIONS.slice(1)] })

		expect(scroller.element.scrollTop).toBe(276)
		expect(wrapper.find('.photo-grid__spacer').attributes('style')).toContain('height: 584px')
	})

	// spec: BROWSE-005.8
	it('shows a failed section\'s error row and asks to list it again on Try again', async () => {
		const { wrapper } = await mountSections()

		const failed = wrapper.find('.photo-grid__failed')
		expect(failed.text()).toContain('Could not list this folder.')
		await failed.find('button').trigger('click')

		expect(wrapper.emitted('retrySection')).toEqual([['/P/c']])
	})

	// spec: BROWSE-005.9
	it('scrolls to the last section on End, busy until it lists, then focuses its last photo', async () => {
		const sections = [section('/P/a', 0, 'listed'), section('/P/b', 40, 'waiting')]
		const { wrapper } = await mountSections(sections, picturesIn({ '/P/a': 4 }), 220)
		const grid = wrapper.vm as unknown as Grid
		const scroller = wrapper.find('[role="grid"]')

		await grid.step('last')

		// a: header 8 and one row; b: header 166 and ten rows down to 1,306.
		expect(scroller.element.scrollTop).toBe(1306 - 220)
		expect(scroller.attributes('aria-busy')).toBe('true')
		expect(wrapper.emitted('near')!.at(-1)).toEqual([['/P/b']])

		await wrapper.setProps({ pictures: picturesIn({ '/P/a': 4, '/P/b': 40 }), sections: [sections[0]!, section('/P/b', 0, 'listed')] })
		await wrapper.vm.$nextTick()

		expect(grid.focusedIndex()).toBe(43)
		expect(scroller.attributes('aria-busy')).toBeUndefined()
	})
})

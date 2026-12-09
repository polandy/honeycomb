// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { NO_SELECTION } from '../../../src/logic/selection.ts'
import { mountGrid, picturesIn } from './mount-grid.ts'

type Place = unknown
type Grid = { reveal: (index: number) => Promise<void>, focusedIndex: () => number, place: () => Place, restorePlace: (place: Place) => void }

const pictures = picturesIn({ '/P': 100 })

/** A grid of the 100 pictures in the document; sized to show a few rows unless `sized` is false. */
async function mounted(sized = true) {
	const { wrapper, resize } = mountGrid({ pictures, selection: NO_SELECTION, selecting: false }, true)
	if (sized) {
		await resize(432, 220)
	}
	return { wrapper, resize, grid: wrapper.vm as unknown as Grid, scroller: wrapper.find('.photo-grid__scroller').element }
}

const focusedName = () => document.activeElement?.getAttribute('aria-label')?.split(',')[0]

describe('PhotoGrid hands its place to a grid mounted again', () => {
	// spec: SEARCH-003.11
	it('puts the focused photo back where it was once the new grid has its size', async () => {
		const first = await mounted()
		await first.grid.reveal(41)
		const top = first.scroller.scrollTop
		const place = first.grid.place()
		first.wrapper.unmount()

		const second = await mounted(false)
		second.grid.restorePlace(place)
		await second.wrapper.vm.$nextTick()
		expect(second.grid.focusedIndex()).toBe(0)
		await second.resize(432, 220)
		await second.wrapper.vm.$nextTick()

		expect(top).toBeGreaterThan(0)
		expect(second.grid.focusedIndex()).toBe(41)
		expect(second.scroller.scrollTop).toBe(top)
		expect(focusedName()).toBe('IMG_41')
		second.wrapper.unmount()
	})

	it('stays at the top when the place has no photo of the new grid', async () => {
		const first = await mounted()
		await first.grid.reveal(41)
		const place = first.grid.place()
		first.wrapper.unmount()

		const { wrapper, resize } = mountGrid({ pictures: picturesIn({ '/Q': 3 }), selection: NO_SELECTION, selecting: false }, true)
		const grid = wrapper.vm as unknown as Grid
		grid.restorePlace(place)
		await resize(432, 220)
		await wrapper.vm.$nextTick()

		expect(grid.focusedIndex()).toBe(0)
		expect(wrapper.find('.photo-grid__scroller').element.scrollTop).toBe(0)
		wrapper.unmount()
	})
})

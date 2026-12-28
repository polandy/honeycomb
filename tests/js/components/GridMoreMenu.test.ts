// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GridMoreMenu from '../../../src/components/GridMoreMenu.vue'

function mountMenu(touch: boolean, extra: { filesOff?: string | null, originalsProtected?: boolean, comparable?: boolean } = {}) {
	return mount(GridMoreMenu, {
		props: {
			touch,
			folders: 1,
			tileSize: 150,
			groupByFolder: false,
			fileNames: false,
			sortOrder: 'file-name',
			rawRemovable: 12,
			xmpToWrite: 0,
			movable: 5,
			allMovable: 9,
			moveFiltered: false,
			moveBlocked: null,
			resumeName: null,
			rejected: 3,
			originalsProtected: false,
			series: 2,
			reducible: 1,
			clearable: 4,
			...extra,
		},
	})
}

describe('GridMoreMenu', () => {
	// spec: GRID-001.29
	it('shows the key hints with a fine pointer', () => {
		const hints = mountMenu(false).findAll('kbd').map((each) => each.text())

		expect(hints).toEqual(['Shift+J', 'Ctrl+Backspace'])
	})

	// spec: GRID-001.29
	it('leaves every key hint out on touch and keeps the count beside the label', () => {
		const wrapper = mountMenu(true)
		const removeRaws = wrapper.findAll('button').find((each) => each.text().includes('Remove RAWs'))!

		expect(wrapper.findAll('kbd')).toEqual([])
		expect(removeRaws.text()).toBe('Remove RAWs… 12')
	})
	/** The labels of the menu's buttons, each with whether it is disabled. */
	const buttons = (wrapper: ReturnType<typeof mountMenu>) => wrapper.findAll('button').map((each) => [each.text().replace(/\s+\d+$/, ''), each.attributes('aria-disabled') !== undefined])

	// spec: SEARCH-005.6
	it('disables the file actions in the search results with the reason, and leaves out what acts on the folder', () => {
		const wrapper = mountMenu(true, { filesOff: 'Open the folder to delete or move. Search results only take decisions.' })
		const shown = Object.fromEntries(buttons(wrapper))

		expect(['Review rejects', 'Remove RAWs…', 'Move picks…', 'Move all…'].map((label) => shown[label])).toEqual([true, true, true, true])
		expect(['Compare series', 'Reduce series to the sharpest…', 'Clear picks/rejects', 'Write picks/rejects to XMP'].filter((label) => label in shown)).toEqual([])
		expect(wrapper.find('.grid-more-menu__why').text()).toBe('Open the folder to delete or move. Search results only take decisions.')
	})

	// spec: SEARCH-005.7
	it('offers the file actions in a folder, without the reason', () => {
		const wrapper = mountMenu(true)
		const shown = Object.fromEntries(buttons(wrapper))

		expect(['Review rejects', 'Remove RAWs…', 'Move picks…', 'Move all…', 'Compare series', 'Reduce series to the sharpest…', 'Clear picks/rejects'].map((label) => shown[label])).toEqual([false, false, false, false, false, false, false])
		expect(wrapper.find('.grid-more-menu__why').exists()).toBe(false)
	})

	// spec: SERIES-010.13
	it('offers Compare 2 photos next to Compare series, enabled only for exactly two selected photos', async () => {
		const shown = (comparable: boolean) => Object.fromEntries(buttons(mountMenu(true, { comparable })))

		expect(shown(true)['Compare 2 photos']).toBe(false)
		expect(shown(false)['Compare 2 photos']).toBe(true)
		expect(Object.keys(shown(true)).filter((label) => label.startsWith('Compare'))).toEqual(['Compare series', 'Compare 2 photos'])
	})

	// spec: SERIES-010.13
	it('emits compareTwo from Compare 2 photos', async () => {
		const wrapper = mountMenu(true, { comparable: true })

		await wrapper.findAll('button').find((each) => each.text() === 'Compare 2 photos')!.trigger('click')

		expect(wrapper.emitted('compareTwo')).toHaveLength(1)
	})
})

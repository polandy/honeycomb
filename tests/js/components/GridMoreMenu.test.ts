// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GridMoreMenu from '../../../src/components/GridMoreMenu.vue'

function mountMenu(touch: boolean) {
	return mount(GridMoreMenu, {
		props: {
			touch,
			folders: 1,
			tileSize: 150,
			groupByFolder: false,
			fileNames: false,
			sortOrder: 'file-name',
			rawRemovable: 12,
			clearable: 0,
			xmpToWrite: 0,
			movable: 0,
			allMovable: 0,
			moveFiltered: false,
			resumeName: null,
			rejected: 3,
			series: 0,
			reducible: 0,
			originalsProtected: false,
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
})

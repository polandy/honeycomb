// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'
import type { Flag } from '../../../src/logic/decision.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ColourLabels from '../../../src/components/ColourLabels.vue'
import FlagButtons from '../../../src/components/FlagButtons.vue'
import FlagButtonsToggle from '../../../src/components/FlagButtonsToggle.vue'
import GridToolbar from '../../../src/components/GridToolbar.vue'
import LoupeNavButtons from '../../../src/components/LoupeNavButtons.vue'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'
import PickRestButton from '../../../src/components/PickRestButton.vue'
import StarRating from '../../../src/components/StarRating.vue'
import { PopoverStub } from './stubs.ts'

/** Each tooltip of an icon-only control as label and key cap, in document order; the ⋯ menu's text entries are no such controls. */
const tips = (wrapper: VueWrapper) => wrapper.findAll('[data-tip]').filter((found) => found.element.closest('.grid-more-menu') === null).map((found) => [found.attributes('data-tip'), found.attributes('data-tip-key') ?? null])

/** Whether any element uses the native title. */
const hasTitle = (wrapper: VueWrapper) => wrapper.find('[title]').exists()

describe('the tooltips of the controls', () => {
	// spec: APP-002.9
	it('name the grid toolbar\'s controls and their keys', () => {
		const wrapper = mount(GridToolbar, {
			props: {
				folders: { set: { paths: ['/Trip'], subfolders: false }, count: 1, back: false },
				view: { tileSize: 150, groupByFolder: false, fileNames: false, sortOrder: 'file-name', flags: new Set<Flag>(['picked', 'unflagged']), flagCounts: { picked: 0, unflagged: 0, rejected: 0 }, filtersOpen: false, activeFilters: 0, pageView: 'cull' },
				progress: { decided: 0, total: 1, shown: null },
				selection: { selecting: false, selected: 0 },
				tasks: { moveBlocked: null, rejected: 2, series: 1, reducible: 0, rawRemovable: 0, movable: 0, allMovable: 0, clearable: 0, xmpToWrite: 0, resumeName: null, resumeOffered: false, originalsProtected: false, filesOff: null },
			},
			global: { stubs: { NcPopover: PopoverStub } },
		})

		expect(tips(wrapper)).toEqual([
			['Cull view · 0 of 1 decided', null],
			['Home', null],
			['Trip. Change folders: /Trip', null],
			['Select', null],
			['Review rejects', 'Ctrl+Backspace'],
			['Compare series', 'N'],
			['More', null],
			['Picked 0', null],
			['Unflagged 0', null],
			['Rejected 0', null],
			['Filter', '\\'],
		])
		expect(hasTitle(wrapper)).toBe(false)
	})

	// spec: APP-002.9
	it('name the loupe\'s title row and paging buttons and their keys', () => {
		const row = mount(LoupeTitleRow, { props: { name: 'IMG_7', index: 1, count: 3, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true } })
		const paging = mount(LoupeNavButtons, { props: { index: 1, count: 3 } })

		expect(tips(row)).toEqual([
			['Close loupe', 'Esc'],
			['Fit / 100 %', 'Z'],
			['Info panel', 'I'],
			['Nextcloud navigation', null],
			['More', null],
		])
		expect(tips(paging)).toEqual([['Previous photo', '←'], ['Next photo', '→']])
		expect(tips(mount(FlagButtonsToggle, { props: { shown: false } }))).toEqual([['Flag buttons', 'B']])
	})

	// spec: APP-002.9
	it('name the decision controls and their keys', async () => {
		const labels = mount(ColourLabels, { props: { colourLabel: null } })
		await labels.find('.colour-labels__opener').trigger('click')

		expect(tips(mount(FlagButtons, { props: { flag: undefined } }))).toEqual([['Pick', 'P'], ['Unflag', 'U'], ['Reject', 'X']])
		expect(tips(mount(StarRating, { props: { rating: 0 } }))).toEqual([
			['Clear rating: 0 stars', '0'],
			['Rate 1 star', '1'],
			['Rate 2 stars', '2'],
			['Rate 3 stars', '3'],
			['Rate 4 stars', '4'],
			['Rate 5 stars', '5'],
		])
		expect(tips(labels)).toEqual([
			['Colour label', null],
			['Red', '6'],
			['Orange', null],
			['Yellow', '7'],
			['Green', '8'],
			['Blue', '9'],
			['Magenta', null],
			['Gray', null],
			['Black', null],
			['White', null],
			['No label', null],
		])
		const pickRest = mount(PickRestButton)
		expect(tips(pickRest)).toEqual([['Pick this, reject the rest', 'Shift+P']])
		expect(hasTitle(pickRest)).toBe(false)
	})
})

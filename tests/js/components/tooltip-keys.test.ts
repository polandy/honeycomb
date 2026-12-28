// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'
import type { BarAction } from '../../../src/logic/action-overflow.ts'
import type { CommonDecision } from '../../../src/logic/decision-change.ts'
import type { LoupeFolderEnd } from '../../../src/loupe/photo-loupe-props.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import ActionBar from '../../../src/components/ActionBar.vue'
import DownloadButton from '../../../src/components/DownloadButton.vue'
import EndCardActions from '../../../src/components/EndCardActions.vue'
import GridSelectionRow from '../../../src/components/GridSelectionRow.vue'
import LookalikeSimilarCard from '../../../src/components/LookalikeSimilarCard.vue'
import LoupeContextLine from '../../../src/components/LoupeContextLine.vue'
import LoupeLookalikeChip from '../../../src/components/LoupeLookalikeChip.vue'
import LoupeMoreMenu from '../../../src/components/LoupeMoreMenu.vue'
import RejectRestButton from '../../../src/components/RejectRestButton.vue'
import SearchField from '../../../src/components/SearchField.vue'
import SelectionBar from '../../../src/components/SelectionBar.vue'
import SelectionMore from '../../../src/components/SelectionMore.vue'
import SelectionRow from '../../../src/components/SelectionRow.vue'
import { ActionsStub } from './stubs.ts'

enableAutoUnmount(afterEach)

const COMMON: CommonDecision = { rating: 1, colourLabel: undefined, flag: undefined, keepRaw: undefined, canKeepRaw: true }
const OFFER = { selected: [], touched: [], inSeries: [], loose: [] }
const MENU = { stubs: { NcActions: ActionsStub } }
const ENTRIES = {
	stubs: {
		NcActions: { template: '<div><slot /></div>' },
		NcActionButton: { template: '<li><button><slot /></button></li>' },
		NcActionCaption: true,
		NcActionSeparator: true,
	},
}
const ALL: BarAction[] = ['removeRaws', 'series', 'compare', 'copy', 'move', 'download', 'tags', 'keepRaw', 'label']
const FOLDER_END: LoupeFolderEnd = { folder: 'Trip', previous: null, next: 'Alm', decided: 1, total: 2 }

/** The key cap of the tooltip with this text; null without a key, undefined without the tooltip. */
function keyOf(wrapper: VueWrapper, label: string) {
	const found = wrapper.findAll('[data-tip]').find((each) => each.attributes('data-tip') === label)
	return found === undefined ? undefined : found.attributes('data-tip-key') ?? null
}
const keysOf = (wrapper: VueWrapper, labels: readonly string[]) => Object.fromEntries(labels.map((label) => [label, keyOf(wrapper, label)]))
/** The tooltips a touch long-press never shows, by their text. */
const pressesDecide = (wrapper: VueWrapper) => wrapper.findAll('[data-tip][data-tip-hover-only]').map((each) => each.attributes('data-tip'))
const card = (props: { buttonTabindex?: number, disabled?: boolean } = {}) => mount(LookalikeSimilarCard, { props: { name: 'IMG_2.jpg', folder: 'Photos', line: 'Similar', marks: [], preview: '/p', flag: 'unflagged', disabled: false, buttonTabindex: 0, ...props } })
const more = (props: { decisionsBlocked?: string | null } = {}) => mount(SelectionMore, { props: { overflow: ALL, common: COMMON, selected: 2, decisionsBlocked: null, moveBlocked: null, copyBlocked: null, deleteBlocked: null, rawRemovable: 1, downloadBusy: false, seriesOffer: OFFER, ...props }, global: ENTRIES })

describe('the keys in the tooltips', () => {
	// spec: APP-002.15
	it('stand on the selection bar and on its overflow menu', () => {
		const bar = mount(SelectionBar, { props: { common: COMMON, selected: 2, readOnly: false, seriesOffer: OFFER }, global: { stubs: { SeriesMenu: true, SelectionMore: true } } })

		expect(keysOf(bar, ['Keep RAW', 'Tags', 'Download', 'Move…', 'Copy…', 'Delete…'])).toEqual({ 'Keep RAW': 'R', Tags: 'T', Download: 'D', 'Move…': 'M', 'Copy…': 'C', 'Delete…': 'Delete' })
		expect(keysOf(more(), ['Red', 'Orange', 'Keep RAW', 'Tags', 'Download', 'Move…', 'Copy…'])).toEqual({ Red: '6', Orange: null, 'Keep RAW': 'R', Tags: 'T', Download: 'D', 'Move…': 'M', 'Copy…': 'C' })
	})

	// spec: APP-002.15
	it('stand on the loupe\'s bar, menu and search for copies', () => {
		const menu = mount(LoupeMoreMenu, { props: { movable: true, downloadable: true, lookalikes: true, rotatable: true, filmstripOpen: true, flagButtonsShown: false, fullscreen: false }, global: MENU })

		expect(keysOf(mount(ActionBar, { props: { common: COMMON } }), ['Keep RAW', 'Tags'])).toEqual({ 'Keep RAW': 'R', Tags: 'T' })
		expect(keysOf(menu, ['Copies and similar…', 'Move this photo', 'Rotate left', 'Rotate right', 'Show flag buttons', 'Fullscreen', 'Filmstrip'])).toEqual({ 'Copies and similar…': 'S', 'Move this photo': 'M', 'Rotate left': ',', 'Rotate right': '.', 'Show flag buttons': 'B', Fullscreen: 'F', Filmstrip: null })
		expect(mount(DownloadButton, { props: { blocked: null, busy: false } }).get('button').attributes('data-tip-key')).toBe('D')
		expect(mount(LoupeLookalikeChip, { props: { chip: { kind: 'none' } } }).get('button').attributes('data-tip-key')).toBe('S')
		expect(mount(LoupeLookalikeChip, { props: { chip: { kind: 'failed' } } }).get('button').attributes('data-tip-key')).toBeUndefined()
	})

	// spec: APP-002.15
	it('stand on the selection rows, the search and the end card', () => {
		const row = mount(SelectionRow, { props: { selected: 1, allLabel: 'Select all (filtered)' } })
		const phoneRow = mount(GridSelectionRow, { props: { selected: 1, filtersOpen: false, activeFilters: 0 }, global: MENU })

		expect(keysOf(row, ['Select all (filtered)', 'None', 'Done'])).toEqual({ 'Select all (filtered)': 'Ctrl+A', None: 'Ctrl+D', Done: 'Esc' })
		expect(keysOf(phoneRow, ['Select all (filtered)', 'None', 'Done'])).toEqual({ 'Select all (filtered)': 'Ctrl+A', None: 'Ctrl+D', Done: 'Esc' })
		expect(keyOf(mount(SearchField, { props: { text: '', fieldOpen: false, focusAsked: false } }), 'Search')).toBe('/')
		expect(keysOf(mount(EndCardActions, { props: { end: FOLDER_END } }), ['Open next folder ›', 'Back to the grid', 'Back to the last photo'])).toEqual({ 'Open next folder ›': 'Alt+↓', 'Back to the grid': 'G', 'Back to the last photo': 'Esc' })
	})

	// spec: APP-002.15
	it('stand on the card the flag keys act on, and on no other', () => {
		expect(keysOf(card(), ['Pick', 'Reject'])).toEqual({ Pick: 'P', Reject: 'X' })
		expect(keysOf(card({ buttonTabindex: -1 }), ['Pick', 'Reject'])).toEqual({ Pick: null, Reject: null })
	})
})

describe('a slow press on a decision', () => {
	// spec: APP-002.10
	it('decides on a similar photo\'s card, also while its flags load', () => {
		expect(pressesDecide(card())).toEqual(['Pick', 'Reject'])
		expect(pressesDecide(card({ disabled: true }))).toEqual(['Pick: Still loading', 'Reject: Still loading'])
	})

	// spec: APP-002.10
	it('decides on Reject the rest and on the decisions of the More menu, not on its other entries', () => {
		expect(pressesDecide(mount(RejectRestButton))).toEqual(['Reject the rest'])
		expect(pressesDecide(more())).toEqual(['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Magenta', 'Gray', 'Black', 'White', 'No label', 'Keep RAW'])
	})
})

describe('the folder segments of the context line', () => {
	// spec: APP-002.15
	it('have the shared tooltip with their full name and no native title', () => {
		const line = mount(LoupeContextLine, { props: { segments: [{ label: 'Photos', to: { kind: 'folder', path: '/Photos' } }, { label: 'Albums', to: null }], state: null, sheetOpen: false } })

		expect(line.findAll('.loupe-context__segment').map((each) => each.attributes('data-tip'))).toEqual(['Photos', 'Albums'])
		expect(line.find('[title]').exists()).toBe(false)
	})
})

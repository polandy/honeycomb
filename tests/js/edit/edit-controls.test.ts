// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'

import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import ActionBar from '../../../src/components/ActionBar.vue'
import LoupeFilmstrip from '../../../src/components/LoupeFilmstrip.vue'
import LoupeMoreMenu from '../../../src/components/LoupeMoreMenu.vue'
import EditTitleRow from '../../../src/edit/EditTitleRow.vue'
import ExportButton from '../../../src/edit/ExportButton.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { fileKind } from '../../../src/logic/pair-badge.ts'
import { photo } from './edit-fakes.ts'
import { copyActions, editEntry, fakeStageSize, mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()
const COMMON = { rating: 0, colourLabel: null, flag: 'unflagged', keepRaw: false, canKeepRaw: true }
const names = (wrapper: VueWrapper) => wrapper.findAll('button').map((each) => each.attributes('aria-label') ?? each.text())

describe('the Edit button of the loupe\'s action bar', () => {
	const bar = (props: Record<string, unknown>, entry: ReturnType<typeof editEntry>['entry'] | null) => mountWithEdit(ActionBar, { common: COMMON, layout: 'loupe', flags: true, ...props }, { entry }).wrapper

	// spec: EDIT-004.1
	it('stands between Unflag and Reject, with its tooltip and key, and opens Edit', async () => {
		const { entry, opened } = editEntry()
		const wrapper = bar({}, entry)

		expect(names(wrapper).slice(0, 4)).toEqual(['Pick', 'Unflag', 'Edit', 'Reject'])
		const button = wrapper.get('[data-edit-button]')
		expect(button.attributes()).toMatchObject({ 'data-tip': 'Edit this photo', 'data-tip-key': 'Shift+E', 'aria-label': 'Edit' })
		await button.trigger('click')
		expect(opened).toEqual(['open'])
	})

	// spec: EDIT-004.1
	it('comes first in the row where the flag buttons are hidden', async () => {
		const { entry, opened } = editEntry()
		const wrapper = bar({ flags: false }, entry)

		expect(names(wrapper)[0]).toBe('Edit')
		expect(wrapper.findAll('[data-edit-button]')).toHaveLength(1)
		await wrapper.get('[data-edit-button]').trigger('click')
		expect(opened).toEqual(['open'])
	})

	// spec: EDIT-004.1
	it('leaves its place empty for a photo that cannot be edited, so Reject stays put, and has none where nothing offers Edit', () => {
		const places = (options: Parameters<typeof editEntry>[0], props = {}) => bar(props, editEntry(options).entry).findAll('.flag-buttons__extra').map((place) => place.findAll('button').length)

		expect(places({})).toEqual([1])
		expect(places({ editable: false })).toEqual([0])
		expect(places({ editable: false, offered: false })).toEqual([])
		expect(places({ inMenu: true })).toEqual([])
		expect(places({}, { layout: 'bar' })).toEqual([])
	})

	// spec: EDIT-004.2
	it('is absent for a photo that cannot be edited, in the grid\'s bar, below the reject-first bar and outside the app', () => {
		const absent = (wrapper: VueWrapper) => !names(wrapper).includes('Edit')

		expect(absent(bar({}, editEntry({ editable: false }).entry))).toBe(true)
		expect(absent(bar({ layout: 'bar' }, editEntry().entry))).toBe(true)
		expect(absent(bar({}, editEntry({ inMenu: true }).entry))).toBe(true)
		expect(absent(bar({}, null))).toBe(true)
	})
})

describe('the Edit entry of the ⋮ menu', () => {
	const menu = (entry: ReturnType<typeof editEntry>['entry'] | null) => mountWithEdit(LoupeMoreMenu, { movable: true, downloadable: true, filmstripOpen: true, flagButtonsShown: false }, { entry }).wrapper

	// spec: EDIT-004.1
	it('comes first with the reject-first bar and opens Edit', async () => {
		const { entry, opened } = editEntry({ inMenu: true })
		const wrapper = menu(entry)

		expect(wrapper.findAll('li')[0]!.text()).toBe('Edit')
		await wrapper.findAll('li button')[0]!.trigger('click')
		expect(opened).toEqual(['open'])
	})

	// spec: EDIT-004.2
	it('is absent for the bar that has the button and for a photo that cannot be edited', () => {
		const entries = [editEntry().entry, editEntry({ inMenu: true, editable: false }).entry, null]

		expect(entries.map((entry) => menu(entry).findAll('li').some((item) => item.text() === 'Edit'))).toEqual([false, false, false])
	})
})

describe('copy and paste in the ⋮ menu', () => {
	const menu = (copySettings: boolean, taken: string[], options: Parameters<typeof editEntry>[0] = {}, blocked: Parameters<typeof copyActions>[1] = {}) => mountWithEdit(LoupeMoreMenu, { movable: true, downloadable: true, filmstripOpen: true, flagButtonsShown: false, copySettings }, { entry: editEntry({ ...options, copying: copyActions(taken, blocked) }).entry }).wrapper
	const LABELS = ['Copy settings', 'Paste settings', 'Copy to next']
	const shown = (wrapper: VueWrapper) => wrapper.findAll('li').map((item) => item.text()).filter((text) => LABELS.includes(text))

	// spec: EDIT-006.10, EDIT-006.13
	it('stands there on a wide screen for a photo that can be edited, not in the folded row of a phone', async () => {
		const taken: string[] = []
		const wrapper = menu(true, taken)
		expect(shown(wrapper)).toEqual(LABELS)
		for (const item of wrapper.findAll('li').filter((each) => LABELS.includes(each.text()))) {
			await item.get('button').trigger('click')
		}

		expect(taken).toEqual(['copy', 'paste', 'copyNext'])
		expect(shown(menu(false, []))).toEqual([])
		expect(shown(menu(true, [], { editable: false }))).toEqual([])
	})

	// spec: EDIT-006.10, EDIT-006.11
	it('dims what cannot run, says why and does nothing', async () => {
		const taken: string[] = []
		const buttons = menu(true, taken, {}, { paste: 'Copy settings first', next: 'This is the last photo' }).findAll('li button').filter((each) => LABELS.includes(each.text()))
		expect(buttons.map((each) => [each.attributes('aria-disabled'), each.attributes('data-tip'), each.attributes('data-tip-key')])).toEqual([[undefined, 'Copy settings', 'Shift+C'], ['true', 'Copy settings first', undefined], ['true', 'This is the last photo', undefined]])
		await buttons[1]!.trigger('click')
		await buttons[2]!.trigger('click')

		expect(taken).toEqual([])
	})
})

describe('Export of the loupe', () => {
	const button = (options: Parameters<typeof editEntry>[0] = {}) => {
		const { entry, opened } = editEntry(options)
		return { wrapper: mountWithEdit(ExportButton, {}, { entry }).wrapper, opened }
	}
	const menu = (exportCopy: boolean, options: Parameters<typeof editEntry>[0] = {}) => {
		const { entry, opened } = editEntry(options)
		const { wrapper } = mountWithEdit(LoupeMoreMenu, { movable: true, downloadable: true, filmstripOpen: true, flagButtonsShown: false, exportCopy }, { entry })
		return { item: () => wrapper.findAll('li').find((each) => each.text() === 'Export'), opened }
	}

	// spec: EDIT-008.1
	it('is a button with its tooltip and key', async () => {
		const { wrapper, opened } = button()
		expect(wrapper.get('button').attributes()).toMatchObject({ 'aria-label': 'Export', 'aria-haspopup': 'dialog', 'data-tip': 'Export a copy', 'data-tip-key': 'Shift+S' })
		await wrapper.get('button').trigger('click')

		expect(opened).toEqual(['export'])
	})

	// spec: EDIT-008.1
	it('leaves its place empty for a photo that cannot be edited, so its neighbours stay put, and has none where Edit is not offered', () => {
		expect(button({ editable: false }).wrapper.find('button').exists()).toBe(false)
		expect(button({ editable: false }).wrapper.findAll('.export-button__place')).toHaveLength(1)
		expect(button({ offered: false, editable: false }).wrapper.findAll('.export-button__place, button')).toHaveLength(0)
		expect(mountWithEdit(ExportButton, {}).wrapper.findAll('.export-button__place, button')).toHaveLength(0)
	})

	// spec: EDIT-008.1
	it('is in the ⋮ menu where the row is folded, for a photo that can be edited', async () => {
		const { item, opened } = menu(true)
		await item()!.get('button').trigger('click')

		expect(opened).toEqual(['export'])
		expect(menu(false).item()).toBeUndefined()
		expect(menu(true, { editable: false }).item()).toBeUndefined()
	})
})

describe('the title row of Edit', () => {
	const PROPS = { copying: [], name: 'IMG_1', kind: fileKind(photo(1), false), wide: false, canUndo: true, canRedo: true, saving: false, waitText: null, cancelOnly: false }
	const row = (props: Record<string, unknown> = {}) => mountWithEdit(EditTitleRow, { ...PROPS, ...props }).wrapper
	const press = (wrapper: VueWrapper, name: string) => wrapper.findAll('button').find((each) => (each.attributes('aria-label') ?? each.text()) === name)!.trigger('click')

	it('runs Cancel, Undo, Redo, the menu and Done on a phone, and asks for each', async () => {
		const wrapper = row()
		expect(names(wrapper)).toEqual(['Cancel', 'Undo', 'Redo', 'Reset edit', 'Export', 'What is saved', 'Done'])

		for (const name of names(wrapper)) {
			await press(wrapper, name)
		}
		expect(Object.entries(wrapper.emitted()).filter(([name]) => name !== 'click').map(([name, all]) => [name, all.length])).toEqual([['cancel', 1], ['undo', 1], ['redo', 1], ['reset', 1], ['export', 1], ['saved', 1], ['done', 1]])
	})

	it('names the photo and leaves the tools to the rail on a wide screen', () => {
		const wrapper = row({ wide: true })

		expect(wrapper.get('h2').text()).toBe('IMG_1')
		expect(names(wrapper)).toEqual(['Cancel', 'Undo', 'Redo', 'Done'])
	})

	// spec: EDIT-004.21
	it('says why nothing runs while a save does, and runs nothing', async () => {
		const wrapper = row({ saving: true, waitText: 'Saving…' })
		const blocked = wrapper.findAll('.edit-title-row > button')

		expect(blocked.map((each) => [each.attributes('aria-disabled'), each.attributes('data-tip')])).toEqual(Array.from({ length: 4 }, () => ['true', 'Saving…']))
		for (const each of blocked) {
			await each.trigger('click')
		}
		expect(Object.keys(wrapper.emitted()).filter((name) => name !== 'click')).toEqual([])
	})
})

describe('the ⋮ menu of Edit', () => {
	// spec: EDIT-004.21
	it('says why Reset edit cannot run while the photo loads, keeps it focusable, and runs it afterwards', async () => {
		const { wrapper, live } = mountWithEdit(EditTitleRow, { name: 'IMG_1', kind: fileKind(photo(1), false), wide: false, canUndo: false, canRedo: false, saving: false, waitText: 'Loading the photo…', cancelOnly: false })
		const entries = () => wrapper.findAll('li button').map((each) => [each.text(), each.attributes('data-tip'), each.attributes('aria-disabled'), each.attributes('disabled')])
		const reset = wrapper.findAll('li button')[0]!

		expect(entries()).toEqual([['Reset edit', 'Loading the photo…', 'true', undefined], ['Export', 'Loading the photo…', 'true', undefined], ['What is saved', 'What is saved', undefined, undefined]])
		await reset.trigger('click')
		expect(wrapper.emitted('reset')).toBeUndefined()

		live.waitText = null
		await nextTick()
		expect(entries()[0]).toEqual(['Reset edit', 'Reset edit', undefined, undefined])
		expect(entries()[1]).toEqual(['Export', 'Export a copy', undefined, undefined])
		await reset.trigger('click')
		expect(wrapper.emitted('reset')).toHaveLength(1)
	})
})

describe('the filmstrip of Edit', () => {
	it.each([[null, 0], [false, 1]])('has a pin toggle only where it can be pinned (%s)', (pinned, toggles) => {
		const { wrapper } = mountWithEdit(LoupeFilmstrip, { pictures: [photo(1), photo(2)], index: 0, decisionOf: () => UNDECIDED, seriesOf: new Map(), imageUrl: () => '/x', observeSize: fakeStageSize().observeSize, pinned })

		expect(names(wrapper).filter((name) => /filmstrip/i.test(name))).toHaveLength(toggles)
	})
})

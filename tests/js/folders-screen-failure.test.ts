// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chip, fakeList, MARK, mountScreen, OPEN, showAll } from './folders-screen-fixture.ts'
import { installMarkedCatalogue, uninstallMarkedCatalogue } from './l10n/marked-catalogue.ts'

const NO_TOTAL = /photos? open|\d+ % of all photos decided|\d+ this month/

describe('FoldersScreen failure and counting states', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		document.body.replaceChildren()
	})

	// spec: FOLDERS-007.25
	it.each(['failed', 'loading'] as const)('shows dashes, not counters, while the read is %s', (state) => {
		const wrapper = mountScreen(fakeList([OPEN], state))

		const card = wrapper.find('.folders-progress')
		expect(card.text()).toContain('–')
		expect(card.text()).not.toMatch(NO_TOTAL)
		expect(card.find('[role="progressbar"]').exists()).toBe(false)
		expect(wrapper.find('.page-title-row').text()).not.toMatch(/photos?/)
		expect(chip(wrapper, 'Filter', 'All').find('.folder-filters__count').text()).toBe('–')
		expect(chip(wrapper, 'Filter', 'Suggested').find('.folder-filters__count').text()).toBe('–')
	})

	// spec: FOLDERS-007.25
	it('fills Try again on a failed read', () => {
		const wrapper = mountScreen(fakeList([], 'failed'))

		const retry = wrapper.findAllComponents({ name: 'NcButton' }).find((each) => each.text() === `${MARK}Try again`)!
		expect(retry.props('variant')).toBe('primary')
		expect(wrapper.find('[role="alert"]').text()).toContain(`${MARK}Could not load the folders.`)
	})

	// spec: FOLDERS-007.25
	it('disables the level card\'s Cull until the read is ready', async () => {
		const list = fakeList([OPEN])
		const wrapper = mountScreen(list)
		await showAll(wrapper)
		const cull = () => wrapper.find('.folder-level-card button')
		expect(cull().attributes('disabled')).toBeUndefined()

		list.state.value = 'failed'
		await flushPromises()
		expect(cull().attributes('disabled')).toBeDefined()
		list.state.value = 'loading'
		await flushPromises()
		expect(cull().attributes('disabled')).toBeDefined()
		list.state.value = 'ready'
		await flushPromises()
		expect(cull().attributes('disabled')).toBeUndefined()
	})

	// spec: FOLDERS-007.25
	it('shows no photo count on the level card until the read is ready', async () => {
		const list = fakeList([OPEN])
		const wrapper = mountScreen(list)
		await showAll(wrapper)
		expect(wrapper.find('.folder-level-card').text()).toContain('photos with subfolders')

		list.state.value = 'failed'
		await flushPromises()
		expect(wrapper.find('.folder-level-card').text()).not.toMatch(/photos with|undecided/)
		expect(wrapper.find('.folder-level-card').text()).toContain('–')
	})

	// spec: FOLDERS-007.25
	it('says Counting… instead of totals while a scan runs and shows them when it ends', async () => {
		const list = fakeList([OPEN], 'ready', { done: 7, total: 12 })
		const wrapper = mountScreen(list)

		expect(wrapper.find('.folders-progress').text()).toContain(`${MARK}Counting…`)
		expect(wrapper.find('.folders-progress').text()).not.toMatch(NO_TOTAL)
		expect(wrapper.find('.page-title-row').text()).toContain(`${MARK}Counting…`)

		list.updating.value = null
		await flushPromises()
		expect(wrapper.find('.folders-progress').text()).toMatch(/photos? open/)
		expect(wrapper.find('.folders-progress').text()).not.toContain('Counting')
	})

	// spec: FOLDERS-007.8
	it('shows a notice with Try again for a failed update and keeps the rows', async () => {
		const list = fakeList([OPEN], 'ready', null, {}, true)
		const wrapper = mountScreen(list)
		await showAll(wrapper)

		const notice = wrapper.find('.folders-screen__notice')
		expect(notice.text()).toContain(`${MARK}Could not update the folders.`)
		expect(wrapper.findAll('.folder-row')).toHaveLength(1)
		await notice.find('button').trigger('click')

		expect(list.refresh).toHaveBeenCalledOnce()
	})
})

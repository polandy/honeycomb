// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chip, crumbs, fakeList, MARK, mountScreen, names, row_, showAll, showSuggested } from './folders-screen-fixture.ts'
import { installMarkedCatalogue, uninstallMarkedCatalogue } from './l10n/marked-catalogue.ts'
import { doneRow, row } from './logic/folder-fixtures.ts'

const OPEN = row({ fileId: 1, path: '/Photos/Open' })
const DONE = doneRow({ fileId: 2, path: '/Photos/Done' })
const FRESH = doneRow({ fileId: 3, path: '/Photos/Fresh', photos: 112 }, 100)
const ALL_DONE = [doneRow({ fileId: 4, path: '/Photos/Trip/a' }), doneRow({ fileId: 5, path: '/Photos/Trip/b' })]
const MIXED = [doneRow({ fileId: 6, path: '/Photos/Mixed/a' }), row({ fileId: 7, path: '/Photos/Mixed/b' })]
const ROWS = [OPEN, DONE, FRESH, ...ALL_DONE, ...MIXED]

const toggle = (wrapper: ReturnType<typeof mountScreen>) => wrapper.find('.folder-filters__hide-done')
const line = (wrapper: ReturnType<typeof mountScreen>) => wrapper.find('.folders-screen__hidden')

describe('FoldersScreen Hide done', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		document.body.replaceChildren()
	})

	// spec: FOLDERS-002.14, FOLDERS-002.16
	it('hides the done rows of All while on, and names them in a line whose Show turns it off', async () => {
		const wrapper = mountScreen(fakeList(ROWS))
		await showAll(wrapper)
		expect(names(wrapper).toSorted()).toEqual(['Done', 'Fresh', 'Mixed', 'Open', 'Trip'])
		expect(line(wrapper).exists()).toBe(false)

		await wrapper.setProps({ hideDone: true })
		expect(names(wrapper).toSorted()).toEqual(['Mixed', 'Open'])
		expect(line(wrapper).text()).toContain(`${MARK}${MARK}3 done folders hidden`)
		await line(wrapper).find('button').trigger('click')

		expect(line(wrapper).find('button').text()).toBe(`${MARK}Show`)
		expect(wrapper.emitted('update:hideDone')).toEqual([[false]])
	})

	// spec: FOLDERS-002.16
	it('says every folder here is done in place of the list, with Show done folders', async () => {
		const wrapper = mountScreen(fakeList([DONE, ...ALL_DONE]), ['/Photos'], null, true, false, null, true)
		await showAll(wrapper)

		expect(names(wrapper)).toEqual([])
		expect(wrapper.text()).toContain(`${MARK}Every folder here is done.`)
		expect(wrapper.text()).not.toContain(`${MARK}No folders here.`)
		await line(wrapper).find('button').trigger('click')
		expect(line(wrapper).find('button').text()).toBe(`${MARK}Show done folders`)
		expect(wrapper.emitted('update:hideDone')).toEqual([[false]])
	})

	// spec: FOLDERS-002.15
	it('shows the saved toggle under All and a locked one under Suggested and New photos', async () => {
		for (const saved of [false, true]) {
			const wrapper = mountScreen(fakeList(ROWS), ['/Photos'], null, true, false, null, saved)
			await showAll(wrapper)
			expect(toggle(wrapper).attributes('aria-pressed')).toBe(String(saved))
			expect(toggle(wrapper).attributes('aria-disabled')).toBeUndefined()
			await toggle(wrapper).trigger('click')
			expect(wrapper.emitted('update:hideDone')).toEqual([[!saved]])

			await showSuggested(wrapper)
			expect(toggle(wrapper).attributes('aria-pressed')).toBe('true')
			expect(toggle(wrapper).attributes('aria-disabled')).toBe('true')
			await chip(wrapper, 'Filter', 'New photos').trigger('click')
			expect(toggle(wrapper).attributes('aria-pressed')).toBe('false')
			expect(toggle(wrapper).attributes('aria-disabled')).toBe('true')
			expect(names(wrapper)).toEqual(['Fresh'])
			expect(line(wrapper).exists()).toBe(false)
			wrapper.unmount()
		}
	})

	// spec: FOLDERS-002.17
	it('keeps hiding the done rows on the level opened from Suggested, on All', async () => {
		const deep = [row({ fileId: 8, path: '/Photos/Mixed/b/x' }), doneRow({ fileId: 9, path: '/Photos/Mixed/b/y' })]
		const wrapper = mountScreen(fakeList([...ROWS, ...deep]), ['/Photos'], null, true, false, null, true)
		await showAll(wrapper)
		await wrapper.find(`[aria-label="${MARK}Open Mixed"]`).trigger('click')
		await showSuggested(wrapper)
		await wrapper.findAll('.folder-breadcrumb__crumb')[0]!.trigger('click')
		await wrapper.find(`[aria-label="${MARK}Open Mixed"]`).trigger('click')

		expect(crumbs(wrapper)).toEqual(['Photos', 'Mixed'])
		expect(chip(wrapper, 'Filter', 'All').attributes('aria-pressed')).toBe('true')
		expect(names(wrapper)).toEqual(['b'])
		expect(line(wrapper).text()).toContain(`${MARK}${MARK}1 done folder hidden`)
	})

	// spec: FOLDERS-002.18
	it('carries the Done badge on a done folder with its new photos, and on a subtree done in all', async () => {
		const wrapper = mountScreen(fakeList(ROWS))
		await showAll(wrapper)

		const badges = (name: string) => row_(wrapper, name).findAll('.folder-row__badge').map((each) => each.text())
		expect(badges('Fresh')).toEqual([`${MARK}${MARK}12 new`, expect.stringContaining('· by Andy')])
		expect(badges('Done')).toEqual([expect.stringContaining('· by Andy')])
		expect(badges('Trip')).toEqual([`${MARK}${MARK}Done · all 2 folders`])
		expect(badges('Open')).toEqual([])
	})
})

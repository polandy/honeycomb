// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { formatFileSize } from '../../src/shared/l10n.ts'
import { chip, COMPLETE, crumbs, dialogButton, DONE, fakeList, MARK, mountScreen, names, OPEN, PHONE, READ_ONLY, row_, showSuggested } from './folders-screen-fixture.ts'
import { installMarkedCatalogue, uninstallMarkedCatalogue, untranslatedText } from './l10n/marked-catalogue.ts'
import { row } from './logic/folder-fixtures.ts'

describe('FoldersScreen', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		document.body.replaceChildren()
	})

	// spec: FOLDERS-007.18
	it('shows each row\'s previews as its cover and the icon for a folder without', async () => {
		const previewed = row({ fileId: 8, path: '/Photos/Alps', previews: [{ fileId: 31, mtime: 5, sidecarIds: [] }, { fileId: 32, mtime: 6, sidecarIds: [] }, { fileId: 33, mtime: 7, sidecarIds: [] }] })
		const wrapper = mountScreen(fakeList([previewed, OPEN]))
		await showSuggested(wrapper)

		expect(row_(wrapper, 'Alps').findAll('.folder-cover img')).toHaveLength(3)
		expect(row_(wrapper, 'Alps').find('.folder-cover img').attributes('src')).toContain('/image?fileId=31&size=256&v=5')
		expect(row_(wrapper, 'Trip').find('.folder-cover img').exists()).toBe(false)
		expect(row_(wrapper, 'Trip').find('.folder-cover__icon').exists()).toBe(true)
	})

	// spec: FOLDERS-007.11
	it('shows each row\'s state and offers Cull only on the open one', () => {
		const wrapper = mountScreen(fakeList([OPEN, COMPLETE, DONE, READ_ONLY]), ['/Photos'])
		const chosen = chip(wrapper, 'Filter', 'All')
		void chosen.trigger('click')

		return nextTick().then(() => {
			const trip = row_(wrapper, '2019 / Trip')
			expect(trip.text()).toContain(`${MARK}63 % undecided · ${MARK}18 in series · 2019`)
			expect(trip.find('.folder-row__parent').exists()).toBe(false)
			expect(trip.text()).toContain(`${MARK}100 photos`)
			expect(trip.text()).toContain(`${MARK}63 undecided`)
			expect(trip.find('.folder-row__split').attributes('aria-label')).toBe(`${MARK}30 picked · 63 undecided · 7 rejected`)
			expect(row_(wrapper, 'Done soon').text()).toContain(`${MARK}Complete · not marked done`)
			expect(row_(wrapper, 'Old').text()).toContain(`${MARK}Done 2026-11-02 · by Andy`)
			expect(row_(wrapper, 'Old').text()).toContain(`${MARK}4 new`)
			expect(row_(wrapper, 'Shared copy').text()).toContain(`${MARK}Read-only`)
			const culls = wrapper.findAll('.folder-row__cull')
			expect(culls.map((each) => each.attributes('aria-label'))).toEqual([`${MARK}Cull 2019 / Trip`])
			expect(untranslatedText(wrapper.element)).toEqual([])
		})
	})

	// spec: FOLDERS-007.24
	it('fills one button only, on the folder visited last, and culls on a click anywhere on an open card', async () => {
		const visited = row({ fileId: 9, path: '/Photos/Alps', lastActivity: 5 })
		const wrapper = mountScreen(fakeList([OPEN, visited]))
		const classes = (name: string, button: string) => row_(wrapper, name).find(button).classes()

		expect(classes('Alps', '.folder-row__cull')).toContain('button-vue--primary')
		expect(classes('2019 / Trip', '.folder-row__cull')).toContain('button-vue--secondary')
		expect(classes('Alps', '.folder-row__mark-done')).toContain('button-vue--tertiary')

		await showSuggested(wrapper)
		await row_(wrapper, 'Trip').trigger('click')

		expect(wrapper.emitted('cull')).toEqual([[{ paths: ['/Photos/2019/Trip'], subfolders: false }]])
	})

	// spec: FOLDERS-007.24
	it('culls once when the button is pressed, and not at all from More or a card without a cull', async () => {
		const wrapper = mountScreen(fakeList([OPEN, COMPLETE]))

		await wrapper.find('.folder-row__cull').trigger('click')
		await row_(wrapper, 'Done soon').trigger('click')
		await row_(wrapper, '2019 / Trip').find('[aria-label$="More for 2019 / Trip"]').trigger('click')

		expect(wrapper.emitted('cull')).toHaveLength(1)
		expect(wrapper.emitted('markDone')).toBeUndefined()
	})

	// spec: FOLDERS-007.13
	it('culls the folder without its subfolders', async () => {
		const wrapper = mountScreen(fakeList([OPEN]))

		await wrapper.find('.folder-row__cull').trigger('click')

		expect(wrapper.emitted('cull')).toEqual([[{ paths: ['/Photos/2019/Trip'], subfolders: false }]])
	})

	// spec: FOLDERS-007.12
	it('opens the row\'s menu with Cull, Cull with subfolders and Open in Files, and closes it by Cancel', async () => {
		const wrapper = mountScreen(fakeList([OPEN]))
		await showSuggested(wrapper)

		await row_(wrapper, 'Trip').find(`[aria-label="${MARK}More for Trip"]`).trigger('click')
		await flushPromises()
		expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Trip')
		const files = [...document.body.querySelectorAll<HTMLAnchorElement>('[role="dialog"] a')].find((each) => each.textContent?.includes('Open in Files'))
		expect(files?.getAttribute('href')).toContain('/apps/files/?dir=%2FPhotos%2F2019%2FTrip')
		dialogButton('Cull with subfolders')!.click()
		await flushPromises()
		expect(wrapper.emitted('cull')).toEqual([[{ paths: ['/Photos/2019/Trip'], subfolders: true }]])
		expect(document.body.querySelector('[role="dialog"]')).toBeNull()

		await row_(wrapper, 'Trip').find(`[aria-label="${MARK}More for Trip"]`).trigger('click')
		await flushPromises()
		dialogButton('Cull')!.click()
		await flushPromises()
		expect(wrapper.emitted('cull')?.[1]).toEqual([{ paths: ['/Photos/2019/Trip'], subfolders: false }])

		await row_(wrapper, 'Trip').find(`[aria-label="${MARK}More for Trip"]`).trigger('click')
		await flushPromises()
		dialogButton('Cancel')!.click()
		await flushPromises()
		expect(document.body.querySelector('[role="dialog"]')).toBeNull()
		expect(wrapper.emitted('cull')).toHaveLength(2)
	})

	// spec: FOLDERS-007.12
	it('disables both Cull entries of a read-only folder\'s menu', async () => {
		const wrapper = mountScreen(fakeList([READ_ONLY]))
		await chip(wrapper, 'Filter', 'All').trigger('click')

		await row_(wrapper, 'Shared copy').find(`[aria-label="${MARK}More for Shared copy"]`).trigger('click')
		await flushPromises()

		expect(dialogButton('Cull')!.getAttribute('aria-disabled')).toBe('true')
		expect(dialogButton('Cull with subfolders')!.getAttribute('aria-disabled')).toBe('true')
	})

	// spec: MOVE-005.12
	it('asks to move the folder without its subfolders by Move folder…, disabled for a read-only folder', async () => {
		const wrapper = mountScreen(fakeList([OPEN, READ_ONLY]))
		await showSuggested(wrapper)

		await row_(wrapper, 'Trip').find(`[aria-label="${MARK}More for Trip"]`).trigger('click')
		await flushPromises()
		dialogButton('Move folder…')!.click()
		await flushPromises()
		expect(wrapper.emitted('moveFolder')).toEqual([[{ paths: ['/Photos/2019/Trip'], subfolders: false }]])
		expect(wrapper.emitted('cull')).toBeUndefined()
		expect(document.body.querySelector('[role="dialog"]')).toBeNull()

		await chip(wrapper, 'Filter', 'All').trigger('click')
		await row_(wrapper, 'Shared copy').find(`[aria-label="${MARK}More for Shared copy"]`).trigger('click')
		await flushPromises()
		expect(dialogButton('Move folder…')!.getAttribute('aria-disabled')).toBe('true')
		dialogButton('Cancel')!.click()
		await flushPromises()
		expect(document.body.querySelector('[role="dialog"]')).toBeNull()
	})

	// spec: FOLDERS-007.32
	it('opens the folder in Browse by Browse, also for a read-only folder', async () => {
		const wrapper = mountScreen(fakeList([OPEN, READ_ONLY]))
		await showSuggested(wrapper)

		await row_(wrapper, 'Trip').find(`[aria-label="${MARK}More for Trip"]`).trigger('click')
		await flushPromises()
		dialogButton('Browse')!.click()
		await flushPromises()
		expect(wrapper.emitted('browse')).toEqual([[{ paths: ['/Photos/2019/Trip'], subfolders: false }]])
		expect(wrapper.emitted('cull')).toBeUndefined()
		expect(document.body.querySelector('[role="dialog"]')).toBeNull()

		await chip(wrapper, 'Filter', 'All').trigger('click')
		await row_(wrapper, 'Shared copy').find(`[aria-label="${MARK}More for Shared copy"]`).trigger('click')
		await flushPromises()
		expect(dialogButton('Browse')!.getAttribute('aria-disabled')).toBeNull()
		dialogButton('Cancel')!.click()
		await flushPromises()
	})

	// spec: MOVE-004.31
	it('offers no Move folder… while originals are protected', async () => {
		const wrapper = mountScreen(fakeList([OPEN]), ['/Photos'], null, true, true)
		await showSuggested(wrapper)

		await row_(wrapper, 'Trip').find(`[aria-label="${MARK}More for Trip"]`).trigger('click')
		await flushPromises()

		expect(dialogButton('Cull')).toBeDefined()
		expect(dialogButton('Move folder…')).toBeUndefined()
		dialogButton('Cancel')!.click()
		await flushPromises()
	})

	// spec: FOLDERS-007.9, FOLDERS-002.13
	it('shows the listed folders and their size, the library\'s progress with a bar per root, and one root\'s alone', async () => {
		const wrapper = mountScreen(fakeList([OPEN, DONE, PHONE]), ['/Photos', '/Phone'])
		const card = () => wrapper.find('.folders-progress')
		const title = () => wrapper.find('.folder-level-header__title')

		expect(title().find('.page-title-row__title').text()).toBe(`${MARK}Library`)
		expect(card().find('.folders-progress__name').exists()).toBe(false)
		expect(title().text()).toContain(`${MARK}${MARK}2 folders · ${formatFileSize(OPEN.bytes + DONE.bytes + PHONE.bytes)}`)
		expect(card().text()).toMatch(/200 of 304 photos open, .*1 of 3 folders done/)
		expect(card().text()).toContain(`${MARK}1 this month`)
		expect(card().findAll('.folders-progress__root')).toHaveLength(2)

		await chip(wrapper, 'Filter', 'All').trigger('click')
		await wrapper.find(`[aria-label="${MARK}Open /Phone"]`).trigger('click')
		await chip(wrapper, 'Filter', 'Suggested').trigger('click')

		expect(title().find('.page-title-row__title').text()).toBe('/Phone')
		expect(title().text()).toContain(`${MARK}${MARK}1 folder · ${formatFileSize(PHONE.bytes)}`)
		expect(card().findAll('.folders-progress__root')).toHaveLength(0)
		expect(names(wrapper)).toEqual(['Camera'])
	})

	// spec: FOLDERS-007.10
	it('filters by the chips with their counts and sorts by the menu', async () => {
		const big = row({ fileId: 6, path: '/Photos/Big', bytes: 9e9, undecided: 10, picked: 90, rejected: 0 })
		const wrapper = mountScreen(fakeList([OPEN, DONE, big, PHONE]), ['/Photos', '/Phone'])

		expect(chip(wrapper, 'Filter', 'Suggested').text()).toContain('3')
		expect(chip(wrapper, 'Filter', 'New photos').text()).toContain('1')
		expect(chip(wrapper, 'Filter', 'All').text()).toContain('4')
		const chips = wrapper.find(`[role="group"][aria-label="${MARK}Filter"]`).findAll('button')
		expect(chips[0]!.attributes('aria-pressed')).toBe('true')
		expect(chips[0]!.text()).toContain('All')
		expect(names(wrapper)).toEqual(['/Photos', '/Phone'])

		await showSuggested(wrapper)
		expect(wrapper.findAll('.folders-screen__root-heading').map((each) => each.find('[translate="no"]').text())).toEqual(['/Photos', '/Phone'])
		expect(names(wrapper)).toEqual(['Trip', 'Big', 'Camera'])

		await chip(wrapper, 'Filter', 'New photos').trigger('click')
		expect(names(wrapper)).toEqual(['Old'])

		await chip(wrapper, 'Filter', 'All').trigger('click')
		expect(names(wrapper)).toEqual(['/Photos', '/Phone'])

		await chip(wrapper, 'Filter', 'Suggested').trigger('click')
		await wrapper.find('select').setValue('size')
		expect(names(wrapper)).toEqual(['Big', 'Trip', 'Camera'])

		await wrapper.find('select').setValue('oldest')
		expect(wrapper.findAll('.folders-screen__year').map((each) => each.text())).toEqual(['2019', '2020', '2020'])
		expect(untranslatedText(wrapper.element)).toEqual([])
	})

	// spec: FOLDERS-007.31, FOLDERS-002.11
	it('flips the direction by its button, disabled for a fixed sort, and shows each row\'s size with a bar', async () => {
		const big = row({ fileId: 6, path: '/Photos/Big', bytes: 2 * 1024 ** 3, undecided: 10, picked: 90, rejected: 0 })
		const small = row({ fileId: 7, path: '/Photos/Small', bytes: 512 * 1024 ** 2 })
		const wrapper = mountScreen(fakeList([big, small]))
		await showSuggested(wrapper)
		const direction = () => wrapper.find('.folder-filters__direction')

		await wrapper.find('select').setValue('size')
		expect(direction().text()).toContain(`${MARK}Largest`)
		expect(names(wrapper)).toEqual(['Big', 'Small'])
		expect(wrapper.findAll('.folder-size__value').map((each) => each.text())).toEqual(['2 GB', '512 MB'])
		expect(wrapper.findAll('.folder-size__bar').map((each) => each.attributes('style'))).toEqual(['width: 100%;', 'width: 25%;'])

		await direction().trigger('click')
		expect(direction().text()).toContain(`${MARK}Smallest`)
		expect(names(wrapper)).toEqual(['Small', 'Big'])

		await wrapper.find('select').setValue('name')
		expect(direction().text()).toContain(`${MARK}A–Z`)
		expect(names(wrapper)).toEqual(['Big', 'Small'])

		await wrapper.find('select').setValue('oldest')
		expect(direction().attributes('aria-disabled')).toBe('true')
		expect(untranslatedText(wrapper.element)).toEqual([])
	})

	// spec: FOLDERS-007.31
	it('sorts by the header row: the active column flips, another starts at its default, aria-sort follows', async () => {
		const big = row({ fileId: 6, path: '/Photos/Big', bytes: 2 * 1024 ** 3, undecided: 10, picked: 90, rejected: 0 })
		const small = row({ fileId: 7, path: '/Photos/Small', bytes: 512 * 1024 ** 2 })
		const wrapper = mountScreen(fakeList([small, big]))
		await showSuggested(wrapper)
		const header = (label: string) => wrapper.findAll('.folder-sort-header [role="columnheader"]').find((each) => each.text().includes(label))!
		const sorts = () => wrapper.findAll('.folder-sort-header [role="columnheader"]').map((each) => each.attributes('aria-sort'))

		expect(sorts()).toEqual(['none', 'none', 'none'])
		await header('Size').find('button').trigger('click')
		expect(sorts()).toEqual(['none', 'none', 'descending'])
		expect(names(wrapper)).toEqual(['Big', 'Small'])
		expect((wrapper.find('select').element as HTMLSelectElement).value).toBe('size')

		await header('Size').find('button').trigger('click')
		expect(sorts()).toEqual(['none', 'none', 'ascending'])
		expect(names(wrapper)).toEqual(['Small', 'Big'])

		await header('Progress').find('button').trigger('click')
		expect(sorts()).toEqual(['none', 'ascending', 'none'])
		expect(names(wrapper)).toEqual(['Small', 'Big'])

		await header('Name').find('button').trigger('click')
		expect(sorts()).toEqual(['ascending', 'none', 'none'])
		await header('Name').find('button').trigger('click')
		expect(sorts()).toEqual(['descending', 'none', 'none'])
		expect(names(wrapper)).toEqual(['Small', 'Big'])
	})

	// spec: FOLDERS-007.10
	it('shows no root chips and no root headings with one root', () => {
		const wrapper = mountScreen(fakeList([OPEN]))

		expect(wrapper.find(`[role="group"][aria-label="${MARK}Library root"]`).exists()).toBe(false)
		expect(crumbs(wrapper)).toEqual(['Photos'])
		expect(wrapper.find('.folders-screen__root-heading').exists()).toBe(false)
		expect(wrapper.find('.folders-progress__root').exists()).toBe(false)
	})

	// spec: FOLDERS-007.7
	it('shows how many folders are being updated, with a bar', () => {
		const wrapper = mountScreen(fakeList([OPEN], 'ready', { done: 7, total: 12 }))

		const strip = wrapper.find('.folders-screen__updating')
		expect(strip.text()).toContain(`${MARK}Updating 5 folders`)
		expect(strip.find('[role="progressbar"]').attributes()).toMatchObject({ 'aria-valuenow': '7', 'aria-valuemax': '12' })
	})

	// spec: FOLDERS-007.8
	it('says when the folders could not be read and reads them again on Try again', async () => {
		const list = fakeList([], 'failed')
		const wrapper = mountScreen(list)

		expect(wrapper.text()).toContain(`${MARK}Could not load the folders.`)
		await wrapper.findAll('button').find((each) => each.text() === `${MARK}Try again`)!.trigger('click')

		expect(list.refresh).toHaveBeenCalledOnce()
		expect(untranslatedText(wrapper.element)).toEqual([])
	})

	it('says while it reads the folders, and when none is left by the filter', async () => {
		const list = fakeList([], 'loading')
		const wrapper = mountScreen(list)
		expect(wrapper.text()).toContain(`${MARK}Loading the folders…`)

		list.state.value = 'ready'
		list.rows.value = [DONE]
		await showSuggested(wrapper)

		expect(wrapper.text()).toContain(`${MARK}No folders here.`)
	})

	// spec: FOLDERS-007.14
	it('keeps its scroll while a cull hides it', async () => {
		const list = fakeList([OPEN])
		const wrapper = mountScreen(list)
		const scroller = wrapper.element as HTMLElement
		scroller.scrollTop = 300

		list.shown.value = false
		await nextTick()
		scroller.scrollTop = 0
		list.shown.value = true
		await nextTick()
		await nextTick()

		expect(scroller.scrollTop).toBe(300)
	})
})

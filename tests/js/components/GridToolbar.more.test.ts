// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import AppIcon from '../../../src/components/AppIcon.vue'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'
import { mountToolbar } from './grid-toolbar-mount.ts'
import { PopoverStub } from './stubs.ts'

const MARK = TRANSLATED_MARK

describe('GridToolbar More menu', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: GRID-001.17
	it('keeps Compare series in the toolbar from 900 px and in the More menu below, with its count, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu__narrow').find((button) => button.text().includes('Compare series'))!
		const wrapper = mountToolbar(set, 1, { series: 4 })

		expect(wrapper.find('[aria-label*="Compare series"]').classes()).toContain('grid-toolbar__wide')
		expect(item(mountToolbar(set)).attributes('disabled')).toBeDefined()
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Compare series 4')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('compareSeries')).toHaveLength(1)
	})

	// spec: SERIES-008.2
	it('reduces the series to the sharpest from the More menu with their count, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu button').find((button) => button.text().includes('Reduce series to the sharpest'))!
		const wrapper = mountToolbar(set, 1, { reducible: 3 })

		expect(item(mountToolbar(set)).attributes('disabled')).toBeDefined()
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Reduce series to the sharpest… 3')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('reduceSeries')).toHaveLength(1)
	})

	// spec: GRID-001.22
	it('clears the picks and rejects from the More menu with their count, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu button').find((button) => button.text().includes('Clear picks/rejects'))!
		const wrapper = mountToolbar(set, 1, { clearable: 10 })

		expect(item(mountToolbar(set)).attributes('disabled')).toBeDefined()
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Clear picks/rejects 10')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('clearFlags')).toHaveLength(1)
	})

	// spec: GRID-001.21
	it('writes the picks and rejects to XMP from the More menu with the count of differing files, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu button').find((button) => button.text().includes('Write picks/rejects to XMP'))!
		const wrapper = mountToolbar(set, 1, { xmpToWrite: 211 })

		expect(item(mountToolbar(set)).attributes('disabled')).toBeDefined()
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Write picks/rejects to XMP 211')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('writeXmp')).toHaveLength(1)
	})

	// spec: GRID-001.17, DELETE-002.19
	it('reviews the rejects from the More menu at every width, with its count and Ctrl+Backspace, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu button').find((button) => button.text().includes('Review rejects'))!
		const wrapper = mountToolbar(set, 1, { rejected: 4 })

		expect(wrapper.find('[aria-label*="Review rejects"]').classes()).toContain('grid-toolbar__wide')
		expect(item(mountToolbar(set)).attributes('disabled')).toBeDefined()
		expect(item(wrapper).classes()).not.toContain('grid-more-menu__narrow')
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Review rejects 4Ctrl+Backspace')
		expect(item(wrapper).findComponent(AppIcon).props('name')).toBe('review')
		expect(item(wrapper).find('kbd').text()).toBe('Ctrl+Backspace')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('reviewRejects')).toHaveLength(1)
	})

	it('removes RAWs from the More menu with their count, held while there are none', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('button').find((button) => button.text().includes('Remove RAWs'))!
		const none = item(mountToolbar(set))
		const wrapper = mountToolbar(set, 1, { rawRemovable: 88 })

		expect(none.attributes('disabled')).toBeDefined()
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Remove RAWs… 88')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('removeRaws')).toHaveLength(1)
	})

	// spec: DECISIONS-002.7
	it('resumes at the stored picture from the More menu, shown only while there is one', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('button').find((button) => button.text().includes('Resume'))
		const wrapper = mountToolbar(set, 1, { resumeName: 'IMG_9' })

		expect(item(mountToolbar(set))).toBeUndefined()
		expect(item(wrapper)!.text()).toBe(`${MARK}Resume at IMG_9`)
		await item(wrapper)!.trigger('click')
		expect(wrapper.emitted('resume')).toHaveLength(1)
	})

	// spec: DECISIONS-002.7
	it('shows a Resume button next to the progress only while the offer is open', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const button = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.find('[data-resume-offer]')
		const wrapper = mountToolbar(set, 1, { resumeName: 'IMG_9', resumeOffered: true })

		expect(button(mountToolbar(set, 1, { resumeName: 'IMG_9' })).exists()).toBe(false)
		expect(button(wrapper).text()).toBe(`${MARK}Resume`)
		expect(button(wrapper).attributes('aria-label')).toBe(`${MARK}Continue where you left off`)
		await button(wrapper).trigger('click')
		expect(wrapper.emitted('resume')).toHaveLength(1)
	})

	// spec: MOVE-004.2
	it('moves the picks, or the filtered photos while a filter is on, from the More menu with their count, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('button').find((button) => button.text().replaceAll(MARK, '').startsWith('Move'))!
		const filtered = mountToolbar(set, 1, { movable: 5, activeFilters: 1 })

		expect(item(mountToolbar(set)).attributes('disabled')).toBeDefined()
		expect(item(mountToolbar(set, 1, { movable: 3 })).text().replaceAll(MARK, '')).toBe('Move picks… 3')
		expect(item(filtered).text().replaceAll(MARK, '')).toBe('Move filtered… 5')
		await item(filtered).trigger('click')
		expect(filtered.emitted('move')).toHaveLength(1)
	})

	// spec: MOVE-005.1, MOVE-005.2
	it('moves every picture of the folder set from the More menu with their count, held at 0, whatever the filter', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('button').find((button) => button.text().replaceAll(MARK, '').startsWith('Move all'))!
		const filtered = mountToolbar(set, 1, { allMovable: 12, movable: 5, activeFilters: 1 })

		expect(item(mountToolbar(set)).attributes('disabled')).toBeDefined()
		expect(item(mountToolbar(set)).text().replaceAll(MARK, '')).toBe('Move all… 0')
		expect(item(filtered).text().replaceAll(MARK, '')).toBe('Move all… 12')
		await item(filtered).trigger('click')
		expect(filtered.emitted('moveAll')).toHaveLength(1)
		expect(filtered.emitted('move')).toBeUndefined()
	})

	it('opens the settings from the More menu', async () => {
		const wrapper = mountToolbar({ paths: ['/Trip'], subfolders: false })
		const item = wrapper.findAll('button').find((button) => button.text().replaceAll(MARK, '') === 'Settings')!

		await item.trigger('click')

		expect(wrapper.emitted('openSettings')).toHaveLength(1)
	})

	// spec: GRID-001.7
	it('sets the thumbnail size from the More menu', async () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: false })
		const range = wrapper.find(`input[type="range"][aria-label="${MARK}Thumbnail size"]`)

		expect(wrapper.find(`[aria-label="${MARK}More"]`).exists()).toBe(true)
		expect(range.attributes()).toMatchObject({ min: '90', max: '340' })
		expect((range.element as HTMLInputElement).value).toBe('150')
		await range.setValue('200')

		expect(wrapper.emitted('update:tileSize')).toEqual([[200]])
	})

	// spec: GRID-001.18
	it('groups the More menu under headings, one separator between the groups', () => {
		const menu = mountToolbar({ paths: ['/A', '/B'], subfolders: false }, 2, { resumeName: 'IMG_9' }).find('.grid-more-menu')
		const groups = menu.findAll('[role="group"]')
		const itemsOf = (group: (typeof groups)[number]) => group.findAll('button').map((button) => button.text().replaceAll(MARK, '').replace(/\s\d.*$/, ''))

		expect(groups.map((group) => group.find('h3').text().replaceAll(MARK, ''))).toEqual(['View', 'Cull', 'Files', 'Picks and rejects'])
		expect(itemsOf(groups[1]!)).toEqual(['Resume at IMG_9', 'Review rejects', 'Compare series', 'Reduce series to the sharpest…'])
		expect(itemsOf(groups[2]!)).toEqual(['Remove RAWs…', 'Move picks…', 'Move all…'])
		expect(itemsOf(groups[3]!)).toEqual(['Clear picks/rejects', 'Write picks/rejects to XMP'])
		expect(menu.findAll('hr')).toHaveLength(4)
		expect(menu.findAll('hr').every((rule) => rule.element.previousElementSibling?.getAttribute('role') === 'group' && rule.element.nextElementSibling !== null)).toBe(true)
		expect(menu.element.lastElementChild!.textContent!.replaceAll(MARK, '').trim()).toBe('Settings')
	})

	// spec: GRID-001.21
	it('explains XMP in a tooltip on the entry that writes it', () => {
		const menu = mountToolbar({ paths: ['/A'], subfolders: false }, 1, { xmpToWrite: 3 }).find('.grid-more-menu')
		const entry = menu.findAll('button').find((button) => button.text().includes('Write picks/rejects to XMP'))!

		expect(entry.attributes('data-tip')!.replaceAll(MARK, '')).toBe('Saves your picks, rejects and Keep RAW in the .xmp files next to the photos, so digiKam and darktable show them too.')
	})

	// spec: GRID-001.18
	it.each(['Review rejects', 'Compare series', 'Remove RAWs', 'Move picks', 'Move all', 'Resume at', 'Settings'])('closes the More menu when %s is chosen', async (label) => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: false }, 1, { rejected: 1, series: 1, rawRemovable: 1, movable: 1, allMovable: 1, resumeName: 'IMG_9' })
		const popover = wrapper.findComponent(PopoverStub)
		await popover.vm.$emit('update:shown', true)
		expect(popover.props('shown')).toBe(true)

		await wrapper.find('.grid-more-menu').findAll('button').find((button) => button.text().includes(label))!.trigger('click')

		expect(popover.props('shown')).toBe(false)
	})

	// spec: GRID-001.18
	it('keeps the More menu open while a view option changes', async () => {
		const wrapper = mountToolbar({ paths: ['/A', '/B'], subfolders: false }, 2)
		const popover = wrapper.findComponent(PopoverStub)
		await popover.vm.$emit('update:shown', true)

		await wrapper.find('input[type="range"]').setValue('200')
		await wrapper.find('input[type="checkbox"]').setValue(true)
		await wrapper.find('input[type="radio"][value="capture-time"]').setValue(true)

		expect(popover.props('shown')).toBe(true)
	})

	// spec: GRID-001.9
	it('offers Group by folder only when the cull spans more than one folder', async () => {
		expect(mountToolbar({ paths: ['/A'], subfolders: true }, 1).text()).not.toContain('Group by folder')
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: true }, 2)

		await wrapper.find('input[type="checkbox"]').setValue(true)

		expect(wrapper.text()).toContain(`${MARK}Group by folder`)
		expect(wrapper.emitted('update:groupByFolder')).toEqual([[true]])
	})

	// spec: GRID-004.2
	it('offers Show file names with its key below Group by folder, also for one folder', async () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: true }, 1)
		const box = wrapper.findAll('.grid-more-menu .checkbox-radio-switch').find((option) => option.text().includes('Show file names'))!

		expect(box.text()).toContain('Shift+J')
		await box.find('input[type="checkbox"]').setValue(true)
		expect(wrapper.emitted('update:fileNames')).toEqual([[true]])
		const labels = mountToolbar({ paths: ['/A', '/B'], subfolders: false }, 2).findAll('.grid-more-menu .checkbox-radio-switch').map((option) => option.text())
		expect(labels.findIndex((label) => label.includes('Show file names'))).toBe(labels.findIndex((label) => label.includes('Group by folder')) + 1)
	})

	// spec: GRID-002.8
	it('chooses the sort order in the More menu', async () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: false })
		const radios = wrapper.findAll('input[type="radio"]')

		expect(wrapper.text()).toContain(`${MARK}Sort by`)
		expect(radios.map((radio) => (radio.element as HTMLInputElement).checked)).toEqual([true, false])
		await radios[1]!.setValue(true)

		expect(wrapper.text()).toContain(`${MARK}File name`)
		expect(wrapper.text()).toContain(`${MARK}Capture time`)
		expect(wrapper.emitted('update:sortOrder')).toEqual([['capture-time']])
	})
})

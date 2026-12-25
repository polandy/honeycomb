// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import AppIcon from '../../../src/components/AppIcon.vue'
import FlagFilter from '../../../src/components/FlagFilter.vue'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue, untranslatedText } from '../l10n/marked-catalogue.ts'
import { mountToolbar } from './grid-toolbar-mount.ts'
import { PopoverStub } from './stubs.ts'

const MARK = TRANSLATED_MARK

const setName = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.find('.grid-toolbar__set').text().replaceAll(MARK, '')

describe('GridToolbar', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: GRID-001.18
	it('opens the ⋯ menu under its button, aligned to the right edge', () => {
		expect(mountToolbar({ paths: ['/Photos/Trip'], subfolders: false }).find('[placement="bottom-end"]').exists()).toBe(true)
	})

	// spec: GRID-001.34
	it.each([
		[{ paths: ['/Photos/Trip'], subfolders: false }, ['Photos'], 'Trip'],
		[{ paths: ['/Photos/Trip'], subfolders: true }, ['Photos'], 'Trip + subfolders'],
		[{ paths: ['/Photos/2025/Spring/Trip'], subfolders: false }, ['Photos', '2025', 'Spring'], 'Trip'],
		[{ paths: ['/Trip'], subfolders: false }, [], 'Trip'],
		[{ paths: ['/A', '/B'], subfolders: false }, [], '2 folders'],
		[{ paths: ['/A', '/B'], subfolders: true }, [], '2 folders + subfolders'],
	])('names the folder set %o by its parent folders %o and "%s"', (folderSet, parents, name) => {
		const wrapper = mountToolbar(folderSet)
		const segments = wrapper.findAll('.grid-toolbar__segment')

		expect(segments.map((segment) => segment.text())).toEqual(parents)
		expect(segments.every((segment) => segment.attributes('translate') === 'no')).toBe(true)
		expect(wrapper.find('.grid-toolbar__leaf').text().replaceAll(MARK, '')).toBe(name)
		expect(setName(wrapper)).toBe([...parents, name].join('/'))
	})

	it('reviews the rejects from a button with their count, held while there are none', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const none = mountToolbar(set).find('[aria-label*="Review rejects"]')
		const wrapper = mountToolbar(set, 1, { rejected: 12 })
		const button = wrapper.find('[aria-label*="Review rejects"]')

		expect(none.attributes('aria-disabled')).toBe('true')
		expect(none.find('.grid-toolbar__badge').exists()).toBe(false)
		expect(button.attributes('data-tip')!.replaceAll(MARK, '')).toBe('Review rejects')
		expect(button.attributes('data-tip-key')).toBe('Ctrl+Backspace')
		expect(button.find('.grid-toolbar__badge').text()).toBe('12')
		await button.trigger('click')
		expect(wrapper.emitted('reviewRejects')).toHaveLength(1)
	})

	it('shows a check-list icon on Review rejects', () => {
		const wrapper = mountToolbar({ paths: ['/Trip'], subfolders: false }, 1, { rejected: 2 })

		expect(wrapper.find('[aria-label*="Review rejects"]').findComponent(AppIcon).props('name')).toBe('review')
	})

	// spec: SERIES-001.6
	it('compares the series from a button with their count, held while there are none', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const none = mountToolbar(set).find('[aria-label*="Compare series"]')
		const wrapper = mountToolbar(set, 1, { series: 3 })
		const button = wrapper.find('[aria-label*="Compare series"]')

		expect(none.attributes('aria-disabled')).toBe('true')
		expect(none.find('.grid-toolbar__badge').exists()).toBe(false)
		expect(button.attributes('aria-label')!.replaceAll(MARK, '')).toBe('Compare series: 3')
		expect(button.attributes('data-tip')!.replaceAll(MARK, '')).toBe('Compare series')
		expect(button.attributes('data-tip-key')).toBe('N')
		expect(button.find('.grid-toolbar__badge').text()).toBe('3')
		await button.trigger('click')
		expect(wrapper.emitted('compareSeries')).toHaveLength(1)
	})

	// spec: FOLDERS-007.15
	it('names the set button with its visible text first', () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: true })

		const label = (wrapper.find('.grid-toolbar__set').attributes('aria-label') ?? '').replaceAll(MARK, '')
		expect(setName(wrapper)).toBe('A + subfolders')
		expect(label).toBe('A + subfolders. Change folders: /A')
	})

	// spec: FOLDERS-007.15
	it('opens the folders home from Home and the folder picker from the set name', async () => {
		const wrapper = mountToolbar({ paths: ['/A', '/B'], subfolders: false })

		await wrapper.find(`[aria-label="${MARK}Home"]`).trigger('click')
		expect(wrapper.emitted('home')).toEqual([[]])
		expect(wrapper.emitted('changeFolders')).toBeUndefined()

		await wrapper.find('.grid-toolbar__set').trigger('click')

		expect(wrapper.find('.grid-toolbar__set').attributes('aria-label')?.replaceAll(MARK, '')).toBe('2 folders. Change folders: /A, /B')
		expect(wrapper.emitted('changeFolders')).toEqual([[]])
		expect(wrapper.emitted('home')).toEqual([[]])
	})

	// spec: FOLDERS-007.14
	it('goes back to the folders from Home on a cull opened from the list', async () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: false }, 1, {}, true)

		await wrapper.find(`[aria-label="${MARK}Back to folders"]`).trigger('click')

		expect(wrapper.find(`[aria-label="${MARK}Home"]`).exists()).toBe(false)
		expect(wrapper.emitted('back')).toEqual([[]])
		expect(wrapper.emitted('changeFolders')).toBeUndefined()
	})

	// spec: GRID-002.2
	it('passes the flag filter on and forwards its changes', async () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: false }, 1, { flags: new Set(['rejected']) })

		expect(wrapper.findComponent(FlagFilter).props('flags')).toEqual(new Set(['rejected']))
		await wrapper.find(`.flag-filter [aria-label^="${MARK}Picked"]`).trigger('click')

		expect(wrapper.emitted('update:flags')).toEqual([[new Set(['rejected', 'picked'])]])
	})

	// spec: GRID-002.7
	it('keeps the whole progress and suffixes the shown photos while the filters hide photos', () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: false }, 1, { decided: 4, total: 24, shown: 22 })

		expect(wrapper.find('.cull-progress__count').text()).toContain(`${MARK}${MARK}4 of 24 photos decided · ${MARK}${MARK}22 photos shown`)
	})

	// spec: SERIES-003.18
	it('shows no similarity, which the strip over the grid shows', () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: false })

		expect(wrapper.findAll('[role="progressbar"]').map((bar) => bar.attributes('aria-label'))).toEqual([`${MARK}Decided`])
	})

	// spec: GRID-002.6
	it('toggles the filter bar and counts the active filters', async () => {
		const closed = mountToolbar({ paths: ['/A'], subfolders: false })
		const filters = () => closed.find(`[aria-label^="${MARK}Filters"]`)

		expect(filters().attributes()).toMatchObject({ 'aria-pressed': 'false', 'aria-expanded': 'false' })
		expect(closed.find('.grid-toolbar__badge').exists()).toBe(false)
		await filters().trigger('click')
		expect(closed.emitted('update:filtersOpen')).toEqual([[true]])

		const open = mountToolbar({ paths: ['/A'], subfolders: false }, 1, { filtersOpen: true, activeFilters: 2 })
		const button = open.find(`[aria-label="${MARK}Filters (2)"]`)
		expect(button.attributes()).toMatchObject({ 'aria-pressed': 'true', 'aria-expanded': 'true' })
		expect(open.find('.grid-toolbar__badge').text()).toBe('2')
		await button.trigger('click')
		expect(open.emitted('update:filtersOpen')).toEqual([[false]])
	})

	// spec: GRID-001.14
	it.each([
		['Filters', { activeFilters: 2 }, false],
		['Filters', { activeFilters: 2, filtersOpen: true }, true],
		['Select', { selecting: true, selected: 4 }, true],
		['Review rejects', { rejected: 12 }, false],
		['Compare series', { series: 3 }, false],
	] as const)('colours the %s badge for %o as pressed: %s', (label, cull, pressed) => {
		const badge = mountToolbar({ paths: ['/A'], subfolders: false }, 1, cull).find(`[aria-label^="${MARK}${label}"] .grid-toolbar__badge`)
		expect(badge.classes('grid-toolbar__badge--pressed')).toBe(pressed)
	})

	it('renders no text that bypasses the catalogue but the folder name', () => {
		const wrapper = mountToolbar({ paths: ['/Photos/Trip'], subfolders: false }, 2, { activeFilters: 1 })

		expect(untranslatedText(wrapper.element as Element)).toEqual(['Trip'])
	})
	// spec: GRID-003.1
	it('enters and leaves selection mode with Select', async () => {
		const wrapper = mountToolbar({ paths: ['/Photos/Trip'], subfolders: false })
		const select = wrapper.find(`[aria-label="${MARK}Select"]`)
		expect(select.attributes('aria-pressed')).toBe('false')
		expect(wrapper.find('.selection-row').exists()).toBe(false)

		await select.trigger('click')
		await wrapper.setProps({ selection: { selecting: true, selected: 0 } })
		await wrapper.find(`[aria-label="${MARK}Select"]`).trigger('click')

		expect(wrapper.emitted('update:selecting')).toEqual([[true], [false]])
	})

	// spec: GRID-003.20
	it('puts the selection row in the view row, which holds nothing else, at every width', async () => {
		const wrapper = mountToolbar({ paths: ['/Photos/Trip'], subfolders: false }, 1, { selecting: true, selected: 1234 })
		const row = wrapper.find('.grid-toolbar__row--view .grid-selection-row')
		const named = (label: string) => row.findAll('button').find((found) => found.attributes('aria-label')?.includes(label) || found.text().includes(label))!

		expect(row.text()).toContain('1,234 selected')
		expect(wrapper.find(`[aria-label="${MARK}Select: 1,234 selected"]`).attributes('aria-pressed')).toBe('true')
		await named('Filters').trigger('click')
		await named('Done').trigger('click')

		expect(wrapper.emitted('update:filtersOpen')).toEqual([[true]])
		expect(wrapper.emitted('update:selecting')).toEqual([[false]])
		expect(untranslatedText(row.element)).toEqual([])
	})
})

describe('GridToolbar More menu', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: GRID-001.17
	it('keeps Compare series in the toolbar from 900 px and in the More menu below under the toolbar\'s name, with its count, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu__narrow').find((button) => button.text().includes('Compare series'))!
		const wrapper = mountToolbar(set, 1, { series: 4 })

		expect(wrapper.find('[aria-label*="Compare series"]').classes()).toContain('grid-toolbar__wide')
		expect(item(mountToolbar(set)).attributes('aria-disabled')).toBe('true')
		expect(item(mountToolbar(set)).attributes('aria-label')!.replaceAll(MARK, '')).toBe('Compare series')
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Compare series 4')
		expect(item(wrapper).attributes('aria-label')!.replaceAll(MARK, '')).toBe('Compare series: 4')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('compareSeries')).toHaveLength(1)
	})

	// spec: SERIES-008.2
	it('reduces the series to the sharpest from the More menu with their count, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu button').find((button) => button.text().includes('Reduce series to the sharpest'))!
		const wrapper = mountToolbar(set, 1, { reducible: 3 })

		expect(item(mountToolbar(set)).attributes('aria-disabled')).toBe('true')
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Reduce series to the sharpest… 3')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('reduceSeries')).toHaveLength(1)
	})

	// spec: GRID-001.22
	it('clears the picks and rejects from the More menu with their count, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu button').find((button) => button.text().includes('Clear picks/rejects'))!
		const wrapper = mountToolbar(set, 1, { clearable: 10 })

		expect(item(mountToolbar(set)).attributes('aria-disabled')).toBe('true')
		expect(item(wrapper).text().replaceAll(MARK, '')).toBe('Clear picks/rejects 10')
		await item(wrapper).trigger('click')
		expect(wrapper.emitted('clearFlags')).toHaveLength(1)
	})

	// spec: GRID-001.21
	it('writes the picks and rejects to XMP from the More menu with the count of differing files, held at 0', async () => {
		const set = { paths: ['/Trip'], subfolders: false }
		const item = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.findAll('.grid-more-menu button').find((button) => button.text().includes('Write picks/rejects to XMP'))!
		const wrapper = mountToolbar(set, 1, { xmpToWrite: 211 })

		expect(item(mountToolbar(set)).attributes('aria-disabled')).toBe('true')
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
		expect(item(mountToolbar(set)).attributes('aria-disabled')).toBe('true')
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

		expect(none.attributes('aria-disabled')).toBe('true')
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

		expect(item(mountToolbar(set)).attributes('aria-disabled')).toBe('true')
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

		expect(item(mountToolbar(set)).attributes('aria-disabled')).toBe('true')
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
		expect(itemsOf(groups[1]!)).toEqual(['Resume at IMG_9', 'Review rejects', 'Compare series', 'Compare', 'Reduce series to the sharpest…'])
		expect(itemsOf(groups[2]!)).toEqual(['Remove RAWs…', 'Move picks…', 'Move all…'])
		expect(itemsOf(groups[3]!)).toEqual(['Clear picks/rejects', 'Write picks/rejects to XMP'])
		expect(menu.findAll('hr')).toHaveLength(4)
		expect(menu.findAll('hr').every((rule) => rule.element.previousElementSibling?.getAttribute('role') === 'group' && rule.element.nextElementSibling !== null)).toBe(true)
		expect(menu.element.lastElementChild!.textContent!.replaceAll(MARK, '').trim()).toBe('Settings')
	})

	// spec: DELETE-002.37, DELETE-003.15, MOVE-004.31
	it('shows no Review rejects, Remove RAWs or move entry, and no Files group, while originals are protected', () => {
		const wrapper = mountToolbar({ paths: ['/A'], subfolders: false }, 1, { originalsProtected: true, rejected: 2, rawRemovable: 1, movable: 1, allMovable: 3 })
		const menu = wrapper.find('.grid-more-menu')
		const labels = wrapper.findAll('button').map((button) => `${button.attributes('aria-label') ?? ''} ${button.text()}`.replaceAll(MARK, ''))

		expect(labels.filter((label) => /Review rejects|Remove RAWs|Move /.test(label))).toEqual([])
		expect(menu.findAll('[role="group"]').map((group) => group.find('h3').text().replaceAll(MARK, ''))).toEqual(['View', 'Cull', 'Picks and rejects'])
		expect(menu.findAll('hr')).toHaveLength(3)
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

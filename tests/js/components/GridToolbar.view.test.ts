// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mountToolbar } from './grid-toolbar-mount.ts'

const ONE = { paths: ['/Trip'], subfolders: false }

/** The toolbar's second row. */
const viewRow = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.find('.grid-toolbar__row--view')

describe('GridToolbar mode label', () => {
	// spec: BROWSE-002.1, BROWSE-002.18
	it('starts the first row with the mode label and offers no view switch', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'cull', total: 10, decided: 7 })
		const first = wrapper.find('.grid-toolbar__row').element.firstElementChild!

		expect(first.classList.contains('mode-label')).toBe(true)
		expect(first.textContent!.replace(/\s+/g, ' ').trim()).toBe('Cull · 7/10')
		expect(wrapper.find('[role=group][aria-label="View"]').exists()).toBe(false)
		expect(wrapper.find('.grid-more-menu').text()).not.toContain('Switch to')
	})
})

describe('GridToolbar mode label over search results', () => {
	// spec: BROWSE-002.18
	it('reads Browse without the progress where the screen says so, whatever the folder\'s view', async () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'cull', total: 10, decided: 7 })
		await wrapper.setProps({ modeView: 'browse' })

		expect(wrapper.find('.grid-toolbar__mode').text()).toBe('Browse')
	})
})

describe('GridToolbar count line', () => {
	// spec: BROWSE-002.4
	it('counts the photos and the decided ones in Browse, without the progress', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'browse', total: 10, decided: 7 })

		expect(viewRow(wrapper).find('.grid-toolbar__count').text()).toBe('10 photos · 7 decided')
		expect(wrapper.find('.cull-progress').exists()).toBe(false)
	})

	// spec: BROWSE-002.5, GRID-002.17
	it('adds the shown photos while the filters hide some', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'browse', total: 10, decided: 7, shown: 4 })

		expect(wrapper.find('.grid-toolbar__count').text()).toBe('10 photos · 7 decided · 4 shown')
	})

	// spec: SEARCH-003.18
	it('counts the found photos over search results', async () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'browse' })

		await wrapper.setProps({ progress: { decided: 7, total: 52, shown: null, found: true } })
		expect(viewRow(wrapper).find('.grid-toolbar__count').text()).toBe('52 found photos')

		await wrapper.setProps({ progress: { decided: 7, total: 52, shown: 3, found: true } })
		expect(viewRow(wrapper).find('.grid-toolbar__count').text()).toBe('3 of 52 found photos shown')
	})

	// spec: BROWSE-002.6
	it('shows the progress and no count line in Cull', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'cull', total: 10, decided: 7 })

		expect(viewRow(wrapper).find('.cull-progress__count').text()).toBe('7 of 10 photos decided')
		expect(wrapper.find('.grid-toolbar__count').exists()).toBe(false)
	})
})

describe('GridToolbar count line before the count is final', () => {
	// spec: DECISIONS-002.26
	it('holds an empty placeholder as wide as the largest line in Browse while the count is read', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'browse', total: 10, decided: 7, count: 'settling' })
		const count = wrapper.find('.grid-toolbar__count [data-count-placeholder]')

		expect(count.text()).toBe('')
		expect(count.attributes('data-widest')).toBe('10 photos · 10 decided')
	})

	// spec: DECISIONS-002.26
	it('says the photos alone in Browse when the count stays unknown', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'browse', total: 10, decided: 7, shown: 4, count: 'unknown' })

		expect(wrapper.find('.grid-toolbar__count').text()).toBe('10 photos · 4 shown')
		expect(wrapper.find('[data-count-placeholder]').exists()).toBe(false)
	})

	// spec: DECISIONS-002.26
	it('says the photos alone on the phone line of Cull when the count stays unknown', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'cull', total: 10, decided: 7, count: 'unknown' })

		expect(wrapper.find('.cull-progress__count-short').text()).toBe('10 photos')
	})
})

describe('GridToolbar folder tree button', () => {
	const treeButton = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.find('.grid-toolbar__tree')

	// spec: BROWSE-001.5
	it('shows and hides the folder tree by Folder tree, pressed while it shows', async () => {
		const wrapper = mountToolbar(ONE, 1, {}, false, null, true)

		expect(treeButton(wrapper).attributes()).toMatchObject({ 'aria-label': 'Folder tree', 'aria-pressed': 'true' })
		await treeButton(wrapper).trigger('click')
		expect(wrapper.emitted('toggleTree')).toEqual([[]])
		await wrapper.setProps({ folders: { set: ONE, count: 1, back: false, tree: false } })
		expect(treeButton(wrapper).attributes('aria-pressed')).toBe('false')
	})

	it('offers no Folder tree and no folder button while the page has no tree', () => {
		const wrapper = mountToolbar(ONE)

		expect(treeButton(wrapper).exists()).toBe(false)
		expect(wrapper.find('.grid-toolbar__folder-button').exists()).toBe(false)
	})

	// spec: BROWSE-001.6
	it('offers the folder button, named after the open folder, which opens the tree as a drawer', async () => {
		const wrapper = mountToolbar({ paths: ['/Photos/2026/B'], subfolders: false }, 1, {}, true, null, true)
		const button = wrapper.find('.grid-toolbar__folder-button')

		expect(button.attributes('aria-label')).toBe('Folders, current: B')
		expect(button.text()).toBe('B ▾')
		expect(wrapper.find('.grid-toolbar__crumbs [aria-label="Back to folders"] ~ .grid-toolbar__folder-button').exists()).toBe(true)
		await button.trigger('click')
		expect(wrapper.emitted('openTree')).toEqual([[]])
	})
})

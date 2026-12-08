// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mountToolbar } from './grid-toolbar-mount.ts'

const ONE = { paths: ['/Trip'], subfolders: false }

/** The toolbar's second row. */
const viewRow = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.find('.grid-toolbar__row--view')

describe('GridToolbar view switch', () => {
	// spec: BROWSE-002.1
	it('starts the second row with the group View, the shown view pressed', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'browse' })
		const group = viewRow(wrapper).element.firstElementChild!

		expect(group.getAttribute('role')).toBe('group')
		expect(group.getAttribute('aria-label')).toBe('View')
		const segments = [...group.querySelectorAll('button')].map((button) => [button.textContent!.trim(), button.getAttribute('aria-pressed'), button.dataset.tip])
		expect(segments).toEqual([
			['Browse', 'true', 'Every photo, stays on the photo'],
			['Cull', 'false', 'Rejected hidden, goes to the next undecided photo, progress'],
		])
	})

	// spec: BROWSE-002.2
	it('asks for the other view and nothing for the shown one', async () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'cull' })
		const [browse, cull] = viewRow(wrapper).find('[role=group]').findAll('button')

		await cull!.trigger('click')
		await browse!.trigger('click')

		expect(wrapper.emitted('update:pageView')).toEqual([['browse']])
	})

	// spec: BROWSE-002.2
	it('offers the other view in the More menu for a phone', async () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'browse' })
		const entry = wrapper.find('.grid-more-menu__phone')

		expect(entry.text()).toBe('Switch to Cull view')
		await entry.trigger('click')

		expect(wrapper.emitted('update:pageView')).toEqual([['cull']])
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

	// spec: BROWSE-002.6
	it('shows the progress and no count line in Cull', () => {
		const wrapper = mountToolbar(ONE, 1, { pageView: 'cull', total: 10, decided: 7 })

		expect(viewRow(wrapper).find('.cull-progress__count').text()).toBe('7 of 10 photos decided')
		expect(wrapper.find('.grid-toolbar__count').exists()).toBe(false)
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

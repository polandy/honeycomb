// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BrowseTree from '../../../src/components/BrowseTree.vue'
import { buildHierarchy } from '../../../src/logic/folder-hierarchy.ts'
import { doneRow, row } from '../logic/folder-fixtures.ts'

/** /Photos without photos of its own: 2025, then 2026 with A (done, 3 new) and B (open). */
const TREE = buildHierarchy(['/Photos'], [
	row({ fileId: 1, path: '/Photos/2025', photos: 10, picked: 10, rejected: 0, undecided: 0 }),
	doneRow({ fileId: 2, path: '/Photos/2026/A', photos: 120, picked: 117, rejected: 0, undecided: 3 }, 117),
	row({ fileId: 3, path: '/Photos/2026/B', photos: 80, picked: 20, rejected: 20, undecided: 40 }),
])

enableAutoUnmount(afterEach)

function mountTree(selected: string | null = null, includeSubfolders = false) {
	return mount(BrowseTree, { props: { tree: TREE, selected, includeSubfolders }, attachTo: document.body })
}

type Tree = ReturnType<typeof mountTree>

const item = (wrapper: Tree, name: string) => wrapper.findAll('[role="treeitem"]').find((each) => each.find('.browse-tree__name').text() === name)!
const names = (wrapper: Tree) => wrapper.findAll('[role="treeitem"]').map((each) => each.find('.browse-tree__name').text())
const focused = () => document.activeElement?.querySelector('.browse-tree__name')?.textContent ?? null
const press = (wrapper: VueWrapper, name: string, key: string) => item(wrapper as Tree, name).trigger('keydown', { key })

describe('BrowseTree', () => {
	// spec: BROWSE-001.1
	it('shows a tree labelled Folders under the head Library, its top rows the folders of the one root', () => {
		const wrapper = mountTree()

		expect(wrapper.find('[role="tree"]').attributes('aria-label')).toBe('Folders')
		expect(wrapper.find('.browse-tree__head').text()).toContain('Library')
		expect(names(wrapper)).toEqual(['2025', '2026'])
		expect(item(wrapper, '2026').attributes()).toMatchObject({ 'aria-level': '1', 'aria-expanded': 'false', 'aria-selected': 'false' })
		expect(item(wrapper, '2025').attributes('aria-expanded')).toBeUndefined()
		expect(wrapper.find('.browse-tree__foot').text()).toBe('↑ ↓ move · → ← open/close · Enter shows the folder')
	})

	// spec: BROWSE-001.2
	it('shows each row\'s count and new photos, done mark or bar over its subtree', () => {
		const wrapper = mountTree('/Photos/2026/B')

		expect(item(wrapper, '2026').find('.browse-tree__count').text()).toBe('200')
		expect(item(wrapper, '2026').find('.browse-tree__new').text()).toBe('3 new')
		expect(item(wrapper, 'A').find('.browse-tree__count').text()).toBe('120')
		expect(item(wrapper, 'A').find('.browse-tree__new').text()).toBe('3 new')
		expect(item(wrapper, 'B').find('.browse-tree__count').text()).toBe('80')
		expect(item(wrapper, 'B').find('.browse-tree__new').exists()).toBe(false)
		expect(item(wrapper, 'B').find('.browse-tree__split').attributes('aria-label')).toBe('20 picked · 40 undecided · 20 rejected')
		expect(item(wrapper, 'B').findAll('.browse-tree__split span').map((each) => each.attributes('style'))).toEqual(['width: 25%;', 'width: 50%;', 'width: 25%;'])
	})

	it('marks a done subtree without new photos done', () => {
		const tree = buildHierarchy(['/Photos'], [doneRow({ path: '/Photos/Old' })])
		const wrapper = mount(BrowseTree, { props: { tree, selected: null, includeSubfolders: false } })

		expect(wrapper.find('.browse-tree__done').attributes('aria-label')).toBe('All done')
		expect(wrapper.find('.browse-tree__split').exists()).toBe(false)
	})

	// spec: BROWSE-001.3
	it('opens the rows down to the selected folder and marks it selected', () => {
		const wrapper = mountTree('/Photos/2026/B')

		expect(names(wrapper)).toEqual(['2025', '2026', 'A', 'B'])
		expect(item(wrapper, 'B').attributes('aria-selected')).toBe('true')
		expect(item(wrapper, 'A').attributes('aria-selected')).toBe('false')
	})

	it('selects the folder clicked, and opens or closes a row by its chevron without selecting it', async () => {
		const wrapper = mountTree()

		await item(wrapper, '2026').find('.browse-tree__twisty').trigger('click')
		expect(names(wrapper)).toEqual(['2025', '2026', 'A', 'B'])
		await item(wrapper, '2026').find('.browse-tree__twisty').trigger('click')
		expect(names(wrapper)).toEqual(['2025', '2026'])
		await item(wrapper, '2025').trigger('click')

		expect(wrapper.emitted('select')).toEqual([['/Photos/2025']])
	})

	it('tints the selected folder\'s subtree only while Include subfolders is on', async () => {
		const wrapper = mountTree('/Photos/2026/B', true)
		await wrapper.setProps({ selected: '/Photos/2026' })

		expect(['2026', 'A', 'B'].map((name) => item(wrapper, name).classes('browse-tree__item--in-subtree'))).toEqual([false, true, true])
		await wrapper.setProps({ includeSubfolders: false })
		expect(item(wrapper, 'A').classes('browse-tree__item--in-subtree')).toBe(false)
	})

	it('hands the switch Include subfolders and the hide button on', async () => {
		const wrapper = mountTree('/Photos/2025')

		await wrapper.find('.browse-tree__switch input').setValue(true)
		await wrapper.find('.browse-tree__hide').trigger('click')

		expect(wrapper.emitted('update:includeSubfolders')).toEqual([[true]])
		expect(wrapper.emitted('hide')).toEqual([[]])
		expect(wrapper.find('.browse-tree__hide').attributes('aria-label')).toBe('Hide folder tree')
	})

	// spec: BROWSE-001.15
	it('holds the Include subfolders switch disabled until a folder is open, then enables it', async () => {
		const wrapper = mountTree(null)
		const input = () => wrapper.find('.browse-tree__switch input')

		expect(input().attributes('aria-disabled')).toBe('true')

		await wrapper.setProps({ selected: '/Photos/2025', includeSubfolders: true })

		expect(input().attributes('aria-disabled')).toBeUndefined()
		expect((input().element as HTMLInputElement).checked).toBe(true)
	})

	// spec: BROWSE-001.8
	it('walks the rows with the arrow keys: Right, Right, Down, Left, Left', async () => {
		const wrapper = mountTree()
		;(item(wrapper, '2026').element as HTMLElement).focus()

		await press(wrapper, '2026', 'ArrowRight')
		expect(item(wrapper, '2026').attributes('aria-expanded')).toBe('true')
		await press(wrapper, '2026', 'ArrowRight')
		expect(focused()).toBe('A')
		await press(wrapper, 'A', 'ArrowDown')
		expect(focused()).toBe('B')
		await press(wrapper, 'B', 'ArrowLeft')
		expect(focused()).toBe('2026')
		await press(wrapper, '2026', 'ArrowLeft')
		expect(item(wrapper, '2026').attributes('aria-expanded')).toBe('false')
		expect(wrapper.emitted('select')).toBeUndefined()
	})

	// spec: BROWSE-001.9
	it('moves to the last row with End and selects it with Enter, to the first with Home', async () => {
		const wrapper = mountTree('/Photos/2025')

		await press(wrapper, '2025', 'End')
		expect(focused()).toBe('2026')
		await press(wrapper, '2026', 'Enter')
		expect(wrapper.emitted('select')).toEqual([['/Photos/2026']])
		await press(wrapper, '2026', 'Home')
		expect(focused()).toBe('2025')
	})

	// spec: BROWSE-001.10
	it('is one tab stop: the selected row, else the first', async () => {
		const tabStops = (wrapper: Tree) => wrapper.findAll('[role="treeitem"]').filter((each) => each.attributes('tabindex') === '0').map((each) => each.find('.browse-tree__name').text())

		expect(tabStops(mountTree('/Photos/2026/B'))).toEqual(['B'])
		expect(tabStops(mountTree())).toEqual(['2025'])
		expect(tabStops(mountTree('/Elsewhere'))).toEqual(['2025'])
	})

	// spec: BROWSE-001.11
	it('keeps every key in the tree from the page\'s key map', async () => {
		const wrapper = mountTree('/Photos/2025')
		const page = vi.fn()
		window.addEventListener('keydown', page)

		await press(wrapper, '2025', 'x')
		await press(wrapper, '2025', 'ArrowDown')
		window.removeEventListener('keydown', page)

		expect(page).not.toHaveBeenCalled()
	})

	it('shows nothing but the head without folders', () => {
		const wrapper = mount(BrowseTree, { props: { tree: [], selected: null, includeSubfolders: false } })

		expect(wrapper.findAll('[role="treeitem"]')).toHaveLength(0)
		expect(wrapper.find('.browse-tree__empty').text()).toBe('No folders here.')
	})
})

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderTree from '../../../src/components/FolderTree.vue'
import { fakeFolders, focused, FOLDERS, item, items } from './folder-tree-fixture.ts'

describe('FolderTree without a folder', () => {
	const bare = () => {
		const folders = fakeFolders({ '': [] })
		const wrapper = mount(FolderTree, { props: { ticked: [], listFolders: folders.listFolders }, attachTo: document.body })
		return { wrapper, folders, list: () => wrapper.get('.folder-tree') }
	}

	// spec: LISTING-003.32
	it.each([['settle', 'This folder has no subfolders.'], ['fail', 'Could not load this folder.']] as const)('shows the note as a plain list item, not a tree (%s)', async (outcome, note) => {
		const { wrapper, folders, list } = bare()

		await folders.answer('', outcome)

		expect(list().attributes('role')).toBeUndefined()
		expect(list().attributes('aria-multiselectable')).toBeUndefined()
		expect(list().attributes('aria-label')).toBeUndefined()
		const item = wrapper.get('li')
		expect(item.attributes('role')).toBeUndefined()
		expect(item.text()).toBe(note)
	})

	it('stays a busy tree while the root folders load', () => {
		const { list } = bare()

		expect(list().attributes('role')).toBe('tree')
		expect(list().attributes('aria-busy')).toBe('true')
	})

	it('is a tree again, with its one tab stop, once a folder appears', async () => {
		const tree: typeof FOLDERS = { '': [] }
		const folders = fakeFolders(tree)
		const wrapper = mount(FolderTree, { props: { ticked: [], listFolders: folders.listFolders }, attachTo: document.body })
		await folders.answer('')

		tree[''] = FOLDERS['']!
		const revealed = wrapper.vm.reveal('')
		await folders.answer('')
		await revealed

		expect(wrapper.get('.folder-tree').attributes('role')).toBe('tree')
		expect(wrapper.get('.folder-tree').attributes('aria-label')).toBe('Folders')
		expect(items(wrapper).map((each) => each.attributes('tabindex'))).toEqual(['0', '-1', '-1', '-1'])
		await items(wrapper)[0]!.trigger('keydown', { key: 'End' })
		expect(focused()).toBe('Photos')
	})
})

describe('FolderTree disabled note', () => {
	// spec: SETTINGS-001.35
	it('shows the note of a folder that is refused and does not toggle it', async () => {
		const folders = fakeFolders()
		const disabledNote = (path: string) => (path === '/Day 9' ? 'Already a root' : null)
		const wrapper = mount(FolderTree, { props: { ticked: [], listFolders: folders.listFolders, single: true, disabledNote } })
		await folders.answer('')

		expect(item(wrapper, 'Day 9').attributes('aria-disabled')).toBe('true')
		expect(item(wrapper, 'Day 9').text()).toContain('Already a root')
		expect(item(wrapper, 'Day 10').attributes('aria-disabled')).toBeUndefined()

		await item(wrapper, 'Day 9').trigger('click')
		await item(wrapper, 'Day 10').trigger('click')

		expect(wrapper.emitted('toggle')).toEqual([['/Day 10']])
	})

	// spec: LISTING-003.4
	it('reports the tree busy only while a branch is loading', async () => {
		const folders = fakeFolders()
		const wrapper = mount(FolderTree, { props: { ticked: [], listFolders: folders.listFolders } })
		const tree = () => wrapper.get('[role="tree"]')

		expect(tree().attributes('aria-busy')).toBe('true')
		await folders.answer('')
		expect(tree().attributes('aria-busy')).toBeUndefined()

		await item(wrapper, 'Photos').find('.folder-tree__twisty').trigger('click')
		expect(tree().attributes('aria-busy')).toBe('true')
		await folders.answer('/Photos', 'fail')
		expect(wrapper.text()).toContain('Could not load this folder.')
		expect(tree().attributes('aria-busy')).toBeUndefined()
	})
})

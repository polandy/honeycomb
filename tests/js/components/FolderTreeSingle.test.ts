// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderTree from '../../../src/components/FolderTree.vue'
import { fakeFolders, item } from './folder-tree-fixture.ts'

describe('FolderTree: one folder', () => {
	// spec: MOVE-004.4
	it('offers one folder and refuses the blocked ones', async () => {
		const folders = fakeFolders()
		const wrapper = mount(FolderTree, { props: { ticked: [], listFolders: folders.listFolders, single: true, blocked: ['/Day 9'] } })
		await folders.answer('')

		expect(wrapper.find('[role="tree"]').attributes('aria-multiselectable')).toBe('false')
		expect(item(wrapper, 'Day 9').attributes('aria-disabled')).toBe('true')
		expect(item(wrapper, 'Day 9').text()).toContain('Open folder, cannot be the target')

		await item(wrapper, 'Day 9').trigger('click')
		await item(wrapper, 'Day 10').trigger('click')

		expect(wrapper.emitted('toggle')).toEqual([['/Day 10']])
	})

	// spec: LISTING-003.17, MOVE-004.4
	it('shows a radio mark per row, tints the chosen one with Target and no inside badge', async () => {
		const folders = fakeFolders()
		const wrapper = mount(FolderTree, { props: { ticked: ['/Day 10'], listFolders: folders.listFolders, single: true } })
		await folders.answer('')

		expect(wrapper.findAll('.folder-tree__radio')).toHaveLength(wrapper.findAll('[role="treeitem"]').length)
		expect(wrapper.find('.folder-tree__box').exists()).toBe(false)
		expect(wrapper.findAll('.folder-tree__item--target').map((row) => row.find('.folder-tree__name').text())).toEqual(['Day 10'])
		expect(item(wrapper, 'Day 10').find('.folder-tree__target').text()).toBe('Target')
		expect(item(wrapper, 'Day 9').find('.folder-tree__target').exists()).toBe(false)
	})

	// spec: LISTING-003.17, MOVE-004.4
	it('shows no inside badge above the chosen folder', async () => {
		const folders = fakeFolders()
		const wrapper = mount(FolderTree, { props: { ticked: ['/Photos/2025'], listFolders: folders.listFolders, single: true } })
		await folders.answer('')

		expect(item(wrapper, 'Photos').find('.folder-tree__badge').exists()).toBe(false)
	})
})

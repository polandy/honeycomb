// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import FolderTree from '../../../src/components/FolderTree.vue'
import { fakeFolders, FOLDERS, item } from './folder-tree-fixture.ts'

afterEach(() => document.body.replaceChildren())

async function mountRootTree(rootPicker: boolean) {
	const stray = { ...FOLDERS['']![0]!, orphanedSidecars: 1, orphanedSidecarsBelow: 7 }
	const folders = fakeFolders({ ...FOLDERS, '': [stray, ...FOLDERS['']!.slice(1)] })
	const wrapper = mount(FolderTree, { props: { ticked: [], single: true, rootPicker, listFolders: folders.listFolders } })
	await folders.answer('')
	return wrapper
}

describe('FolderTree as the root picker', () => {
	// spec: FOLDERS-007.26
	it('shows no orphaned sidecar note, which is no help in choosing a root', async () => {
		const wrapper = await mountRootTree(true)

		expect(wrapper.find('.folder-tree__orphans').exists()).toBe(false)
		expect(item(wrapper, 'Photos').find('.folder-tree__count').exists()).toBe(true)
	})

	// spec: FOLDERS-007.26
	it('keeps the note elsewhere', async () => {
		const wrapper = await mountRootTree(false)

		expect(wrapper.find('.folder-tree__orphans').exists()).toBe(true)
	})

	// spec: FOLDERS-007.26
	it('marks a folder without photos "no photos" where its count would stand, and none with photos', async () => {
		const wrapper = await mountRootTree(true)

		expect(item(wrapper, 'Day 10').find('.folder-tree__count').text()).toBe('no photos')
		expect(item(wrapper, 'Day 10').find('.folder-tree__count').classes()).toContain('folder-tree__count--none')
		expect(item(wrapper, 'Day 9').find('.folder-tree__count').text()).toBe('11 photo')
		expect(item(wrapper, 'Photos').find('.folder-tree__count').text()).not.toContain('no photos')
		expect(item(wrapper, '.hidden').find('.folder-tree__count').exists()).toBe(false)
	})

	// spec: FOLDERS-007.26
	it('marks nothing "no photos" outside the root picker', async () => {
		const wrapper = await mountRootTree(false)

		expect(item(wrapper, 'Day 10').find('.folder-tree__count').exists()).toBe(false)
	})

	// spec: FOLDERS-007.26
	it('gives the folder name room on a phone through its own class', async () => {
		expect((await mountRootTree(true)).find('.folder-tree').classes()).toContain('folder-tree--roots')
		expect((await mountRootTree(false)).find('.folder-tree').classes()).not.toContain('folder-tree--roots')
	})
})

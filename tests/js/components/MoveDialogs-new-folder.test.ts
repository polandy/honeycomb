// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Folder } from '../../../src/api/index.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import MoveDialogs from '../../../src/components/MoveDialogs.vue'
import { allMoved, moveFlow } from '../move-fixtures.ts'
import { DialogStub } from './stubs.ts'

const folder = (path: string, hasSubfolders = false): Folder => ({ name: path.split('/').pop()!, path, hasSubfolders, pictures: 0, picturesBelow: 0, picturesBelowApproximate: false, orphanedSidecars: 0, orphanedSidecarsBelow: 0 })

/** The picker open over a server holding `/Out` and `/Trip`, whose `/Out` gains the folders created. */
async function openPicker() {
	const tree: Record<string, Folder[]> = { '': [folder('/Out'), folder('/Trip')] }
	const listFolders = vi.fn(async (path: string) => tree[path] ?? [])
	const createFolder = vi.fn(async (parent: string, name: string) => {
		const path = `${parent}/${name}`
		tree[parent] = [...(tree[parent] ?? []), folder(path)]
		return { name, path }
	})
	const fixture = moveFlow(allMoved())
	const wrapper = mount(MoveDialogs, {
		props: { flow: fixture.moving, folderSet: { paths: ['/Trip'], subfolders: false }, listFolders, createFolder },
		global: { stubs: { NcDialog: DialogStub } },
		attachTo: document.body,
	})
	fixture.moving.open([fixture.pair])
	fixture.moving.browsing.value = true
	await flushPromises()
	return { wrapper, createFolder, listFolders, ...fixture }
}

type Opened = Awaited<ReturnType<typeof openPicker>>
const row = (wrapper: Opened['wrapper'], name: string) => wrapper.findAll('[role="treeitem"]').find((each) => each.find('.folder-tree__name').text() === name)!
const newFolder = (wrapper: Opened['wrapper']) => wrapper.findAll('button').find((each) => each.text() === 'New folder')!

async function create(wrapper: Opened['wrapper'], name: string) {
	await newFolder(wrapper).trigger('click')
	await wrapper.find<HTMLInputElement>('.new-folder input').setValue(name)
	await wrapper.find('.new-folder input').trigger('keydown', { key: 'Enter' })
	await flushPromises()
}

describe('MoveDialogs: new folder in the picker', () => {
	// spec: MOVE-005.13
	it('creates below the highlighted folder, lists it and chooses it as the target', async () => {
		const { wrapper, createFolder } = await openPicker()
		await row(wrapper, 'Out').trigger('click')

		await create(wrapper, 'Wedding')

		expect(createFolder).toHaveBeenCalledExactlyOnceWith('/Out', 'Wedding')
		expect(row(wrapper, 'Wedding').find('.folder-tree__target').text()).toBe('Target')
		expect(row(wrapper, 'Out').find('.folder-tree__target').exists()).toBe(false)
		expect(wrapper.find('.move-picker__crumbs').text()).toBe('Out › Wedding')
		expect(wrapper.find('.move-picker__lands').text()).toContain('/Out/Wedding/')
		expect(wrapper.findAll('button').find((each) => each.text() === 'Choose Wedding')?.text()).toBe('Choose Wedding')
		wrapper.unmount()
	})

	// spec: MOVE-005.14
	it('creates in the root when no folder is highlighted', async () => {
		const { wrapper, createFolder } = await openPicker()

		await create(wrapper, 'Top')

		expect(createFolder).toHaveBeenCalledExactlyOnceWith('', 'Top')
		expect(row(wrapper, 'Top').find('.folder-tree__target').text()).toBe('Target')
		wrapper.unmount()
	})

	// spec: MOVE-005.13
	it('opens a folder that had no subfolder to show the new one', async () => {
		const { wrapper } = await openPicker()
		await row(wrapper, 'Out').trigger('click')

		await create(wrapper, 'Inner')

		expect(row(wrapper, 'Inner').attributes('aria-level')).toBe('2')
		expect(row(wrapper, 'Out').attributes('aria-expanded')).toBe('true')
		wrapper.unmount()
	})

	// spec: MOVE-005.13
	it('moves into the new folder with Choose', async () => {
		const { wrapper, moving } = await openPicker()
		await row(wrapper, 'Out').trigger('click')
		await create(wrapper, 'Wedding')

		await wrapper.findAll('button').find((each) => each.text() === 'Choose Wedding')!.trigger('click')

		expect(moving.target.value).toBe('/Out/Wedding')
		wrapper.unmount()
	})
})

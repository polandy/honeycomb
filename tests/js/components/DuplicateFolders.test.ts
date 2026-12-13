// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import DuplicateFolders from '../../../src/components/DuplicateFolders.vue'

/** FolderTree in place: a button per folder that toggles it, and the note the parent gives for it. */
const TreeStub = defineComponent({
	props: { ticked: { type: Array, required: true }, disabledNote: { type: Function, default: null } },
	emits: ['toggle'],
	setup(props, { emit }) {
		return () => h('div', { 'data-ticked': (props.ticked as string[]).join(',') }, ['/Photos', '/Photos/Backup'].map((path) => h('button', { 'data-path': path, 'data-note': props.disabledNote?.(path) ?? '', onClick: () => emit('toggle', path) }, path)))
	},
})

let wrapper: VueWrapper | null = null

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

function mountFolders(folders: string[]) {
	wrapper = mount(DuplicateFolders, { props: { folders, listFolders: async () => [] }, global: { stubs: { FolderTree: TreeStub } } })
	return wrapper
}
const tree = (w: VueWrapper) => w.find('[data-ticked]')
const button = (w: VueWrapper, label: string) => w.findAll('button').find((each) => each.attributes('aria-label') === label || each.text() === label)

describe('DuplicateFolders', () => {
	// spec: SETTINGS-001.42
	it('says there is no preferred folder yet and keeps Add folder off until one is chosen', () => {
		const w = mountFolders([])
		expect(w.text()).toContain('No preferred folder yet.')
		expect(w.find('ol').exists()).toBe(false)
		expect(button(w, 'Add folder')?.attributes('disabled')).toBeDefined()
	})

	// spec: SETTINGS-001.42
	it('chooses a folder, unchooses it when pressed again and adds the chosen one at the end', async () => {
		const w = mountFolders(['/Photos'])
		await w.find('[data-path="/Photos/Backup"]').trigger('click')
		expect(tree(w).attributes('data-ticked')).toBe('/Photos/Backup')
		await w.find('[data-path="/Photos/Backup"]').trigger('click')
		expect(tree(w).attributes('data-ticked')).toBe('')
		expect(button(w, 'Add folder')?.attributes('disabled')).toBeDefined()
		await w.find('[data-path="/Photos/Backup"]').trigger('click')
		await button(w, 'Add folder')?.trigger('click')
		expect(w.emitted('update')).toEqual([[['/Photos', '/Photos/Backup']]])
		expect(tree(w).attributes('data-ticked')).toBe('')
	})

	// spec: SETTINGS-001.42
	it('notes a folder already in the list and none other', () => {
		const w = mountFolders(['/Photos'])
		expect(w.find('[data-path="/Photos"]').attributes('data-note')).toBe('Already in the list')
		expect(w.find('[data-path="/Photos/Backup"]').attributes('data-note')).toBe('')
	})

	// spec: SETTINGS-001.42
	it('moves a folder up or down, removes it, and disables the moves at the ends', async () => {
		const w = mountFolders(['/A', '/B', '/C'])
		expect(button(w, 'Move /A up')?.attributes('disabled')).toBeDefined()
		expect(button(w, 'Move /C down')?.attributes('disabled')).toBeDefined()
		expect(button(w, 'Move /B up')?.attributes('disabled')).toBeUndefined()
		await button(w, 'Move /B up')?.trigger('click')
		await button(w, 'Move /B down')?.trigger('click')
		await button(w, 'Remove /B')?.trigger('click')
		expect(w.emitted('update')).toEqual([[['/B', '/A', '/C']], [['/A', '/C', '/B']], [['/A', '/C']]])
	})
})

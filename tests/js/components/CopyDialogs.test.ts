// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import CopyDialogs from '../../../src/components/CopyDialogs.vue'
import { copyFixture, folderOf, PAIR, SINGLE } from '../copy-fixtures.ts'
import { DialogStub } from './stubs.ts'

const TREE: Record<string, ReturnType<typeof folderOf>[]> = { '': [folderOf('/Photos'), folderOf('/Sorted')] }

/** The dialog over a copy flow, opened on the two photos. */
async function openDialog(options: Parameters<typeof copyFixture>[0] = {}) {
	const fixture = copyFixture(options)
	const listFolders = vi.fn(async (path: string) => TREE[path] ?? [])
	const wrapper = mount(CopyDialogs, { props: { flow: fixture.flow, roots: ['/Photos'], listFolders }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
	fixture.flow.open([PAIR, SINGLE])
	await flushPromises()
	return { wrapper, listFolders, ...fixture }
}
type Opened = Awaited<ReturnType<typeof openDialog>>
const confirmButton = (wrapper: Opened['wrapper']) => wrapper.findAll('[role="dialog"] button').at(-1)!
const button = (wrapper: Opened['wrapper'], text: string) => wrapper.findAll('button').find((each) => each.text().includes(text))!
const row = (wrapper: Opened['wrapper'], name: string) => wrapper.findAll('[role="treeitem"]').find((each) => each.find('.folder-tree__name').text() === name)

describe('CopyDialogs', () => {
	// spec: MOVE-006.29
	it('shows the library folders in the scope Library and every folder in All files', async () => {
		const { wrapper } = await openDialog()

		expect(row(wrapper, 'Photos')).toBeDefined()
		expect(row(wrapper, 'Sorted')).toBeUndefined()
		await button(wrapper, 'All files').trigger('click')
		await flushPromises()
		expect(row(wrapper, 'Sorted')).toBeDefined()
		expect(wrapper.find('[role="radio"][aria-checked="true"]').text()).toBe('All files')
	})
	// spec: MOVE-006.29
	it('names a target outside the library with its note, and a target inside without it', async () => {
		const { wrapper } = await openDialog()
		await button(wrapper, 'All files').trigger('click')
		await flushPromises()

		await row(wrapper, 'Sorted')!.trigger('click')
		await flushPromises()
		expect(wrapper.find('.copy-dialog__target').text()).toContain('Outside the library')
		expect(wrapper.text()).toContain('does not show the copies there')

		await row(wrapper, 'Photos')!.trigger('click')
		await flushPromises()
		expect(wrapper.find('.copy-dialog__target').text()).toContain('Library')
		expect(wrapper.text()).not.toContain('does not show the copies there')
	})
	// spec: MOVE-006.29
	it('chooses a recent folder by its key, a favourite by the star, and keeps the keys out of a field', async () => {
		const { wrapper, flow, context } = await openDialog({ settings: { moveRecent: ['/Sorted', '/Photos/2026'] } })
		expect(flow.target.value).toBe('/Sorted')

		const root = wrapper.find('.move-dialog').element
		root.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true, cancelable: true }))
		expect(flow.target.value).toBe('/Photos/2026')
		await flushPromises()
		await button(wrapper, 'Add to favourites').trigger('click')
		expect(context.updateSettings).toHaveBeenCalledWith({ moveFavourites: ['/Photos/2026'] })
		const input = document.createElement('input')
		root.append(input)
		input.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true }))
		expect(flow.target.value).toBe('/Photos/2026')
	})
	// spec: MOVE-006.30
	it('says Read only for a target the probe refuses and disables the way on', async () => {
		const { wrapper, flow } = await openDialog({ probe: { writable: false }, settings: { moveRecent: ['/Shared'] } })

		expect(wrapper.find('.copy-dialog__target').text()).toContain('Read only')
		expect(wrapper.find('[role="alert"]').text()).toContain('You may not create files')
		flow.next()
		await flushPromises()
		expect(confirmButton(wrapper).attributes('aria-disabled')).toBe('true')
	})
	// spec: MOVE-006.27
	it('offers the three choices with their counts, and names the photos with nothing to copy', async () => {
		const { wrapper } = await openDialog({ settings: { moveRecent: ['/Sorted'] } })
		await button(wrapper, 'Next: what to copy').trigger('click')
		await flushPromises()

		const choices = wrapper.findAll('.copy-what__choice').map((each) => each.text())
		expect(choices[0]).toContain('Whole photos')
		expect(choices[0]).toContain('3 files')
		expect(choices[1]).toContain('1 file')
		await button(wrapper, 'RAW only').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('1 photo has no file of this choice and is not copied.')
		expect(confirmButton(wrapper).text()).toBe('Copy 1 file')
	})
	// spec: MOVE-006.27
	it('refuses a choice no photo has a file of, and a target with no room', async () => {
		const { wrapper, flow } = await openDialog({ settings: { moveRecent: ['/Sorted'] }, probe: { fits: false } })
		flow.next()
		await flushPromises()
		expect(wrapper.text()).toContain('The target folder has no room for these files.')
		expect(confirmButton(wrapper).attributes('aria-disabled')).toBe('true')

		const none = await openDialog({ settings: { moveRecent: ['/Sorted'] } })
		none.flow.open([SINGLE])
		none.flow.next()
		none.flow.what.value = 'raw'
		await flushPromises()
		expect(none.wrapper.text()).toContain('No photo has a file of this choice.')
	})
	// spec: MOVE-006.37
	it('says how many photos the share does not let go, and refuses a copy of only those', async () => {
		const { wrapper, flow } = await openDialog({ settings: { moveRecent: ['/Sorted'] }, probe: { notPermitted: 1 } })
		flow.next()
		await flushPromises()
		expect(wrapper.text()).toContain('1 photo is in a share without download and is not copied.')
		expect(confirmButton(wrapper).attributes('aria-disabled')).not.toBe('true')
		expect(wrapper.find('.copy-what__summary').exists()).toBe(true)

		const none = await openDialog({ settings: { moveRecent: ['/Sorted'] }, probe: { notPermitted: 2 } })
		none.flow.next()
		await flushPromises()
		expect(none.wrapper.text()).toContain('2 photos are in a share without download and are not copied.')
		expect(none.wrapper.find('.copy-what__summary').exists()).toBe(false)
		expect(confirmButton(none.wrapper).attributes('aria-disabled')).toBe('true')

		const open = await openDialog({ settings: { moveRecent: ['/Sorted'] } })
		open.flow.next()
		await flushPromises()
		expect(open.wrapper.text()).not.toContain('share without download')
	})
	// spec: MOVE-006.28
	it('shows the conflicts with the new names, skip and replace with its warning', async () => {
		const { wrapper, flow } = await openDialog({ settings: { moveRecent: ['/Sorted'] }, probe: { existing: ['A.JPG'] } })
		flow.next()
		await flushPromises()

		expect(wrapper.text()).toContain('1 photo has a file name that the folder holds already.')
		expect(wrapper.find('.copy-what__names').text()).toContain('A.RAF → A (2).RAF')
		await button(wrapper, 'Skip').trigger('click')
		expect(wrapper.text()).toContain('These photos are not copied')
		await button(wrapper, 'Replace').trigger('click')
		expect(wrapper.text()).toContain('go to the Nextcloud trash bin')
		await wrapper.find('.copy-what__permanent input').setValue(true)
		expect(flow.permanent.value).toBe(true)
		expect(flow.conflict.value).toBe('replace')
	})
	// spec: MOVE-006.31
	it('copies on Copy and on Enter, and goes on a step with Next', async () => {
		const { wrapper, context, flow } = await openDialog({ settings: { moveRecent: ['/Sorted'] } })
		const root = wrapper.find('.move-dialog').element

		root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
		await flushPromises()
		expect(flow.step.value).toBe(2)
		await confirmButton(wrapper).trigger('click')
		await flushPromises()

		expect(context.start).toHaveBeenCalledTimes(1)
		expect(flow.pictures.value).toBeNull()
	})
	// spec: MOVE-006.31
	it('says the copy goes on while busy, and has Back from the second step', async () => {
		const { wrapper, flow } = await openDialog({ settings: { moveRecent: ['/Sorted'] } })
		flow.next()
		await flushPromises()
		await button(wrapper, 'Back').trigger('click')
		expect(flow.step.value).toBe(1)

		flow.busy.value = true
		await flushPromises()
		expect(wrapper.find('.move-sending').text()).toContain('goes on in Nextcloud')
		expect(confirmButton(wrapper).text()).toBe('Copying…')
	})
	// spec: MOVE-006.29
	it('lists a folder just created and chooses it', async () => {
		const created = vi.fn(async (parent: string, name: string) => ({ name, path: `${parent}/${name}` }))
		const fixture = copyFixture({ settings: { moveRecent: ['/Photos'] } })
		const wrapper = mount(CopyDialogs, { props: { flow: fixture.flow, roots: ['/Photos'], listFolders: async (path: string) => TREE[path] ?? [], createFolder: created }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
		fixture.flow.open([PAIR])
		await flushPromises()

		await button(wrapper, 'New folder').trigger('click')
		await wrapper.find<HTMLInputElement>('.new-folder input').setValue('Keepers')
		await wrapper.find('.new-folder input').trigger('keydown', { key: 'Enter' })
		await flushPromises()

		expect(created).toHaveBeenCalledWith('/Photos', 'Keepers')
		expect(fixture.flow.target.value).toBe('/Photos/Keepers')
	})
})

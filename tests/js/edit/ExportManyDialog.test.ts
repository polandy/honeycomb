// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Folder } from '../../../src/api/index.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import ExportManyDialog from '../../../src/edit/ExportManyDialog.vue'
import { useExportMany } from '../../../src/edit/use-export-many.ts'
import { DialogStub } from '../components/stubs.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { fakeEditContext, photo } from './edit-fakes.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()

const TREE: Folder[] = [{ name: 'Prints', path: '/Prints', hasSubfolders: false, pictures: 0, picturesBelow: 0, picturesBelowApproximate: false, orphanedSidecars: 0, orphanedSidecarsBelow: 0 }]
const HeadedDialog = defineComponent({ name: 'HeadedDialog', setup: (_, { slots, attrs }) => () => h(DialogStub, attrs as { name: string }, { default: () => [h('h2', 'Export'), slots.default?.()], actions: slots.actions }) })
const video = (id: number) => pictureOf(listingEntry(id, `/P/CLIP_${id}.MP4`, { mime: 'video/mp4' }))

/** The dialog over the pictures; what it starts is recorded. */
function mountDialog({ pictures = [photo(1), photo(2)], readOnly = [], touch = false, viewState = {} }: { pictures?: ReturnType<typeof photo>[], readOnly?: string[], touch?: boolean, viewState?: unknown } = {}) {
	const { context } = fakeEditContext({ viewState })
	const started: { names: string[], options: unknown }[] = []
	const app = { ...context.app, listFolders: async (path: string) => (path === '' ? TREE : []) }
	const exportJob = { ...context.exportJob, start: async (chosen: readonly { baseName: string }[], options: unknown) => void started.push({ names: chosen.map(({ baseName }) => baseName), options }) }
	const exporting = useExportMany({ app, exportJob, exportFolder: context.exportFolder }, { mayWrite: ({ baseName }) => !readOnly.includes(baseName), isListed: () => false, isSelecting: () => false })
	exporting.open(pictures)
	const { wrapper } = mountWithEdit(ExportManyDialog, { exporting, touch: () => touch }, { stubs: { NcDialog: HeadedDialog } })
	const button = (label: string) => wrapper.findAll<HTMLButtonElement>('button').find((each) => each.text() === label)!
	return { wrapper, exporting, started, button }
}

describe('the export dialog for several photos', () => {
	// spec: EDIT-008.16
	it('has one folder, no name and no download, all three sizes, and says how the copies are called', async () => {
		const { wrapper, started, button } = mountDialog()
		const groups = wrapper.findAll('[role=radiogroup]').map((group) => group.attributes('aria-label'))

		expect(groups).toEqual(['Size', 'Quality'])
		expect(wrapper.find('input[type=text]').exists()).toBe(false)
		expect(wrapper.get('[role=radiogroup][aria-label=Size]').findAll('[role=radio]').map((each) => each.text())).toEqual(['Original', '2560 px', '1600 px'])
		expect(wrapper.get('.export-options__names').text()).toBe('Names: the photo\'s name with -\u2060edited or -\u2060export.')
		expect(wrapper.get('.export-folder__path').text()).toBe('P')
		expect(wrapper.get('.export-dialog__summary').text()).toBe('2 photos')
		await button('Export').trigger('click')

		expect(started).toEqual([{ names: ['IMG_1', 'IMG_2'], options: { folder: '/P', size: 'original', quality: 'high', removeLocation: false } }])
	})

	// spec: EDIT-008.16
	it.each([
		['one of each', [photo(1), video(2)], [], '1 photo, 1 video is left out.'],
		['several videos', [photo(1), photo(2), video(3), video(4)], [], '2 photos, 2 videos are left out.'],
		['two kinds', [photo(1), video(2), photo(3)], ['IMG_3'], '1 photo, 1 video and 1 read-only photo are left out.'],
	])('counts what is left out before the start: %s', (_what, pictures, readOnly, text) => {
		expect(mountDialog({ pictures, readOnly }).wrapper.get('.export-dialog__summary').text()).toBe(text)
	})

	// spec: EDIT-008.16
	it('starts the run with the choices and closes', async () => {
		const { wrapper, exporting, started, button } = mountDialog()
		await wrapper.get('[role=radiogroup][aria-label=Size]').findAll('[role=radio]')[2]!.trigger('click')
		await wrapper.get('[role=radiogroup][aria-label=Quality]').findAll('[role=radio]')[0]!.trigger('click')
		await wrapper.get('input[type=checkbox]').setValue(true)
		await button('Choose').trigger('click')
		await flushPromises()
		await wrapper.get('[role=treeitem]').trigger('click')
		await button('Back').trigger('click')
		await flushPromises()
		expect(document.activeElement?.textContent?.trim()).toBe('Choose')
		await button('Export').trigger('click')

		expect(started).toMatchObject([{ options: { folder: '/Prints', size: '1600', quality: 'best', removeLocation: true } }])
		expect(exporting.pictures.value).toBeNull()
	})

	// spec: EDIT-008.16
	it('offers the last folder used', async () => {
		const { wrapper } = mountDialog({ viewState: { export_folder: '/Last' } })
		await flushPromises()

		expect(wrapper.get('.export-folder__path').text()).toBe('Last')
	})

	it('starts on Export, and with a finger on the heading', () => {
		mountDialog()
		expect(document.activeElement?.textContent?.trim()).toBe('Export')
		expect(document.activeElement?.tagName).toBe('BUTTON')
		mountDialog({ touch: true })
		expect(document.activeElement?.tagName).toBe('H2')
	})

	it('closes without a start by Cancel, and opens with the defaults again', async () => {
		const { exporting, started, button } = mountDialog()
		exporting.set({ size: '1600' })
		await button('Cancel').trigger('click')
		expect([exporting.pictures.value, started]).toEqual([null, []])
		exporting.run()
		exporting.open([photo(1), photo(2)])

		expect(started).toEqual([])
		expect(exporting.options).toEqual({ size: 'original', quality: 'high', removeLocation: false })
	})

	it('does not open without a photo to export', () => {
		expect(mountDialog({ pictures: [video(1), video(2)] }).exporting.pictures.value).toBeNull()
	})
})

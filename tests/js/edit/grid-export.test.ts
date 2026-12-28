// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import ExportDialog from '../../../src/edit/ExportDialog.vue'
import ExportManyDialog from '../../../src/edit/ExportManyDialog.vue'
import GridExportDialog from '../../../src/edit/GridExportDialog.vue'
import { useGridExport } from '../../../src/edit/use-grid-export.ts'
import { logger } from '../../../src/shared/logger.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { deferred, fakeEditContext, photo } from './edit-fakes.ts'
import { fakeRun } from './export-run-fakes.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()
beforeEach(() => void vi.spyOn(logger, 'warn').mockImplementation(() => undefined))

/** The grid's export over a selection, with its dialogs; uploads wait until told. */
function setup({ withContext = true } = {}) {
	const gate = deferred<void>()
	const run = fakeRun({ hold: () => gate.promise })
	const { context } = fakeEditContext({ exportSeams: run.seams })
	const selected = ref([photo(1), photo(2)])
	const readOnly = ref<string[]>([])
	const searching = ref(false)
	const isSelecting = ref(true)
	const reload = vi.spyOn(context.app, 'reloadFolder')
	const undo: (() => void)[] = []
	let exporting: ReturnType<typeof useGridExport> | undefined
	const Grid = defineComponent({ setup() {
		exporting = useGridExport({ selected: () => selected.value, listed: () => selected.value, isSelecting: () => isSelecting.value, writabilityOf: ({ baseName }) => (readOnly.value.includes(baseName) ? 'readOnly' : 'writable'), offers: () => !searching.value, say: (_text, action) => void (action && undo.push(action.run)), store: run.seams.store, loadSource: run.seams.loadSource, render: run.seams.render, offersUndo: () => true, undo: async () => ({ isGone: true, text: 'undone' }) })
		return () => [h('div', { class: 'selection-bar' }, h('span', { 'data-copy-opener': '' }, h('button', 'More'))), h(GridExportDialog, { exporting: exporting! })]
	} })
	const { wrapper } = mountWithEdit(Grid, {}, { context: withContext ? context : null })
	return { wrapper, exporting: exporting!, bar: () => exporting!.bar.value, context, selected, readOnly, searching, isSelecting, reload, undo, gate, ...run }
}

describe('Export of the grid', () => {
	// spec: EDIT-008.16
	it('says why it cannot run and opens nothing then', async () => {
		const { wrapper, bar, selected, readOnly } = setup()
		expect(bar().exportBlocked).toBeNull()
		readOnly.value = ['IMG_1']
		expect(bar().exportBlocked).toBeNull()
		readOnly.value = ['IMG_1', 'IMG_2']
		expect(bar().exportBlocked).toBe('None of the selected photos can be exported')
		bar().onExport()
		selected.value = [pictureOf(listingEntry(5, '/P/CLIP_5.MP4', { mime: 'video/mp4' }))]
		expect(bar().exportBlocked).toBe('None of the selected photos can be exported')
		selected.value = []
		expect(bar().exportBlocked).toBe('Select photos first')
		bar().onExport()
		await flushPromises()

		expect(wrapper.find('[role=dialog]').exists()).toBe(false)
	})

	// spec: EDIT-008.16
	it('opens the ordinary dialog with both targets for one photo', async () => {
		const { wrapper, bar, selected } = setup()
		selected.value = [photo(1)]
		bar().onExport()
		await flushPromises()

		expect(wrapper.findComponent(ExportDialog).exists()).toBe(true)
		expect(wrapper.findComponent(ExportManyDialog).exists()).toBe(false)
		expect(wrapper.get('[aria-label="Save to"]').findAll('[role=radio]').map((each) => each.text())).toEqual(['Nextcloud folder', 'Download'])
		expect(wrapper.find('.export-dialog--stage').exists()).toBe(false)
	})

	// spec: EDIT-008.16
	it('lists the folder again after the export or the Undo of one photo only once the selection has ended', async () => {
		const { wrapper, bar, selected, isSelecting, reload, undo, gate, sent } = setup()
		selected.value = [photo(1)]
		gate.resolve()
		bar().onExport()
		await flushPromises()
		await wrapper.get('.export-dialog__action').trigger('click')
		await flushPromises()
		expect(sent.map(({ folder }) => folder)).toEqual(['/P'])
		expect(reload).not.toHaveBeenCalled()
		isSelecting.value = false
		await flushPromises()
		expect(reload).toHaveBeenCalledTimes(1)

		isSelecting.value = true
		undo[0]!()
		await flushPromises()
		expect(reload).toHaveBeenCalledTimes(1)
		isSelecting.value = false
		await flushPromises()
		expect(reload).toHaveBeenCalledTimes(2)
	})

	// spec: EDIT-008.16
	it('runs several photos as the job, which refuses a second one, and gives the focus back to the menu', async () => {
		const { wrapper, bar, context, gate, sent, selected } = setup()
		bar().onExport()
		await flushPromises()
		expect(wrapper.findComponent(ExportManyDialog).exists()).toBe(true)
		await wrapper.get('.export-dialog__action').trigger('click')
		await flushPromises()

		expect(wrapper.find('[role=dialog]').exists()).toBe(false)
		expect(document.activeElement?.textContent).toBe('More')
		expect(bar().exportBlocked).toBe('An export is already running.')
		selected.value = [photo(1)]
		expect(bar().exportBlocked).toBeNull()
		gate.resolve()
		await flushPromises()
		expect(context.exportJob.phase.value).toBe('done')
		expect(sent.map(({ name, folder }) => `${folder}/${name}`)).toEqual(['/P/IMG_1-export.jpg', '/P/IMG_2-export.jpg'])
	})

	// spec: EDIT-008.16
	it('is offered neither over search results nor without the editing', () => {
		const { bar, searching } = setup()
		expect(bar().exportOffered).toBe(true)
		searching.value = true
		expect(bar().exportOffered).toBe(false)
		const without = setup({ withContext: false })
		expect(without.bar().exportOffered).toBe(false)
		without.bar().onExport()
		expect([without.exporting.one.value, without.exporting.many.value]).toEqual([null, null])
	})
})

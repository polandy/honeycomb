// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditEntry } from '../../../src/edit/edit-button.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import LoupeScreen from '../../../src/components/LoupeScreen.vue'
import EditScreen from '../../../src/edit/EditScreen.vue'
import ExportDialog from '../../../src/edit/ExportDialog.vue'
import { provideCullContext } from '../../../src/cull/cull-context.ts'
import { useEditEntry } from '../../../src/edit/edit-button.ts'
import { EDIT_CONTEXT } from '../../../src/edit/edit-context.ts'
import { logger } from '../../../src/shared/logger.ts'
import { fakeCullContext } from '../cull-context-fake.ts'
import { fakeEditContext } from '../edit/edit-fakes.ts'
import { listingEntry } from '../logic/listing-entries.ts'

const wrappers: { unmount: () => void }[] = []
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))
beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
})

const SIZED = { width: 600, height: 400 }
const ENTRIES = [listingEntry(1, '/Trip/A.JPG', SIZED), listingEntry(2, '/Trip/B.JPG', SIZED), listingEntry(3, '/Trip/C.MP4', { mime: 'video/mp4' })]

/** The loupe screen at `index`, the loupe stubbed with an Export button and a ⋮ button; no edit can be read, so nothing loads. */
async function openLoupe(index = 0, readOnly: string[] = []) {
	const { context, opening } = await fakeCullContext(ENTRIES)
	const { context: edit } = fakeEditContext({ read: async () => ({ failed: 'malformed' }) })
	const pictures = context.cull.view.value
	opening.loupe.value = { pictures, index }
	const cull = { ...context.cull, writabilityOf: ({ baseName }: { baseName: string }) => (readOnly.includes(baseName) ? 'readOnly' as const : 'writable' as const) }
	const controls: { entry: EditEntry | null } = { entry: null }
	const Loupe = defineComponent({ name: 'PhotoLoupe', setup(_, { expose }) {
		controls.entry = useEditEntry()
		expose({ hotkeys: {}, lookalikes: { state: computed(() => undefined) } })
		return () => h('div', { class: 'photo-loupe', tabindex: '-1' }, [h('button', { id: 'export', onClick: () => controls.entry!.exportCopy() }, 'Export')])
	} })
	const Parent = defineComponent({ setup() {
		provideCullContext({ ...context, cull })
		return () => h(LoupeScreen)
	} })
	const wrapper = mount(Parent, { attachTo: document.body, global: { stubs: { PhotoLoupe: Loupe, EditScreen: true, ExportDialog: true }, provide: { [EDIT_CONTEXT as symbol]: edit } } })
	wrappers.push(wrapper)
	await flushPromises()
	const keys = () => wrapper.findComponent(LoupeScreen).vm.loupe!.hotkeys
	return { wrapper, edit, opening, pictures, keys, entry: controls.entry!, dialog: () => wrapper.findComponent(ExportDialog), screen: () => wrapper.findComponent(EditScreen) }
}

describe('Export in the loupe', () => {
	// spec: EDIT-008.1
	it('opens by Shift+S on the shown photo, and closes by the dialog', async () => {
		const { keys, dialog } = await openLoupe(1)
		expect(dialog().exists()).toBe(false)
		expect(keys().export()).toBe(true)
		await flushPromises()

		expect(dialog().props('container')).toBe('.photo-loupe')
		const { exporting } = dialog().props()
		expect(exporting.picture.value?.baseName).toBe('B')
		exporting.close()
		await flushPromises()
		expect(dialog().exists()).toBe(false)
	})

	it('gives the focus back to its button', async () => {
		const { wrapper, dialog } = await openLoupe()
		const button = wrapper.get<HTMLElement>('#export')
		button.element.focus()
		await button.trigger('click')
		button.element.blur()
		dialog().props().exporting.close()
		await flushPromises()

		expect(document.activeElement).toBe(button.element)
	})

	// spec: EDIT-008.1
	it.each([['a video', 2, []], ['a read-only photo', 0, ['A']]] as const)('is not offered on %s', async (_what, index, readOnly) => {
		const { keys, dialog, entry } = await openLoupe(index, [...readOnly])
		expect(entry.editable.value).toBe(false)
		expect(keys().export()).toBe(false)
		entry.exportCopy()
		await flushPromises()

		expect(dialog().exists()).toBe(false)
	})

	// spec: EDIT-008.2
	it('opens inside Edit once that has saved, and Edit stays open behind it', async () => {
		const { entry, edit, screen, dialog } = await openLoupe()
		entry.open()
		edit.open.value = { finish: async () => true }
		await flushPromises()
		screen().vm.$emit('exportCopy')
		await flushPromises()

		expect(dialog().props('container')).toBe('.edit-screen')
		expect(screen().exists()).toBe(true)
	})

	it('goes with the loupe', async () => {
		const { keys, dialog, opening } = await openLoupe()
		keys().export()
		await flushPromises()
		const { exporting } = dialog().props()
		opening.loupe.value = null
		await flushPromises()

		expect(dialog().exists()).toBe(false)
		expect(exporting.state.value).toBe('closed')
	})
})

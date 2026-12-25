// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderRow } from '../../../src/logic/folder-row.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderListRow from '../../../src/components/FolderListRow.vue'
import { doneRow, row } from '../logic/folder-fixtures.ts'

const OPEN = row({ fileId: 1, path: '/Photos/Ski', photos: 412, picked: 120, rejected: 194, undecided: 98 })
const COMPLETE = row({ fileId: 2, path: '/Photos/Wedding', photos: 240, picked: 200, rejected: 40, undecided: 0 })

/** The row of `folder`, holding the list's lead or not, its Mark done busy or not. */
function mountRow(folder: FolderRow, lead = false, busy = false) {
	return mount(FolderListRow, { props: { row: folder, largest: folder.bytes, lead, busy } })
}

/** The accessible names of the row's buttons, in their order. */
function buttons(wrapper: ReturnType<typeof mountRow>): string[] {
	return wrapper.findAll('.folder-row__actions button').map((each) => each.attributes('aria-label') ?? each.text())
}

describe('FolderListRow: Mark done', () => {
	// spec: FOLDERS-008.2
	it('shows a quiet Mark done left of Cull in an open row with undecided photos, also in the lead row', () => {
		for (const lead of [false, true]) {
			const wrapper = mountRow(OPEN, lead)

			expect(buttons(wrapper)).toEqual(['Mark done: Ski', 'Cull Ski', 'More for Ski'])
			const mark = wrapper.find('.folder-row__mark-done')
			expect(mark.classes()).toContain('button-vue--tertiary')
			expect(mark.text()).toBe('Mark done')
			expect(mark.attributes('aria-description')).toBe('98 photos are still undecided; the folder can be marked done anyway')
			expect(wrapper.find('.folder-row__cull').classes()).toContain(lead ? 'button-vue--primary' : 'button-vue--secondary')
		}
	})

	// spec: FOLDERS-008.2
	it('asks to mark the open folder done on a press, without culling it', async () => {
		const wrapper = mountRow(OPEN)

		await wrapper.find('.folder-row__mark-done').trigger('click')

		expect(wrapper.emitted('markDone')).toEqual([[]])
		expect(wrapper.emitted('cull')).toBeUndefined()
	})

	// spec: FOLDERS-008.1
	it('shows Mark done alone in a complete row, filled only when it holds the lead', () => {
		for (const [lead, variant] of [[false, 'button-vue--secondary'], [true, 'button-vue--primary']] as const) {
			const wrapper = mountRow(COMPLETE, lead)

			expect(buttons(wrapper)).toEqual(['Mark done: Wedding', 'More for Wedding'])
			expect(wrapper.find('.folder-row__mark-done').classes()).toContain(variant)
			expect(wrapper.find('.folder-row__mark-done').attributes('aria-description')).toBeUndefined()
		}
	})

	// spec: FOLDERS-008.5, FOLDERS-008.24
	it('hides Mark done in a read-only, a done and an empty row', () => {
		const rows = [
			{ ...OPEN, permissions: 1 },
			{ ...COMPLETE, permissions: 1 },
			doneRow({ path: '/Photos/Old' }),
			row({ path: '/Photos/Empty', photos: 0, picked: 0, rejected: 0, undecided: 0 }),
		]
		for (const each of rows) {
			const wrapper = mountRow(each)

			expect(wrapper.find('.folder-row__mark-done').exists()).toBe(false)
			expect(buttons(wrapper).some((name) => name.startsWith('Mark done'))).toBe(false)
		}
	})

	// spec: FOLDERS-008.23
	it('shows Marking… while busy, focusable and pressing nothing, and keeps Cull usable', async () => {
		const wrapper = mountRow(OPEN, true, true)
		const mark = wrapper.find('.folder-row__mark-done')

		expect(mark.text()).toBe('Marking…')
		expect(mark.attributes('aria-busy')).toBe('true')
		expect(mark.attributes('aria-disabled')).toBeUndefined()
		expect(mark.find('.loading-icon, [role="img"], svg').exists()).toBe(true)
		await mark.trigger('click')
		await wrapper.find('.folder-row__cull').trigger('click')

		expect(wrapper.emitted('markDone')).toBeUndefined()
		expect(wrapper.emitted('cull')).toEqual([[]])
	})
})

describe('FolderListRow: RAWs to decide', () => {
	// spec: FOLDERS-007.35
	it('shows the RAW badge and RAWs… on a done folder whose RAWs are to decide, and nothing without', async () => {
		const folder = doneRow({ rawRemovable: 334, rawRemovableBytes: 8 * 1024 ** 3 })
		const wrapper = mount(FolderListRow, { props: { row: folder, largest: folder.bytes, raws: true } })

		expect(wrapper.text()).toContain('RAW 334 · 8 GB')
		await wrapper.find('.folder-row__raws').trigger('click')
		expect(wrapper.emitted('raws')).toHaveLength(1)
		expect(wrapper.find('.folder-row__raws').attributes('aria-label')).toContain('RAWs of')
		const plain = mount(FolderListRow, { props: { row: folder, largest: folder.bytes } })
		expect(plain.find('.folder-row__raws').exists()).toBe(false)
		expect(plain.text()).not.toContain('RAW 334')
	})
})

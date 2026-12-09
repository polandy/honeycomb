// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderRow } from '../../../src/logic/folder-row.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderSubtreeRow from '../../../src/components/FolderSubtreeRow.vue'
import { buildHierarchy, findLevel } from '../../../src/logic/folder-hierarchy.ts'
import { doneRow, row } from '../logic/folder-fixtures.ts'

const OPEN = [
	row({ fileId: 1, path: '/Photos/Iceland', photos: 100, undecided: 40 }),
	row({ fileId: 2, path: '/Photos/Iceland/Day 1', photos: 100, undecided: 58 }),
	doneRow({ fileId: 3, path: '/Photos/Iceland/Day 2' }),
]
const COMPLETE = [
	row({ fileId: 4, path: '/Photos/Iceland', undecided: 0, picked: 80 }),
	row({ fileId: 5, path: '/Photos/Iceland/Day 1', undecided: 0, picked: 80 }),
]

/** The row of `/Photos/Iceland` built from `rows`, with the switch on or off. */
function mountRow(rows: readonly FolderRow[], includeSubfolders = true) {
	const node = findLevel(buildHierarchy(['/Photos'], rows), '/Photos/Iceland')!
	return mount(FolderSubtreeRow, { props: { node, label: 'Iceland', includeSubfolders, largest: 1 } })
}

/** The accessible names of the row's buttons, in their order. */
function buttons(wrapper: ReturnType<typeof mountRow>): string[] {
	return wrapper.findAll('.folder-row__actions button').map((each) => each.attributes('aria-label') ?? each.text())
}

describe('FolderSubtreeRow: Mark all done', () => {
	// spec: FOLDERS-009.29
	it('shows a quiet Mark all done left of Cull in an open row with subfolders', async () => {
		const wrapper = mountRow(OPEN)

		expect(buttons(wrapper)).toEqual(['Mark all done: Iceland', 'Cull Iceland', 'More for Iceland'])
		const mark = wrapper.find('.folder-row__mark-all')
		expect(mark.classes()).toContain('button-vue--tertiary')
		expect(mark.text()).toBe('Mark all done')
		expect(mark.attributes('aria-description')).toBe('98 photos are still undecided; the folders can be marked done anyway')
		await mark.trigger('click')
		expect(wrapper.emitted('markAllDone')).toEqual([[]])
		expect(wrapper.emitted('cull')).toBeUndefined()
	})

	// spec: FOLDERS-009.29
	it('offers no Mark all done in an open row while the switch shows only the folder\'s own photos', () => {
		const wrapper = mountRow(OPEN, false)

		expect(buttons(wrapper)).toEqual(['Cull Iceland', 'More for Iceland'])
	})

	// spec: FOLDERS-009.10
	it('shows Mark all done alone in a complete row', () => {
		const wrapper = mountRow(COMPLETE)

		expect(buttons(wrapper)).toEqual(['Mark all done: Iceland', 'More for Iceland'])
		expect(wrapper.find('.folder-row__mark-all').classes()).toContain('button-vue--secondary')
		expect(wrapper.find('.folder-row__mark-all').attributes('aria-description')).toBeUndefined()
	})

	// spec: FOLDERS-009.29
	it('offers no Mark all done in a done row', () => {
		const wrapper = mountRow([doneRow({ fileId: 6, path: '/Photos/Iceland' }), doneRow({ fileId: 7, path: '/Photos/Iceland/Day 1' })])

		expect(wrapper.find('.folder-row__mark-all').exists()).toBe(false)
	})
})

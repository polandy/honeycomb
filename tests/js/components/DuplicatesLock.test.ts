// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderPair } from '../../../src/logic/folder-pairs.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DuplicateGroupDetail from '../../../src/components/DuplicateGroupDetail.vue'
import DuplicatesView from '../../../src/components/DuplicatesView.vue'
import { useDuplicatesRun } from '../../../src/duplicates/duplicates-run.ts'
import { useFolderPairs } from '../../../src/duplicates/folder-pairs-run.ts'
import { copy, file, group, lockedCopy, pageOf } from '../duplicates-fixtures.ts'
import { pair, side } from '../folder-pairs-fixtures.ts'

const PHASES = [{ phase: 'content' as const, done: 1, total: 1 }, { phase: 'rendered' as const, done: 0, total: 0 }, { phase: 'raw' as const, done: 0, total: 0 }]
const PREVIEW = { groups: 1, follow: 1, decide: 0, check: 0, reasons: {}, merge: { ratings: 0, tagSets: 0, flags: 0, labels: 0, keepRaw: 0 } }
const SLIDESHOW = side(503, 'Photos/Diashow Rom 2015', 'slideshow')
const LOCKED_PAIR = pair('1', { state: 'selection', b: SLIDESHOW })

async function openPair(first: FolderPair, openSelectionFolder: ((folder: { folderId: number, path: string }) => void) | null) {
	const duplicates = useDuplicatesRun({ groups: vi.fn(async () => pageOf([])), run: vi.fn(async () => ({ state: 'idle' as const, done: 1, total: 1, phases: PHASES })), start: vi.fn(), stop: vi.fn(), dismiss: vi.fn() } as never, () => () => {})
	duplicates.open()
	const folderPairs = useFolderPairs({ pairs: vi.fn(async () => ({ pairs: [first], total: 1 })) })
	await folderPairs.open()
	const pairRule = { save: vi.fn(async () => {}), preview: vi.fn(async () => PREVIEW) }
	const wrapper = mount(DuplicatesView, { props: { duplicates, roots: ['/Photos'], folderPairs, pairRule, openSelectionFolder, imageUrl: () => '', previewUrl: () => '' } })
	await flushPromises()
	await wrapper.find('[data-folder-pair]').trigger('click')
	await flushPromises()
	return wrapper
}

describe('a pair handled in Selection folders', () => {
	// spec: DUPLICATES-006.15
	it('says the copies are locked and hands the selection folder off', async () => {
		const open = vi.fn()
		const wrapper = await openPair(LOCKED_PAIR, open)
		const note = wrapper.find('[data-pair-lock]')

		expect(note.text()).toContain('Locked: selection folder.')
		expect(note.text()).toContain('Copies in Photos/Diashow Rom 2015 belong to Selection folders.')
		expect(wrapper.find('[data-pair-rule]').exists()).toBe(false)
		await note.find('[data-open-selection-folder]').trigger('click')

		expect(open).toHaveBeenCalledWith({ folderId: 503, path: 'Photos/Diashow Rom 2015' })
		expect(wrapper.emitted('back')).toHaveLength(1)
	})

	// spec: DUPLICATES-006.15
	it('tells the user to use Files while the module is removed, with no button', async () => {
		const wrapper = await openPair(LOCKED_PAIR, null)
		const note = wrapper.find('[data-pair-lock]')

		expect(note.text()).toContain('Selection folder: keep or remove it in Files.')
		expect(note.find('[data-open-selection-folder]').exists()).toBe(false)
	})

	// spec: DUPLICATES-006.14
	it('shows no lock for a pair whose selection folder was resolved', async () => {
		const wrapper = await openPair(pair('1', { b: SLIDESHOW }), vi.fn())

		expect(wrapper.find('[data-pair-lock]').exists()).toBe(false)
		expect(wrapper.find('[data-pair-rule]').exists()).toBe(true)
	})
})

describe('a locked copy in the group detail', () => {
	// spec: DUPLICATES-006.13
	it('reads Locked: selection folder, offers no removal of it and frees only the backup copy', () => {
		const withLock = group('g', { keeper: 0, copies: [copy(1, file('a.jpg')), lockedCopy(2, 'Photos/Diashow Rom 2015', { ...file('b.jpg'), size: 5_000_000 }), copy(3, { ...file('c.jpg'), size: 2_000_000 })] })
		const wrapper = mount(DuplicateGroupDetail, { props: { group: withLock, kept: [0], previewUrl: () => '', dismiss: vi.fn(async () => {}), removable: true } })
		const rows = wrapper.findAll('[data-duplicate-copy]')

		expect(rows.map((row) => row.attributes('data-verdict'))).toEqual(['keep', 'locked', 'remove'])
		expect(rows[1]!.find('.duplicate-copy__verdict').text()).toBe('Locked: selection folder')
		expect(rows[1]!.findAll('button').map((button) => button.text())).toEqual(['Keep this one instead', 'Keep this one too'])
		expect(wrapper.find('[data-duplicate-remove]').text()).toBe('Move 1 copy to trash…')
		expect(wrapper.find('.duplicate-detail__line').text()).toBe('3 copies · saves 1.9 MB')
	})
})

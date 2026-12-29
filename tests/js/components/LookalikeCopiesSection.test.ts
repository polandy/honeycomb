// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LookalikeCopies } from '../../../src/logic/lookalike-group.ts'
import type { LookalikeRemovalView } from '../../../src/loupe/use-lookalike-cleanup.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LookalikeCopiesSection from '../../../src/components/LookalikeCopiesSection.vue'
import { DialogStub } from './stubs.ts'

const FILE = { fileId: 12, name: 'IMG_1.jpg', size: 1_000_000, etag: 'e12', role: 'rendered' as const }
const COPY = { lead: 12, folder: 'Photos/2026/Italy/Day 3', files: [FILE], width: 6000, height: 4000, captureTime: null, camera: null, export: false, flag: null, keepRaw: false, rating: null, colourLabel: null, tags: [], locked: false, kept: null, kind: 'trip' as const, folderId: 5 }
const COPIES: LookalikeCopies = {
	id: 'g',
	tier: 'exact',
	status: 'clear',
	reason: null,
	keeper: 0,
	rule: 'pair',
	savedBytes: 20,
	copies: [
		COPY,
		{ ...COPY, lead: 13, folder: 'Photos/Backup/Phone import/2026-08', files: [{ ...FILE, fileId: 13 }], kind: 'backup', rating: 4, folderId: 6 },
		{ ...COPY, lead: 14, folder: 'Photos/Best of Italy', files: [{ ...FILE, fileId: 14 }], kind: 'selection', locked: true, folderId: 7 },
	],
}
const FREE: LookalikeRemovalView = { originalsProtected: false, allowed: true, confirming: null, cleanup: null, writeFlagsToXmp: true, handOff: true, readMerges: async (removals) => removals.map(() => ({ decision: { rating: 4 }, tags: [] })) }

function mountSection(removal: LookalikeRemovalView | null = FREE, copies: LookalikeCopies = COPIES) {
	return mount(LookalikeCopiesSection, {
		attachTo: document.body,
		props: { copies, lead: 12, previewOf: (fileId: number, etag: string) => `/preview/${fileId}/${etag}`, removal },
		global: { stubs: { NcDialog: DialogStub } },
	})
}

const buttonNamed = (wrapper: ReturnType<typeof mountSection>, name: string) => wrapper.findAll('button').find((button) => button.text() === name)

enableAutoUnmount(afterEach)

describe('LookalikeCopiesSection', () => {
	// spec: LOUPE-005.19, LOUPE-005.25
	it('offers to move the copies marked Remove, the locked one not counted, and asks for this group', async () => {
		const wrapper = mountSection()
		const remove = buttonNamed(wrapper, 'Move 1 copy to trash…')!

		expect(remove.attributes('aria-disabled')).toBeUndefined()
		await remove.trigger('click')

		expect(wrapper.emitted('askRemove')).toEqual([[COPIES]])
	})

	// spec: DUPLICATES-006.27
	it('says why a copy stays and has nothing to move when it is the only other one', () => {
		const wrapper = mountSection(FREE, { ...COPIES, savedBytes: 0, copies: [COPY, { ...COPIES.copies[1]!, kept: 'notPermitted' }] })

		expect(wrapper.findAll('[data-duplicate-copy]')[1]!.text()).toContain('Kept: you may not delete it')
		expect(wrapper.find('[data-lookalike-remove]').text()).toBe('Move 0 copies to trash…')
		expect(wrapper.find('[data-lookalike-remove]').attributes('aria-disabled')).toBe('true')
	})

	// spec: LOUPE-005.20
	it('keeps the button in place, disabled, while removing is not allowed or nothing would go', () => {
		expect(buttonNamed(mountSection({ ...FREE, allowed: false }), 'Move 1 copy to trash…')!.attributes('aria-disabled')).toBe('true')
		const undecided = { ...COPIES, keeper: null, rule: null, copies: COPIES.copies.slice(0, 2) }
		const none = mountSection(FREE, undecided)
		expect(none.find('[data-lookalike-remove]').text()).toBe('Move 0 copies to trash…')
		expect(none.find('[data-lookalike-remove]').attributes('aria-disabled')).toBe('true')
	})

	// spec: LOUPE-005.22
	it('says removing is switched off in place of the button while the originals are protected', () => {
		const wrapper = mountSection({ ...FREE, originalsProtected: true })

		expect(wrapper.find('[data-lookalike-removing-off]').text()).toBe('Removing is switched off by your admin')
		expect(wrapper.find('[data-lookalike-remove]').exists()).toBe(false)
	})

	// spec: LOUPE-005.19
	it('asks with the confirmation of the group, Cancel in focus, and reports Cancel and the confirm', async () => {
		const wrapper = mountSection({ ...FREE, confirming: { group: COPIES, keeper: 0, removed: [1] } })
		await flushPromises()
		const dialog = wrapper.find('[data-duplicate-confirm]')

		expect(dialog.find('[data-confirm-from]').text()).toContain('From Photos/Backup/Phone import/2026-08')
		expect(dialog.find('[data-confirm-kept]').text()).toContain('Kept in Photos/2026/Italy/Day 3')
		expect(dialog.find('[data-duplicate-merge]').text()).toContain('rating 4')
		expect(document.activeElement?.textContent?.trim()).toBe('Cancel')

		await buttonNamed(wrapper, 'Cancel')!.trigger('click')
		await buttonNamed(wrapper, 'Move 1 copy to trash')!.trigger('click')
		expect([wrapper.emitted('cancelRemove'), wrapper.emitted('confirmRemove')]).toEqual([[[]], [[]]])
	})

	// spec: LOUPE-005.25
	it('hands a locked copy to Selection folders by its folder, or says to use Files without the module', async () => {
		const wrapper = mountSection()
		const locked = wrapper.findAll('[data-duplicate-copy]')[2]!
		await locked.findAll('button').find((button) => button.text() === 'Open in Selection folders')!.trigger('click')
		expect(wrapper.emitted('openSelectionFolder')).toEqual([[{ folderId: 7, path: 'Photos/Best of Italy' }]])
		expect(wrapper.findAll('[data-duplicate-copy]')[1]!.text()).not.toContain('Open in Selection folders')

		const without = mountSection({ ...FREE, handOff: false })
		expect(without.findAll('[data-duplicate-copy]')[2]!.text()).toContain('Selection folder: keep or remove it in Files.')
		expect(without.text()).not.toContain('Open in Selection folders')
	})
})
